import {baseConfig} from '../../src/game/engine'
import {arenaWorld,undoneReasons} from '../../src/arena/project'
import {defaultArena} from '../../src/arena/spec'
import {mazeAdventure} from '../../src/game3d/adventure'
import {nativeDimension,nativeGate} from '../../src/director/engines'
import {buildSync} from 'esbuild'
import {readFileSync} from 'node:fs'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {beforeAll,afterAll,expect,test} from 'vitest'
import type {BuildRecord,BuildHistory} from '../../src/director/jobs'
import type {GameDesign} from '../../src/director/types'
import {creativeWorld} from '../../src/creative/project'
import {applyProgram} from '../creativeProgram'
import {changeModels,modelSwaps} from '../../src/creative/free/castModels'
import type {Candidate,CloudTask} from './cloudTasks'
import {expensiveRecovery,scheduleRecovery} from './stepRecovery'

// Each fixture runs in a new SQLite Durable Object. Only the service binding
// is simulated. Use real ownership, versioning, quota and checkpoint code.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,platform:'browser',format:'esm',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {StudioStore} from './server/staging/accounts'
      import {buildAction,advanceBuild,advanceQueue,nextBuild} from './server/staging/cloudBuilds'
      import {games} from './server/staging/games'
      import {reserve,settle} from './server/staging/usage'
      import {checkQuickChat,readBuildChat} from './server/staging/buildThreads'
      import {prepareChat} from './server/staging/chat'
      export class Store extends StudioStore{
        constructor(ctx,env){
          super(ctx,env)
          this.storage=ctx.storage
          this.storage.sql.exec("INSERT OR IGNORE INTO accounts(username,salt,verifier) VALUES('fox','',''),('owl','','')")
        }
        async fetch(req){
          const {owner,action,body,output,interrupt}=await req.json()
          const storage=this.storage,db=storage.sql
          const run=(data)=>storage.transactionSync(()=>buildAction(db,owner,data,Date.now()))
          if(action==='quickContext'){
            const busy=checkQuickChat(db,owner,body.thread)
            if(busy)return busy
            const context=prepareChat(db,owner,{thread:body.thread,after:body.after,action:'discuss'},body.projectId,true,true)
            return context instanceof Response?context:Response.json(context)
          }
          if(action==='quickTurn'){
            db.exec("INSERT OR IGNORE INTO studio_chats(id,owner,request) VALUES(?,?,'')",body.thread,owner)
            db.exec("INSERT INTO studio_turns(thread,position,action,version,prompt,reply) VALUES(?,?,'build',?,?,'Proposed game')",
              body.thread,body.position,body.version??null,body.prompt)
            return readBuildChat(db,owner,body.thread,true)
          }
          if(action==='other')return Response.json(reserve(db,owner,crypto.randomUUID(),5,Date.now(),body.operation,true))
          if(action==='settleOther'){
            for(const {id} of db.exec('SELECT id FROM ai_usage WHERE finished IS NULL AND username=?',owner).toArray())
              settle(db,id,true,{inputTokens:1,cachedTokens:0,outputTokens:1},Date.now())
            db.exec("UPDATE cloud_builds SET due=0 WHERE owner=? AND status='running'",owner)
            return Response.json({})
          }
          if(action==='pictures'){
            for(const id of body.ids)db.exec("INSERT INTO art_assets VALUES(?,?,'splash','','',0,1)",id,owner)
            return Response.json({})
          }
          if(action==='saveNew')return storage.transactionSync(()=>games(db,'POST','/api/games',body,owner))
          if(action==='chat')return readBuildChat(db,owner,body.thread,true)
          if(action==='discuss'){
            db.exec("INSERT INTO studio_chats(id,owner,request) VALUES(?,?,'')",body.thread,owner)
            db.exec("INSERT INTO studio_turns(thread,position,action,prompt,reply) VALUES(?,0,'discuss','Idea','Try skating')",body.thread)
            return readBuildChat(db,owner,body.thread,true)
          }
          if(action==='stats')return Response.json({
            ledger:db.exec('SELECT username,finished,success,cost,held,prompt_version FROM ai_usage ORDER BY rowid').toArray(),
            projects:db.exec('SELECT id,version,visibility FROM projects').toArray(),
            revisions:db.exec('SELECT version,contents FROM revisions ORDER BY version').toArray(),
            memory:db.exec('SELECT version,data FROM design_memory').toArray(),
            due:nextBuild(db),
          })
          if(action==='queue'){
            const prompts=[]
            await advanceQueue(storage,{STAGING_TEST_MODE:'open',GENERATOR:{fetch:async request=>{
              prompts.push((await request.json()).prompt)
              return Response.json(output,{headers:{'X-Jotcade-Metering':JSON.stringify({inputTokens:1000,cachedTokens:0,outputTokens:100})}})
            }}},async()=>{})
            return Response.json(prompts)
          }
          if(action==='game')return storage.transactionSync(()=>games(db,body.method||'GET','/api/games/'+body.id+(body.path||''),body.data,owner))
          if(action!=='advance')return run({action,...body})
          let calls=0,schedules=0,task,key
          if(body.allowance!==undefined)db.exec('UPDATE ai_policy SET daily=1000000, allowance=? WHERE id=1',body.allowance)
          const env={STAGING_TEST_MODE:body.allowance===undefined?'open':'limited',GENERATOR:{fetch:async request=>{
            if(++calls>1)throw Error('Unexpected repeat')
            task=await request.json()
            key=request.headers.get('Idempotency-Key')
            if(interrupt==='cancel'||interrupt==='pause')run({action:interrupt,id:body.id})
            if(interrupt==='restart'){
              run({action:'cancel',id:body.id})
              const next=run({action:'start',mode:'autonomous',format:'auto',prompt:'Corrected courier'})
              if(!next.ok)throw Error('Could not start the corrected build')
              // The cancelled call is still open, so this pass must not reach the provider.
              await advanceBuild(storage,env,async()=>{schedules++})
            }
            if(interrupt==='change'){
              const row=db.exec('SELECT project,version,contents FROM revisions ORDER BY version DESC LIMIT 1').one()
              const draft={...JSON.parse(row.contents),title:'Edited during review'}
              const changed=storage.transactionSync(()=>games(db,'POST','/api/games/'+row.project,{version:row.version,draft},owner))
              if(!changed.ok)throw Error('Could not simulate another editor')
            }
            if(interrupt==='expire'){
              db.exec('UPDATE cloud_builds SET due=0 WHERE id=?',body.id)
              await advanceBuild(storage,env,async()=>{schedules++})
            }
            if(interrupt==='disconnect')throw Error('Unknown metering')
            return Response.json(output,{status:output?.error?422:200,headers:{'X-Jotcade-Metering':
              interrupt==='expensive'?JSON.stringify({inputTokens:3000,cachedTokens:0,outputTokens:1000}):
              interrupt==='free'?JSON.stringify({inputTokens:0,cachedTokens:0,outputTokens:0}):interrupt==='unmetered'?'unknown':JSON.stringify({inputTokens:1000,cachedTokens:0,outputTokens:100})}})
          }}}
          await advanceBuild(storage,env,async()=>{schedules++},body.wait?{id:body.id,owner}:undefined)
          return Response.json({task,key,calls,schedules})
        }
      }
      export default {fetch:(req,env)=>env.DB.getByName(new URL(req.url).pathname).fetch(req)}
    `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({
    cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{DB:{className:'Store',useSQLite:true,unsafeUniqueKey:'cloud-build-tests'}},
  }))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

const design:GameDesign={
  title:'Curier',format:'2d',concept:'Livrare',goal:'Livrează coletul',controls:'Space',art:'Luna',audio:'Liniște',
  constraints:['100 de puncte'],roles:[{role:'gameplay',brief:'Livrare'},{role:'qa',brief:'Verifică scorul'}],
  steps:[{title:'Delivery',prompt:'Livrează',acceptance:'Space acordă 100 de puncte.',roles:['gameplay','qa'],check:'win'}],
}
const candidate=(color:string):Candidate=>({
  config:creativeWorld(applyProgram({
    result:'project',format:'2d',title:'Curier',objective:'Press Space to deliver',memory:'',
    init:['s.reward=100;'],draw:["circle(500,200,80,'"+color+"');"],update:[],modules:[],
    composition:{systems:[{id:'finish',label:'Delivery',dependsOn:[],update:['if(i.pressA){score(s.reward);win();}']}],
      tests:[{actions:['a'],field:'won',op:'eq',value:1}],remove:[]},
  },'2d')),
  repaired:false,
  responseProbe:{actions:'right 6',tick:4},
  playtest:{status:'passed',runs:2,ticks:90,checks:['Prompt coverage','Repeatable victory','Visual response'].map(requirement=>
    ({origin:'proof',status:'matched',requirement,evidence:'Measured in a fresh simulation.'})),repaired:false,won:true},
  memory:{title:'Curier',format:'2d',objective:'Livrare',mechanics:['Delivery'],decisions:['Color '+color],verified:['Win']},
})
const original=candidate('#ffcc00'),repaired=candidate('#11ccff')
const receipt={response:{tick:4,pixels:32},renderer:'canvas2d',input:'Right + Space',ticks:[1,12,32],width:960,height:540}
const passed={visual:{status:'passed',summary:'Clear objective',frames:3,issues:[],browser:receipt}}
const rejected={visual:{status:'repair',summary:'Obstacle hidden',frames:2,issues:['Adjust contrast']}}
const start={mode:'autonomous',format:'auto',prompt:'Un curier livrează la apăsarea Space.'}
type Stats={
  ledger:{username:string;finished:number|null;success:number|null;cost:number;held:number;prompt_version:string}[]
  projects:{id:string;version:number;visibility:string|null}[]
  revisions:{version:number;contents:string}[]
  memory:{version:number;data:string}[]
  due:number|null
}
function fixture(allowance?:number){
  const url='https://fixture.invalid/'+crypto.randomUUID()
  const call=async<T>(action:string,body:object={},status=200,owner='fox',output?:object,interrupt?:string)=>{
    const response=await mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({action,body,owner,output,interrupt})})
    const data=await response.text()
    expect(response.status,action+' '+data.slice(0,220)).toBe(status)
    return JSON.parse(data) as T
  }
  const job=async(action:string,body:object)=>(await call<{build:BuildRecord}>(action,body)).build
  const advance=(output:object={},id?:string,interrupt?:string)=>
    call<{task?:CloudTask;key?:string;calls:number;schedules:number}>('advance',{id,allowance},200,'fox',output,interrupt)
  const stats=()=>call<Stats>('stats')
  return {call,job,advance,stats}
}

const preview:Candidate={...original,provisional:true,playtest:{...original.playtest,status:'partial',
  won:false,runs:5,checks:original.playtest.checks.filter(c=>c.requirement==='Visual response')}}
test.each(['unverified','evaluator','service','unexpected'])('a %s result cannot spend on an automatic rebuild or discard a checkpoint',async diagnosis=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:preview})
  const before=await stats()
  await advance({error:'The check failed.',diagnosis,rebuild:true,diagnostic:'private observation'})
  const paused=await job('status',{id})
  expect(paused).toMatchObject({index:0,phase:'verify',status:'stopped',playableVersion:1,
    diagnosis:diagnosis==='unexpected'?'service':diagnosis})
  expect(JSON.stringify(paused)).not.toContain('private observation')
  expect(paused.recovery).toBeUndefined()
  expect((await advance()).calls).toBe(0)
  expect((await stats()).ledger).toHaveLength(before.ledger.length+1)
  expect((await stats()).revisions).toEqual(before.revisions)
  expect((await job('retry',{id,seq:paused.seq})).diagnosis).toBeUndefined()
  expect((await advance({candidate:original})).task).toMatchObject({kind:'verify',base:original.config})
  await advance(passed)
  expect((await job('status',{id})).status).toBe('complete')
})
test('a trusted gameplay contradiction still permits scoped recovery under the original budget',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:preview})
  await advance({error:'The check failed.',diagnosis:'gameplay',rebuild:true})
  expect(await job('status',{id})).toMatchObject({phase:'build',status:'running',playableVersion:1,recovery:{attempt:1}})
  await advance({error:'The check failed.',diagnosis:'gameplay',rebuild:true})
  expect(await job('status',{id})).toMatchObject({status:'stopped',diagnosis:'gameplay',playableVersion:1})
})
test('a complex order that the planner gives to the MOBA engine is built there step by step',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,prompt:'Joc gen Dota pe trei culoare.',size:'complex',engine:'creative',autoRoute:true})
  const step={title:'Meci',prompt:'3 contra 3',acceptance:'Eroul merge',roles:['gameplay','qa'],check:nativeGate('arena')}
  const {task}=await advance({design:{...design,format:nativeDimension('arena'),engine:'arena',steps:[step,{...step,title:'Eroi'}]}})
  expect(task).toMatchObject({kind:'design',rich:true,autoRoute:true})
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'build',engine:'arena',format:'3d',tier:'complex'})
  expect((await advance({error:'stop',diagnosis:'service'})).task).toMatchObject({kind:'build',engine:'arena',tier:'complex',index:0})
})
test('an objection that no test confirms pays for one rebuild at most and keeps the playable draft',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:preview})
  const objection=(what:string)=>({error:'Step 1. The review did not find: “'+what+'”.',diagnosis:'implementation',rebuild:true,
    diagnostic:'[review-input] An independent review did not find: '+what+'.'})
  await advance(objection('Second ability'))
  const {task}=await advance(objection('Lane markers'))
  // The rebuild knows what to look for. The old one was only told the category.
  expect(task?.recovery).toContain('did not find: Second ability')
  const paused=await job('status',{id})
  expect(paused).toMatchObject({status:'stopped',diagnosis:'unverified',playableVersion:1,recovery:{attempt:1,limit:1},
    error:'Step 1. The review did not find: “Lane markers”.'})
  expect((await advance()).calls).toBe(0)
  expect((await stats()).revisions).toHaveLength(1)
})
test('extra work on one game never passes the price of a game of that size, with or without coins',()=>{
  const job={tier:'complex',automaticCostMicros:1_150_000,recoveryCost:{basis:1_150_000,start:0}} as Parameters<typeof expensiveRecovery>[0]
  expect(expensiveRecovery(job)).toContain('$1.20')
  expect(expensiveRecovery({...job,automaticCostMicros:0})).toBeUndefined()
  expect(expensiveRecovery({...job,automaticCostMicros:300_000,recoveryCost:{basis:600_000,start:0}})).toBeUndefined()
  // A later step does not start a new allowance.
  expect(expensiveRecovery({...job,recoveryCost:{basis:200_000,start:1_150_000}})).toContain('$1.20')
  expect(expensiveRecovery({...job,tier:undefined})).toBeUndefined()
})
test('a stale quick tab cannot reuse an empty cursor during or after a cloud save',async()=>{
  const {call,job,advance,stats}=fixture()
  const thread=crypto.randomUUID()
  const prompt='x'.repeat(2398)+'🐻'+'y'.repeat(3600)
  const {id}=await job('start',{...start,prompt,chatThread:thread,chatCursor:0})
  await call('quickContext',{thread,after:0},409)
  await call('quickContext',{thread:crypto.randomUUID(),after:0})
  await advance({design})
  await advance({candidate:preview})
  const {projectId}=await job('status',{id})
  const current={thread:projectId,projectId,after:2}
  await call('quickContext',current,409)
  await advance({candidate:original})
  await advance(passed)
  await call('quickContext',{thread,after:0},409)
  const result=await call<{history:{text:string}[]}>('quickContext',current)
  expect(result.history[0].text).toBe('x'.repeat(2398)+'…')
  expect(await call('chat',{thread})).toMatchObject({projectId,messages:[{text:prompt},{action:'build'}]})
  expect((await stats()).projects).toHaveLength(1)
})

test('a full account hears about it before anything is paid, and a change of a saved game still works',async()=>{
  const {call,job,stats}=fixture(),draft={title:'Courier',description:'A small game',prompt:'A courier',config:original.config}
  const saved=[]
  for(let k=0;k<50;k++)saved.push(await call<{game:{id:string;version:number}}>('saveNew',{draft}))
  expect(await call('start',start,409)).toMatchObject({error:expect.stringContaining('up to 50 games')})
  expect((await stats()).ledger).toHaveLength(0)
  const {id,version}=saved[0].game
  expect(await job('start',{...start,projectId:id,version})).toMatchObject({status:'running'})
})
test('quick save links the first URL, blocks parallel commits and relinquishes the alias to that same project',async()=>{
  const {call,job,advance,stats}=fixture()
  const thread=crypto.randomUUID()
  const draft={title:'Quick',description:'A courier',config:original.config,prompt:'Test'}
  await call('quickTurn',{thread,position:0,prompt:start.prompt})
  const pending=await job('start',{...start,chatThread:thread,chatCursor:2})
  await call('saveNew',{draft,chatThread:thread,chatCursor:2},409)
  await job('cancel',{id:pending.id})
  const {game}=await call<{game:{id:string}}>('saveNew',{draft,chatThread:thread,chatCursor:2})
  expect(await call('chat',{thread})).toMatchObject({projectId:game.id,cursor:2})
  await call('quickContext',{thread,after:0},409)
  await call('start',{...start,chatThread:thread,chatCursor:0},409)
  const edit=await job('start',{...start,projectId:game.id,version:1,chatThread:game.id,chatCursor:2})
  await call('game',{id:game.id,method:'POST',data:{version:1,draft,localChange:{after:2,prompt:'Change controls'}}},409)
  await advance({design})
  await advance({candidate:repaired})
  await advance(passed)
  expect(await call('chat',{thread})).toMatchObject({projectId:game.id,cursor:4,buildId:edit.id})
  expect((await stats()).projects).toHaveLength(1)
})
test('one chat binds on first playable save, survives review and appends edits on the same project',async()=>{
  const {call,job,advance,stats}=fixture()
  const thread=crypto.randomUUID()
  await call('discuss',{thread})
  await call('start',{...start,chatThread:thread,chatCursor:0},409)
  await call('start',{...start,chatThread:thread,chatCursor:2},404,'owl')
  const {id}=await job('start',{...start,chatThread:thread,chatCursor:2})
  expect(await call('chat',{thread})).toMatchObject({buildId:id,cursor:2})
  await advance({design})
  await advance({candidate:preview})
  const {projectId}=await job('status',{id})
  expect(projectId).toBeTruthy()
  expect(projectId).not.toBe(thread)
  const first=await call('chat',{thread})
  expect(first).toMatchObject({projectId,cursor:4,buildId:id,messages:[
    {text:'Idea'},{text:'Try skating'},{text:start.prompt,action:'build'},{text:'Saved private draft v1.'}]})
  expect(await call('chat',{thread:projectId})).toEqual(first)
  expect(await call('chat',{thread},200,'owl')).toEqual({messages:[],cursor:0})
  await call('chat',{thread:projectId},404,'owl')
  await advance({candidate:original})
  await advance(passed)
  expect(await call('chat',{thread})).toEqual(first)
  await call('start',{...start,chatThread:thread,chatCursor:0},409)
  await call('start',{...start,chatThread:projectId,chatCursor:4},400)
  await call('start',{...start,projectId,version:1,chatThread:crypto.randomUUID(),chatCursor:0},400)
  const edit={...start,projectId,version:1,chatThread:projectId,chatCursor:4,prompt:'Schimbă culoarea.'}
  const next=await job('start',edit)
  expect(next).toMatchObject({projectId,version:1})
  await advance({design})
  expect((await advance({candidate:repaired})).task).toMatchObject({base:original.config})
  await advance(passed)
  const history=await call<{messages:{text:string}[]}>('chat',{thread})
  expect(history).toMatchObject({projectId,buildId:next.id,cursor:6})
  expect(history.messages.at(-2)).toMatchObject({text:edit.prompt,version:1})
  expect((await stats()).projects).toEqual([{id:projectId,version:2,visibility:null}])
  expect(await call('chat',{thread:crypto.randomUUID()})).toEqual({messages:[],cursor:0})
  await call('start',{...edit,version:2},409)
  const localChange={prompt:'Schimbă tastele',after:6}
  const {game}=await call<{game:object}>('game',{id:projectId})
  const save={id:projectId,method:'POST',data:{version:2,draft:game,localChange}}
  await call('game',{...save,data:{...save.data,localChange:{...localChange,after:4}}},409)
  await call('game',save)
  expect(await call('chat',{thread})).toMatchObject({cursor:8,projectId})
  expect((await stats()).projects).toEqual([{id:projectId,version:3,visibility:null}])
})
test('keeps an incomplete review pending after a local input edit',async()=>{
  const {job,advance,call}=fixture()
  const {id}=await job('start',{...start,chatThread:crypto.randomUUID(),chatCursor:0})
  await advance({design})
  await advance({candidate:preview})
  await advance({error:'Review interrupted.'})
  const {projectId}=await job('status',{id})
  const draft={title:'Input edit',description:'A courier',config:repaired.config,prompt:start.prompt}
  await call('game',{id:projectId,method:'POST',data:{version:1,draft,localChange:{after:2,prompt:'Use arrows'}}})
  expect(await call('game',{id:projectId})).toMatchObject({game:{version:2,reviewPending:true}})
})

const played:Candidate={...preview,autoplay:{verdict:'unsure'},playtest:{...preview.playtest,checks:[...preview.playtest.checks,
  {origin:'proof',requirement:'Automatic player',status:'unverified',evidence:'The automatic player did not reach the victory.'}]}}
test('a game that the automatic player tried is finished by the browser alone, with an honest note',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design,pendingMechanics:'Check the reward'})
  await advance({candidate:played})
  const review=await advance(passed,undefined,'free')
  expect(review.task).toMatchObject({kind:'review',browserOnly:true,base:played.config})
  const done=await job('status',{id})
  expect(done).toMatchObject({status:'complete',version:1,verifiedVersion:1,calls:3,repairs:0})
  expect(done).not.toHaveProperty('browserOnly')
  expect(done.milestones).toMatchObject([{version:1,issues:['Automatic player'],
    evidence:expect.arrayContaining([expect.objectContaining({role:'Automatic player',passed:false})])}])
  expect((await stats()).ledger.at(-1)).toMatchObject({cost:0,success:1})
  expect((await advance()).calls).toBe(0)
})
test('a defect that the browser shows still gets its repair and the full check',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:played})
  await advance(rejected,undefined,'free')
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'repair',playableVersion:1})
  expect((await advance({candidate:repaired})).task).toMatchObject({kind:'repair',repair:expect.stringContaining('Obstacle hidden')})
  expect((await advance(passed)).task).toMatchObject({kind:'review',base:repaired.config})
  expect((await job('status',{id})).status).toBe('complete')
})
test('a complex game and a plan with more steps keep their AI check',async()=>{
  const two={...design,steps:[{...design.steps[0],check:'play' as const},design.steps[0]]}
  for(const [body,plan] of [[{...start,size:'complex'},design],[start,two]] as const){
    const {job,advance}=fixture()
    const {id}=await job('start',body)
    await advance({design:plan})
    await advance({candidate:played})
    expect(await job('status',{id})).toMatchObject({status:'running',phase:'verify'})
  }
})
const onBase:GameDesign={...design,assembly:'waveAction',steps:[{...design.steps[0],check:'controls',proofs:[{label:'Move',control:'right',effect:'change'}]},
  {...design.steps[0],title:'Own systems',check:'controls',proofs:[{label:'Own systems',control:'any',effect:'manual'}]}]}
const won:Candidate={...played,autoplay:{verdict:'clean',base:true}}
test('a complex order on a tested base needs one AI answer for each step and no paid check',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,size:'complex'})
  await advance({design:onBase})
  await advance({candidate:won})
  expect((await advance(passed,undefined,'free')).task).toMatchObject({kind:'review',browserOnly:true,index:0})
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'build',index:1,verifiedVersion:1})
  const second=await advance({candidate:{...won,config:repaired.config}})
  expect(second.task).toMatchObject({kind:'build',index:1,base:won.config})
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'review',playableVersion:2,firstPlayable:{version:1}})
  expect((await advance(passed,undefined,'free')).task).toMatchObject({kind:'review',browserOnly:true,index:1})
  expect(await job('status',{id})).toMatchObject({status:'complete',version:2,verifiedVersion:2,calls:5,repairs:0})
})
test.each([['response',true],['visibility',true],['runtime',false]])('a picture that doubts a tested base is a note, a crash is not (%s)',async(reason,kept)=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design:{...onBase,steps:onBase.steps.slice(0,1)}})
  await advance({candidate:won})
  await advance({visual:{...rejected.visual!,reason}},undefined,'free')
  const now=await job('status',{id})
  if(kept){
    expect(now).toMatchObject({status:'complete',version:1,calls:3,repairs:0,costMicros:expect.any(Number)})
    expect(now.milestones).toMatchObject([{version:1,unverified:true,issueCount:1}])
  }else expect(now).toMatchObject({status:'running',phase:'repair'})
})
test('a request about a pose does not send a tested base to the paid repair',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,prompt:'A gardener swings a watering can when I press Space.'})
  await advance({design:{...onBase,steps:onBase.steps.slice(0,1)}})
  const config=structuredClone(won.config) as ReturnType<typeof creativeWorld>,first=config.creative!.scripts[0]
  first.source='// @jotcade-base {"base":"action"}\n'+first.source
  await advance({candidate:{...won,config}})
  await advance(passed,undefined,'free')
  expect(await job('status',{id})).toMatchObject({status:'complete',repairs:0})
})
test.each([true,false])('a base that did not fit is no yardstick for later repairs (declined: %s)',async declined=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design:{...design,assembly:'buildDefend'}})
  await advance({error:declined?'Step 1. The game needs custom mechanics. Rebuild as a programmable game using the full brief.':'Step 1. The new rules did not pass validation.',
    diagnosis:'implementation',diagnostic:'[rules] Replace the program.',rebuild:true})
  // The whole program costs more than five times the refusal.
  await advance({candidate:preview},undefined,'expensive')
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'verify',playableVersion:1})
  await advance({candidate:original})
  expect(await job('status',{id})).toMatchObject(declined?{status:'running',phase:'review'}:{status:'stopped',error:expect.stringContaining('twice the initial build')})
  expect(await job('status',{id})).not.toHaveProperty('declined')
})
test('own systems that the test player could not confirm never pass as finished',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,size:'complex'})
  await advance({design:onBase})
  await advance({candidate:won})
  await advance(passed,undefined,'free')
  await advance({candidate:{...won,config:repaired.config,autoplay:{verdict:'unsure',base:true}}})
  expect(await job('status',{id})).toMatchObject({status:'stopped',verifiedVersion:1})
})
test('a defect of the own systems is repaired apart from the saved game',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,size:'complex'})
  await advance({design:onBase})
  await advance({candidate:won})
  await advance(passed,undefined,'free')
  const first={...repaired.config,description:'First try'}
  await advance({candidate:{...won,config:first}})
  await advance(rejected,undefined,'free')
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'repair',playableVersion:2})
  expect((await advance({candidate:{...won,config:repaired.config}})).task).toMatchObject({kind:'repair',index:1,base:first})
  expect(await job('status',{id})).toMatchObject({phase:'review',version:2})
  await advance(passed,undefined,'free')
  expect(await job('status',{id})).toMatchObject({status:'complete',version:3,verifiedVersion:3})
})
test.each([false,true])('commits a private preview before independent QA and browser review (changed: %s)',async changed=>{
  const {job,advance,stats,call}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  expect((await advance({candidate:preview})).task).toMatchObject({kind:'build',preview:true})
  const early=await job('status',{id})
  expect(early).toMatchObject({status:'running',phase:'verify',index:0,playableVersion:1,
    firstPlayable:{early:true,version:1,costMicros:2400,repairs:0},milestones:[]})
  expect(early).not.toHaveProperty('draft')
  expect(await call('game',{id:early.projectId})).toMatchObject({game:{version:1,reviewPending:true}})
  expect((await advance({candidate:changed?{...repaired,repaired:true,playtest:{...repaired.playtest,repaired:true}}:original})).task)
    .toMatchObject({kind:'verify',base:original.config,index:0,preview:false})
  expect(await job('status',{id})).toMatchObject({phase:'review',playableVersion:1,index:0})
  expect((await stats()).memory).toEqual([])
  expect((await stats()).revisions).toHaveLength(1)
  expect((await stats()).ledger[2].prompt_version).toBe('jotcade_recovery_v1')
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',index:1,verificationCalls:1,
    calls:4,repairs:Number(changed),costMicros:4800,verifiedVersion:changed?2:1})
  expect((await stats()).revisions).toHaveLength(changed?2:1)
})
test.each([1,2])('a manual verification retry checks the remaining creator allowance (%i per day)',async allowance=>{
  const {job,advance,stats}=fixture(allowance)
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:preview})
  await advance({error:'Review interrupted.'})
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({status:'stopped',phase:'verify',verificationCalls:1})
  expect((await stats()).ledger.at(-1)?.prompt_version).toBe('jotcade_recovery_v1')
  await job('retry',{id,seq:stopped.seq})
  const retry=await advance({candidate:original})
  const {ledger}=await stats()
  if(allowance===1){
    expect(retry.calls).toBe(0)
    expect(ledger).toHaveLength(3)
    expect(await job('status',{id})).toMatchObject({status:'stopped',playableVersion:1,verificationCalls:1,
      error:expect.stringContaining('No generation allowance')})
  }else{
    expect(retry.task?.kind).toBe('verify')
    expect(ledger.at(-1)?.prompt_version).toBe('jotcade_creative_v1')
    expect(await job('status',{id})).toMatchObject({phase:'review',verificationCalls:2})
  }
})
test('retrying the contract preserves the first verification under the original build credit',async()=>{
  const {job,advance,stats}=fixture(1)
  const {id}=await job('start',start)
  await advance({design,pendingMechanics:'source'})
  await advance({candidate:preview})
  await advance({error:'Missing contract.'})
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({status:'stopped',phase:'contract'})
  await job('retry',{id,seq:stopped.seq})
  await advance({design:{...design,mechanics:[{quote:'Space',rule:'Delivery',control:'a',effect:'won',field:'won'}]}})
  const first=await advance({candidate:{...original,playtest:{...original.playtest,checks:[
    ...original.playtest.checks,{origin:'proof',status:'matched',requirement:'Mechanic 1 · won',evidence:'Won on Space'}]}}})
  expect(first.task?.kind).toBe('verify')
  expect((await stats()).ledger.at(-1)?.prompt_version).toBe('jotcade_recovery_v1')
  expect(await job('status',{id})).toMatchObject({phase:'review',verificationCalls:1})
})
test('the preview can launch even when QA needs to recover a missing independent contract',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  const rules=[{quote:'la apăsarea Space',rule:'Complete delivery',control:'a',effect:'won',field:'won'}]
  expect((await advance({design,pendingMechanics:'source'})).task?.deferMechanics).toBe(true)
  await advance({candidate:preview})
  const pending=await job('status',{id})
  expect(pending).toMatchObject({phase:'contract',playableVersion:1,index:0})
  expect(pending).not.toHaveProperty('pendingMechanics')
  const recovery=await advance({design:{...design,mechanics:rules}})
  expect(recovery.task).toMatchObject({kind:'contract',prompt:start.prompt})
  expect(recovery.task).not.toHaveProperty('base')
  expect((await job('status',{id})).phase).toBe('verify')
  await advance({candidate:{...original,playtest:{...original.playtest,checks:[
    ...original.playtest.checks,{origin:'proof',status:'matched',requirement:'Mechanic 1 · won',evidence:'Won on Space'}]}}})
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',index:1,version:1,repairs:1,calls:5})
  expect((await stats()).revisions).toHaveLength(1)
})
test('recovering a contract cannot change the original design or skip evidence',async()=>{
  for(const change of [true,false]){
    const {job,advance,stats}=fixture()
    const {id}=await job('start',start)
    await advance({design,pendingMechanics:'invalid'})
    await advance({candidate:preview})
    await advance({design:{...design,...(change?{goal:'Change goal'}:{}),mechanics:[
      {quote:'Space',rule:'Delivery',control:'a',effect:'won',field:'won'}]}})
    if(!change)await advance({candidate:original})
    expect(await job('status',{id})).toMatchObject({status:'stopped',playableVersion:1,index:0})
    expect((await stats()).memory).toEqual([])
  }
})
test.each(['cancel','change','disconnect'])('no duplicate or overwritten preview on %s during verification',async interrupt=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:preview})
  await advance({candidate:repaired},id,interrupt)
  expect(await job('status',{id})).toMatchObject({status:interrupt==='cancel'?'cancelled':'stopped',index:0})
  expect((await advance()).calls).toBe(0)
  expect((await stats()).memory).toEqual([])
  expect((await stats()).revisions).toHaveLength(interrupt==='change'?2:1)
})
test('incomplete or repeated preview checks cannot earn a milestone',async()=>{
  for(const bad of [preview,{...original,playtest:{...original.playtest,won:false}}]){
    const {job,advance,stats}=fixture()
    const {id}=await job('start',start)
    await advance({design})
    await advance({candidate:preview})
    await advance({candidate:bad})
    expect(await job('status',{id})).toMatchObject({status:'stopped',phase:'verify',playableVersion:1,index:0})
    expect((await stats()).memory).toEqual([])
  }
})
test('a preview needs control evidence and cannot bypass an author-approved plan',async()=>{
  for(const manual of [false,true]){
    const {job,advance,stats}=fixture()
    const {id}=await job('start',{...start,mode:manual?'professional':'autonomous'})
    await advance({design})
    if(manual)await job('run',{id,seq:(await job('status',{id})).seq,all:true})
    await advance({candidate:manual?preview:{...preview,responseProbe:undefined}})
    expect(await job('status',{id})).toMatchObject({status:'stopped',index:0})
    expect((await stats()).projects).toEqual([])
  }
})

test('a win and matching model text cannot substitute for the independent losing replay',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',{...start,prompt:'Win by delivering. Lose on timeout.'})
  await advance({design:{...design,mechanics:[
    {quote:'Win by delivering',rule:'Deliver on time',control:'a',effect:'won',field:'won'},
    {quote:'Lose on timeout',rule:'Miss deadline',control:'idle',effect:'lost',field:'lost'},
  ]}})
  const checks=[...original.playtest.checks,
    {origin:'proof',status:'matched',requirement:'Mechanic 1 · won',evidence:'Delivery'},
    {status:'matched',requirement:'Mechanic 2 · lost',evidence:'Claimed by review'}]
  await advance({candidate:{...original,playtest:{...original.playtest,checks}}})
  const stopped=await job('status',{id})
  expect(stopped.error).toContain('missing independent mechanic')
  expect(stopped).toMatchObject({status:'stopped',index:0,milestones:[],unproven:{version:1,base:0,step:0}})
  expect(stopped).not.toHaveProperty('verifiedVersion')
  expect((await stats()).projects).toHaveLength(1)
})

test.each(['Repeatable victory','Visual response','Prompt coverage'])('autonomous completion requires a measured %s receipt',async name=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:{...original,playtest:{...original.playtest,checks:original.playtest.checks.filter(c=>c.requirement!==name)}}})
  const stopped=await job('status',{id})
  expect(stopped.error).toContain('missing evidence')
  expect(stopped).toMatchObject({status:'stopped',index:0,milestones:[],unproven:{version:1,base:0,step:0}})
  expect(stopped).not.toHaveProperty('verifiedVersion')
  expect((await stats()).projects).toHaveLength(1)
})
test.each([undefined,{tick:4,pixels:0},{tick:3,pixels:32}])('never promotes a mismatched pixel result %j',async response=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  const review=await advance({visual:{...passed.visual,browser:{...receipt,response}}})
  expect(review.task?.responseProbe).toEqual(original.responseProbe)
  const state=await job('status',{id})
  expect(state.playableVersion).toBe(1)
  expect(state.milestones).toHaveLength(0)
})

const examples={arena:arenaWorld(),runner:baseConfig,fps:mazeAdventure()}
const evidence:Candidate['playtest']['checks']=[
  {origin:'specialist',requirement:'Specialist · qa',status:'matched',evidence:'Native fixture passed'},
  {origin:'proof',requirement:'Movement',status:'matched',evidence:'Measured control change'},
]
test.each(['arena','runner','fps'] as const)('protects native %s engine, config and checkpoint through review, reopening and recovery',async engine=>{
  const {job,call,advance,stats}=fixture()
  const prompt='Test game. '.repeat(500)
  const format=nativeDimension(engine),check=nativeGate(engine)
  const plan={...design,format,steps:[{...design.steps[0],check}]}
  const config=examples[engine]
  const art=engine==='runner'?2:undefined
  const good:Candidate={...original,config,art,memory:{...original.memory,format},
    playtest:{...original.playtest,won:engine!=='arena',checks:evidence}}
  const {id}=await job('start',{...start,engine,prompt})
  expect((await advance({design:plan})).task).toMatchObject({engine,format})
  await advance({candidate:good})
  expect((await stats()).revisions).toHaveLength(1)
  expect(await job('status',{id})).toMatchObject({playableVersion:1,index:0,phase:'review'})
  const browser={...receipt,renderer:engine==='runner'?'canvas2d':'webgl2'}
  expect((await advance({visual:{...passed.visual,browser}})).task).toMatchObject({engine,kind:'review',base:config})
  const saved=await job('status',{id})
  expect(saved).toMatchObject({engine,verifiedVersion:1,status:'complete'})
  const draft=JSON.parse((await stats()).revisions[0].contents)
  expect(draft.config).toEqual(config)
  expect(draft.art).toEqual(art)
  expect(draft.prompt).toBe(prompt.trim())
  const project={projectId:saved.projectId,version:1}
  await call('start',{...start,...project,engine:'creative'},409)
  const next=await job('start',{...start,...project})
  expect(next.engine).toBe(engine)
  const {task}=await advance({design:plan})
  expect(task?.base).toEqual(config)
  expect(task?.art).toEqual(art)
  await advance({error:'Rejected change',rebuild:true})
  const retry=await advance({candidate:{...good,playtest:{...good.playtest,checks:evidence.slice(1)}}})
  expect(retry.task).toMatchObject({engine,base:config,recovery:expect.stringContaining('Rejected change')})
  expect((await job('status',{id:next.id}))).toMatchObject({status:'stopped',verifiedVersion:1})
  expect((await stats()).revisions).toHaveLength(1)
})

test('a background edit keeps the paintings of the heroes that stay',async()=>{
  const {job,call,advance,stats}=fixture()
  const [flint,sable]=[crypto.randomUUID(),crypto.randomUUID()],cast={flint:{title:'The Kiln Keeper'},sable:{title:'The Glass Rain'}}
  await call('pictures',{ids:[flint,sable]})
  const config=arenaWorld({...defaultArena(),heroes:['flint','sable','lumen'],cast})
  const {game}=await call<{game:{id:string}}>('saveNew',{draft:{title:config.title,description:config.description,prompt:'Painted',config,
    artwork:{'splash-flint':flint,'splash-sable':sable}}})
  const {id}=await job('start',{...start,projectId:game.id,version:1})
  const check=nativeGate('arena'),format=nativeDimension('arena')
  await advance({design:{...design,format,steps:[{...design.steps[0],check}]}})
  const next=arenaWorld({...defaultArena(),heroes:['flint','lumen'],cast:{flint:cast.flint}})
  await advance({candidate:{...original,config:next,memory:{...original.memory,format},playtest:{...original.playtest,won:false,checks:evidence}}})
  const {task}=await advance({visual:{...passed.visual,browser:{...receipt,renderer:'webgl2'}}})
  // Whoever looks at the match gets no paintings. They belong to the screen before it.
  expect(task).toMatchObject({kind:'review',appearance:{artwork:{}}})
  expect(JSON.stringify(task)).not.toContain(flint)
  expect(await job('status',{id})).toMatchObject({status:'complete',version:2})
  const saved=JSON.parse((await stats()).revisions[1].contents)
  expect(saved.artwork).toEqual({'splash-flint':flint})
  expect(saved.config.arena.cast).toEqual({flint:cast.flint})
})

test('a wish that an arena change left out is told with its reason and never counted as a check to do by hand',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,engine:'arena',prompt:'MOBA with rain, painted heroes and talking animals'})
  const check=nativeGate('arena'),format=nativeDimension('arena')
  await advance({design:{...design,format,steps:[{...design.steps[0],check}]}})
  const open=(requirement:string,evidence:string)=>({requirement,status:'unverified' as const,evidence})
  // One answer holds up to twelve wishes. Each of them is named.
  const others=Array.from({length:10},(_,i)=>'wish '+i)
  const checks=[...evidence,open('Late game and balance','Run full bot matches.'),open('painted heroes',undoneReasons.painted),
    ...['talking animals',...others].map(want=>open(want,undoneReasons.unavailable))]
  await advance({candidate:{...original,config:arenaWorld(),memory:{...original.memory,format},playtest:{...original.playtest,won:false,checks}}})
  await advance({visual:{...passed.visual,browser:{...receipt,renderer:'webgl2'}}})
  const {status,milestones}=await job('status',{id})
  expect(status).toBe('complete')
  expect(milestones[0]).toMatchObject({issueCount:1,issues:['Late game and balance'],
    undone:[{want:'painted heroes',why:undoneReasons.painted},...['talking animals',...others].map(want=>({want,why:undoneReasons.unavailable}))]})
})

test('rejects cross-engine output, forged checks and incorrect engine choices',async()=>{
  const {call,job,advance,stats}=fixture()
  await call('start',{...start,engine:'runner',format:'3d'},400)
  await call('start',{...start,engine:'invalid'},400)
  const {id}=await job('start',{...start,engine:'runner',prompt:'Runner on rooftops'})
  await advance({design})
  await advance({candidate:{...original,playtest:{...original.playtest,checks:evidence}}})
  expect(await job('status',{id})).toMatchObject({engine:'runner',status:'stopped'})
  expect((await stats()).revisions).toHaveLength(0)
  const other=await job('start',{...start,engine:'fps',prompt:'FPS maze'})
  await advance({design:{...design,format:'3d',steps:[{...design.steps[0],check:'play'}]}})
  expect(await job('status',{id:other.id})).toMatchObject({engine:'fps',status:'stopped'})
})

test('autonomous planning pauses conflicting requirements before further spending and resumes with a revised contract',async()=>{
  const {job,advance,call,stats}=fixture()
  const {id}=await job('start',start)
  const map={actors:'Courier',layout:'Two docks',progression:'No stages',economy:'Tokens',
    systems:[{name:'Deliver',input:'Space',output:'100 points'}],conflicts:[{problem:'Timed and untimed',resolution:'No timer'}]}
  await advance({design:{...design,architecture:map}})
  const paused=await job('status',{id})
  expect(paused).toMatchObject({status:'ready',calls:1,design:{architecture:map}})
  await call('run',{id,seq:paused.seq,all:true},409)
  expect((await stats()).projects).toHaveLength(0)
  await job('revise',{id,seq:paused.seq,revision:'No timer'})
  const revised={...design,architecture:{...map,conflicts:[]}}
  expect((await advance({design:revised})).task).toMatchObject({kind:'design',revision:'No timer'})
  const approved=await job('status',{id})
  await job('run',{id,seq:approved.seq})
  expect((await advance({candidate:original})).task?.design).toEqual(revised)
})

test('owner-only design builds, saves the first draft, then appends a changed repair only after visual approval',async()=>{
  const {job,call,advance,stats}=fixture()
  const {id}=await job('start',start)
  await call('status',{id},404,'owl')
  await call('cancel',{id},404,'owl')
  await call('start',start,409)
  expect((await advance({design})).task).toMatchObject({kind:'design',prompt:start.prompt})
  const first=await advance({candidate:original})
  expect(first).toMatchObject({calls:1,schedules:1,task:{kind:'build',index:0,design}})
  expect(first.task).not.toHaveProperty('owner')
  expect(first.key).toMatch(/^[a-f0-9-]{36}$/)
  expect(await job('status',{id})).not.toHaveProperty('draft')
  expect((await advance(rejected)).task?.base).toEqual(original.config)
  const repair=await advance({candidate:{...repaired,repaired:true}})
  expect(repair.key).not.toBe(first.key)
  expect(repair.task).toMatchObject({kind:'repair',index:0,base:original.config,repair:'Obstacle hidden\nAdjust contrast'})
  expect(await stats()).toMatchObject({projects:[{version:1}],memory:[],revisions:[{version:1}]})
  expect(JSON.parse((await stats()).revisions[0].contents).config).toEqual(original.config)
  expect((await advance(passed)).task?.base).toEqual(repaired.config)
  const done=await job('status',{id})
  expect(done).toMatchObject({status:'complete',version:2,index:1,costMicros:6000,calls:5,unknown:0,repairs:1,
    milestones:[{version:2,title:'Delivery',repaired:true,won:true,frames:3}],memory:repaired.memory})
  const {ledger,projects,revisions,memory}=await stats()
  expect(ledger).toHaveLength(5)
  expect(ledger.every(e=>e.username==='fox'&&e.held===0&&e.cost===1200&&e.success===1)).toBe(true)
  expect(projects).toHaveLength(1)
  expect(projects[0].visibility).not.toBe('public')
  expect(revisions).toHaveLength(2)
  expect(JSON.parse(revisions[0].contents).config).toEqual(original.config)
  expect(JSON.parse(revisions[1].contents).config).toEqual(repaired.config)
  expect(JSON.parse(memory[0].data)).toEqual(repaired.memory)
  const target={projectId:done.projectId,version:2}
  await call('history',target,404,'owl')
  await call('forget',target,404,'owl')
  await call('start',{...start,...target},404,'owl')
  expect((await call<BuildHistory>('history',target)).memory).toEqual(repaired.memory)
  expect((await advance()).calls).toBe(0)
  const edit=await job('start',{...start,...target})
  expect((await advance({design})).task).toMatchObject({base:repaired.config,memory:repaired.memory})
  await job('cancel',{id:edit.id})
  await call('forget',target)
  expect(await stats()).toMatchObject({memory:[],due:null})
  expect((await stats()).projects[0].version).toBe(2)
})

test('a missing hazard proof saves a controllable first draft, then requires a separate verified repair',async()=>{
  const {job,call,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design:{...design,steps:[{...design.steps[0],proofs:[{control:'any',effect:'survive',label:'Escape'}]}]}})
  const won={step:0,proof:1,actions:'a'}
  const pending={...original,needsChallengeRepair:true,witnesses:[won],playtest:{...original.playtest,status:'partial',
    checks:[...original.playtest.checks,{origin:'proof',status:'unverified',requirement:'Escape',evidence:'Pending'}]}}
  await advance({candidate:pending})
  const initial=await job('status',{id})
  expect(initial).toMatchObject({phase:'repair',status:'running',playableVersion:1,index:0})
  expect(await call('game',{id:initial.projectId})).toMatchObject({game:{version:1,reviewPending:true}})
  const repair=await advance({candidate:pending})
  expect(repair.task).toMatchObject({kind:'repair',runtimeRepair:true,base:original.config})
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({status:'stopped',playableVersion:1,index:0})
  expect(stopped.verifiedVersion).toBeUndefined()
  await job('retry',{id,seq:stopped.seq})
  await advance({candidate:{...repaired,witnesses:[won,{...won,proof:0}]}})
  expect(await stats()).toMatchObject({memory:[],projects:[{version:1}]})
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',verifiedVersion:2,index:1})
})

test('the owner can play a private simulation immediately, with release and verification gated independently of the queue',async()=>{
  const {job,call,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  const early=await job('status',{id})
  expect(early).toMatchObject({phase:'review',status:'running',currentVersion:1,version:1,playableVersion:1,index:0,milestones:[]})
  expect(early.verifiedVersion).toBeUndefined()
  const game={id:early.projectId}
  await call('game',game,404,'owl')
  expect(await call('game',game)).toMatchObject({game:{version:1,reviewPending:true,live:null,config:original.config}})
  const publish={...game,method:'POST',path:'/publish',data:{version:1,visibility:'unlisted'}}
  await call('game',publish,409)
  expect((await stats()).memory).toEqual([])
  await advance(passed)
  const done=await job('status',{id})
  expect(done).toMatchObject({status:'complete',index:1,verifiedVersion:1,version:1})
  expect(done.playableVersion).toBeUndefined()
  expect((await stats()).revisions).toHaveLength(1)
  expect(await call('game',publish)).toMatchObject({game:{verifiedVersion:1,live:{version:1}}})
  const edit=await job('start',{...start,projectId:early.projectId,version:1})
  await advance({design})
  await advance({candidate:repaired})
  await advance({visual:{status:'unverified',frames:0,summary:'No frames'}})
  const stopped=await job('status',{id:edit.id})
  expect(stopped).toMatchObject({status:'stopped',playableVersion:2,verifiedVersion:1})
  await call('forget',{projectId:early.projectId,version:2})
  expect(await call('game',game)).toMatchObject({game:{version:2,reviewPending:true,verifiedVersion:1,live:{version:1}}})
  await call('game',{...publish,data:{version:2,visibility:'public'}},409)
})

test('retries one confirmed pre-model browser interruption without rebuilding or duplicating the private game',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  const failed={visual:{providerAttempted:false,status:'unverified',reason:'capture',frames:0,summary:'The test browser could not complete the game session.'}}
  await advance(failed,id,'free')
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'review',playableVersion:1})
  expect((await advance(failed,id,'free')).task).toMatchObject({kind:'review',sampleAgain:true,base:original.config})
  const paused=await job('status',{id})
  expect(paused).toMatchObject({status:'stopped',index:0,playableVersion:1})
  expect((await advance()).calls).toBe(0)
  await job('retry',{id,seq:paused.seq})
  expect((await advance(passed)).task?.kind).toBe('review')
  expect(await job('status',{id})).toMatchObject({status:'complete',version:1,verifiedVersion:1,costMicros:3600})
  expect((await stats()).revisions).toHaveLength(1)
})

test.each(['charged','unmetered','busy'])('does not blindly retry a %s capture',async cause=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  await advance({visual:{providerAttempted:false,status:'unverified',reason:'capture',frames:0,
    summary:cause==='busy'?'All test browsers are busy.':'Interrupted'}},id,cause==='busy'?'free':cause)
  expect(await job('status',{id})).toMatchObject({status:'stopped',index:0,playableVersion:1})
  expect((await advance()).calls).toBe(0)
})

test('a late repaired game cannot replace a manual edit of the first playable version',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  await advance(rejected)
  await advance({candidate:repaired})
  await advance(passed,id,'change')
  expect(await job('status',{id})).toMatchObject({status:'stopped',version:1,currentVersion:2,index:0})
  const rows=await stats()
  expect(rows.memory).toEqual([])
  expect(rows.revisions).toHaveLength(2)
  expect(JSON.parse(rows.revisions[1].contents)).toMatchObject({title:'Edited during review',config:original.config})
})

test('a gameplay repair does not consume the one isolated drawing correction, and no extra developer credit is charged',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  await advance({visual:{...rejected.visual,reason:'runtime',summary:'Player stopped moving'}})
  const runtime=await advance({candidate:repaired})
  expect(runtime.task?.runtimeRepair).toBe(true)
  await advance(rejected)
  const art=await advance({candidate:candidate('#c2165a')})
  expect(art.task).toMatchObject({kind:'repair',runtimeRepair:false,base:repaired.config})
  expect((await stats()).revisions).toHaveLength(1)
  await advance(passed)
  const done=await job('status',{id})
  expect(done).toMatchObject({status:'complete',version:2,repairs:2,automaticCostMicros:4800})
  expect((await stats()).ledger.filter(l=>l.prompt_version==='jotcade_recovery_v1')).toHaveLength(2)
})

test.each(['absent','wrong action','wrong clock'])('an animation cannot be approved with %s replay evidence',async defect=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,prompt:'Animate the swing on Space.'})
  await advance({design})
  await advance({candidate:original})
  const animation={actions:defect==='wrong action'?'wait 6;b;wait 13':'wait 6;a;wait 13',
    ticks:defect==='wrong clock'?[8,13,19]:[7,11,16],observation:'Arms swing back.'}
  await advance(defect==='absent'?passed:{visual:{...passed.visual,browser:{...receipt,animation}}})
  expect(await job('status',{id})).toMatchObject({status:'stopped',index:0,error:expect.stringContaining('comparison against idle')})
})

test('a missing character action gets a visual repair and must pass a new matched replay',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,prompt:'Animate the swing on Space.'})
  await advance({design})
  await advance({candidate:original})
  await advance({visual:{...rejected.visual,summary:'Arm pose stays fixed.'}})
  const art=await advance({candidate:repaired})
  expect(art.task).toMatchObject({kind:'repair',runtimeRepair:false})
  const animation={actions:'wait 6;a;wait 13',ticks:[7,11,16],observation:'Arms swing back.'}
  await advance({visual:{...passed.visual,browser:{...receipt,animation}}})
  expect(await job('status',{id})).toMatchObject({status:'complete',repairs:1,milestones:[{browser:{animation}}]})
})

test('an uncertain frame triggers one different sample and retains honest history metrics',async()=>{
  const {job,call,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  const unsure={visual:{status:'unverified',frames:2,reason:'uncertain',summary:'Not enough motion.'}}
  await advance(unsure)
  expect((await advance(unsure)).task?.sampleAgain).toBe(true)
  const stopped=await job('status',{id})
  expect(stopped.status).toBe('stopped')
  expect((await advance()).calls).toBe(0)
  expect((await call<BuildHistory>('history')).quality).toMatchObject({completed:0,stopped:1,frames:0})
  await job('retry',{id,seq:stopped.seq})
  await advance(passed)
  expect((await call<BuildHistory>('history')).quality).toMatchObject({
    completed:1,stopped:0,frames:3,simulations:2,wins:1,checkpoints:1,costMicros:6000,
  })
  expect((await call<BuildHistory>('history',{},200,'owl')).quality?.checkpoints).toBe(0)
})

const twoSteps={...design,steps:[...design.steps,{...design.steps[0],title:'Blue delivery'}]}
const finalRules:GameDesign['mechanics']=[{quote:'Space',rule:'Delivery',control:'a',effect:'won',field:'won'}]
const replayed:Candidate={...original,replayedBase:true,playtest:{...original.playtest,checks:[
  ...original.playtest.checks,{origin:'proof',requirement:'Mechanic 1 · won',status:'matched',evidence:'Won with Space only.'},
]}}
async function replayFinal(){
  const f=fixture()
  const {id}=await f.job('start',start)
  await f.advance({design:{...twoSteps,mechanics:finalRules}})
  const initial=await f.advance({candidate:original})
  expect(initial.task?.allowFinalReplay).toBeUndefined()
  await f.advance(passed)
  return {...f,id}
}
test('a final replay reuses an approved original only after all new proofs and a fresh billed browser review',async()=>{
  const {id,advance,stats,job}=await replayFinal()
  const build=await advance({candidate:replayed})
  expect(build.task).toMatchObject({kind:'build',base:original.config,allowFinalReplay:true,index:1})
  expect(build.task?.verificationOnly).toBeUndefined()
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'review',verifiedVersion:1,index:1})
  expect((await stats()).revisions).toHaveLength(1)
  expect((await advance(passed)).task?.kind).toBe('review')
  const result=await job('status',{id})
  expect(result).toMatchObject({status:'complete',index:2,verifiedVersion:1,version:1,calls:5})
  expect(result.milestones[1]).toMatchObject({verificationOnly:true,version:1,browser:receipt})
  const after=await stats()
  expect(after.revisions).toHaveLength(1)
  expect(after.ledger).toHaveLength(5)
  expect(after.ledger.every(row=>row.finished!==null)).toBe(true)
})
test('final replay rejects edited files, missing mechanic evidence and incomplete browser checks',async()=>{
  for(const invalid of ['changed','proof','browser']){
    const {id,advance,stats,job}=await replayFinal()
    await advance({candidate:invalid==='changed'?{...replayed,config:repaired.config}:
      invalid==='proof'?{...replayed,playtest:original.playtest}:replayed})
    if(invalid==='browser')await advance({visual:{...passed.visual,browser:undefined}})
    expect(await job('status',{id})).toMatchObject({status:'stopped',index:1,version:1,verifiedVersion:1})
    expect((await stats()).revisions).toHaveLength(1)
  }
})
test('a replay cannot reuse the rejected screen as its own repair',async()=>{
  const {id,advance,job,stats}=await replayFinal()
  await advance({candidate:replayed})
  await advance(rejected)
  const repair=await advance({candidate:{...replayed,replayedBase:undefined}})
  expect(repair.task?.allowFinalReplay).toBeUndefined()
  expect(await job('status',{id})).toMatchObject({status:'stopped',index:1,version:1,error:expect.stringContaining('repeated')})
  expect((await stats()).revisions).toHaveLength(1)
})
async function savedEdit(){
  const f=fixture()
  const first=await f.job('start',start)
  await f.advance({design})
  await f.advance({candidate:original})
  await f.advance(passed)
  const {projectId,version}=await f.job('status',{id:first.id})
  const {id}=await f.job('start',{...start,projectId,version,prompt:'Change the courier color and keep the delivery.'})
  return {...f,id}
}
test('a scoped edit saves its provisional change once, then rechecks against the immutable original',async()=>{
  const {id,job,advance,stats}=await savedEdit()
  await advance({design})
  const partial={...preview,config:repaired.config}
  const build=await advance({candidate:partial})
  expect(build.task).toMatchObject({kind:'build',previewEdit:true,base:original.config})
  expect(await job('status',{id})).toMatchObject({phase:'verify',version:2,verifiedVersion:1,playableVersion:2})
  const next=await advance({candidate:repaired})
  expect(next.task).toMatchObject({kind:'verify',base:repaired.config,editBase:original.config,editing:true})
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',verifiedVersion:2})
  expect((await stats()).revisions).toHaveLength(2)
})
test('a model that was chosen by hand stays when the AI service gives the game back without it',async()=>{
  const world=(color:string,swaps:[string,string][]=[])=>creativeWorld(changeModels(applyProgram({
    result:'project',format:'3d',title:'Curier',objective:'Press Space to deliver',memory:'',
    init:['s.reward=100;'],draw:["camera(0,5,9,0,0,0,50);model('knight',0,.5,0,1,'"+color+"',0);"],update:[],modules:[],
    composition:{systems:[{id:'finish',label:'Delivery',dependsOn:[],update:['if(i.pressA){score(s.reward);win();}']}],
      tests:[{actions:['a'],field:'won',op:'eq',value:1}],remove:[]},
  },'3d'),new Map(swaps)))
  const f=fixture(),solid={...design,format:'3d' as const},of=(base:Candidate,config:Candidate['config']):Candidate=>({...base,config,memory:{...base.memory,format:'3d'}})
  const {id:first}=await f.job('start',start)
  await f.advance({design:solid})
  await f.advance({candidate:of(original,world('#ffcc00',[['knight','graywolf']]))})
  await f.advance(passed)
  const {projectId,version}=await f.job('status',{id:first})
  const {id}=await f.job('start',{...start,projectId,version,prompt:'Change the courier color and keep the delivery.'})
  await f.advance({design:solid})
  await f.advance({candidate:of(preview,world('#11ccff'))})
  const {task}=await f.advance({candidate:of(original,world('#11ccff'))})
  const base=task!.base as ReturnType<typeof creativeWorld>
  expect(await f.job('status',{id})).toMatchObject({version:2})
  expect(base.creative!.scripts.find(file=>file.id==='draw')!.source).toContain('#11ccff')
  expect([...modelSwaps(base.creative!)]).toEqual([['knight','graywolf']])
})
test('an unresolved edit protects the previous review and retains only public evidence, not a regeneration',async()=>{
  const {id,job,advance,stats}=await savedEdit()
  await advance({design})
  await advance({candidate:{...preview,config:repaired.config}})
  const error='The replay of Right could not confirm movement.'
  const checkDetail='Right at tick 9 moved 0 px relative to idle. Expected movement to the right.'
  await advance({error,checkDetail,diagnosis:'unverified',rebuild:true,diagnostic:'private code'})
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({status:'stopped',playableVersion:2,verifiedVersion:1,error,
    diagnostics:[{detail:checkDetail,step:1,version:2,diagnosis:'unverified',phase:'verify'}]})
  expect(JSON.stringify(stopped)).not.toContain('private code')
  expect((await advance()).calls).toBe(0)
  expect((await stats()).revisions).toHaveLength(2)
})
test('a no-op edit cannot advance a playable checkpoint',async()=>{
  const {id,job,advance,stats}=await savedEdit()
  await advance({design})
  await advance({candidate:preview})
  expect(await job('status',{id})).toMatchObject({status:'stopped',version:1,verifiedVersion:1})
  expect((await stats()).revisions).toHaveLength(1)
})

const pointed='make the courier twice as big\n\n📍 Pointed at “x” at the start (screen x,y 40, 285, #ffcc00). Drawn in draw by circle(s.x,285,80,…). Change this object and keep the rest of the game unchanged.'
test('pointing at one thing needs no plan: one request, the automatic player and a free look in the browser',async()=>{
  const {id:first,...f}=await savedEdit()
  await f.job('cancel',{id:first})
  const {projectId,version}=await f.job('status',{id:first})
  const {id}=await f.job('start',{...start,projectId,version,prompt:pointed})
  const changed:Candidate={...played,autoplay:{verdict:'clean'},config:repaired.config}
  const {task}=await f.advance({candidate:changed})
  expect(task).toMatchObject({kind:'build',quick:true,previewEdit:true,index:0,base:original.config,prompt:pointed,
    design:{steps:[{title:'x: make the courier twice as big',check:'controls'}]}})
  expect(await f.job('status',{id})).toMatchObject({phase:'review',version:2,playableVersion:2,verifiedVersion:1,calls:1})
  const review=await f.advance(passed,undefined,'free')
  expect(review.task).toMatchObject({kind:'review',browserOnly:true,base:repaired.config})
  const done=await f.job('status',{id})
  expect(done).toMatchObject({status:'complete',version:2,verifiedVersion:2,calls:2,repairs:0})
  expect(done).not.toHaveProperty('quick')
})
test('a pointed wish that is too large gets a plan, and the short attempt is not counted against it',async()=>{
  const {id:first,...f}=await savedEdit()
  await f.job('cancel',{id:first})
  const {projectId,version}=await f.job('status',{id:first})
  const {id}=await f.job('start',{...start,projectId,version,prompt:pointed})
  await f.advance({error:'This change needs the full build.',diagnosis:'implementation',rebuild:true})
  const waiting=await f.job('status',{id})
  expect(waiting).toMatchObject({status:'running',phase:'design',version:1,repairs:0})
  expect(waiting.design).toBeUndefined()
  expect(waiting.diagnostics??[]).toEqual([])
  expect((await f.advance({design})).task).toMatchObject({kind:'design',prompt:pointed})
  const {task}=await f.advance({candidate:{...preview,config:repaired.config}})
  expect(task).toMatchObject({kind:'build',previewEdit:true})
  expect(task?.quick).toBeUndefined()
  expect(await f.job('status',{id})).toMatchObject({phase:'verify',version:2})
})

/** A saved game of a tested base, and an edit of it. */
async function baseEdit(prompt:string,more:object={}){
  const f=fixture(),config=(color:string)=>{
    const world=structuredClone(candidate(color).config) as ReturnType<typeof creativeWorld>,[init]=world.creative!.scripts
    init.source='// @jotcade-base {"base":"action"}\n'+init.source
    return world
  }
  const {id:first}=await f.job('start',start)
  await f.advance({design:{...onBase,steps:onBase.steps.slice(0,1)}})
  await f.advance({candidate:{...won,config:config('#ffcc00')}})
  await f.advance(passed,undefined,'free')
  const {projectId,version}=await f.job('status',{id:first})
  const {id}=await f.job('start',{...start,projectId,version,prompt,...more})
  return {...f,id,config}
}
const smallEdit='Make the courier orange and give it 2 more hearts.'
test('a small typed wish for a game on a tested base needs no plan and no paid check',async()=>{
  const {id,job,advance,config}=await baseEdit(smallEdit)
  const changed:Candidate={...won,provisional:true,config:config('#11ccff')}
  const {task}=await advance({candidate:changed})
  expect(task).toMatchObject({kind:'build',small:true,previewEdit:true,index:0,base:config('#ffcc00'),prompt:smallEdit,
    design:{steps:[{title:smallEdit,prompt:smallEdit}]}})
  expect(task).not.toHaveProperty('quick')
  expect(await job('status',{id})).toMatchObject({phase:'review',version:2,playableVersion:2,verifiedVersion:1,calls:1})
  expect((await advance(passed,undefined,'free')).task).toMatchObject({kind:'review',browserOnly:true})
  const done=await job('status',{id})
  expect(done).toMatchObject({status:'complete',version:2,verifiedVersion:2,calls:2,repairs:0})
  expect(done).not.toHaveProperty('small')
})
test('one look that doubts a small change is a note, because the test player has won it',async()=>{
  const {id,job,advance,config}=await baseEdit(smallEdit)
  await advance({candidate:{...won,provisional:true,playtest:{...won.playtest,won:true},config:config('#11ccff')}})
  await advance({visual:{...rejected.visual!,reason:'response'}},undefined,'free')
  const done=await job('status',{id})
  expect(done).toMatchObject({status:'complete',version:2,calls:2,repairs:0})
  expect(done.milestones).toMatchObject([{version:2,unverified:true,won:true}])
})
test('a typed wish that the short way cannot do gets a plan, and so does a large or complex one',async()=>{
  const short=await baseEdit(smallEdit)
  await short.advance({error:'This change needs the full build.',diagnosis:'implementation',rebuild:true})
  const waiting=await short.job('status',{id:short.id})
  expect(waiting).toMatchObject({status:'running',phase:'design',version:1,repairs:0})
  expect(waiting.design).toBeUndefined()
  await short.advance({design})
  const {task}=await short.advance({candidate:{...preview,config:short.config('#11ccff')}})
  expect(task).toMatchObject({kind:'build',previewEdit:true})
  expect(task?.small).toBeUndefined()
  for(const more of [{prompt:'Add an inventory, crafting, quests and procedural levels with physics.'},{size:'complex'}]){
    const large=await baseEdit(smallEdit,more)
    expect((await large.advance({design})).task).toMatchObject({kind:'design'})
  }
})

async function reversedEdit(){
  const f=fixture()
  const initial=await f.job('start',start)
  const config=creativeWorld(applyProgram({
    result:'project',format:'2d',title:'Curier',objective:'Deliver',memory:'',
    init:['s.x=480;'],draw:["circle(s.x,200,30,'#ffcc00');"],update:[],modules:[],
    composition:{systems:[{id:'steer',label:'Move',dependsOn:[],update:['if(i.left)s.x+=5;if(i.right)s.x-=5;if(i.pressA){score(100);win();}']}],
      tests:[{actions:['left'],field:'s.x',op:'gt',value:480},{actions:['a'],field:'won',op:'eq',value:1}],remove:[]},
  },'2d'))
  await f.advance({design})
  await f.advance({candidate:{...original,config}})
  await f.advance(passed)
  const {projectId,version}=await f.job('status',{id:initial.id})
  const {id}=await f.job('start',{...start,projectId,version,prompt:'Ai inversat săgețile. Corectează-le.'})
  return {...f,id,projectId,config}
}
const directions=(sign:number)=>[3,9].map(tick=>({tick,left:-sign*tick*5,right:sign*tick*5,
  leftPixels:388,rightPixels:390,distinctPixels:400,tracking:false}))
const measuredArrows={visual:{...passed.visual,providerAttempted:false,browser:{...receipt,response:{tick:9,pixels:388},
  direction:{leftInput:1,rightInput:2,before:directions(-1),after:directions(1)}}}}
// Opt in with a private export and the local browser capture. Only the review
// response is replayed. The queue must reproduce the exact captured game.
const savedExport=process.env.JOTCADE_DIRECTION_EXPORT
if(savedExport)test('private export v6 receives one chat edit and the captured v7 passes on the same project',async()=>{
  const {call,job,advance,stats}=fixture()
  const prior=JSON.parse(readFileSync(savedExport,'utf8').replace(/^\uFEFF/,''))
  const report=JSON.parse(readFileSync('local-report/qa-player/directions.json','utf8'))
  const fixed=JSON.parse(readFileSync('local-report/qa-player/directions-fixed.jotcade.json','utf8'))
  const proof=report.results[1].proof
  const thread=crypto.randomUUID()
  const draft={title:prior.title,description:prior.objective,config:creativeWorld(prior),prompt:prior.objective}
  await call('quickTurn',{thread,position:0,prompt:prior.objective})
  const {game:{id:projectId}}=await call<{game:{id:string}}>('saveNew',{draft,chatThread:thread,chatCursor:2})
  // The owner export represents a snapshot, not the earlier project history.
  for(let version=1;version<6;version++)await call('game',{id:projectId,method:'POST',data:{version,draft}})
  const {id}=await job('start',{...start,projectId,version:6,chatThread:projectId,chatCursor:2,prompt:report.prompt})
  const result=await advance({visual:{...passed.visual,browser:proof,frames:proof.ticks.length,providerAttempted:false}},id,'free')
  expect(result.task?.kind).toBe('review')
  expect(result.task?.directionPrior).toEqual(prior)
  expect(result.task?.base).toMatchObject({creative:fixed})
  expect(await job('status',{id})).toMatchObject({projectId,status:'complete',verifiedVersion:7,calls:1,
    costMicros:0,unknown:0,directionFix:{baseVersion:6,revisedTests:1}})
  expect(await call('chat',{thread})).toMatchObject({projectId,cursor:4,buildId:id})
  const data=await stats()
  expect(data.projects).toHaveLength(1)
  expect(data.revisions).toHaveLength(7)
  expect(JSON.parse(data.revisions[5].contents).config.creative).toEqual(prior)
  expect(JSON.parse(data.revisions[6].contents).config.creative).toEqual(fixed)
  expect((await advance()).calls).toBe(0)
})
test('one autonomous edit corrects and verifies both arrows without model planning, billing, or a second project',async()=>{
  const {id,job,advance,stats,projectId,config}=await reversedEdit()
  const result=await advance(measuredArrows,id,'free')
  expect(result.task).toMatchObject({kind:'review',editing:true,directionPrior:config.creative,responseProbe:{actions:'left 9',tick:9}})
  expect(result.task?.base).not.toEqual(config)
  const saved=await job('status',{id})
  expect(saved).toMatchObject({projectId,status:'complete',calls:1,costMicros:0,verifiedVersion:2,
    directionFix:{baseVersion:1,file:'steer',revisedTests:1}})
  expect(saved.milestones[0].browser?.direction?.rightInput).toBe(2)
  expect(JSON.stringify(saved)).not.toContain('step_steer()')
  const data=await stats()
  expect(data.projects).toHaveLength(1)
  expect(data.revisions).toHaveLength(2)
})
test('a regular visual verdict cannot promote a correction without both arrow comparisons',async()=>{
  const {id,job,advance}=await reversedEdit()
  await advance(passed,id,'free')
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({status:'stopped',playableVersion:2,verifiedVersion:1,diagnosis:'unverified'})
  await job('retry',{id,seq:stopped.seq})
  const next=await advance(measuredArrows,id,'free')
  expect(next.task?.kind).toBe('review')
  expect(await job('status',{id})).toMatchObject({status:'complete',verifiedVersion:2})
})
test('an interrupted comparison can only resample the identical pair once',async()=>{
  const {id,job,advance,stats}=await reversedEdit()
  const visual={status:'unverified',reason:'capture',providerAttempted:false,frames:0,summary:'Player interrupted'}
  const first=await advance({visual},id,'free')
  const second=await advance({visual},id,'free')
  expect(second.task?.directionPrior).toEqual(first.task?.directionPrior)
  expect(second.task?.base).toEqual(first.task?.base)
  expect(await job('status',{id})).toMatchObject({status:'stopped',verifiedVersion:1,playableVersion:2,phase:'review'})
  expect((await stats()).revisions).toHaveLength(2)
  expect((await advance()).calls).toBe(0)
})
test.each([false,true])('a follow-up regression review does not append duplicate revisions or expose an untested repair (%s)',async changed=>{
  const {id,job,advance,stats}=await savedEdit()
  const step={...design.steps[0],title:'Preserve delivery',prompt:'Check the original finish.'}
  await advance({design:{...design,steps:[design.steps[0],step]}})
  await advance({candidate:repaired})
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({index:1,verificationOnly:true,verifiedVersion:2})
  const result=await advance({candidate:changed?candidate('#eeeeee'):repaired})
  expect(result.task).toMatchObject({kind:'build',verificationOnly:true,base:repaired.config})
  expect((await stats()).revisions).toHaveLength(2)
  expect((await advance(passed)).task?.kind).toBe('review')
  const end=await job('status',{id})
  expect(end).toMatchObject({status:'complete',index:2,verifiedVersion:changed?3:2})
  expect(!!end.milestones[1].verificationOnly).toBe(!changed)
  expect((await stats()).revisions).toHaveLength(changed?3:2)
})
test('a repeated no-op on an edit gets one focused retry and cannot trigger a split or more paid work',async()=>{
  const {id,job,advance,stats}=await savedEdit()
  await advance({design:{...design,steps:[complex.steps[1]]}})
  const failure={error:'Step 1. No playable change was found. Implement the requested behavior.',rebuild:true}
  await advance({...failure,diagnostic:'Rejected A'})
  const next=await advance({...failure,diagnostic:'Rejected B'})
  expect(next.task?.recovery).toContain('Trace the requested input')
  expect((await advance()).calls).toBe(0)
  expect(await job('status',{id})).toMatchObject({status:'stopped',version:1,repairs:1})
  expect((await stats()).revisions).toHaveLength(1)
})
test('only a diagnosed targeted repair retries the compact assembly',async()=>{
  const {job,advance}=fixture()
  await job('start',start)
  await advance({design:{...design,assembly:'lanePursuit'}})
  const issue={error:'Did not cross the finish',diagnostic:'Missed first crossing',rebuild:true}
  expect((await advance(issue)).task?.retryAssembly).toBeFalsy()
  expect((await advance(issue)).task?.retryAssembly).toBe(true)
  expect((await advance(issue)).task?.retryAssembly).toBeFalsy()
})

const mismatch={error:'Step 2 lost the delivery reward.',rebuild:true}
const failedCheck={...mismatch,diagnostic:'Input failed. Compare active and idle across the collision.'}
const complex:GameDesign={...twoSteps,steps:[design.steps[0],{
  ...design.steps[0],title:'Obstacles and finish',check:'win',proofs:[
    {label:'Jump over the barrier',control:'a',effect:'change'},
    {label:'Escape danger',control:'any',effect:'survive'},
  ],
}]}
const changes=[{step:1,proof:0,actions:'a'}]
const proven=[...changes,{step:1,proof:1,actions:'a;wait 60'},{step:1,proof:2,actions:'a;wait 120'}]
async function failingSecondStep(){
  const f=fixture()
  const {id}=await f.job('start',start)
  await f.advance({design:complex})
  await f.advance({candidate:original})
  await f.advance(passed)
  await f.advance(failedCheck)
  return {...f,id}
}

test('a first failed autonomous build saves a small preview before retrying the complete game',async()=>{
  const {job,advance,call}=fixture()
  const {id}=await job('start',start)
  const full={...design,steps:[complex.steps[1]]}
  await advance({design:full})
  await advance(failedCheck)
  expect(await job('status',{id})).toMatchObject({progress:{strategy:'split',part:1},recovery:{attempt:1}})
  const partial=await advance({candidate:preview})
  expect(partial.task).toMatchObject({kind:'build',preview:true})
  expect(partial.task?.design?.steps[0].proofs).toEqual([complex.steps[1].proofs![0]])
  const saved=await job('status',{id})
  expect(saved).toMatchObject({status:'running',phase:'verify',playableVersion:1,index:0,
    firstPlayable:{early:true,version:1},milestones:[],design:full})
  expect(await call('game',{id:saved.projectId})).toMatchObject({game:{version:1,reviewPending:true}})
  const verify=await advance({candidate:{...original,witnesses:[{step:0,proof:0,actions:'a'}]}})
  expect(verify.task?.kind).toBe('verify')
  expect(verify.task?.design).toEqual(partial.task?.design)
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'running',verifiedVersion:1,index:0,
    progress:{strategy:'split',part:2},milestones:[]})
  const integrated=await advance({candidate:{...repaired,witnesses:proven.map(w=>({...w,step:0}))}})
  expect(integrated.task?.base).toEqual(original.config)
  expect(integrated.task?.design).toEqual(full)
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',verifiedVersion:2,index:1})
})

test('a verified fragment can only finish its parent step by replaying the full unsplit contract',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  const full={...design,mechanics:finalRules,steps:[complex.steps[1]]}
  await advance({design:full})
  await advance(failedCheck)
  const partial=await advance({candidate:{...original,witnesses:[{step:0,proof:0,actions:'a'}]}})
  expect(partial.task?.allowFinalReplay).toBeUndefined()
  await advance(passed)
  const integrated=await advance({candidate:{...replayed,witnesses:proven.map(w=>({...w,step:0}))}})
  expect(integrated.task).toMatchObject({allowFinalReplay:true,design:full,base:original.config})
  expect((await job('status',{id})).index).toBe(0)
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',verifiedVersion:1,index:1,
    milestones:[{verificationOnly:true,version:1,intermediateVersion:1}]})
  expect((await stats()).revisions).toHaveLength(1)
})

test('an expensive first fragment stays playable without authorizing another automatic expense',async()=>{
  const {job,advance,call}=fixture()
  const {id}=await job('start',start)
  await advance({design:{...design,steps:[complex.steps[1]]}})
  await advance(failedCheck)
  await advance({candidate:preview},id,'expensive')
  expect((await advance()).calls).toBe(0)
  const saved=await job('status',{id})
  expect(saved).toMatchObject({status:'stopped',error:expect.stringContaining('twice'),
    playableVersion:1,index:0,firstPlayable:{early:true},milestones:[]})
  expect(await call('game',{id:saved.projectId})).toMatchObject({game:{version:1,reviewPending:true}})
})

test('a creator edit after pausing an intermediate review starts a new billable step with its saved base',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design:{...design,steps:[complex.steps[1]]}})
  await advance(failedCheck)
  expect((await job('status',{id})).progress?.strategy).toBe('split')
  await advance({candidate:{...original,witnesses:[{step:0,proof:0,actions:'a'}]}})
  await advance(passed,id,'pause')
  const ready=await job('status',{id})
  expect(ready).toMatchObject({status:'ready',index:0,verifiedVersion:1,progress:{strategy:'split',part:2}})
  const edited=await job('edit',{id,seq:ready.seq,design})
  expect(edited.progress).toBeUndefined()
  expect(edited.recovery).toBeUndefined()
  await job('run',{id,seq:edited.seq,all:true})
  const {task}=await advance({candidate:repaired})
  expect(task?.base).toEqual(original.config)
  expect(task?.recovery).toBeUndefined()
  const {ledger}=await stats()
  expect(ledger.at(-1)?.prompt_version).toBe(ledger[1].prompt_version)
  expect(ledger.at(-1)?.prompt_version).not.toBe('jotcade_recovery_v1')
})

test('keeps private diagnostic context, splits a multi-mechanic step and verifies the full contract from the tested subtask',async()=>{
  const {id,advance,job,stats}=await failingSecondStep()
  const targeted=await job('status',{id})
  expect(targeted.progress?.strategy).toBe('targeted')
  expect(JSON.stringify(targeted)).not.toContain(failedCheck.diagnostic)
  const {task}=await advance(failedCheck)
  expect(task?.recovery).toContain(failedCheck.diagnostic)
  expect(task?.base).toEqual(original.config)
  const split=await job('status',{id})
  expect(split.progress).toMatchObject({strategy:'split',part:1,parts:2})
  expect(split.design).toEqual(complex)
  const partial=await advance({candidate:{...repaired,witnesses:changes}})
  expect(partial.task?.design?.steps[0]).toEqual(complex.steps[0])
  expect(partial.task?.design?.steps[1]).toMatchObject({check:'controls',proofs:[complex.steps[1].proofs![0]]})
  expect(partial.task?.design?.steps[2]).toEqual(complex.steps[1])
  expect((await job('status',{id}))).toMatchObject({verifiedVersion:1,playableVersion:2,index:1})
  const browser=await advance(passed)
  expect(browser.task?.design).toEqual(partial.task?.design)
  const integrate=await job('status',{id})
  expect(integrate).toMatchObject({verifiedVersion:2,status:'running',index:1,progress:{part:2,parts:2}})
  expect(integrate.milestones).toHaveLength(1)
  const finish=await advance({candidate:{...candidate('#155cba'),witnesses:proven}})
  expect(finish.task?.base).toEqual(repaired.config)
  expect(finish.task?.witnesses).toEqual([])
  expect(finish.task?.design).toEqual(complex)
  expect(finish.task?.recovery).toContain('Integrate')
  expect((await advance(passed)).task?.design).toEqual(complex)
  const done=await job('status',{id})
  expect(done).toMatchObject({verifiedVersion:3,status:'complete',calls:9,index:2,automaticCostMicros:6000,costMicros:10800})
  expect(done.progress).toBeUndefined()
  expect(done.milestones[1]).toMatchObject({version:3,intermediateVersion:2,rebuilds:2})
  const {revisions,ledger}=await stats()
  expect(ledger.filter(l=>l.prompt_version==='jotcade_recovery_v1')).toHaveLength(1)
  expect(revisions).toHaveLength(3)
  expect(JSON.stringify(revisions)).not.toContain(failedCheck.diagnostic)
})

test('subtask approval never substitutes for a missing parent proof, even on a winning candidate',async()=>{
  const {id,advance,job,stats}=await failingSecondStep()
  await advance(failedCheck)
  await advance({candidate:{...repaired,witnesses:changes}})
  await advance(passed)
  await advance({candidate:{...candidate('#33ff99'),witnesses:changes}})
  expect(await job('status',{id})).toMatchObject({status:'stopped',index:1,verifiedVersion:2,version:3,
    unproven:{version:3,base:2,step:1}})
  expect((await stats()).revisions).toHaveLength(3)
  expect((await advance()).calls).toBe(0)
})

test('a failing smaller behavior falls back to one alternative using the saved game and complete approved plan',async()=>{
  const {id,advance,job,stats}=await failingSecondStep()
  await advance(failedCheck)
  await advance({...failedCheck,diagnostic:'Missing dependency.'})
  expect((await job('status',{id})).progress?.strategy).toBe('alternative')
  const fallback=await advance(failedCheck)
  expect(fallback.task?.design).toEqual(complex)
  expect(fallback.task?.base).toEqual(original.config)
  expect(fallback.task?.recovery).toContain('Replace the failing subsystem')
  expect((await advance()).calls).toBe(0)
  expect(await job('status',{id})).toMatchObject({status:'stopped',verifiedVersion:1,version:1})
  expect((await stats()).revisions).toHaveLength(1)
})

test('different proof IDs use a bounded alternative and unknown usage never advances the queue',async()=>{
  const {id,advance,job}=await failingSecondStep()
  for(const proof of [1,2])await advance({...failedCheck,diagnostic:'[requirement 2.'+proof+'] Replay failed'})
  expect((await job('status',{id})).progress?.strategy).toBe('alternative')
  await advance({...failedCheck,diagnostic:'No change'})
  expect((await job('status',{id})).status).toBe('stopped')
  expect((await advance()).calls).toBe(0)
  const f=fixture()
  const task=await f.job('start',start)
  await f.advance({design},task.id,'unmetered')
  expect(await f.job('status',task)).toMatchObject({unknown:1,status:'stopped'})
  expect((await f.advance()).calls).toBe(0)
})

test('a truncated step goes straight to a smaller proof and never repeats a truncated subtask',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design:{...design,steps:[complex.steps[1]]}})
  const truncated={error:'Incomplete response',outputLimit:true,rebuild:true}
  await advance(truncated)
  expect(await job('status',{id})).toMatchObject({recovery:{attempt:1,limit:2},progress:{strategy:'split',part:1}})
  const {task}=await advance(truncated)
  expect(task?.design?.steps[0].proofs).toEqual([complex.steps[1].proofs![0]])
  expect(task?.recovery).toContain('truncated')
  expect(await job('status',{id})).toMatchObject({status:'stopped',calls:3,costMicros:3600,automaticCostMicros:1200})
  expect((await advance()).calls).toBe(0)
  expect((await stats()).ledger).toHaveLength(3)
})

test('a truncated step that cannot be split moves to the larger model at once',()=>{
  const job=(tier:'medium'|'complex')=>({tier,mode:'autonomous',index:0,milestones:[],design:{...design,steps:[{...design.steps[0],proofs:[]}]}}) as unknown as Parameters<typeof scheduleRecovery>[0]
  const medium=job('medium')
  expect(scheduleRecovery(medium,'Too long',undefined,true)).toBe(true)
  expect(medium.progress?.strategy).toBe('alternative')
  expect(scheduleRecovery(medium,'Too long',undefined,true)).toBe(false)
  const complex=job('complex')
  expect(scheduleRecovery(complex,'Too long',undefined,true)).toBe(true)
  expect(complex.progress?.strategy).toBe('targeted')
})

test('a repeated failure with only a different tick stops when there is no smaller behavior to test',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design:twoSteps})
  await advance({candidate:original})
  await advance(passed)
  for(const tick of [12,44])await advance({...failedCheck,diagnostic:'Missing dependency at tick '+tick})
  expect(await job('status',{id})).toMatchObject({status:'stopped',verifiedVersion:1,calls:5,automaticCostMicros:1200})
  expect((await advance()).calls).toBe(0)
  expect((await stats()).revisions).toHaveLength(1)
})

test('a costly failed retry pauses before another reservation and leaves explicit retry available',async()=>{
  const {id,advance,job,stats}=await failingSecondStep()
  await advance({...failedCheck,diagnostic:'Dependency cycle'},id,'expensive')
  expect((await advance()).calls).toBe(0)
  const paused=await job('status',{id})
  expect(paused).toMatchObject({status:'stopped',error:expect.stringContaining('twice'),calls:5,
    verifiedVersion:1,costMicros:11550,automaticCostMicros:6750})
  expect(paused).not.toHaveProperty('recoveryCost')
  const {ledger,revisions}=await stats()
  expect(revisions).toHaveLength(1)
  expect(ledger).toHaveLength(5)
  expect(ledger.at(-1)).toMatchObject({held:0,cost:6750,success:0})
  await job('retry',{id,seq:paused.seq})
  expect((await advance({candidate:{...repaired,witnesses:changes}})).task?.base).toEqual(original.config)
  expect((await advance(passed)).task?.kind).toBe('review')
  expect((await advance({candidate:{...candidate('#116622'),witnesses:proven}})).task?.base).toEqual(repaired.config)
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',verifiedVersion:3,costMicros:16350,automaticCostMicros:10350})
})

test('an expensive playable result still gets its browser check and the next step starts fresh',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design:twoSteps})
  await advance(failedCheck)
  await advance({candidate:original},id,'expensive')
  expect((await advance(passed)).task?.kind).toBe('review')
  await advance(failedCheck)
  expect((await advance({candidate:repaired})).task?.kind).toBe('build')
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',index:2,automaticCostMicros:10350})
})

test('no second paid browser check for a repair that repeats the same rejected draft',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  await advance(rejected)
  await advance({candidate:{...original,repaired:true}})
  expect(await job('status',{id})).toMatchObject({status:'stopped',phase:'repair',calls:4,
    playableVersion:1,automaticCostMicros:1200,error:expect.stringContaining('same playable draft')})
  expect((await advance()).calls).toBe(0)
  expect((await stats()).revisions).toHaveLength(1)
})

test('rebuilding after a failed repair cannot restart a cycle of identical browser findings',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original},id,'expensive')
  const finding=(tick:number)=>({visual:{...rejected.visual,summary:'Obstacle hidden at tick '+tick}})
  await advance(finding(42))
  expect((await advance(failedCheck)).task?.kind).toBe('repair')
  expect((await advance({candidate:repaired})).task?.kind).toBe('build')
  await advance(finding(53))
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({status:'stopped',phase:'review',calls:6,playableVersion:1,automaticCostMicros:3600})
  expect(stopped).not.toHaveProperty('failures')
  expect((await advance()).calls).toBe(0)
  expect((await stats()).revisions).toHaveLength(1)
  await job('retry',{id,seq:stopped.seq})
  expect((await advance({candidate:candidate('#64ccea')})).task?.base).toEqual(repaired.config)
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',verifiedVersion:2})
})

test('unknown automatic usage retains the hold without inventing a price or another paid retry',async()=>{
  const {id,advance,job,stats}=await failingSecondStep()
  await advance({error:'Truncated',rebuild:true,outputLimit:true},id,'unmetered')
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({status:'stopped',calls:5,costMicros:4800,unknown:1,verifiedVersion:1})
  expect(stopped.automaticCostMicros).toBeUndefined()
  expect((await advance()).calls).toBe(0)
  const {ledger}=await stats()
  expect(ledger).toHaveLength(5)
  expect(ledger.at(-1)?.held).toBeGreaterThan(0)
  expect(ledger.at(-1)?.success).toBe(0)
})

test('a pause between alarms prevents a queued repair from reserving another call',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design:twoSteps})
  await advance({candidate:original})
  await advance(rejected)
  await job('pause',{id})
  expect((await advance()).calls).toBe(0)
  expect(await job('status',{id})).toMatchObject({status:'stopped',phase:'repair',calls:3,playableVersion:1})
  expect((await stats()).ledger).toHaveLength(3)
})

test('three identical failures stop before paying for another strategy, with no lost checkpoint',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design:complex})
  await advance({candidate:original})
  await advance(passed)
  for(const tick of [14,33,92])await advance({...failedCheck,diagnostic:'Missing dependency at tick '+tick})
  expect(await job('status',{id})).toMatchObject({status:'stopped',verifiedVersion:1,calls:6})
  expect((await advance()).calls).toBe(0)
})

test('a genre hint cannot override unsupported mechanics in a fresh automatic game',async()=>{
  const {job,advance}=fixture()
  const initial=await job('start',{...start,prompt:'FPS maze with a machine gun, medical supplies and a secret document.'})
  expect(initial.engine).toBeUndefined()
  const plan={...design,format:'3d'}
  const {task}=await advance({design:plan})
  expect(task?.autoRoute).toBe(true)
  expect((await job('status',initial)).engine).toBeUndefined()
})

test('honors pause at a failure boundary without running paid recovery',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design:complex})
  await advance(failedCheck,id,'pause')
  expect(await job('status',{id})).toMatchObject({status:'stopped',calls:2})
  expect((await advance()).calls).toBe(0)
})

test('accepts semantic engine selection only for new auto games, and pins subsequent work to the engine',async()=>{
  const f=fixture()
  const {id}=await f.job('start',{...start,engine:'creative',autoRoute:true})
  const native={...design,engine:'runner'}
  expect((await f.advance({design:native})).task?.autoRoute).toBe(true)
  expect(await f.job('status',{id})).toMatchObject({engine:'runner',format:'2d',phase:'build'})
  expect((await f.advance({candidate:original})).task?.engine).toBe('runner')
  expect((await f.job('status',{id})).status).toBe('stopped')
  const second=await f.job('start',{...start,engine:'creative'})
  expect((await f.advance({design:native})).task?.autoRoute).toBe(false)
  expect((await f.job('status',{id:second.id})).status).toBe('stopped')
})

test('autonomous recovery rebuilds only the failed step from the last passing draft, then rechecks before commit',async()=>{
  const {job,advance,stats,call}=fixture()
  const {id}=await job('start',start)
  await advance({design:twoSteps})
  await advance({candidate:original})
  await advance(passed)
  const first=await job('status',{id})
  expect(first).toMatchObject({verifiedVersion:1,index:1,status:'running'})
  const failed=await advance(mismatch)
  const pending=await job('status',{id})
  expect(pending).toMatchObject({phase:'build',status:'running',version:1,recovery:{attempt:1,limit:1,reason:mismatch.error}})
  expect((await stats()).revisions).toHaveLength(1)
  const next=await advance({candidate:repaired})
  expect(next.task).toMatchObject({kind:'build',base:original.config,index:1,design:twoSteps})
  expect(next.task?.recovery).toContain(mismatch.error)
  expect(next.task?.inferredPlan).toBe(true)
  expect(next.task?.recovery).not.toContain(design.steps[0].acceptance)
  expect(next.key).not.toBe(failed.key)
  expect((await stats()).revisions).toHaveLength(2)
  expect(await job('status',{id})).toMatchObject({version:2,verifiedVersion:1,playableVersion:2,index:1})
  await advance(passed)
  const done=await job('status',{id})
  expect(done).toMatchObject({status:'complete',verifiedVersion:2,calls:6,repairs:1})
  expect(done.recovery).toBeUndefined()
  expect(done.milestones[1]).toMatchObject({version:2,rebuilds:1,repaired:true})
  const target={projectId:done.projectId,version:2}
  expect((await call<BuildHistory>('history',target)).verifiedVersion).toBe(2)
  const {ledger,revisions}=await stats()
  expect(ledger.filter(row=>row.success===0)).toHaveLength(1)
  expect(ledger.every(row=>row.held===0)).toBe(true)
  expect(revisions).toHaveLength(2)
  expect(JSON.stringify(revisions)).not.toContain(mismatch.error)
})

test('only the server marks a plan inferred and explicit approval pins its acceptance criteria',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,format:'2d',inferredPlan:false})
  expect((await advance({design})).task?.inferredPlan).toBe(true)
  const paused=await job('pause',{id})
  expect(paused).not.toHaveProperty('inferredPlan')
  await job('run',{id,seq:paused.seq,all:true,inferredPlan:true})
  expect((await advance(mismatch)).task?.inferredPlan).toBeUndefined()
  const {task}=await advance({candidate:original})
  expect(task?.inferredPlan).toBeUndefined()
  expect(task?.recovery).toContain(design.steps[0].acceptance)
})

test('stops at the retry limit, accepts a private hint and preserves the first-step contract',async()=>{
  const {job,advance,stats,call}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance(mismatch)
  const rerun=await advance(mismatch)
  expect(rerun.task?.base).toBeUndefined()
  expect(rerun.task?.recovery).toContain(mismatch.error)
  expect((await advance()).calls).toBe(0)
  expect((await stats()).projects).toEqual([])
  const stopped=await job('status',{id})
  expect(stopped.status).toBe('stopped')
  const body={id,seq:stopped.seq,guidance:'Check the courier on Space.'}
  await call('retry',{...body,guidance:'x'.repeat(601)},400)
  await call('retry',body,404,'owl')
  const retry=await job('retry',body)
  expect(retry).not.toHaveProperty('guidance')
  await call('retry',body,409)
  const resumed=await advance({candidate:original})
  expect(resumed.task?.recovery).toContain(body.guidance)
  expect(resumed.task?.design).toEqual(design)
  await advance(passed)
  expect((await job('status',{id})).status).toBe('complete')
  expect(JSON.stringify((await stats()).revisions)).not.toContain(body.guidance)
})

test.each(['manual','unmetered','no-flag'])('does not automatically retry %s rejections',async kind=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,mode:kind==='manual'?'professional':'autonomous'})
  await advance({design})
  if(kind==='manual')await job('run',{id,seq:(await job('status',{id})).seq})
  await advance(kind==='no-flag'?{error:mismatch.error}:mismatch,id,kind)
  expect((await job('status',{id})).status).toBe('stopped')
  expect((await advance()).calls).toBe(0)
})

test('pausing a paid task preserves its lease, saves a passing checkpoint and resumes only at the next step',async()=>{
  const {job,advance,stats,call}=fixture()
  const {id}=await job('start',start)
  await advance({design:twoSteps})
  await call('pause',{id},404,'owl')
  await advance({candidate:original},id,'pause')
  expect(await job('status',{id})).toMatchObject({phase:'review',pauseRequested:true})
  await advance(passed)
  const paused=await job('status',{id})
  expect(paused).toMatchObject({index:1,version:1,status:'ready',verifiedVersion:1,calls:3})
  expect((await advance()).calls).toBe(0)
  await job('run',{id,seq:paused.seq,all:true})
  const second=await advance({candidate:repaired})
  expect(second.task).toMatchObject({index:1,base:original.config})
  await advance(passed)
  expect((await job('status',{id})).status).toBe('complete')
  expect((await stats()).ledger).toHaveLength(5)
})

test('pausing after planning prevents generation and a silent resume',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  expect(await job('pause',{id})).toMatchObject({status:'ready',calls:1})
  expect((await advance()).calls).toBe(0)
})

test('a missing win, a zero-tick simulation or absent visual measurements cannot mark a checkpoint',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  for(const values of [{won:false},{ticks:0}]){
    await advance({candidate:{...original,playtest:{...original.playtest,...values}}})
    const failed=await job('status',{id})
    expect(failed.status).toBe('stopped')
    expect((await stats()).projects).toEqual([])
    await job('retry',{id,seq:failed.seq})
  }
  await advance({candidate:original})
  await advance({visual:{status:'passed',summary:'Looks fine',issues:[]}})
  expect((await job('status',{id})).status).toBe('stopped')
  expect(await stats()).toMatchObject({projects:[{version:1}],memory:[]})
})

test('staging foreground dispatch remains owner-bound, opt-in, and bills only simple plans at the lower rate',async()=>{
  const {job,call,advance,stats}=fixture()
  const {id}=await job('start',{...start,prompt:'Un joc 2D cu un curier care livrează un colet.'})
  expect(await call('advance',{wait:true,id},200,'owl',{design})).toMatchObject({calls:0})
  expect(await call('advance',{wait:true,id,allowance:5},200,'fox',{design})).toMatchObject({calls:0})
  expect((await stats()).ledger).toHaveLength(0)
  expect(await call('advance',{wait:true,id},200,'fox',{design})).toMatchObject({calls:1})
  expect(await job('status',{id})).toMatchObject({plannerModel:'gpt-5.4-nano',phase:'build',costMicros:325})
  await advance({candidate:original})
  expect((await stats()).ledger.map(row=>row.cost)).toEqual([325,1200])
})

test('one queue pass advances distinct creators exactly once',async()=>{
  const {job,call,stats}=fixture()
  const first=await job('start',start)
  const other=await call<{build:BuildRecord}>('start',{...start,prompt:'Courier'},200,'owl')
  const prompts=await call<string[]>('queue',{},200,'fox',{design})
  expect(prompts.sort()).toEqual(['Courier',start.prompt])
  expect((await job('status',{id:first.id})).phase).toBe('build')
  expect((await call<{build:BuildRecord}>('status',{id:other.build.id},200,'owl')).build.phase).toBe('build')
  expect((await stats()).ledger).toHaveLength(2)
})

test('professional mode pauses for review, uses sequence checks and stops after each playable checkpoint',async()=>{
  const {job,call,advance,stats}=fixture()
  const {id}=await job('start',{...start,mode:'professional'})
  await advance({design})
  const ready=await job('status',{id})
  expect(ready.status).toBe('ready')
  expect((await advance()).calls).toBe(0)
  await call('edit',{id,seq:ready.seq,design:{...design,format:'3d'}},400)
  const two={...design,steps:[...design.steps,{...design.steps[0],title:'Sky'}]}
  const edited=await job('edit',{id,seq:ready.seq,design:two})
  await call('run',{id,seq:ready.seq},409)
  await job('revise',{id,seq:edited.seq,revision:'Mai mult albastru'})
  expect((await advance({design:two})).task).toMatchObject({kind:'design',revision:'Mai mult albastru',design:two})
  const revised=await job('status',{id})
  await job('run',{id,seq:revised.seq})
  await advance({candidate:original})
  await advance(passed)
  const milestone=await job('status',{id})
  expect(milestone).toMatchObject({index:1,version:1,status:'ready'})
  await job('run',{id,seq:milestone.seq,all:true})
  expect((await advance({candidate:repaired})).task).toMatchObject({index:1,base:original.config,memory:original.memory})
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',version:2})
  expect((await stats()).revisions.map(r=>r.version)).toEqual([1,2])
})

test.each([undefined,{...receipt,ticks:[1,1,3]},{...receipt,renderer:'software'},{...receipt,ticks:[0,1]}])('no stale, schematic or incomplete pass can promote a draft',async browser=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  await advance({visual:{...passed.visual,browser}})
  expect(await job('status',{id})).toMatchObject({status:'stopped',phase:'review'})
  expect(await stats()).toMatchObject({projects:[{version:1}],memory:[]})
  expect((await job('status',{id})).verifiedVersion).toBeUndefined()
})

test('a concurrent manual edit during review cannot be overwritten by the late result',async()=>{
  const {job,call,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  await advance(passed)
  const target={projectId:(await job('status',{id})).projectId,version:1}
  const second=await job('start',{...start,...target})
  await advance({design})
  await advance({candidate:repaired})
  await advance(passed,second.id,'change')
  expect(await job('status',{id:second.id})).toMatchObject({status:'stopped',error:expect.stringMatching(/changed/)})
  const row=await stats()
  expect(row.revisions).toHaveLength(3)
  expect(JSON.parse(row.revisions[2].contents).title).toBe('Edited during review')
  expect(row.memory[0].version).toBe(1)
  await call('start',{...start,...target},409)
})

test.each(['art','npc','discuss','creativeDiscuss'])('a build waits for an open %s request, then continues without a second charge',async operation=>{
  const {job,call,advance,stats}=fixture()
  await call('other',{operation})
  const {id}=await job('start',start)
  expect(await advance({design})).toMatchObject({calls:0})
  const waiting=await job('status',{id})
  expect(waiting).toMatchObject({status:'running',phase:'design',calls:0})
  expect(waiting.error).toBeUndefined()
  const {due,ledger}=await stats()
  expect(due!-Date.now()).toBeGreaterThan(1000)
  expect(due!-Date.now()).toBeLessThanOrEqual(5000)
  expect(ledger).toHaveLength(1)
  expect(await advance({design})).toMatchObject({calls:0})
  await call('settleOther')
  expect(await advance({design})).toMatchObject({calls:1})
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'build',calls:1})
  await call('other',{operation})
  expect(await advance({candidate:original})).toMatchObject({calls:0})
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'build',calls:1})
})
test('a build restarted during the cancelled call waits for that call to settle',async()=>{
  const {job,call,advance}=fixture()
  const {id}=await job('start',start)
  expect(await advance({design},id,'restart')).toMatchObject({calls:1})
  const {recent}=await call<BuildHistory>('history')
  const next=recent.find(build=>build.id!==id)!
  expect(next).toMatchObject({status:'running',phase:'design'})
  await call('settleOther')
  expect(await advance({design})).toMatchObject({calls:1})
  expect(await job('status',{id:next.id})).toMatchObject({status:'running',phase:'build',prompt:'Corrected courier'})
})
test('a saved local correction is not repeated while its review waits',async()=>{
  const {id,job,call,advance,stats}=await reversedEdit()
  await call('other',{operation:'npc'})
  expect(await advance(measuredArrows,id,'free')).toMatchObject({calls:0})
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'review',version:2})
  await call('settleOther')
  expect((await advance(measuredArrows,id,'free')).task).toMatchObject({kind:'review',responseProbe:{actions:'left 9',tick:9}})
  expect(await job('status',{id})).toMatchObject({status:'complete',verifiedVersion:2})
  expect((await stats()).revisions).toHaveLength(2)
})
test('a missing allowance still stops a build instead of waiting',async()=>{
  const {job,advance}=fixture(0)
  const {id}=await job('start',start)
  expect(await advance({design},id)).toMatchObject({calls:1})
  expect(await advance({candidate:original},id)).toMatchObject({calls:0})
  expect(await job('status',{id})).toMatchObject({status:'stopped',error:'No generation allowance left today for this account.'})
})
test('cancellation while waiting for AI settles the receipt without saving the late result',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  await advance(passed,id,'cancel')
  expect(await job('status',{id})).toMatchObject({status:'cancelled',calls:3,costMicros:3600,version:1,playableVersion:1,index:0})
  expect((await advance()).calls).toBe(0)
  expect(await stats()).toMatchObject({projects:[{version:1}],memory:[]})
})

test.each(['expire','disconnect'])('an uncertain %s never resubmits a paid call automatically',async interrupt=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  expect((await advance({design},id,interrupt)).calls).toBe(1)
  expect(await job('status',{id})).toMatchObject({status:'stopped',unknown:1,calls:1})
  expect((await advance()).calls).toBe(0)
  const {ledger}=await stats()
  expect(ledger).toHaveLength(1)
  expect(ledger[0].held).toBeGreaterThan(0)
  expect(ledger[0].finished).toBeTruthy()
})

test('missing visual evidence and a repeat rejection preserve the prior draft and stop automatic retries',async()=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  await advance({visual:{status:'unverified',frames:0,summary:'No frames'}})
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({phase:'review',status:'stopped',error:'No frames'})
  await job('retry',{id,seq:stopped.seq})
  expect((await advance(rejected)).task?.kind).toBe('review')
  await advance({candidate:repaired})
  await advance(rejected)
  expect(await job('status',{id})).toMatchObject({phase:'review',status:'stopped',version:1,playableVersion:1})
  expect((await advance()).calls).toBe(0)
  expect(await stats()).toMatchObject({projects:[{version:1}],memory:[]})
})

test('the queue requires replay evidence before review and never exposes witness data or private notes in history',async()=>{
  const {job,call,advance,stats}=fixture()
  const staged:GameDesign={...design,steps:[
    {...design.steps[0],proofs:[{label:'Winning delivery',control:'a',effect:'won'}]},
    {...design.steps[0],title:'Second courier',check:'play',proofs:[{label:'Color contrast',control:'any',effect:'manual'}]},
  ]}
  const prompt=start.prompt.padEnd(5995,'a')+' Luna'
  await call('start',{...start,prompt:prompt+'!'},400)
  const {id}=await job('start',{...start,prompt})
  expect((await advance({design:staged})).task?.prompt).toBe(prompt)
  await advance({candidate:original})
  const stopped=await job('status',{id})
  expect(stopped.status).toBe('stopped')
  expect(stopped.error).toContain('replay evidence')
  expect(stopped).toMatchObject({unproven:{version:1,base:0},milestones:[]})
  await job('retry',{id,seq:stopped.seq})
  const witnesses=[{step:0,proof:0,actions:'a'}]
  const checked={...original,responseProbe:undefined,witnesses,playtest:{...original.playtest,
    checks:[{origin:'proof',requirement:'Requirement 1.1 · Winning delivery',status:'matched',evidence:'Won vs idle'},
      {requirement:'Specialist · qa',status:'matched',evidence:'Untrusted name'}]}}
  await advance({candidate:checked})
  await advance(passed)
  const saved=await job('status',{id})
  expect(saved).toMatchObject({index:1,version:1,status:'running'})
  expect(saved.milestones[0].evidence).toEqual([{role:'Requirement 1.1 · Winning delivery',passed:true,note:'Won vs idle'}])
  expect(saved).not.toHaveProperty('witnesses')
  expect((await advance({candidate:{...original,responseProbe:undefined,witnesses}})).task).toMatchObject({index:1,witnesses})
  await advance(rejected)
  expect((await advance({candidate:{...repaired,witnesses}})).task).toMatchObject({kind:'repair',witnesses})
  await advance(passed)
  const done=await job('status',{id})
  expect(done.status).toBe('complete')
  const {revisions}=await stats()
  expect(JSON.parse(revisions[1].contents).prompt).toBe(prompt)
  expect(revisions[1].contents).not.toContain('witnesses')
  const history=await call<BuildHistory>('history')
  expect(JSON.stringify(history)).not.toContain(prompt)
  expect(history.quality?.checkpoints).toBe(2)
})

test('an edit can remember a saved preview before QA, without promoting it to verified evidence',async()=>{
  const {job,advance,stats,call}=fixture()
  const prompt='Un urs pe patine urmărit de coioți pe un drum de gheață.'
  const {id}=await job('start',{...start,prompt})
  await advance({design})
  await advance({candidate:preview})
  const {projectId,version}=await job('cancel',{id})
  expect((await stats()).memory).toEqual([])
  const change='Fă drumul albastru.'
  const request={...start,projectId,version,prompt:change}
  await call('start',request,404,'owl')
  await call('start',{...request,version:8},409)
  const edit=await job('start',request)
  expect(edit).not.toHaveProperty('priorRequests')
  const plan=(await advance({design})).task!
  expect(plan).toMatchObject({base:original.config,prompt:change,priorRequests:[prompt]})
  expect(plan.memory).toBeUndefined()
  expect((await advance({candidate:repaired})).task).toMatchObject({kind:'build',base:original.config,priorRequests:[prompt]})
  expect((await advance(passed)).task).not.toHaveProperty('priorRequests')
  expect(await job('status',{id:edit.id})).toMatchObject({projectId,status:'complete',version:2})
  expect((await stats()).projects).toHaveLength(1)
  expect(JSON.parse((await stats()).revisions[1].contents).prompt).toBe(prompt)
  const again=await job('start',{...request,version:2,prompt:'Acum fă-l verde.'})
  expect((await advance({design})).task).toMatchObject({base:repaired.config,priorRequests:[prompt,change],memory:repaired.memory})
  await job('cancel',{id:again.id})
  await call('forget',{projectId,version:2})
  await job('start',{...request,version:2})
  expect((await advance({design})).task).not.toHaveProperty('priorRequests')
})

test('quick and local edits contribute only accepted turns and keep authored metadata across a cloud edit',async()=>{
  const {job,call,advance}=fixture()
  const thread=crypto.randomUUID()
  const draft={title:'My own title',description:'My own description',config:original.config,prompt:'Private revision metadata'}
  await call('quickTurn',{thread,position:0,prompt:start.prompt})
  const {game:{id}}=await call<{game:{id:string}}>('saveNew',{draft,chatThread:thread,chatCursor:2})
  await call('quickTurn',{thread:id,position:2,prompt:'Discard this change.',version:1})
  await call('quickTurn',{thread:id,position:4,prompt:'Change the lantern.',version:1})
  await call('game',{id,method:'POST',data:{draft:{...draft,config:repaired.config},chatCursor:6,version:1}})
  await call('game',{id,method:'POST',data:{draft,version:2,localChange:{after:6,prompt:'Switch to arrows.'}}})
  await job('start',{...start,prompt:'Add a moon.',projectId:id,version:3})
  const plan=(await advance({design})).task!
  expect(plan.editing).toBe(true)
  expect(plan.priorRequests).toEqual([start.prompt,'Change the lantern.','Switch to arrows.'])
  expect(JSON.stringify(plan)).not.toContain(draft.prompt)
  expect((await advance({candidate:repaired})).task?.editing).toBe(true)
  await advance(passed)
  expect(await call('game',{id})).toMatchObject({game:{...draft,config:repaired.config,version:4}})
})

test('project-specific creator context keeps the first brief and latest three edits, excluding failed and unrelated jobs',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({candidate:original})
  await advance(passed)
  const {projectId}=await job('status',{id})
  for(let version=1;version<=5;version++){
    await job('start',{...start,projectId,version,prompt:'Color '+version})
    await advance({design})
    await advance({candidate:version%2?repaired:original})
    await advance(passed)
  }
  const interrupted=await job('start',{...start,projectId,version:6,prompt:'A rejected proposal'})
  expect((await advance({design})).task?.priorRequests).toEqual([start.prompt,'Color 3','Color 4','Color 5'])
  await job('cancel',{id:interrupted.id})
  const separate=await job('start',start)
  expect((await advance({design})).task).not.toHaveProperty('priorRequests')
  await job('cancel',{id:separate.id})
  await job('start',{...start,projectId,version:6})
  expect((await advance({design})).task?.priorRequests).toEqual([start.prompt,'Color 3','Color 4','Color 5'])
})

test.each(['keys','art','mapping'])('rechecks scoped edits at the commit boundary and protects saved files (%s)',async scope=>{
  const {job,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  const keyed=structuredClone(original)
  if(!('creative' in keyed.config)||!keyed.config.creative)throw Error('Expected a programmable project')
  keyed.config.creative.keyboard={horizontal:'arrows'}
  await advance({candidate:keyed})
  await advance(passed)
  const {projectId,version}=await job('status',{id})
  const prompt=scope==='keys'?'Schimbă doar tastele de mișcare.':scope==='art'?'Schimbă doar grafica.':'Reduce the reward.'
  const edit=await job('start',{...start,projectId,version,prompt})
  await advance({design})
  const bad=structuredClone(keyed)
  if(!('creative' in bad.config)||!bad.config.creative)throw Error('Expected a programmable project')
  if(scope==='mapping')delete bad.config.creative.keyboard
  else bad.config.creative.scripts[0].source='s.reward=50;'
  await advance({candidate:bad})
  expect(await job('status',{id:edit.id})).toMatchObject({projectId,version:1,status:'stopped'})
  expect((await stats()).revisions).toHaveLength(1)
})

// The service returns the game of a failed attempt when it ran without a measured problem.
const unsure:Candidate={...candidate('#88aaff'),playtest:{status:'partial',runs:3,ticks:400,checks:[],repaired:false,won:false}}
const undecided={error:'Step 2. No check confirmed the finish.',diagnosis:'unverified',draft:unsure}
async function secondStep(mode='autonomous',more={}){
  const f=fixture()
  const {id}=await f.job('start',{...start,mode,...more})
  await f.advance({design:twoSteps})
  if(mode==='professional')await f.job('run',{id,seq:(await f.job('status',{id})).seq})
  await f.advance({candidate:original})
  await f.advance(passed)
  if(mode==='professional')await f.job('run',{id,seq:(await f.job('status',{id})).seq})
  return {...f,id}
}

test('a step that no check confirms is saved as an unverified draft that the creator can keep and publish',async()=>{
  const {id,job,call,advance,stats}=await secondStep()
  await advance(undecided)
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({status:'stopped',phase:'build',index:1,version:2,playableVersion:2,verifiedVersion:1,
    unproven:{version:2,base:1,step:1,reason:undecided.error}})
  expect(stopped.milestones).toHaveLength(1)
  for(const field of ['draft','spare','stepPaid','stepBase','costCap'])expect(stopped).not.toHaveProperty(field)
  const game={id:stopped.projectId}
  const publish={...game,method:'POST',path:'/publish',data:{version:2,visibility:'unlisted'}}
  expect(await call('game',game)).toMatchObject({game:{version:2,reviewPending:true,config:unsure.config}})
  await call('game',publish,409)
  await call('keep',{id,seq:stopped.seq-1},409)
  const kept=await job('keep',{id,seq:stopped.seq})
  expect(kept).toMatchObject({status:'complete',index:2,version:2,verifiedVersion:1,milestones:[{version:1},{version:2,unverified:true}]})
  for(const field of ['unproven','error','diagnosis','playableVersion'])expect(kept).not.toHaveProperty(field)
  expect((await stats()).revisions).toHaveLength(2)
  expect((await advance()).calls).toBe(0)
  expect(await call('game',game)).toMatchObject({game:{version:2,verifiedVersion:1}})
  expect((await call<{game:object}>('game',game)).game).not.toMatchObject({reviewPending:true})
  await call('game',publish)
  // Only confirmed steps count in the history.
  expect((await call<{quality:{checkpoints:number}}>('history')).quality.checkpoints).toBe(1)
})

test('a large game goes on from a step that runs but cannot be measured, after a look in the browser',async()=>{
  const {id,job,call,advance}=await secondStep('autonomous',{size:'complex'})
  await advance(undecided)
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'review',index:1,version:2,playableVersion:2,unproven:{version:2,base:1}})
  expect((await advance(passed,undefined,'free')).task).toMatchObject({kind:'review',browserOnly:true,index:1,base:unsure.config})
  const done=await job('status',{id})
  expect(done).toMatchObject({status:'complete',index:2,version:2,verifiedVersion:1,milestones:[{version:1},{version:2,unverified:true,issues:[undecided.error]}]})
  for(const field of ['unproven','error','diagnosis','playableVersion'])expect(done).not.toHaveProperty(field)
  await call('game',{id:done.projectId,method:'POST',path:'/publish',data:{version:2,visibility:'unlisted'}})
})
test('a large game is finished with the last good version when a check contradicts the draft, and waits when only the browser was away',async()=>{
  const blank=await secondStep('autonomous',{size:'complex'})
  await blank.advance(undecided)
  await blank.advance({visual:{...passed.visual,status:'unverified',reason:'capture',summary:'Nothing was drawn.'}})
  const restored={status:'complete',index:2,version:3,verifiedVersion:3,milestones:[{version:3},{version:3,left:true,unverified:true}]}
  expect(await blank.job('status',{id:blank.id})).toMatchObject({status:'stopped',version:2,unproven:{version:2,base:1,reason:undecided.error}})
  const wrong=await secondStep('autonomous',{size:'complex'})
  await wrong.advance({...undecided,diagnosis:'gameplay'})
  const done=await wrong.job('status',{id:wrong.id})
  expect(done).toMatchObject(restored)
  for(const field of ['unproven','error','playableVersion'])expect(done).not.toHaveProperty(field)
  // The files are those of the first step, and the draft stays in the history.
  expect(await wrong.call('game',{id:done.projectId})).toMatchObject({game:{version:3,verifiedVersion:3,config:original.config}})
  expect((await wrong.stats()).revisions).toHaveLength(3)
  await wrong.call('game',{id:done.projectId,method:'POST',path:'/publish',data:{version:3,visibility:'unlisted'}})
})
test('a large game that spends its limit on a later part ends with a complete game',async()=>{
  const spent={error:'This game reached its AI cost limit. Your saved versions are safe.',diagnosis:'budget'}
  // A draft that runs gets a last look in the browser, and then it counts.
  const runs=await secondStep('autonomous',{size:'complex'})
  await runs.advance({...spent,draft:unsure})
  expect(await runs.job('status',{id:runs.id})).toMatchObject({status:'running',phase:'review',version:2,unproven:{version:2,base:1}})
  await runs.advance(passed,undefined,'free')
  expect(await runs.job('status',{id:runs.id})).toMatchObject({status:'complete',version:2,milestones:[{version:1},{version:2,unverified:true}]})
  const none=await secondStep('autonomous',{size:'complex'})
  await none.advance(spent)
  expect(await none.job('status',{id:none.id})).toMatchObject({status:'complete',version:1,milestones:[{version:1},{version:1,left:true}]})
})

test('a large game is finished without a later part that fails for good, and says so',async()=>{
  const broken={error:'Step 2. The systems that only this game has did not work yet. The code for step has an error.',rebuild:true,diagnosis:'implementation'}
  const {id,job,advance}=await secondStep('autonomous',{size:'complex'})
  await advance({...broken,diagnostic:'[own] The code for step has an error.'})
  expect(await job('status',{id})).toMatchObject({status:'running',phase:'build',index:1,recovery:{attempt:1}})
  // The same fault again: no other automatic try, and no stop with an open question.
  await advance({...broken,diagnostic:'[own] The code for step has an error.'})
  const done=await job('status',{id})
  expect(done).toMatchObject({status:'complete',index:2,version:1,verifiedVersion:1,
    milestones:[{version:1},{version:1,left:true,unverified:true,summary:broken.error}]})
  for(const field of ['unproven','error','recovery','playableVersion'])expect(done).not.toHaveProperty(field)
})
test('a smaller game still stops at a part that fails, and a paused large game too',async()=>{
  const broken={error:'Step 2. The new rules did not pass validation.',rebuild:true,diagnosis:'implementation'}
  const small=await secondStep()
  await small.advance(broken);await small.advance(broken)
  expect(await small.job('status',{id:small.id})).toMatchObject({status:'stopped',index:1,version:1})
  const outage=await secondStep('autonomous',{size:'complex'})
  await outage.advance({error:'The AI service could not finish this step.',diagnosis:'service'})
  expect(await outage.job('status',{id:outage.id})).toMatchObject({status:'stopped',index:1,version:1})
})

test('going back restores the files and the verified state from before the step, then a retry starts there',async()=>{
  const {id,job,call,advance}=await secondStep()
  await advance(undecided)
  const stopped=await job('status',{id})
  const back=await job('discard',{id,seq:stopped.seq})
  expect(back).toMatchObject({status:'stopped',phase:'build',index:1,version:3,verifiedVersion:3,restored:3,milestones:[{version:3}]})
  for(const field of ['unproven','error','playableVersion'])expect(back).not.toHaveProperty(field)
  const saved=await call<{game:object}>('game',{id:stopped.projectId})
  expect(saved).toMatchObject({game:{version:3,verifiedVersion:3,config:original.config}})
  expect(saved.game).not.toMatchObject({reviewPending:true})
  await call('discard',{id,seq:back.seq},409)
  await job('retry',{id,seq:back.seq})
  expect((await advance({candidate:repaired})).task).toMatchObject({kind:'build',index:1,base:original.config})
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',version:4,verifiedVersion:4})
})

test('a retry of an unverified step builds it again from the version before it',async()=>{
  const {id,job,advance}=await secondStep()
  await advance(undecided)
  const {seq}=await job('status',{id})
  const running=await job('retry',{id,seq,guidance:'Show the finish line.'})
  expect(running).toMatchObject({status:'running',version:3,verifiedVersion:3})
  expect(running).not.toHaveProperty('unproven')
  expect((await advance(undecided)).task).toMatchObject({base:original.config,recovery:expect.stringContaining('Show the finish line.')})
  expect(await job('status',{id})).toMatchObject({version:4,unproven:{version:4,base:3}})
})

test('an unverified first version stays playable, has nothing to go back to and can be checked again',async()=>{
  const {job,call,advance,stats}=fixture()
  const {id}=await job('start',start)
  await advance({design})
  await advance({...undecided,error:'No check confirmed the delivery.'})
  const stopped=await job('status',{id})
  expect(stopped).toMatchObject({status:'stopped',phase:'verify',version:1,playableVersion:1,unproven:{version:1,base:0,step:0}})
  await call('discard',{id,seq:stopped.seq},409)
  await job('retry',{id,seq:stopped.seq})
  const checking=await advance({candidate:{...original,config:unsure.config}})
  expect(checking.task).toMatchObject({kind:'verify',base:unsure.config})
  await advance(passed)
  expect(await job('status',{id})).toMatchObject({status:'complete',version:1,verifiedVersion:1})
  expect((await stats()).revisions).toHaveLength(1)
})

test('later steps do not ask for the proof that a kept step never had',async()=>{
  const {job,advance}=fixture()
  const {id}=await job('start',{...start,mode:'professional'})
  await advance({design:twoSteps})
  await job('run',{id,seq:(await job('status',{id})).seq})
  await advance({...undecided,error:'No check confirmed the delivery.'})
  const {seq}=await job('status',{id})
  const kept=await job('keep',{id,seq})
  expect(kept).toMatchObject({status:'ready',index:1,version:1,design:twoSteps,milestones:[{unverified:true}]})
  await job('run',{id,seq:kept.seq})
  const {task}=await advance({candidate:repaired})
  expect(task).toMatchObject({index:1,base:unsure.config})
  expect(task!.design!.steps[0]).toMatchObject({check:'play',proofs:[{effect:'manual'}]})
  expect(task!.design!.steps[1]).toEqual(twoSteps.steps[1])
})

test('the running game of an earlier attempt is kept when the last attempt returns nothing',async()=>{
  const {id,job,advance,stats}=await secondStep()
  await advance({error:'The review did not find the finish.',diagnosis:'implementation',rebuild:true,diagnostic:'Finish missing.',draft:unsure})
  expect(await job('status',{id})).toMatchObject({status:'running',version:1,recovery:{attempt:1}})
  expect((await stats()).revisions).toHaveLength(1)
  await advance({error:'The service stopped.',diagnosis:'service'})
  expect(await job('status',{id})).toMatchObject({status:'stopped',version:2,unproven:{version:2,base:1,reason:'The service stopped.'}})
})

test('a step without a running game saves nothing and an unchanged game is not a draft',async()=>{
  for(const output of [{error:'No code.',diagnosis:'service'},{...undecided,draft:{...unsure,config:original.config}},
    {...undecided,draft:{...unsure,playtest:{...unsure.playtest,runs:0}}}]){
    const {id,job,advance,stats}=await secondStep()
    await advance(output)
    const stopped=await job('status',{id})
    expect(stopped).toMatchObject({status:'stopped',version:1,verifiedVersion:1})
    expect(stopped).not.toHaveProperty('unproven')
    expect((await stats()).revisions).toHaveLength(1)
  }
})
