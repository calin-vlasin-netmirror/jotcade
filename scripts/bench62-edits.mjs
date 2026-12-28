// node scripts/bench62-edits.mjs --validate
// node scripts/bench62-edits.mjs <unique-tag> --metered-staging
// The second command can incur OpenAI charges for 9 builds plus automatic
// checks and repairs. Only fresh, disposable staging accounts are used.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {isDeepStrictEqual as same} from 'node:util'
import {build} from 'esbuild'

const args=process.argv.slice(2)
const offline=args.length===1&&args[0]==='--validate'
if(!offline&&!(args.length===2&&/^[a-z0-9][a-z0-9-]{0,29}$/.test(args[0])&&args[1]==='--metered-staging')){
  console.error('Use --validate for free offline checks. <unique-tag> --metered-staging pays for up to nine staging builds plus automatic checks and repairs.')
  process.exit(2)
}

const timer='Adaugă doar un cronometru în colțul dreapta sus cu textul „Timp: ” urmat de numărul întreg de secunde scurse. Păstrează toate comenzile, regulile și grafica.'
const label='Add only a HUD label "Orbit 62" at the top left. Preserve every existing control, rule and drawing.'
const cases=[
  {id:'ice',engine:'creative',format:'2d',prompts:[
    'Joc 2D cu un iepure pe un patinoar. Pornesc la mijloc. Săgețile stânga și dreapta mă deplasează lateral. Câștig dacă ajung la steaua din dreapta. Nu există limită de timp.',
    timer,label]},
  {id:'orbit',engine:'creative',format:'3d',prompts:[
    'A 3D space game with a fixed camera. Move a silver spaceship sideways with the left and right arrows on a single straight path. Start in the center. Reach a yellow gem on the right to win. No countdown.',
    label,timer]},
  {id:'roofs',engine:'runner',format:'2d',prompts:[
    'A rooftop fox runner at sunset. Normal speed, sparse gaps, 45 seconds, single jump. Each coin is worth 10 points.',
    'Schimbă doar valoarea fiecărei monede la 20 de puncte. Păstrează tot restul.',
    'Enable double jump only. Keep the course, scenery and every other setting.']},
]

// Bundle only checked-in interpreter and solver modules. Saved games are data.
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:[
  "export {createFree,packFree} from './src/creative/free/game'",
  "export {HZ} from './src/creative/tape'",
  "export {baseConfig,createRun,step} from './src/game/engine'",
  "export {checkCourse} from './src/game/validator'",
].join('\n')},bundle:true,write:false,format:'esm',platform:'node',target:'node22'})
const {createFree,packFree,HZ,baseConfig,createRun,step,checkCourse}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

function runCourse(config,turn,original){
  const expected={...baseConfig,seed:original.seed,durationSeconds:45,obstacles:'sparse',pointsPerItem:turn?20:10,jumpCount:turn===2?2:1}
  assert(same(config,expected),'Unexpected runner setting or seed change')
  const run=createRun(config,'test')
  step(run,{jump:true});step(run);step(run,{jump:true})
  assert.equal(run.jumps,expected.jumpCount)
  const result=checkCourse(config)
  assert(result.ok&&result.score>0&&result.score%expected.pointsPerItem===0,'Runner course failed')
  return {score:result.score,jumps:run.jumps,gaps:result.jumpTicks.length}
}

function replay(original,edited,changes){
  assert(same(original.keyboard,edited.keyboard)&&same(original.environments,edited.environments),'Controls or environment changed')
  const variants=new Set()
  let samples=0
  for(const direction of [0,1,2]){
    const a=createFree(original),b=createFree(edited)
    for(let tick=0;tick<=HZ*2;tick++){
      if(tick){
        const input=packFree(tick<=6?direction:0)
        a.step(input);b.step(input)
      }
      assert(same(a.snapshot(),b.snapshot()),'Gameplay drifted during a HUD edit')
      if(tick===6||tick%HZ===0){
        const prior=a.frame(),now=b.frame()
        const base=prior.commands.length
        assert(same(prior,{...now,commands:now.commands.slice(0,base)}),'An existing drawing changed')
        assert.equal(now.commands.length,base+changes.length,'Unexpected HUD size')
        for(const [i,prompt] of changes.entries()){
          const {op,args:[text,x,y]}=now.commands[base+i]
          assert(op==='text'&&y>0&&y<150&&x>=0&&x<=960,'Missing on-screen HUD text')
          if(prompt===timer)assert(x>480&&text.trim()==='Timp: '+Math.floor(tick/HZ),'Elapsed seconds missing or incorrect')
          else assert(x<480&&text.trim()==='Orbit 62','Static label missing or misplaced')
        }
        if(tick===6)variants.add(JSON.stringify(prior.commands.filter(c=>c.op!=='text'&&c.op!=='worldLabel')))
        samples++
      }
      if(a.state.status!=='running'){
        assert(direction!==0,'The game ended without input')
        break
      }
    }
  }
  assert.equal(variants.size,3,'Left and right did not produce distinct scenes')
  return {samples,directions:variants.size,labels:changes.length}
}

function inspect(job,game,history,memory,chat,alias,previous,scenario,turn){
  const {version,id}=game
  assert(job.status==='complete'&&job.index===job.design?.steps.length&&job.index>0&&job.milestones.length===job.index,'Build incomplete')
  assert(id===job.projectId&&!game.live&&!game.reviewPending&&version>(previous.at(-1)?.version??0),'No new private draft')
  assert([job.currentVersion,job.version,job.verifiedVersion,game.verifiedVersion,history.verifiedVersion].every(v=>v===version),'Draft not verified')
  assert(history.versions.length===version&&same(history.versions.find(v=>v.version===version)?.config,game.config),'Saved version missing')
  for(const old of previous){
    const saved=history.versions.find(v=>v.version===old.version)
    assert(id===old.id&&game.title===old.title&&game.art===old.art&&same(old.config,saved?.config)&&saved.art===old.art,'Project or history changed')
  }
  for(const thread of [chat,alias]){
    assert(thread.projectId===id&&thread.buildId===job.id,'Thread lost its binding')
    assert(same(thread.messages.filter(m=>m.role==='user').map(m=>m.text),scenario.prompts.slice(0,turn+1)),'Thread lost a turn')
  }
  assert(memory?.visual&&same(memory.visual,job.memory?.visual)&&memory.format===scenario.format,'Missing visual memory')
  assert(job.milestones.at(-1).version===version&&job.milestones.every(m=>m.runs>0&&m.ticks>0&&m.frames>0&&m.browser?.ticks?.length===m.frames),'Missing simulation or browser evidence')
  const original=previous[0]?.config??game.config
  if(scenario.engine==='runner'){
    assert(job.engine==='runner'&&job.milestones.every(m=>m.won),'Missing runner win')
    return runCourse(game.config,turn,original)
  }
  assert(!job.engine&&game.config.creative?.format===scenario.format,'Unexpected engine or dimension')
  return replay(original.creative,game.config.creative,scenario.prompts.slice(1,turn+1))
}

if(offline){
  assert.equal(new Set(cases.map(c=>c.engine+c.format)).size,3)
  for(const c of cases)assert(c.prompts.length===3&&c.prompts.every(p=>p.trim()&&p.length<=2400))
  const runner={...baseConfig,durationSeconds:45,obstacles:'sparse'}
  runCourse(runner,0,runner)
  runCourse({...runner,pointsPerItem:20},1,runner)
  runCourse({...runner,pointsPerItem:20,jumpCount:2},2,runner)
  assert.throws(()=>runCourse({...runner,jumpCount:2},2,runner),/runner setting/)
  const scenario=cases[2]
  const game={id:'one',title:'Roofs',version:2,verifiedVersion:2,config:{...runner,pointsPerItem:20}}
  const before={...game,version:1,verifiedVersion:1,config:runner}
  const memory={format:'2d',visual:{palette:[],subjects:['fox'],scenery:['sunset']}}
  const chat={projectId:'one',buildId:'build',messages:scenario.prompts.slice(0,2).map(text=>({role:'user',text}))}
  const job={status:'complete',id:'build',engine:'runner',projectId:'one',version:2,currentVersion:2,verifiedVersion:2,
    index:1,design:{steps:[{}]},memory,milestones:[{version:2,runs:1,ticks:120,frames:2,browser:{ticks:[0,5]},won:true}]}
  const check=(draft=game,alias=chat)=>inspect(job,draft,{verifiedVersion:2,versions:[before,game]},memory,chat,alias,[before],scenario,1)
  check()
  assert.throws(()=>check({...game,live:true}),/private draft/)
  assert.throws(()=>check({...game,title:'Another game'}),/Project or history/)
  assert.throws(()=>check(game,{...chat,projectId:'another'}),/Thread lost/)
  assert.throws(()=>check({...game,verifiedVersion:1}),/not verified/)
  job.milestones[0].frames=3
  assert.throws(()=>check(),/browser evidence/)
  for(const scenario of cases.slice(0,2)){
    const changes=scenario.prompts.slice(1)
    const scene=scenario.format==='2d'?"circle(s.x,220,30,'#abc');":"camera(0,2,10,0,0,0);sphere(s.x,0,0,1,'#abc');"
    const fixture=draw=>({format:scenario.format,scripts:[
      {id:'init',source:'s.x=0;'},{id:'update',source:'s.x=s.x+i.right-i.left;score(s.x+100);'},{id:'draw',source:scene+draw}]})
    const hud=changes.map(p=>p===timer?"text('Timp: '+floor(time),850,42,22,'#fff');":"text('Orbit 62',28,48,24,'#fff');")
    replay(fixture(''),fixture(hud.join('')),changes)
    assert.throws(()=>replay(fixture(''),fixture(hud[0]),changes),/HUD size/)
  }
  console.log('Offline checks passed. Three projects, two edits each. No network requests or charges.')
  process.exit(0)
}

const origin='https://staging.jotcade.com'
const folder='local-report/quality'
const output=folder+'/bench62-edits-'+args[0]+'.json'
mkdirSync(folder,{recursive:true})
console.log('Metered staging run. Up to 9 cloud builds plus automatic checks and repairs may incur OpenAI charges.')
const report={started:new Date().toISOString(),projects:[],costMicros:0,unknown:0}
// An exclusive ticket prevents accidental paid replay after a lost POST.
writeFileSync(output,JSON.stringify(report),{flag:'wx'})
function save(){
  const jobs=report.projects.flatMap(p=>p.jobs)
  report.costMicros=jobs.reduce((sum,j)=>sum+(j.costMicros??0),0)
  report.unknown=jobs.reduce((sum,j)=>sum+(j.unknown??0),0)
  report.verifiedEdits=jobs.filter(j=>j.turn>0&&j.passed).length
  writeFileSync(output,JSON.stringify(report,null,2))
}

async function run(scenario,request,credentials){
  const row={id:scenario.id,jobs:[],stage:'preflight',passed:false}
  report.projects.push(row);save()
  const account={username:'lab_'+randomUUID().replaceAll('-','').slice(0,12),password:randomUUID()}
  const ctx=await request.newContext({baseURL:origin,httpCredentials:{...credentials,origin,send:'always'},extraHTTPHeaders:{Origin:origin}})
  async function api(path,data){
    const res=await ctx.fetch(path,{method:data?'POST':'GET',data,maxRedirects:0,maxRetries:0,timeout:data?.waitForStep?190000:25000})
    try{
      if(!res.ok()){row.http=res.status();throw Error('Request failed')}
      return await res.json()
    }finally{await res.dispose()}
  }
  const action=(action,data={})=>api('/api/builds',{action,...data})
  const thread=randomUUID(),previous=[]
  let signed=false,job,cursor=0,visual
  try{
    const preview=await api('/api/preview')
    assert(preview.enabled&&preview.unlimited)
    row.stage='signup'
    await api('/api/signup',account)
    signed=true
    assert((await api('/api/session')).username===account.username)
    assert((await action('history')).recent.length===0)
    for(const [turn,prompt] of scenario.prompts.entries()){
      const old=previous.at(-1)
      const entry={turn,started:new Date().toISOString()}
      row.jobs.push(entry)
      row.stage='submit';save()
      job=(await action('start',{mode:'autonomous',engine:scenario.engine,format:scenario.format,prompt,
        chatThread:old?.id??thread,chatCursor:cursor,projectId:old?.id,version:old?.version})).build
      assert(job.id&&job.prompt===prompt&&job.projectId===old?.id&&job.version===(old?.version??0))
      if(old)assert(same(job.memory?.visual,visual),'New build did not inherit the latest visual memory')
      row.stage='poll'
      const deadline=Date.now()+15*60_000
      for(;;){
        const {status,phase,index,version,costMicros,calls,unknown,repairs}=job
        Object.assign(entry,{status,phase,index,version,costMicros,calls,unknown,repairs})
        save()
        if(status!=='running')break
        assert(Date.now()<deadline)
        await wait(1500)
        job=(await action('status',{id:job.id,waitForStep:true})).build
      }
      assert(job.status==='complete'&&job.projectId&&job.calls>0&&job.unknown===0)
      row.stage='verify'
      const path='/api/games/'+job.projectId
      const {game}=await api(path)
      const history=await api(path+'/history')
      const chat=await api('/api/studio-chat/'+game.id)
      const alias=await api('/api/studio-chat/'+thread)
      const memory=(await action('history',{projectId:game.id,version:game.version})).memory
      assert((await api('/api/games')).games.length===1,'A second project appeared')
      if(old)assert(same(memory?.visual,visual),'Saved appearance changed')
      entry.replay=inspect(job,game,history,memory,chat,alias,previous,scenario,turn)
      entry.browserFrames=job.milestones.reduce((n,m)=>n+m.frames,0)
      entry.simulations=job.milestones.reduce((n,m)=>n+m.runs,0)
      entry.manualChecks=job.milestones.reduce((n,m)=>n+(m.issueCount??m.issues.length),0)
      entry.passed=true
      visual=memory.visual
      cursor=chat.cursor??chat.messages.length
      previous.push(game)
      console.log(scenario.id,turn,'verified v'+game.version,entry.costMicros,'micro-USD')
      save()
    }
    row.stage='verified';row.passed=true
  }catch(error){
    row.failureLine=error.stack?.match(/bench62-edits\.mjs:(\d+)/)?.[1]
    // Only publish locally authored invariant labels. Never serialize a
    // transport exception, headers, a credential, or a full staging reply.
    if(error.code==='ERR_ASSERTION'&&!error.generatedMessage)row.failure=error.message
    process.exitCode=1
  }finally{
    if(signed)try{
      assert((await api('/api/session')).username===account.username)
      if(job?.status==='running')await action('cancel',{id:job.id})
      await api('/api/account/delete',{password:account.password})
      row.removed=true
    }catch{row.removed=false;process.exitCode=1}
    save()
    await ctx.dispose()
  }
  if(!row.removed||row.stage==='submit'||row.stage==='poll'&&job?.status==='running')throw Error('Reconcile the last staging request before proceeding')
}

try{
  const credentials=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  const {request}=await import('playwright')
  for(const scenario of cases)await run(scenario,request,credentials)
}catch{
  console.error('Staging run halted. Check the last recorded stage. Do not resubmit unconfirmed requests.')
  process.exitCode=1
}finally{
  report.finished=new Date().toISOString();save()
  console.log(output,report.verifiedEdits+'/6 edits verified. Recorded OpenAI estimate $'+(report.costMicros/1e6).toFixed(4),report.unknown,'pending usage records.')
}
