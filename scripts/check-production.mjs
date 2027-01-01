// Offline only. Bundle the actual entry points and use in-memory bindings.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { buildSync } from 'esbuild'

const withAssets = process.argv.length===3 && process.argv[2]==='--build'
assert(withAssets || process.argv.length===2,'Usage: node scripts/check-production.mjs [--build]')
const site = JSON.parse(readFileSync('wrangler.production.jsonc','utf8'))
const ai = JSON.parse(readFileSync('wrangler.ai.production.jsonc','utf8'))
const check = (config, target, name, bindings) => {
  assert.equal(config.main,'server/production/'+target+'.ts')
  assert.equal(config.name,name)
  assert.equal(config.workers_dev,false)
  assert.equal(config.preview_urls,false)
  assert.deepEqual(config.routes,[])
  assert.deepEqual(config.define,{__JOTCADE_PRODUCTION__:'true'})
  assert.deepEqual(config.durable_objects.bindings,Object.entries(bindings).map(([name,class_name])=>({name,class_name})))
  assert.deepEqual(config.migrations,[{tag:'production-v1',new_sqlite_classes:Object.values(bindings)}])
  assert.doesNotMatch(JSON.stringify(config),/staging|stripe|test_mode|secret|api_key/i)
  for(const key of Object.keys(config))assert(['$schema','main','name','compatibility_date','compatibility_flags',
    'version_metadata','workers_dev','preview_urls','routes','define','vars','durable_objects','migrations',
    'assets','limits',...(target==='site'?['services','r2_buckets','send_email','triggers','observability']:['browser'])].includes(key),'Unexpected configuration field '+key)
}
check(site,'site','jotcade-production',{STUDIO:'ProductionStudio',ARENA:'ProductionArena',DUO:'ProductionDuo',DRILL:'ProductionDrill'})
check(ai,'ai','jotcade-ai-production',{PREVIEW_QUOTA:'ProductionQuota'})
assert.deepEqual(site.services,[{binding:'GENERATOR',service:ai.name}])
assert.deepEqual(site.r2_buckets,[{binding:'ART_BUCKET',bucket_name:'jotcade-art-production'},{binding:'BACKUP_BUCKET',bucket_name:'jotcade-backup-production'}])
assert.deepEqual(site.assets,{directory:'./.tmp/dist-production',binding:'ASSETS',run_worker_first:true,html_handling:'none'})
assert.deepEqual(site.vars,{JOTCADE_ENV:'production',AI_DAILY_MICROS:'10000000',AI_MONTHLY_MICROS:'40000000',AI_USER_DAILY_MICROS:'2500000',
  CREATOR_ACCESS:'invite',STUDIO_COINS:'on',MODERATION:'on',MINIMUM_AGE:'16',PRODUCTION_EMAIL_FROM:'accounts@notify.jotcade.com'})
assert.deepEqual(ai.vars,{JOTCADE_ENV:'production',AI_DAILY_REQUESTS:'1000',JOTCADE_PAUSED:'true'})
assert.deepEqual(ai.assets,{directory:'./dist-qa',binding:'QA_ASSETS',run_worker_first:true,html_handling:'none'})
assert.deepEqual(ai.browser,{binding:'BROWSER'})
assert.deepEqual(site.send_email,[{name:'PRODUCTION_EMAIL',allowed_sender_addresses:['accounts@notify.jotcade.com']}])

async function bundle(entry,define) {
  const result = buildSync({entryPoints:[entry],bundle:true,platform:'browser',format:'esm',write:false,
    external:['node:*'],define})
  return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
}
const origin='https://jotcade.com', staging='https://staging.jotcade.com', service='https://ai.internal'
const realFetch=globalThis.fetch
let outbound=0
globalThis.fetch=()=>{outbound++;throw Error('Unexpected outbound request')}
try {
  const web=await bundle(site.main,site.define)
  const generator=await bundle(ai.main,ai.define)
  const client=await bundle('src/deploymentTarget.ts',{'import.meta.env.MODE':'"hostedproduction"'})
  assert(client.hosted && client.hostedProduction && client.platformName==='Production')
  assert.equal(client.dailyAttempts,Number(ai.vars.AI_DAILY_REQUESTS))
  const offline=await bundle('src/deploymentTarget.ts',{'import.meta.env.MODE':'"production"'})
  assert.equal(offline.hosted,false)
  const shared=await bundle('server/deploymentTarget.ts',{})
  assert.equal(shared.canonicalOrigin,staging)
  assert.equal(shared.studioStoreName,'jotcade-staging-v1')
  for(const [conf,code] of [[site,web],[ai,generator]]) {
    for(const b of conf.durable_objects.bindings)assert.equal(typeof code[b.class_name].prototype.fetch,'function')
  }
  const env={...site.vars,ASSETS:{fetch:req=>new Response(req.url)},GENERATOR:{},ART_BUCKET:{},BACKUP_BUCKET:{},DRILL:{},ARENA:{},DUO:{},
    STUDIO:{getByName:name=>({fetch:async req=>Response.json({name,path:new URL(req.url).pathname})})}}
  const kv=new Map()
  const aiEnv={...ai.vars,BROWSER:{},QA_ASSETS:{},PREVIEW_QUOTA:{getByName(name){assert.equal(name,'production-global');return quota}}}
  const quota=new generator.ProductionQuota({storage:{transactionSync:fn=>fn(),kv:{get:key=>kv.get(key),put:(k,v)=>kv.set(k,v)}}},aiEnv)
  const visit=(path,extra={},init={})=>web.default.fetch(new Request(origin+path,init),{...env,...extra})
  const preview=(extra={})=>generator.default.fetch(new Request(service+'/api/preview'),{...aiEnv,...extra})
  const page=await visit('/explore')
  assert.equal(await page.text(),origin+'/index.html')
  assert.match(page.headers.get('content-security-policy'),/connect-src 'self' wss:\/\/jotcade\.com;/)
  assert.deepEqual(await (await visit('/api/explore')).json(),{name:'jotcade-production-v1',path:'/api/explore'})
  assert.equal((await web.default.fetch(new Request(staging+'/api/explore'),env)).status,404)
  assert.equal((await visit('/api/explore',{},{method:'POST',headers:{Origin:staging}})).status,403)
  assert.equal((await visit('/api/duo',{},{headers:{Origin:staging}})).status,403)
  assert.equal((await visit('/api/arena',{},{headers:{Origin:staging}})).status,403)
  // Studio opens for everyone who has an account. Creating one takes an invitation.
  assert.equal((await visit('/studio')).status,200)
  for(const extra of [{CREATOR_ACCESS:undefined},{PRODUCTION_ACCESS_TEAM:'team',PRODUCTION_ACCESS_AUD:'aud'}])
    assert.equal((await visit('/studio',extra)).status,403)
  const {renderEmail}=await bundle('server/staging/email.ts',site.define)
  const mail=renderEmail({to:'user@example.invalid',kind:'reset',token:'t'.repeat(43)})
  for(const part of [mail.html,mail.text]){
    assert(part.includes(origin+'/reset-password#'))
    assert.doesNotMatch(part,/staging/i)
  }
  const oauth=await visit('/api/auth/google',{PRODUCTION_GOOGLE_CLIENT_ID:'local',PRODUCTION_GOOGLE_CLIENT_SECRET:'offline'})
  assert.equal(oauth.status,303)
  assert.equal(new URL(oauth.headers.get('location')).searchParams.get('redirect_uri'),origin+'/api/auth/google/callback')
  for(const route of ['billing/webhook','billing/studio-webhook','player/membership','player/sponsor','player/sponsors','player/store','games/exchange','games/sponsors','games/connect','games/payouts','games/refund'])
    assert.equal((await visit('/api/'+route,{},{method:'POST',headers:{Origin:origin}})).status,404,route)
  // Contests, builds and coins work. They reach only the production store.
  for(const route of ['/api/c/summer','/api/campaigns','/api/builds','/api/creator/plans'])
    assert.deepEqual(await (await visit(route,{},{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'})).json(),
      {name:'jotcade-production-v1',path:route})
  for(const route of ['/campaigns','/campaigns/new','/c/summer','/embed/c/summer'])assert.equal((await visit(route)).status,200,route)
  // The public market waits for real payments, for pages and requests.
  for(const route of ['/api/market','/api/market/'+crypto.randomUUID(),'/market','/market/by/someone'])
    for(const method of route.startsWith('/api/')?['GET','POST']:['GET']){
      const {status}=await visit(route,{},{method,...(method==='POST'?{headers:{Origin:origin}}:{})})
      assert([403,404].includes(status),method+' '+route+' returned '+status)
    }
  for(const invalid of [{JOTCADE_ENV:'staging'},{STAGING_TEST_MODE:'open'},{STAGING_ACCESS:'public'},{STAGING_LOGIN:'none'},
    {STRIPE_TEST_SECRET:'fake'},{ANTHROPIC_API_KEY:'fake'},{STRIPE_SECRET_KEY:'fake'},{STUDIO_TEST_SIGNING:'fake'},{OPENAI_API_KEY:'fake'}]) {
    assert.equal((await visit('/explore',invalid)).status,503)
    assert.equal((await preview(invalid)).status,503)
  }
  for(const invalid of [{AI_DAILY_MICROS:'0'},{AI_USER_DAILY_MICROS:'10000001'},{CREATOR_ACCESS:'everyone'},{STUDIO_COINS:'off'},{MODERATION:undefined},{MINIMUM_AGE:undefined},{MINIMUM_AGE:'0'},{MODERATION:'off'},{AI_MONTHLY_MICROS:'1e9'},{ART_BUCKET:undefined},{BACKUP_BUCKET:undefined}])
    assert.equal((await visit('/explore',invalid)).status,503)
  for(const invalid of [{AI_DAILY_REQUESTS:'1001'},{BROWSER:undefined},{AI_DAILY_REQUESTS:'1.5'},{JOTCADE_PAUSED:'false'}])
    assert.equal((await preview(invalid)).status,503)
  assert.deepEqual(await (await preview()).json(),{enabled:false,remaining:0})
  assert.equal((await generator.default.fetch(new Request(origin+'/api/preview'),aiEnv)).status,404)
  const local={JOTCADE_PAUSED:'false',PRODUCTION_OPENAI_API_KEY:'offline'}
  assert.deepEqual(await (await preview(local)).json(),{enabled:true,painter:true,remaining:1000})
  // Claude is offered only when production has its own key.
  assert.equal((await (await preview({...local,PRODUCTION_ANTHROPIC_API_KEY:'offline'})).json()).claude,true)
  for(let i=0;i<=1000;i++){
    const result=await quota.fetch(new Request('https://quota.internal/',{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()}}))
    assert.equal(result.status,i===1000?429:201)
  }
  assert.deepEqual(await (await preview(local)).json(),{enabled:true,painter:true,remaining:0})
  assert.equal(outbound,0)
  console.log('Private production isolation passed. No outbound fetches. Quota rejected request 1001.')
} catch(error) {
  // Bundles are data URLs. Keep assertion errors readable.
  console.error(String(error.stack).replace(/data:text\/javascript;base64,[^: ]+/g,'<worker>'))
  process.exitCode=1
} finally {globalThis.fetch=realFetch}

if(withAssets&&!process.exitCode){
  const {build}=await import('vite')
  await build({mode:'hostedproduction',logLevel:'warn'})
  // The downloads that a creator can export belong to the same build.
  const {execFileSync}=await import('node:child_process')
  for(const script of ['build-runtime','build-pocket'])execFileSync(process.execPath,['scripts/'+script+'.mjs','.tmp/dist-production'],{stdio:'ignore'})
  const dir=site.assets.directory
  assert.match(readFileSync(dir+'/index.html','utf8'),/\/assets\//)
  for(const file of readdirSync(dir+'/assets').filter(f=>f.endsWith('.js'))){
    const js=readFileSync(dir+'/assets/'+file,'utf8')
    assert(!/staging\.jotcade\.com|api\.stripe\.com|sk_(?:live|test)_/.test(js),'Staging or provider reference in '+file)
  }
  console.log('Hosted production assets verified at '+dir)
  // Company details are public text, so the finished pages are the place to look.
  const {missingDetails}=await import('data:text/javascript,'+encodeURIComponent((await import('esbuild')).transformSync(readFileSync('src/legal/company.ts','utf8'),{loader:'ts'}).code))
  if(missingDetails().length)console.log('NOT READY TO LAUNCH. src/legal/company.ts still needs: '+missingDetails().join(', '))
}
