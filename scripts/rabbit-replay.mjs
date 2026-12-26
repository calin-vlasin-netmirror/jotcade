// Replay a saved rabbit build with the real Creative interpreter, entirely offline.
// node scripts/rabbit-replay.mjs <tag> [--require-fresh]
// Input comes from early-draft-eval.mjs. No account, game data or reported result is changed.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {build} from 'esbuild'

function summarize(report){
  const checkpoints=report.checkpoints??[]
  const revisions=checkpoints.map(m=>m.version)
  const initial=report.events?.[0]
  const history={
    initialVersion:initial?.version,finalVersion:report.final?.version,verifiedVersions:revisions,
    planned:report.steps,completed:report.index,starts:report.starts,repairs:report.repairs,
    renderedBeforeVerification:report.early?.renderedBeforeVerification,
    browserTicks:checkpoints.map(m=>m.browser?.ticks),
    issues:checkpoints.flatMap(m=>m.issues??[]),
    finished:report.status==='complete'&&report.steps>0&&checkpoints.length===report.steps&&
      report.steps===report.index&&report.final?.reviewPending===false&&
      revisions.at(-1)===report.final.version&&report.final.verifiedVersion===report.final.version,
  }
  history.onePrompt=history.finished&&initial?.version===0&&report.starts===1&&report.quick===0&&
    report.correctBrief===true&&report.correctRoute===true&&report.ok===true&&
    history.renderedBeforeVerification===true&&report.verifiedSteps?.length===revisions.length&&
    revisions.every((v,i)=>v===report.verifiedSteps[i]&&v>(revisions[i-1]??0))
  return history
}

// Bundle trusted interpreter code only. The generated project always stays data.
const result=await build({stdin:{resolveDir:fileURLToPath(new URL('..',import.meta.url)),contents:[
  "export {createFree,packFree} from './src/creative/free/game'",
  "export {width,height} from './src/creative/free/api'",
  "export {inputs} from './src/creative/interactions'",
  "export {HZ} from './src/creative/tape'",
  "export {readComposition} from './server/creativeComposition'",
].join('\n')},bundle:true,write:false,format:'esm',platform:'node',target:'node22'})
const {createFree,packFree,inputs,HZ,width,height,readComposition}=await import(
  'data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
const seconds=ticks=>Number((ticks/HZ).toFixed(3))
const round=n=>Math.round(n*100)/100
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)]

// Check the actually drawn sprites in viewport coordinates. An opaque screen
// painted over the scene is a hidden frame even when the VM emitted actors.
function actors(commands){
  let rabbit
  const wolves=[]
  for(let i=commands.length-1;i>=0;i--){
    const {op,args}=commands[i]
    if(op==='rect'){
      const [left,top,w,h,color,radius]=args
      if(!radius&&left<=0&&top<=0&&left+w>=width&&top+h>=height&&
        /^#(?:[\da-f]{3}|[\da-f]{6}(?:ff)?)$/i.test(color))break
    }
    const [kind,x,y,size]=args
    if(op!=='sprite'||size<=0||x<0||x>=width||y<0||y>=height)continue
    if(kind==='rabbit')rabbit={x,y,size}
    if(kind==='wolf')wolves.push({x,y})
  }
  return {rabbit,wolves}
}

// Hit markers are optional evidence. Some projects have no markers, or only
// deal damage on a terminal hit. Never infer a collision from the clock.
function impacts(sim){
  const cue=sim.takeCue()
  const {rows}=sim.snapshot()
  let count=0
  for(const row of rows)if(!Array.isArray(row)){
    for(const [field,v] of Object.entries(row)){
      if(/(hit|hits|hitcount|collisions?|mistakes?|stumbles?)$/i.test(field)&&
        (v===true||typeof v==='number'&&v>0))count+=Number(v)
    }
  }
  return {count,cue}
}

function run(game,actions,limit,observe=false){
  const sim=createFree(game)
  const steps=inputs(actions)
  const frames=[]
  let work=0,previous=observe?impacts(sim).count:0,firstHit,cueAt
  function step(bits){
    work+=sim.step(bits)
    if(observe){
      const frame=actors(sim.frame().commands)
      frames.push(frame)
      work+=sim.drawCost()
      if(!firstHit){
        const {count,cue}=impacts(sim)
        if(sim.state.status==='running'){
          if(count>previous)firstHit={tick:sim.state.tick,source:'counter'}
          if(cue==='hit'&&!cueAt)cueAt={tick:sim.state.tick,source:'cue'}
        }
        previous=count
      }
    }
    if(work>30_000_000)throw Error('Replay exceeded the simulator work budget.')
  }
  for(const s of steps)for(let i=0;i<s.duration&&sim.state.tick<limit&&sim.state.status==='running';i++)step(s.bits)
  const inputEnd=sim.state.tick
  while(sim.state.status==='running'&&sim.state.tick<limit)step(packFree(0))
  const {tick,status,score}=sim.state
  return {route:{actions,inputEnd,tick,seconds:seconds(tick),status,score},frames,firstHit:firstHit??cueAt}
}

function visibility({frames,route}){
  const live=route.status==='running'?frames:frames.slice(0,-1)
  const both=live.filter(f=>f.rabbit&&f.wolves.length)
  return {frames:live.length,rabbit:live.filter(f=>f.rabbit).length,withWolf:both.length,
    maxVisibleWolves:Math.max(0,...both.map(f=>f.wolves.length)),
    firstHiddenTick:live.findIndex(f=>!f.rabbit)+1||null}
}

function controls(game,idle){
  // Pair each control with the exact same ticks without input. Inspect sprite
  // positions rather than a key bit, a score or a model-selected state field.
  const duration=Math.min(2*HZ,idle.frames.length-1)
  const trace=action=>run(game,action,duration,true).frames
  const left=trace('left'),right=trace('right'),jump=trace('a')
  let lane,peak=0,landed=false
  for(let i=0;i<duration;i++){
    const origin=idle.frames[i].rabbit,l=left[i]?.rabbit,r=right[i]?.rabbit,j=jump[i]?.rabbit
    if(!origin)continue
    if(l&&r)for(const axis of ['x','y']){
      const dl=l[axis]-origin[axis],dr=r[axis]-origin[axis]
      if(dl*dr<0&&Math.abs(dl-dr)>(lane?.width??1))
        lane={axis,width:Math.abs(dl-dr),left:round(dl),right:round(dr),tick:i+1}
    }
    if(j){
      const lift=origin.y-j.y
      if(lift>peak){peak=lift;landed=false}
      if(peak>1&&Math.abs(lift)<=1)landed=true
    }
  }
  // On an outside lane one direction can be blocked until the player moves in.
  if(!lane){
    for(const [out,baseline,back] of [['left',left,'right'],['right',right,'left']]){
      const reversal=trace(out+';'+back)
      for(let i=1;i<duration&&!lane;i++){
        const origin=idle.frames[i].rabbit,edge=baseline[i]?.rabbit,returning=reversal[i]?.rabbit
        if(!origin||!edge||!returning)continue
        for(const axis of ['x','y']){
          const first=edge[axis]-origin[axis],second=returning[axis]-edge[axis]
          if(first*second<0&&Math.min(Math.abs(first),Math.abs(second))>1){
            lane={axis,[out]:round(first),[back]:round(second),tick:i+1,reversed:true}
            break
          }
        }
      }
      if(lane)break
    }
  }
  return {lane:lane??null,jump:{rise:round(peak),landed}}
}

function pursuit(idle,axis){
  const hit=idle.firstHit
  if(!hit||!axis)return {hit:hit??null,status:'unmeasured'}
  const forward=axis==='x'?'y':'x'
  const gaps=idle.frames.map(f=>f.rabbit&&f.wolves.length?
    Math.min(...f.wolves.map(w=>Math.abs(w[forward]-f.rabbit[forward]))):null)
  const at=hit.tick-1
  const window=Math.min(HZ,at,gaps.length-at-2)
  // Ignore a one-frame flash and any terminal overlay. Compare typical gaps
  // on either side of the event. This is a visual diagnostic, not world units.
  const before=gaps.slice(at-window,at).filter(Number.isFinite)
  const after=gaps.slice(at+1,at+1+window).filter(Number.isFinite)
  if(window<3||Math.min(before.length,after.length)<3)return {hit,status:'unmeasured'}
  const a=median(before),b=median(after)
  return {hit,axis:forward,beforePx:round(a),afterPx:round(b),window,status:b<a-1?'closer':'no sustained reduction'}
}

function replay(game,checkpoints){
  if(game.format!=='2d')throw Error('Expected Creative 2D')
  const composition=readComposition(game)
  const proofInputs=[...checkpoints].reverse().flatMap(m=>m.proofs?.map(p=>p.note?.split(' · tick ')[0])??[])
  const recipes=[...new Set([...proofInputs,...(composition?.tests??[]).map(t=>t.actions),'left','right','a'])]
    .filter(s=>typeof s==='string'&&s.length<=200&&inputs(s)?.some(step=>step.bits&255))
  const horizon=60*HZ
  const idle=run(game,'wait',horizon,true)
  const attempts=recipes.map(route=>run(game,route,horizon).route)
  const win=attempts.find(t=>t.status==='won')
  const winner=win&&run(game,win.actions,horizon,true)
  const keys=controls(game,idle)
  const view={idle:visibility(idle),winner:winner?visibility(winner):null}
  const pressure=pursuit(idle,keys.lane?.axis)
  const checks={
    laneChange:!!keys.lane,jumpAndLand:keys.jump.landed,
    rabbitAndWolves:!!winner&&[view.idle,view.winner].every(v=>v.frames>0&&v.withWolf===v.frames&&v.maxVisibleWolves>=2),
    wolvesCloseAfterHit:pressure.status==='closer',
    idleDefeat:idle.route.status==='lost',
    playerWin:idle.route.status==='lost'&&!!win&&win.tick===winner.route.tick&&winner.route.status==='won',
    rabbitInView:!!winner&&[view.idle,view.winner].every(v=>v.frames>0&&v.rabbit===v.frames),
  }
  return {ok:Object.values(checks).every(Boolean),checks,horizonSeconds:seconds(horizon),
    idle:idle.route,win:win??null,controls:keys,visibility:view,pursuit:pressure,attempts}
}

export function checkRabbit(game,report,requireFresh=false){
  const history=summarize(report)
  try{
    if(!game)throw Error('The build did not save a game for replay.')
    const gameplay=replay(game,report.checkpoints??[])
    const warnings=[]
    if(gameplay.pursuit.status!=='closer')warnings.push('Sustained pursuit distance reduction was not confirmed.')
    return {history,gameplay,warnings,ok:gameplay.ok&&(!requireFresh||history.onePrompt)}
  }catch(error){
    return {ok:false,history,error:error.message.slice(0,300)}
  }
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [tag,option]=process.argv.slice(2)
  if(!/^[a-z0-9-]{1,20}$/.test(tag??'')||process.argv.length>5||option&&option!=='--require-fresh')
    throw Error('Use node scripts/rabbit-replay.mjs <tag> [--require-fresh]')
  const file=fileURLToPath(new URL('../local-report/quality/early-draft-'+tag,import.meta.url))
  const read=suffix=>JSON.parse(readFileSync(file+suffix+'.json','utf8'))
  const report=read('')
  const game=existsSync(file+'-game.json')?read('-game'):null
  const output={tag,...checkRabbit(game,report,option==='--require-fresh')}
  writeFileSync(file+'-replay-check.json',JSON.stringify(output,null,2)+'\n')
  console.log(JSON.stringify({...output,gameplay:output.gameplay&&{...output.gameplay,attempts:undefined}}))
  if(!output.ok)process.exitCode=1
}
