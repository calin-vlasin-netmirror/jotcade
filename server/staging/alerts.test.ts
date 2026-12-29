import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {errorOf,placeOf,runAlerts,slowStore,type Outside} from './alerts'
import {renderEmail,type Mail} from './email'
import {baseConfig} from '../../src/game/engine'
import type {AdminData} from '../../src/admin-types'

let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import {StudioStore} from './server/staging/accounts'
    import {dashboard} from './server/staging/admin'
    import {initAlerts} from './server/staging/alerts'
    export class Store extends StudioStore{
      constructor(s){
        super(s,{MODERATION:'on',GENERATOR:{fetch:async req=>Response.json({scores:(await req.json()).texts.map(()=>({sexual:0}))})},STAGING_ACCESS:'public',STAGING_TEST_MODE:'open'});this.db=s.storage.sql
      }
      async fetch(req){
        const path=new URL(req.url).pathname
        if(path==='/test/sql'){const {sql,args=[]}=await req.json();return Response.json(this.db.exec(sql,...args).toArray())}
        if(path==='/test/first'){initAlerts(this.db,await req.text());return new Response()}
        if(path==='/test/admin'){
          const body=await req.json(),mails=[]
          const r=dashboard(this.db,'boss',Date.now(),body.action?body:undefined,m=>mails.push(m))
          return Response.json({...await r.json(),status:r.status,mails})
        }
        return super.fetch(req)
      }
      async alarm(){}
    }
    export default {fetch:async(req,env)=>{
      const u=new URL(req.url),name=u.searchParams.get('store')
      u.searchParams.delete('store')
      if(u.pathname.startsWith('/internal/'))return env.STUDIO.getByName(name).fetch(new Request('https://studio.internal'+u.pathname,{method:'POST',body:await req.text()}))
      return env.STUDIO.getByName(name).fetch(new Request(u,req))
    }}
  `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{STUDIO:{className:'Store',useSQLite:true,unsafeUniqueKey:'alerts'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

const hour=3600000
async function fixture(){
  const store=crypto.randomUUID(),files=new Map<string,string>(),mails:Mail[]=[]
  let down=false
  const call=async(path:string,body?:object,cookie='')=>mf.dispatchFetch('https://alerts.invalid'+path+'?store='+store,{
    headers:{cookie,'X-Visitor':'test','Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const sql=async(sql:string,...args:(string|number)[])=>await (await call('/test/sql',{sql,args})).json() as Record<string,unknown>[]
  const admin=async(body={})=>await (await call('/test/admin',{reason:'Looks fine to me',...body})).json() as AdminData&{mails:Mail[];status:number}
  const join=async(username:string)=>(await call('/api/signup',{username,password:'a long test phrase '+username})).headers.get('set-cookie')!.split(';')[0]
  const env={STUDIO:{getByName:()=>({fetch:async(r:Request)=>{
    if(down)throw new TypeError('Durable Object storage "x" 1234 reset')
    const answer=await call(new URL(r.url).pathname,await r.json() as object)
    return new Response(await answer.text(),{status:answer.status})
  }})},ART_BUCKET:{get:async(key:string)=>files.has(key)?{json:async()=>JSON.parse(files.get(key)!)}:null,
    put:async(key:string,value:string)=>{files.set(key,value);return {}}}} as unknown as Parameters<typeof runAlerts>[0]
  // The store reads the real clock for each run, so tests age the rows instead.
  const run=(outside:Outside={},now=Date.now())=>runAlerts(env,'test',outside,async m=>{mails.push(m)},now)
  const age=(hours:number)=>sql('UPDATE alert_state SET sent=CASE WHEN sent>0 THEN sent-? ELSE 0 END',hours*hour)
  return {store,call,sql,admin,join,run,age,mails,files,fail:(value:boolean)=>{down=value}}
}

test('nothing is mailed without an address, and the owner address is the default',async()=>{
  const f=await fixture()
  await f.join('boss')
  expect(await f.run({services:'site down'})).toBe(0)
  await f.sql("INSERT INTO identities VALUES('boss','boss@example.invalid',NULL,1)")
  await f.sql("INSERT INTO owner_account VALUES(1,'boss','sealed',0)")
  expect(await f.run({services:'site down'})).toBe(1)
  expect(f.mails).toEqual([{kind:'alert',to:'boss@example.invalid',lines:['A scheduled check failed: site down']}])
  // Off stays off, also for the owner's own address.
  expect((await f.admin({action:'alertAddress',email:'not an address'})).status).toBe(400)
  expect((await f.admin({action:'alertAddress',email:''})).alerts!.email).toBeNull()
  await f.age(48)
  expect(await f.run({services:'site down'})).toBe(0)
  const saved=await f.admin({action:'alertAddress',email:'Ops@Example.invalid'})
  expect(saved.alerts!.email).toBe('ops@example.invalid')
  expect(saved.mails).toEqual([{kind:'alert',to:'ops@example.invalid',lines:[expect.stringContaining('test')]}])
  // The audit log keeps the change, not the address.
  expect(JSON.stringify(saved.audit)).not.toContain('example.invalid')
})

test('each problem is mailed once a day, and a new one does not repeat the old',async()=>{
  const f=await fixture()
  await f.admin({action:'alertAddress',email:'ops@example.invalid'})
  const now=Date.now()
  const backup={at:now-40*hour,failed:{at:now,problem:'Bucket is gone'},drill:{ok:false,problem:'Two rows are missing'}} as Outside['backup']
  expect(await f.run({backup})).toBe(2)
  expect(f.mails[0]).toMatchObject({lines:['The last copy of the data is 40 hours old. Reason: Bucket is gone','The last restore rehearsal failed: Two rows are missing']})
  expect(await f.run({backup})).toBe(0)
  for(let i=0;i<5;i++)await f.call('/internal/incident',{place:'/api/games',error:'Error: broken'})
  expect(await f.run({backup})).toBe(1)
  expect(f.mails[1]).toMatchObject({lines:['5 requests failed on the server in the last two hours. Most often: /api/games (Error: broken).']})
  await f.age(24)
  expect(await f.run({backup})).toBe(3)
  expect(await f.run({backup:null})).toBe(0)
  expect((await f.admin()).alerts!.incidents).toEqual([{place:'/api/games',error:'Error: broken',hits:5,last:expect.any(Number)}])
})

test('a slow database is its own problem and no failed request',async()=>{
  const f=await fixture()
  await f.admin({action:'alertAddress',email:'ops@example.invalid'})
  for(let i=0;i<4;i++)await f.call('/internal/incident',slowStore)
  expect(await f.run()).toBe(0)
  await f.call('/internal/incident',slowStore)
  expect(await f.run()).toBe(1)
  expect(f.mails[0]).toMatchObject({lines:[expect.stringContaining('answered slowly in 5 different minutes')]})
})

test('AI failures, open charges, budgets, refunds and reports are noticed',async()=>{
  const f=await fixture(),now=Date.now()
  await f.admin({action:'alertAddress',email:'ops@example.invalid'})
  await f.join('maker')
  const use=(id:string,held:number,cost:number,success:number|null,started=now)=>f.sql(`INSERT INTO ai_usage(id,username,started,model,rates,prompt_version,held,cost,finished,success)
    VALUES(?,'maker',?,'m','{}','creative',?,?,${success===null?'NULL':started},${success===null?'NULL':success})`,id,started,held,cost)
  for(let i=0;i<4;i++)await use('bad'+i,0,1,0)
  await use('good',0,1,1)
  await f.run()
  expect(f.mails[0]).toMatchObject({lines:['4 of 5 AI requests failed in the last three hours. Creators get their coins back.']})
  await f.admin({action:'budget',dailyMicros:1000000,monthlyMicros:10000000,defaultAllowance:5})
  await use('spent',0,850000,1)
  await f.sql("INSERT INTO connect_refund_requests VALUES('r','p','boss',?,100,100,'pending')",now-2*hour)
  await f.run()
  expect(f.mails[1]).toMatchObject({lines:['Today AI has used $0.85 of the $1.00 budget.','1 refund has been pending for more than an hour.']})
  await use('more',0,200000,1)
  await f.run()
  expect(f.mails[2]).toMatchObject({lines:['Today AI has used $1.05 of the $1.00 budget. New builds stop until the budget is raised or the period ends.']})
})

test('waiting games reach the owner, and the decision reaches the creator with an escaped reason',async()=>{
  const f=await fixture()
  await f.admin({action:'alertAddress',email:'ops@example.invalid'})
  const cookie=await f.join('maker')
  await f.sql("INSERT INTO identities VALUES('maker','maker@example.invalid',NULL,1)")
  const make=async(title:string)=>{
    const {game}=await (await f.call('/api/games',{draft:{title,description:'',prompt:'',config:baseConfig}},cookie)).json() as {game:{id:string}}
    await f.call('/api/games/'+game.id+'/publish',{version:1,visibility:'public'},cookie)
    return game.id
  }
  const first=await make('Fox & friends'),second=await make('Another')
  await f.run()
  expect(f.mails[0]).toMatchObject({lines:['2 games wait for your approval. The oldest came 0 hours ago.']})
  const [declined]=(await f.admin({action:'releaseDecision',id:first,version:1,approve:false,reason:"Change the hero's name"})).mails
  expect(declined).toEqual({kind:'declined',to:'maker@example.invalid',title:'Fox & friends',project:first,version:1,reason:"Change the hero's name",listing:true})
  const [approved]=(await f.admin({action:'releaseDecision',id:second,version:1,approve:true})).mails
  expect(approved).toMatchObject({kind:'approved',title:'Another',path:expect.stringMatching(/^\/play\/another/)})
  const mail=renderEmail(declined)
  expect(mail.html).toContain('Fox &#38; friends, version 1')
  expect(mail.html).toContain('/studio/'+first)
  expect(mail.text).toContain("Reason: Change the hero's name")
  expect(renderEmail(approved).html).toContain('/play/another')
  // Nothing a person typed can become a link or markup.
  const nasty=renderEmail({kind:'approved',to:'a@example.invalid',title:'<img src=x onerror=1>',path:'//evil.invalid'} as Mail)
  expect(nasty.html).not.toContain('<img src=x')
  expect(nasty.html).not.toContain('evil.invalid')
})

test('a database that does not answer is reported to the last known address, not every hour',async()=>{
  const f=await fixture(),now=Date.now()
  await f.admin({action:'alertAddress',email:'ops@example.invalid'})
  await f.run()
  expect(JSON.parse(f.files.get('ops/test/alerts.json')!)).toEqual({to:'ops@example.invalid'})
  f.fail(true)
  await expect(f.run({},now)).rejects.toThrow()
  await expect(f.run({},now+hour)).rejects.toThrow()
  expect(f.mails).toHaveLength(1)
  expect(f.mails[0]).toMatchObject({to:'ops@example.invalid',lines:[expect.stringContaining('does not answer')]})
  f.fail(false)
  await f.run()
  expect(JSON.parse(f.files.get('ops/test/alerts.json')!)).toEqual({to:'ops@example.invalid'})
})

test('a failed request is counted without anything about the visitor',()=>{
  expect(placeOf('/api/games/0f5a4d2c-1111-4111-8111-111111111111/publish')).toBe('/api/games/*')
  expect(placeOf('/play/my-secret-game')).toBe('/play')
  expect(placeOf('/')).toBe('/')
  const text=errorOf(new Error('no such user "ana" ana@example.com 0f5a4d2c-1111 at row 12'))
  expect(text).toBe('Error: no such user * * * at row *')
  expect(errorOf('x')).toBe('Unknown error')
})

test('the private setting fills in the first address, and the page wins afterwards',async()=>{
  const f=await fixture()
  const start=(email:string)=>mf.dispatchFetch('https://alerts.invalid/test/first?store='+f.store,{method:'POST',body:email})
  await start('not an address')
  expect((await f.admin()).alerts!.email).toBeNull()
  await start('First@Example.invalid')
  expect((await f.admin()).alerts!.email).toBe('first@example.invalid')
  await f.admin({action:'alertAddress',email:''})
  await start('first@example.invalid')
  expect((await f.admin()).alerts!.email).toBeNull()
})
