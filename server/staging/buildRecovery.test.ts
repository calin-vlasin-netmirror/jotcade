import {createHash} from 'node:crypto'
import {buildSync} from 'esbuild'
import {convertV4MiniflareOptions,Miniflare} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {baseConfig} from '../../src/game/engine'
import {spaceSample} from '../../src/game2d/samples'
import {creativeWorld} from '../../src/creative/project'
import {orbit} from '../../src/creative/free/examples'
import {recoveryKiB,recoveryPayload} from './buildRecovery'
import {buildPrompt,freshPlan} from '../../src/development/plan'

const creative=creativeWorld(orbit)
const report={status:'passed',runs:2,ticks:96,won:true,repaired:false,checks:[]}
const step=buildPrompt({...freshPlan(0,'Bila albastră'),steps:[{prompt:'Move right',test:'state.name == 1'}]},0)
const digest=createHash('sha256').update('fixture:local').digest('hex')

// The real Worker, private StudioStore and in-memory SQLite all run locally.
// Only these test bundles can inspect or age rows. The generator never uses the network.
function runtime(production=false){
  const script=buildSync({
    bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    define:{__JOTCADE_PRODUCTION__:String(production)},
    stdin:{resolveDir:process.cwd(),contents:`
      import site,{StudioStore} from './server/staging/site'
      import {canonicalOrigin} from './server/deploymentTarget'
      export class TestStore extends StudioStore {
        constructor(state,env){super(state,env);this.db=state.storage.sql}
        async fetch(req){
          const path=new URL(req.url).pathname
          if(path==='/test/expire')this.db.exec("UPDATE studio_recovery SET expires=0")
          if(path==='/test/legacy')this.db.exec("UPDATE studio_turns SET prompt=? WHERE rowid=(SELECT max(rowid) FROM studio_turns)",${JSON.stringify(step)})
          if(path==='/test/alarm')await super.alarm()
          if(path==='/test/offline')this.db.exec("ALTER TABLE studio_recovery RENAME TO unavailable")
          if(path.startsWith('/test/')){
            const exists=this.db.exec("SELECT name FROM sqlite_master WHERE name='studio_recovery'").toArray().length
            return Response.json({
              scheduled:await this.state.storage.getAlarm(),
              usage:this.db.exec("SELECT success,cost,held FROM ai_usage ORDER BY rowid").toArray(),
              rows:exists?this.db.exec("SELECT thread FROM studio_recovery ORDER BY rowid").toArray().map(x=>x.thread):null
            })
          }
          return super.fetch(req)
        }
      }
      export default {async fetch(req,env,ctx){
        const url=new URL(req.url),store=env.STUDIO.getByName(url.hostname)
        if(url.pathname.startsWith('/test/'))return store.fetch(req)
        const GENERATOR={async fetch(input){
          if(input.method==='GET')return Response.json({enabled:true,remaining:19})
          const {base,prompt,chat,dimension}=await input.json()
          if(prompt==='logout during build'){
            await store.fetch('https://studio.internal/api/logout',{method:'POST',body:'{}',
              headers:{cookie:req.headers.get('cookie'),'content-type':'application/json'}})
          }
          if(prompt.startsWith('concurrent save ')){
            // Simulate an older tab saving after the new reservation but
            // before this reply settles. The transcript cursor still matches.
            const [,,thread,position]=prompt.split(' ')
            const data={draft:${JSON.stringify(draft)},chatCursor:Number(position),...(base?{version:1}:{chatThread:thread})}
            const result=await store.fetch('https://studio.internal/api/games'+(base?'/'+thread:''),{
              method:'POST',body:JSON.stringify(data),headers:{cookie:req.headers.get('cookie'),'content-type':'application/json'}})
            if(result.status!==409||!(await result.json()).error.includes('current request'))throw Error('Missing in-flight guard')
          }
          const failed=prompt==='failed build'
          const data=failed?{error:'Private provider error'}:
            chat.action!=='build'?{reply:'An idea'}:
            prompt==='invalid build'?{config:{}}:
            dimension==='creative'?{config:${JSON.stringify(creative)},playtest:{...${JSON.stringify(report)},private:'discard'}}:
            base?{config:base.config,art:prompt==='default art'?null:2}:
            {config:${JSON.stringify(spaceSample)}}
          return Response.json({...data,remaining:19,providerNote:'discard'},
            {status:failed?422:200,headers:{'X-Jotcade-Metering':JSON.stringify({inputTokens:1000,outputTokens:100,cachedTokens:200})}})
        }}
        return site.fetch(new Request(canonicalOrigin+url.pathname+url.search,req),{
          STAGING_TEST_MODE:'open',STAGING_LOGIN:JSON.stringify({digest:'${digest}',expiresAt:Date.now()+60000}),
          STUDIO:{getByName:()=>store},GENERATOR
        },ctx)
      }}
    `},
  }).outputFiles[0].text
  return new Miniflare(convertV4MiniflareOptions({
    cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    bindings:{STAGING_TEST_MODE:'open'},
    durableObjects:{STUDIO:{className:'TestStore',useSQLite:true,unsafeUniqueKey:'studio-recovery-'+production}},
  }))
}

let mf:Miniflare
beforeAll(async()=>{mf=runtime();await mf.ready},30000)
afterAll(async()=>{await mf?.dispose()})

const credentials={username:'studio_owner',password:crypto.randomUUID()}
const chat=(thread:string)=>'studio-chat/'+thread
const build=(thread:string,after=0,version?:number,prompt='Build this game')=>({
  chat:{thread,after,action:'build'},prompt,...(version?{version,projectId:thread}:{mode:'world'}),
})
const draft={config:spaceSample,title:'A private game',description:'Studio test',prompt:'A private prompt'}
const id=()=>crypto.randomUUID()
async function fixture(instance=mf){
  const base='https://'+id()+'.invalid/api/'
  const origin=instance===mf?'https://staging.jotcade.com':'https://jotcade.com'
  const send=(path:string,body?:object,cookie='',headers:Record<string,string>={})=>instance.dispatchFetch(new URL(path,base),{
    headers:{origin,cookie,authorization:'Basic '+btoa('fixture:local'),'Content-Type':'application/json','Idempotency-Key':id(),...headers},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{}),
  })
  async function login(username=credentials.username,path='signup'){
    const result=await send(path,{...credentials,username})
    expect(result.status).toBe(200)
    return result.headers.get('set-cookie')!.split(';')[0]
  }
  const owner=await login()
  const get=async(path:string,body?:object,cookie=owner)=>{
    const result=await send(path,body,cookie)
    expect(result.status,path).toBe(200)
    return result.json() as Promise<Record<string,unknown>>
  }
  const inspect=async(action='inspect')=>await get('/test/'+action) as {rows:string[]|null;scheduled:number;usage:object[]}
  return {send,login,owner,get,inspect}
}

test('a lost successful build can be recovered only by the creator, with the validated game and report, at no extra cost',async()=>{
  const {owner,send,get,login,inspect}=await fixture()
  const other=await login('second_author')
  const player=await login('player_account','player/signup')
  const thread=id(), path=chat(thread)
  const start=Date.now()
  const receipt=await get('preview',{...build(thread),dimension:'creative',format:'2d'})
  expect(receipt).toMatchObject({recoverable:true,cursor:2,config:creative,receipt:{costMicros:1065}})
  const response=await send(path,undefined,owner)
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(response.headers.get('x-robots-tag')).toContain('noindex')
  const history=await response.json() as {recovery:{expires:number}}
  const expires=history.recovery.expires
  expect(expires).toBeGreaterThanOrEqual(start+7200000-1000)
  expect(expires).toBeLessThanOrEqual(Date.now()+7200000+1000)
  expect(history).toEqual({messages:receipt.messages,cursor:2,recovery:{position:2,config:creative,playtest:report,expires}})
  expect(await get(chat(id()))).toEqual({messages:[],cursor:0,resumeThread:thread})
  expect(await get(chat(id()),undefined,other)).not.toHaveProperty('resumeThread')
  for(const [cookie,status] of [['',401],[player,401],[other,404]] as const){
    expect((await send(path,undefined,cookie)).status).toBe(status)
    expect((await send(path,{dismiss:2},cookie)).status).toBe(status)
  }
  expect((await send(path,{dismiss:2},owner,{origin:'https://other.invalid'})).status).toBe(403)
  expect((await send(path,{dismiss:2},owner,{'content-type':'text/plain'})).status).toBe(400)
  expect((await send(path,{dismiss:2},owner,{authorization:''})).status).toBe(401)
  for(const body of [{dismiss:2,extra:1},{dismiss:'2'},{dismiss:1},{dismiss:0},{dismiss:'x'.repeat(9000)}])
    expect((await send(path,body,owner)).status).toBe(400)
  expect((await send('preview',{...build(id()),recovery:{config:creative}},owner)).status).toBe(400)
  expect((await send('/internal/settle',{recovery:{config:creative}},owner)).ok).toBe(false)
  expect(await get(path)).toEqual(history)
  expect(await inspect()).toEqual({scheduled:expires,usage:[{success:1,cost:1065,held:0}],rows:[thread]})
},15000)

test('dismiss is position-bound and can never erase a newer build or the transcript',async()=>{
  const {owner,get,send,inspect}=await fixture()
  const thread=id(),path=chat(thread)
  await get('preview',build(thread))
  const latest=await get('preview',build(thread,2))
  expect((await send(path,{dismiss:2},owner)).status).toBe(409)
  expect(await get(path)).toMatchObject({recovery:{position:4}})
  expect(await get(path,{dismiss:4})).toEqual({discarded:true})
  expect(await get(path)).toEqual({messages:latest.messages,cursor:4})
  expect((await inspect()).rows).toEqual([])
  expect(await get(chat(id()))).not.toHaveProperty('resumeThread')
})

test('a stale save cannot move the latest chat or erase another tab’s newer paid preview',async()=>{
  const {owner,get,send,inspect}=await fixture()
  const thread=id()
  await get('preview',build(thread))
  const first={draft,chatThread:thread,chatCursor:2}
  const second=await get('preview',build(thread,2,undefined,'concurrent save '+thread+' 2'))
  expect((await send('games',first,owner)).status).toBe(409)
  expect((await send('games',{draft,chatCursor:4},owner)).status).toBe(400)
  for(const chatCursor of [0,1,3,null,'4',4.5]){
    expect((await send('games',{...first,chatCursor},owner)).status).toBe(400)
  }
  expect(await get('games')).toMatchObject({games:[]})
  expect(await get(chat(thread))).toMatchObject({messages:second.messages,cursor:4,recovery:{position:4}})
  expect((await inspect()).rows).toEqual([thread])

  const {game}=await get('games',{...first,chatCursor:4}) as {game:{id:string}}
  const path='games/'+game.id
  await get('preview',build(game.id,4,1))
  const update=await get('preview',build(game.id,6,1,'concurrent save '+game.id+' 6'))
  const edit={draft:{...draft,title:'New title'},version:1,chatCursor:6}
  expect((await send(path,edit,owner)).status).toBe(409)
  expect((await send(path,{...edit,chatCursor:'8'},owner)).status).toBe(400)
  expect(await get(path)).toMatchObject({game:{title:draft.title,version:1}})
  expect(await get(chat(game.id))).toMatchObject({messages:update.messages,cursor:8,recovery:{position:8,version:1}})
  expect((await inspect()).rows).toEqual([game.id])
  expect(await get(path,{...edit,chatCursor:8})).toMatchObject({game:{title:'New title',version:2}})
  expect((await inspect()).rows).toEqual([])
  expect((await inspect()).usage).toHaveLength(4)
},15000)

test('a Developer step awaiting browser checks cannot become a regular preview, even after reload or a Worker update',async()=>{
  const {get,inspect}=await fixture()
  const ordinary=id(),legacy=id(),developer=id()
  await get('preview',build(ordinary))
  await get('preview',{...build(legacy),dimension:'creative',format:'2d'})
  await inspect('legacy')
  expect(await get(chat(legacy))).not.toHaveProperty('recovery')
  const proposal={...build(developer,0,undefined,step),dimension:'creative',format:'2d'}
  expect(await get('preview',proposal)).not.toHaveProperty('recoverable')
  expect(await get(chat(developer))).not.toHaveProperty('recovery')
  expect(await get(chat(id()))).toEqual({messages:[],cursor:0,resumeThread:ordinary})
  expect((await inspect()).rows).toEqual([ordinary,legacy])
  const {game}=await get('games',{draft:{...draft,config:creative}}) as {game:{id:string}}
  expect(await get('preview',{...build(game.id,0,1,step),dimension:'creative',format:'2d'})).not.toHaveProperty('recoverable')
  expect(await get(chat(game.id))).toEqual({messages:expect.any(Array),cursor:2,projectId:game.id})
  expect((await inspect()).usage).toEqual(Array(4).fill({success:1,cost:1065,held:0}))
})

test('first save, version change, local edit, trash and restore cannot resurrect an older preview',async()=>{
  const {get,inspect}=await fixture()
  const thread=id()
  await get('preview',build(thread))
  const {game}=await get('games',{draft,chatThread:thread}) as {game:{id:string}}
  const path=chat(game.id)
  expect((await inspect()).rows).toEqual([])
  expect(await get(chat(thread))).toEqual({cursor:2,projectId:game.id,messages:expect.any(Array)})
  await get('preview',build(game.id,2,1))
  expect(await get(path)).toMatchObject({recovery:{position:4,version:1,config:spaceSample}})
  expect(await get(chat(id()))).not.toHaveProperty('resumeThread')
  await get('games/'+game.id,{draft,version:1})
  expect((await inspect()).rows).toEqual([])
  expect(await get(path)).not.toHaveProperty('recovery')
  await get('preview',build(game.id,4,2))
  const edit=await get('preview',build(game.id,6,2,'Switch to smooth HD graphics only.'))
  expect(edit.local).toBe(true)
  expect(edit).not.toHaveProperty('recoverable')
  expect((await inspect()).rows).toEqual([])
  await get('preview',build(game.id,8,2))
  const manage=async(action:string,key:string)=>{
    const list=await get('games/manage') as Record<string,{id:string;token:string}[]>
    await get('games/manage',{action,targets:[{id:game.id,token:list[key][0].token}]})
  }
  await manage('trash','games')
  expect((await inspect()).rows).toEqual([])
  await manage('restore','trash')
  expect(await get(path)).not.toHaveProperty('recovery')
})

test('new discussion, failed generation and invalid config cannot return a previous paid build',async()=>{
  const {get,send,owner,inspect}=await fixture()
  const thread=id()
  await get('preview',build(thread))
  const discuss=await get('preview',{chat:{thread,after:2,action:'discuss'},prompt:'How can it improve?'})
  expect(discuss).not.toHaveProperty('recoverable')
  expect((await inspect()).rows).toEqual([])
  await get('preview',build(thread,4))
  for(const [prompt,status] of [['failed build',422],['invalid build',503]] as const)
    expect((await send('preview',build(thread,6,undefined,prompt),owner)).status).toBe(status)
  expect(await get(chat(thread))).not.toHaveProperty('recovery')
  expect((await inspect()).rows).toEqual([])
  expect((await inspect()).usage.slice(-2)).toEqual(Array(2).fill({success:0,cost:1065,held:0}))
})

test('Runner edit keeps selected and default art for the exact revision',async()=>{
  const {get}=await fixture()
  const {game}=await get('games',{draft:{...draft,config:baseConfig}}) as {game:{id:string}}
  await get('preview',build(game.id,0,1))
  expect(await get(chat(game.id))).toMatchObject({recovery:{position:2,version:1,art:2,config:baseConfig}})
  await get('preview',build(game.id,2,1,'default art'))
  expect(await get(chat(game.id))).toMatchObject({recovery:{position:4,version:1,art:null}})
})

test('three most recent pending builds per creator, expiring on read and erased by the alarm',async()=>{
  const {login,get,inspect}=await fixture()
  const other=await login('other_creator')
  const [a,b,c,d,e]=Array.from({length:5},id)
  await get('preview',build(a),other)
  for(const thread of [b,c,d,e])await get('preview',build(thread))
  expect((await inspect()).rows).toEqual([a,c,d,e])
  expect(await get(chat(b))).not.toHaveProperty('recovery')
  expect(await get(chat(id()))).toMatchObject({resumeThread:e})
  expect(await get(chat(id()),undefined,other)).toMatchObject({resumeThread:a})
  await inspect('expire')
  expect(await get(chat(e))).not.toHaveProperty('recovery')
  expect(await get(chat(id()))).not.toHaveProperty('resumeThread')
  expect((await inspect('alarm')).rows).toEqual([])
})

test('logout, logout during generation, and account erasure invalidate sessions and all pending previews',async()=>{
  const {login,get,owner,send,inspect}=await fixture()
  const thread=id()
  await get('preview',build(thread))
  await get('logout',{})
  expect((await inspect()).rows).toEqual([])
  expect((await send(chat(thread),undefined,owner)).status).toBe(401)
  const again=await login(credentials.username,'login')
  expect(await get(chat(thread),undefined,again)).not.toHaveProperty('recovery')
  expect((await send('preview',build(thread,2,undefined,'logout during build'),again)).status).toBe(409)
  expect((await inspect()).usage.at(-1)).toEqual({success:0,cost:1065,held:0})
  const active=await login(credentials.username,'login')
  await get('preview',build(thread,2),active)
  await get('account/delete',{password:credentials.password},active)
  expect((await inspect()).rows).toEqual([])
  expect(await get(chat(thread),undefined,await login())).toEqual({messages:[],cursor:0})
},15000)

test('optional storage failure leaves the successful transcript and accounting intact',async()=>{
  const {get,inspect}=await fixture()
  await inspect('offline')
  const thread=id()
  const response=await get('preview',build(thread))
  expect(response).not.toHaveProperty('recoverable')
  expect(response).toMatchObject({config:spaceSample,receipt:{costMicros:1065}})
  expect(await get(chat(thread))).toEqual({messages:response.messages,cursor:2})
  expect((await inspect()).usage).toEqual([{success:1,cost:1065,held:0}])
})

test('the cap measures UTF-8 after serialization and drops oversized optional metadata first',()=>{
  const huge='界'.repeat(recoveryKiB*1024/3+1)
  expect(recoveryPayload({config:huge})).toBeUndefined()
  const large={...report,checks:Array(32).fill({status:'matched',requirement:'界'.repeat(600),evidence:'界'.repeat(1000)})}
  const config='x'.repeat(32*1024)
  expect(recoveryPayload({config,playtest:large})).toEqual({config})
  expect(recoveryPayload({config:baseConfig,art:5})).toBeUndefined()
})

test('production bundle excludes the buffer, flags and dismiss endpoint',async()=>{
  const production=runtime(true)
  try{
    await production.ready
    const {send,owner,get,inspect}=await fixture(production)
    const thread=id()
    const result=await get('preview',build(thread))
    expect(result).not.toHaveProperty('recoverable')
    expect((await inspect()).rows).toBeNull()
    expect(await get(chat(thread))).toEqual({messages:result.messages,cursor:2})
    expect((await send(chat(thread),{dismiss:2},owner)).status).toBe(405)
  }finally{await production.dispose()}
},30000)
