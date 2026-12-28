import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,afterEach,beforeAll,beforeEach,expect,test,vi} from 'vitest'
vi.mock('./deploymentTarget',async original=>({...await original() as object,hosted:true}))
vi.mock('react',async original=>({...await original() as object,
  useMemo:(f:()=>unknown)=>f(),useEffect:()=>{},useSyncExternalStore:(_:unknown,get:()=>unknown)=>get()}))
import {builtins,demo,type Game} from './catalog'
import {builtin} from './progress'
import {createRun,step,type Input,type Run} from './game/engine'
import {replayWorld} from './game2d/resume'
import type {WorldSpec} from './game2d/rules'
import {useProgress} from './useProgress'

// The real save manager against the real handler and its revision check. Only
// the session and the network between them are replaced.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({
    bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {initGames} from './server/staging/games'
      import {initAdmin} from './server/staging/admin'
      import {initPlayers,progress} from './server/staging/progress'
      import {initLibrary} from './server/staging/library'
      import {initRooms} from './server/staging/rooms'
      import {initReviews} from './server/staging/reviews'
      import {initDiscovery} from './server/staging/discovery'
      import {initInsights} from './server/staging/insights'
      export class ProgressFixture {
        constructor(ctx){
          this.storage=ctx.storage
          const db=ctx.storage.sql
          db.exec('CREATE TABLE IF NOT EXISTS accounts(username TEXT PRIMARY KEY)')
          db.exec('CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY)')
          for(const init of [initGames,initPlayers,initRooms,initLibrary,initReviews,initAdmin,initDiscovery,initInsights])init(db)
          db.exec("INSERT OR IGNORE INTO accounts VALUES('ana')")
        }
        async fetch(req){
          const {slug,body}=await req.json()
          return this.storage.transactionSync(()=>progress(this.storage.sql,'ana',slug,body,Date.now()))
        }
      }
      export default {fetch:(req,env)=>env.DB.getByName(new URL(req.url).pathname).fetch(req)}
    `},
  }).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({
    cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{DB:{className:'ProgressFixture',useSQLite:true,unsafeUniqueKey:'progress'}},
  }))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

let device:Map<string,string>,lost=0,statuses:number[]=[]
beforeEach(()=>{
  const url='https://local.invalid/'+crypto.randomUUID()
  device=new Map();lost=0;statuses=[]
  vi.stubGlobal('localStorage',{getItem:(k:string)=>device.get(k)??null,
    setItem:(k:string,v:string)=>void device.set(k,v),removeItem:(k:string)=>void device.delete(k)})
  vi.stubGlobal('fetch',async(path:string,init:RequestInit={})=>{
    const body=init.body?JSON.parse(String(init.body)):null
    const res=await mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({slug:path.split('/').pop(),body})})
    const text=await res.text()
    if(body)statuses.push(res.status)
    // The server has committed this write. Only its reply is lost.
    if(body&&lost-->0)throw new TypeError('Failed to fetch')
    return new Response(text,{status:res.status,headers:{'content-type':'application/json'}})
  })
})
afterEach(()=>vi.unstubAllGlobals())
type Manager=ReturnType<typeof useProgress>['manager']
const idle=(m:Manager)=>vi.waitFor(()=>expect(m.snapshot().syncing).toBe(false),{timeout:5000})
async function open(game:Game=demo){
  const {manager}=useProgress(game)
  await manager.load()
  await idle(manager)
  return manager
}
function play(run:Run,ticks:number,input:Input={}){for(let i=0;i<ticks;i++)step(run,input)}

test('a Runner run continues after one lost sync reply',async()=>{
  const m=await open(),run=createRun(demo.config),round=crypto.randomUUID()
  // An odd tick pads the packed tape, so the longer tape does not start with it.
  play(run,31);lost=1;m.record(run,round);await idle(m)
  expect(m.snapshot()).toMatchObject({pending:true,conflict:null})
  play(run,30);m.record(run,round);await idle(m)
  expect(statuses).toEqual([200,409,200])
  expect(m.snapshot()).toMatchObject({conflict:null,pending:false,save:{revision:2,checkpoint:{tick:61}}})
})
test('a 2D World run continues after one lost sync reply',async()=>{
  const game=builtins.find(g=>g.slug==='pulse-patrol')!,round=crypto.randomUUID()
  const {compatibility}=builtin(game.slug)!.release
  const m=await open(game)
  const save=async(tick:number)=>{
    const tape='A'.repeat(tick)
    m.recordWorld(replayWorld(game.config as WorldSpec,{schema:2,config:compatibility,tick,tape},compatibility)!,tape,round)
    await idle(m)
  }
  lost=1;await save(20);await save(45)
  expect(statuses).toEqual([200,409,200])
  expect(m.snapshot()).toMatchObject({conflict:null,pending:false,save:{revision:2,checkpoint:{tick:45}}})
})
test('a reload continues a run whose last sync was interrupted',async()=>{
  const m=await open(),run=createRun(demo.config),round=crypto.randomUUID()
  play(run,30);lost=9;m.record(run,round)
  play(run,10);m.record(run,round);await idle(m)
  expect(statuses[0]).toBe(200)
  lost=0
  const next=await open()
  await vi.waitFor(()=>expect(next.snapshot().pending).toBe(false))
  expect(next.snapshot()).toMatchObject({conflict:null,save:{checkpoint:{tick:40}}})
})
test('two devices that changed the same run still ask the player',async()=>{
  const round=crypto.randomUUID(),first=device
  const a=await open(),run=createRun(demo.config)
  play(run,30);a.record(run,round);await idle(a)
  device=new Map()
  const b=await open(),other=createRun(demo.config)
  play(other,30);play(other,20,{right:true});b.record(other,round);await idle(b)
  device=first
  play(run,40);a.record(run,round);await idle(a)
  expect(a.snapshot()).toMatchObject({pending:true,conflict:{checkpoint:{tick:50}},save:{checkpoint:{tick:70}}})
  // Loading the same diverged copy again must ask as well.
  expect((await open()).snapshot()).toMatchObject({pending:true,conflict:{checkpoint:{tick:50}}})
})
