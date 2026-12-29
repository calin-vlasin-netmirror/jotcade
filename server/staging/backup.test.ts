import {buildSync} from 'esbuild'
import {convertV4MiniflareOptions,Miniflare} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {spaceSample} from '../../src/game2d/samples'
import {backupDue,type BackupRecord,type Drill,type Manifest} from './backup'

// The real store, site schedule and buckets, in memory. Nothing external.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import site,{StudioStore,RecoveryDrill} from './server/staging/site'
    import {backupRequest,backupURL,copyDatabase,copyImages,dailyBackup,pruneBackups} from './server/staging/backup'
    import {restoreCopyOffline} from './server/recovery'
    let limit
    export class Store extends StudioStore{
      constructor(state,env){super(state,env);this.raw=state;this.all=env}
      async fetch(req){
        const path=new URL(req.url).pathname
        if(limit&&req.url.startsWith(backupURL))return backupRequest(this.raw.storage.sql,String(this.raw.id),req.url,limit)
        if(path==='/test/sql'){const {sql,values=[]}=await req.json();return Response.json(this.raw.storage.sql.exec(sql,...values).toArray())}
        if(path==='/test/blob'){this.raw.storage.sql.exec('INSERT INTO art_chunks VALUES(?,0,?)',(await req.json()).asset,new Uint8Array([0,1,254,255]).buffer);return Response.json({})}
        if(path==='/test/restore'){
          const {stamp,from}=await req.json()
          // The rehearsal store has another name, so it borrows the state of the original one.
          const state={id:Object.assign(Object.create({toString:()=>String(this.raw.id)}),{name:from}),storage:this.raw.storage}
          try{return Response.json(await restoreCopyOffline(state,this.all.ART_BUCKET,this.all.BACKUP_BUCKET,from,stamp,'REPLACE '+from+' WITH '+stamp))}
          catch(e){return Response.json({error:e.message},{status:500})}
        }
        return super.fetch(req)
      }
    }
    export {RecoveryDrill}
    const name='jotcade-staging-v1'
    export default {async fetch(req,env){
      const url=new URL(req.url),body=()=>req.json()
      const read=u=>env.STUDIO.getByName(name).fetch(new Request(u))
      try{switch(url.pathname){
        case '/run/limit':limit=(await body()).limit;return Response.json({})
        case '/run/copy':{
          const {now,during}=await body()
          let step=0
          // Someone keeps working while a long copy is read.
          return Response.json(await copyDatabase(async u=>{
            if(during&&++step===4)for(const sql of during)await env.STUDIO.getByName(name).fetch(new Request('https://studio.internal/test/sql',{method:'POST',body:JSON.stringify({sql})}))
            return read(u)
          },env.BACKUP_BUCKET,name,now))
        }
        case '/run/images':return Response.json(await copyImages(env.ART_BUCKET,env.BACKUP_BUCKET,(await body()).now))
        case '/run/prune':return Response.json(await pruneBackups(env.BACKUP_BUCKET,name,(await body()).now))
        case '/run/daily':return Response.json(await dailyBackup(env,name,(await body()).now))
        case '/run/drill':return env.DRILL.getByName(name+'-drill').fetch(new Request('https://drill.internal/',{method:'POST',body:JSON.stringify({store:name,now:1,...await body()})}))
        case '/run/put':{const {bucket,key,text}=await body();await env[bucket].put(key,text);return Response.json({})}
        case '/run/delete':{const {bucket,key}=await body();await env[bucket].delete(key);return Response.json({})}
        case '/run/keys':{const {bucket,prefix}=await body();return Response.json((await env[bucket].list({prefix})).objects.map(o=>o.key))}
        case '/run/get':{const {bucket,key}=await body();return new Response((await env[bucket].get(key)).body)}
      }}catch(e){return Response.json({error:e.message},{status:500})}
      if(url.pathname.startsWith('/store/')){
        const [,,store,...rest]=url.pathname.split('/')
        return env.STUDIO.getByName(store).fetch(new Request('https://studio.internal/'+rest.join('/')+url.search,req))
      }
      return site.fetch(new Request('https://staging.jotcade.com'+url.pathname+url.search,req),{...env,STAGING_ACCESS:'public',ASSETS:{fetch:async()=>new Response('page')},
        GENERATOR:{fetch:async()=>Response.json({enabled:true})}},{waitUntil(){}})
    }}
  `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    r2Buckets:['ART_BUCKET','BACKUP_BUCKET'],
    durableObjects:{STUDIO:{className:'Store',useSQLite:true,unsafeUniqueKey:'backup'},DRILL:{className:'RecoveryDrill',useSQLite:true,unsafeUniqueKey:'drill'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

const name='jotcade-staging-v1',day=86400000,noon=Date.UTC(2026,11,29,12)
const call=(path:string,body?:object,cookie='')=>mf.dispatchFetch('https://backup.invalid'+path,{
  headers:{'Content-Type':'application/json',cookie,'X-Visitor':'192.0.2.1','Idempotency-Key':crypto.randomUUID()},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
const run=async<T,>(path:string,body:object={})=>await (await call('/run/'+path,body)).json() as T
const sql=async(store:string,statement:string,...values:unknown[])=>await (await call('/store/'+store+'/test/sql',{sql:statement,values})).json() as Record<string,unknown>[]
const person={username:'careful_maker',password:'a long test phrase for backups'}
const asset='11111111-1111-4111-8111-111111111111'

test('a copy taken in many steps fills an empty store, where the same person signs in and finds the game',async()=>{
  const signed=await call('/store/'+name+'/api/signup',person)
  expect(signed.status).toBe(200)
  const cookie=signed.headers.get('set-cookie')!.split(';')[0]
  const made=await call('/store/'+name+'/api/games',{draft:{config:spaceSample,title:'Kept game',description:'A game that must survive.',prompt:'Backup check'}},cookie)
  expect(made.status).toBe(200)
  const project=(await made.json() as {game:{id:string}}).game.id
  await sql(name,'INSERT INTO art_assets VALUES(?,?,?,?,?,?,0)',asset,person.username,'hero','Ghiță și 猫 "quoted"\nline','Pixel art',5)
  await call('/store/'+name+'/test/blob',{asset})
  await run('limit',{limit:60})
  const copy=await run<Manifest>('copy',{now:noon})
  expect(copy.parts.length).toBeGreaterThan(3)
  expect(copy.exact).toBe(false)
  const restored=await (await call('/store/second/test/restore',{stamp:copy.stamp,from:name})).json()
  expect(restored).toMatchObject({dropped:0})
  for(const table of ['accounts','players','projects','revisions','art_assets','art_chunks'])
    expect(await sql('second','SELECT rowid,'+(table==='art_chunks'?'asset,part,hex(bytes) b':'*')+' FROM '+table),table)
      .toEqual(await sql(name,'SELECT rowid,'+(table==='art_chunks'?'asset,part,hex(bytes) b':'*')+' FROM '+table))
  expect((await sql('second','SELECT hex(bytes) b FROM art_chunks'))[0].b).toBe('0001FEFF')
  // Sessions stay behind. The password still works.
  expect(await sql('second','SELECT * FROM sessions')).toEqual([])
  const back=await call('/store/second/api/login',person)
  expect(back.status).toBe(200)
  const opened=await (await call('/store/second/api/games/'+project,undefined,back.headers.get('set-cookie')!.split(';')[0])).json()
  expect(opened).toEqual(await (await call('/store/'+name+'/api/games/'+project,undefined,cookie)).json())
  expect(JSON.stringify(opened)).toContain('A game that must survive.')
  // Rules inside the database came back as well.
  const names=(store:string)=>sql(store,"SELECT type,name FROM sqlite_master WHERE name NOT GLOB '_cf_*' ORDER BY type,name")
  expect(await names('second')).toEqual(await names(name))
  await run('limit',{})
})

test('the rehearsal passes on a good copy, refuses a damaged one and leaves nothing behind',async()=>{
  const copy=await run<Manifest>('copy',{now:noon+1000})
  expect(copy).toMatchObject({exact:true})
  const good=await run<Drill>('drill',{stamp:copy.stamp})
  expect(good).toMatchObject({ok:true,dropped:0,missing:0})
  expect(good.rows).toBe(copy.tables.reduce((n,t)=>n+t.rows,0))
  // The erased store accepts the next rehearsal.
  expect(await run<Drill>('drill',{stamp:copy.stamp})).toMatchObject({ok:true})
  await run('put',{bucket:'BACKUP_BUCKET',key:copy.parts[0].key,text:'broken'})
  expect(await run<Drill>('drill',{stamp:copy.stamp})).toMatchObject({ok:false,problem:'Damaged backup part'})
  expect(await run<Drill>('drill',{stamp:'20200101T000000Z'})).toMatchObject({ok:false,problem:'Backup is missing or incomplete'})
})

test('a row that arrived without its owner during a long copy is left out and counted',async()=>{
  await run('limit',{limit:60})
  const during=["INSERT INTO accounts VALUES('late_one','s','v')","INSERT INTO art_assets VALUES('33333333-3333-4333-8333-333333333333','late_one','hero','Late','Pixel art',7,0)"]
  const copy=await run<Manifest>('copy',{now:noon+2000,during})
  expect(copy.tables.find(t=>t.name==='accounts')!.rows).toBe(1)
  expect(copy.tables.find(t=>t.name==='art_assets')!.rows).toBe(2)
  expect(await run<Drill>('drill',{stamp:copy.stamp})).toMatchObject({dropped:1})
  await run('limit',{})
  // The next quiet copy has both rows.
  expect(await run<Drill>('drill',{stamp:(await run<Manifest>('copy',{now:noon+3000})).stamp})).toMatchObject({ok:true,dropped:0})
  await sql(name,"DELETE FROM accounts WHERE username='late_one'")
})

test('the rehearsal notices an image that is in the database and not in the copy',async()=>{
  await sql(name,'INSERT INTO art_assets VALUES(?,?,?,?,?,?,1)','22222222-2222-4222-8222-222222222222',person.username,'hero','Lost picture','Pixel art',6)
  const copy=await run<Manifest>('copy',{now:noon+4000})
  expect(await run<Drill>('drill',{stamp:copy.stamp})).toMatchObject({ok:false,images:1,missing:1,problem:'Rows or images are missing'})
  await sql(name,'DELETE FROM art_assets WHERE remote=1')
})

test('only new images are copied, and a deleted one stays 30 more days',async()=>{
  await run('put',{bucket:'ART_BUCKET',key:'art/a.webp',text:'one'})
  await run('put',{bucket:'ART_BUCKET',key:'art/b.webp',text:'two'})
  await run('put',{bucket:'ART_BUCKET',key:'ops/private.json',text:'no'})
  expect(await run('images',{now:noon})).toEqual({images:2,copied:2,waiting:0})
  expect(await run('images',{now:noon+day})).toEqual({images:2,copied:0,waiting:0})
  await run('delete',{bucket:'ART_BUCKET',key:'art/a.webp'})
  await run('images',{now:noon+2*day})
  await run('images',{now:noon+31*day})
  expect(await run('keys',{bucket:'BACKUP_BUCKET',prefix:'art/'})).toEqual(['art/a.webp','art/b.webp'])
  await run('images',{now:noon+33*day})
  expect(await run('keys',{bucket:'BACKUP_BUCKET',prefix:'art/'})).toEqual(['art/b.webp'])
  expect(await run('keys',{bucket:'BACKUP_BUCKET',prefix:'ops/'})).toEqual([])
})

test('the schedule makes one copy a day, rehearses it weekly and keeps the last three whatever their age',async()=>{
  const start=Date.UTC(2027,1,1,0,17)
  const first=await run<BackupRecord>('daily',{now:start})
  expect(first).toMatchObject({exact:true,waiting:0,drill:{ok:true,at:start}})
  expect(await run('daily',{now:start+6*3600000})).toBeNull()
  const second=await run<BackupRecord>('daily',{now:start+day})
  expect(second.drill).toMatchObject({at:start})
  for(let i=2;i<9;i++)await run('daily',{now:start+i*day})
  const saved=JSON.parse(await (await call('/run/get',{bucket:'ART_BUCKET',key:'ops/'+name+'/backup.json'})).text()) as BackupRecord
  expect(saved.drill!.at).toBe(start+7*day)
  await run('prune',{now:start+400*day})
  const stamps=new Set((await run<string[]>('keys',{bucket:'BACKUP_BUCKET',prefix:'db/'})).map(k=>k.split('/')[2]))
  expect([...stamps]).toEqual(['20270207T001700Z','20270208T001700Z','20270209T001700Z'])
})

test('a missed night is made up later the same day',()=>{
  const at=Date.UTC(2026,11,29,0,17),last={at} as BackupRecord
  expect(backupDue(null,at)).toBe(true)
  expect(backupDue(last,at+18*3600000)).toBe(false)
  expect(backupDue(last,at+24*3600000)).toBe(true)
  expect(backupDue(last,at+30*3600000)).toBe(false)
  expect(backupDue(last,at+36*3600000)).toBe(true)
})

test('visitors cannot ask for a copy',async()=>{
  for(const path of ['/internal/backup','/internal/backup?table=accounts&after=0'])for(const body of [undefined,{}]){
    const answer=await call(path,body)
    expect(answer.status,path).not.toBe(200)
    expect(await answer.text()).not.toContain('verifier')
  }
})
