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
    ...(target==='site'?['services','assets','r2_buckets']:[])].includes(key),'Unexpected configuration field '+key)
}
check(site,'site','jotcade-production',{STUDIO:'ProductionStudio',ARENA:'ProductionArena',DUO:'ProductionDuo'})
check(ai,'ai','jotcade-ai-production',{PREVIEW_QUOTA:'ProductionQuota'})
assert.deepEqual(site.services,[{binding:'GENERATOR',service:ai.name}])
assert.deepEqual(site.r2_buckets,[{binding:'ART_BUCKET',bucket_name:'jotcade-art-production'}])
assert.deepEqual(site.assets,{directory:'./.tmp/dist-production',binding:'ASSETS',run_worker_first:true,html_handling:'none'})
assert.deepEqual(site.vars,{JOTCADE_ENV:'production',AI_DAILY_MICROS:'2000000',AI_MONTHLY_MICROS:'30000000',AI_USER_DAILY_MICROS:'1000000'})
assert.deepEqual(ai.vars,{JOTCADE_ENV:'production',AI_DAILY_REQUESTS:'200',JOTCADE_PAUSED:'true'})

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
  const env={...site.vars,ASSETS:{fetch:req=>new Response(req.url)},GENERATOR:{},ART_BUCKET:{},ARENA:{},DUO:{},
    STUDIO:{getByName:name=>({fetch:req=>Response.json({name,path:new URL(req.url).pathname})})}}
  const kv=new Map()
  const aiEnv={...ai.vars,PREVIEW_QUOTA:{getByName(name){assert.equal(name,'production-global');return quota}}}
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
  assert.equal((await visit('/studio')).status,403)
  const {renderEmail}=await bundle('server/staging/email.ts',site.define)
  const mail=renderEmail({to:'user@example.invalid',kind:'reset',token:'t'.repeat(43)})
  for(const part of [mail.html,mail.text]){
    assert(part.includes(origin+'/reset-password#'))
    assert.doesNotMatch(part,/staging/i)
  }
  const oauth=await visit('/api/auth/google',{PRODUCTION_GOOGLE_CLIENT_ID:'local',PRODUCTION_GOOGLE_CLIENT_SECRET:'offline'})
  assert.equal(oauth.status,303)
  assert.equal(new URL(oauth.headers.get('location')).searchParams.get('redirect_uri'),origin+'/api/auth/google/callback')
  for(const route of ['billing/webhook','billing/studio-webhook','player/membership','player/sponsor','player/sponsors','player/store','creator/plans','games/exchange','games/sponsors'])
    assert.equal((await visit('/api/'+route,{},{method:'POST',headers:{Origin:origin}})).status,404,route)
  // Contests and the public market are closed as well, for pages and requests.
  for(const route of ['/api/market','/api/market/'+crypto.randomUUID(),'/api/c/summer','/api/campaigns','/market','/campaigns','/campaigns/new','/c/summer','/embed/c/summer'])
    for(const method of route.startsWith('/api/')?['GET','POST']:['GET']){
      const {status}=await visit(route,{},{method,...(method==='POST'?{headers:{Origin:origin}}:{})})
      assert([403,404].includes(status),method+' '+route+' returned '+status)
    }
  for(const invalid of [{JOTCADE_ENV:'staging'},{STAGING_TEST_MODE:'open'},{STAGING_ACCESS:'public'},{STAGING_LOGIN:'none'},
    {STRIPE_TEST_SECRET:'fake'},{STRIPE_SECRET_KEY:'fake'},{STUDIO_TEST_SIGNING:'fake'},{OPENAI_API_KEY:'fake'}]) {
    assert.equal((await visit('/explore',invalid)).status,503)
    assert.equal((await preview(invalid)).status,503)
  }
  for(const invalid of [{AI_DAILY_MICROS:'0'},{AI_USER_DAILY_MICROS:'2000001'},{AI_MONTHLY_MICROS:'1e9'},{ART_BUCKET:undefined}])
    assert.equal((await visit('/explore',invalid)).status,503)
  for(const invalid of [{AI_DAILY_REQUESTS:'201'},{AI_DAILY_REQUESTS:'1.5'},{JOTCADE_PAUSED:'false'}])
    assert.equal((await preview(invalid)).status,503)
  assert.deepEqual(await (await preview()).json(),{enabled:false,remaining:0})
  assert.equal((await generator.default.fetch(new Request(origin+'/api/preview'),aiEnv)).status,404)
  const local={JOTCADE_PAUSED:'false',PRODUCTION_OPENAI_API_KEY:'offline'}
  assert.deepEqual(await (await preview(local)).json(),{enabled:true,remaining:200})
  for(let i=0;i<=200;i++){
    const result=await quota.fetch(new Request('https://quota.internal/',{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()}}))
    assert.equal(result.status,i===200?429:201)
  }
  assert.deepEqual(await (await preview(local)).json(),{enabled:true,remaining:0})
  assert.equal(outbound,0)
  console.log('Private production isolation passed. No outbound fetches. Quota rejected request 201.')
} catch(error) {
  // Bundles are data URLs. Keep assertion errors readable.
  console.error(String(error.stack).replace(/data:text\/javascript;base64,[^: ]+/g,'<worker>'))
  process.exitCode=1
} finally {globalThis.fetch=realFetch}

if(withAssets&&!process.exitCode){
  const {build}=await import('vite')
  await build({mode:'hostedproduction',logLevel:'warn'})
  const dir=site.assets.directory
  assert.match(readFileSync(dir+'/index.html','utf8'),/\/assets\//)
  for(const file of readdirSync(dir+'/assets').filter(f=>f.endsWith('.js'))){
    const js=readFileSync(dir+'/assets/'+file,'utf8')
    assert(!/staging\.jotcade\.com|api\.stripe\.com|sk_(?:live|test)_/.test(js),'Staging or provider reference in '+file)
  }
  console.log('Hosted production assets verified at '+dir)
}
