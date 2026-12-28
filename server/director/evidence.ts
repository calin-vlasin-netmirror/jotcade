import {createFree} from '../../src/creative/free/game'
import {inputs} from '../../src/creative/interactions'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {CreativeProject} from '../../src/creative/types'
import type {DesignMemory,GameDesign} from '../../src/director/types'
import {readBrief} from '../../src/creative/brief'
import {mechanicLabels,readComposition} from '../creativeComposition'
import {PreviewError} from '../openai'
import {visualMemory} from './visualMemory'

/** Snapshot.prior stores the raw input. Including it would "prove" controls
 * in a program that ignores every button, even on a fully static scene. */
function observable(sim:ReturnType<typeof createFree>){
  const {rows,ecs,level}=sim.snapshot()
  return JSON.stringify([sim.state.status,sim.state.score,level,rows,ecs])
}

function controlProbe(project:CreativeProject,report:PlaytestReport,witnessRoutes:string[],requireWin:boolean){
  const routes=report.combination?.tests.filter(t=>t.passed).map(t=>t.actions)??[]
  // Include successful proof routes. A tap on a specific object or a chord
  // can be the only valid interaction and may only appear in the review.
  const attempts=new Set([...witnessRoutes,...routes,'right 4;up 4;left 4;down 4;a;wait;b;wait;c;tap 480 270'])
  let work=0,change=0
  for(const route of attempts){
    const steps=inputs(route)
    if(!steps||!steps.some(s=>(s.bits&255)!==0))continue
    const active=createFree(project),idle=createFree(project)
    report.runs+=2
    for(const {bits,duration} of steps){
      for(let n=0;n<duration&&active.state.status==='running';n++){
        work+=active.step(bits)
        report.ticks++
        if(idle.state.status==='running'){
          work+=idle.step()
          report.ticks++
        }
        if(work>=3_000_000)return {change}
        if(!change&&(n===0||n===duration-1||active.state.status!=='running'||idle.state.status!=='running')&&
          observable(active)!==observable(idle))change=active.state.tick
        if(change&&!requireWin)return {change}
      }
      if(active.state.status!=='running'||idle.state.status==='won')break
    }
    if(active.state.status==='won'&&idle.state.status!=='won')return {change,victory:active.state.tick}
  }
  return {change}
}

/** Repeat the checkpoint gates against the candidate, never against the
 * historical report. A partial QA review stays partial even on gate success. */
export function verifyGates(project:CreativeProject,design:GameDesign,index:number,report:PlaytestReport,witnessRoutes:string[]=[],reviewRoutes:string[]=[]){
  const steps=design.steps.slice(0,index+1)
  const gates=new Set(steps.map(step=>step.check??'play'))
  if(!report.runs||!report.ticks||report.combination?.tests.some(t=>!t.passed))
    throw new PreviewError(422,'A replay could not finish. Try a shorter interaction in the current step.','playtest')
  const measured:string[]=[]
  let controlEvidence:string|undefined
  // A legacy win gate without a proofs array can pass on a timer alone.
  // Keep explicitly passive play-only projects and visual edits supported.
  if(gates.has('controls')||gates.has('win')||witnessRoutes.length){
    const legacyWin=report.won&&gates.has('win')&&!steps.some(s=>s.check==='win'&&s.proofs)
    let replay:ReturnType<typeof controlProbe>
    try{replay=controlProbe(project,report,legacyWin?[...witnessRoutes,...reviewRoutes]:witnessRoutes,legacyWin)}
    catch{throw new PreviewError(422,'The controls failed during replay. Check the active step and retry it.','playtest')}
    if(!replay.change)throw new PreviewError(422,'The control test found no change from idle play. Connect the required input to a real game effect and supply a short replay from spawn.','playtest')
    if(legacyWin&&!replay.victory)throw new PreviewError(422,'No player victory was confirmed against idle play. Supply a winning route from spawn that requires player input.','playtest')
    controlEvidence='Player input changed game state compared with idle play at tick '+replay.change+'.'
    measured.push(controlEvidence)
  }
  if(gates.has('win')&&!report.won)
    throw new PreviewError(422,'No victory was observed. Describe the route from the start to the goal for this step.','playtest')
  if(report.won)measured.push('A winning run was observed.')
  measured.unshift('Simulation ran for '+report.ticks+' ticks across '+report.runs+' runs.')
  report.checks.unshift(...measured.map(evidence=>({requirement:'Director replay',status:'matched' as const,evidence,
    ...(evidence===controlEvidence?{origin:'proof' as const}:{})})))
  return measured
}

function compact(items:string[],count:number,limit:number){
  const clean=items.map(item=>item.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g,' ').trim().slice(0,limit)).filter(Boolean)
  return [...new Set(clean)].slice(0,count)
}

/** Recaps also work for projects built outside Director. Never infer a pass
 * from a stored test, a file name or unverified design notes. */
export function recapProject(game:CreativeProject):DesignMemory{
  if(!game.format)throw new PreviewError(400,'Open a programmable 2D or 3D project.','unsupported')
  const graph=readComposition(game)
  const notes=readBrief(game.memory)
  const visual=visualMemory(game)
  return {
    title:game.title,format:game.format,objective:game.objective,
    ...(visual?{visual}:{}),
    decisions:compact([notes.brief,notes.notes],2,360),
    mechanics:compact(graph?mechanicLabels(graph).map(m=>m.label):game.scripts.slice(3).map(f=>f.id),24,120),
    verified:[],
  }
}

export function checkpointMemory(game:CreativeProject,design:GameDesign,index:number,prior:DesignMemory|undefined,
  report:PlaytestReport,measured:string[],inferred=false):DesignMemory{
  const recap=recapProject(game)
  // Automatic plans contain only verbatim creator quotations in constraints.
  // Unapproved design defaults must not override saved creator decisions.
  const decisions=inferred?[...design.constraints,...prior?.decisions??[]]:[
    'Controls · '+design.controls,'Art · '+design.art,'Audio · '+design.audio,
    'Step · '+design.steps[index].title,...design.constraints,
    ...(prior?.decisions??[]).filter(d=>!/^(Controls|Art|Audio) · /.test(d)),
  ]
  // Keep only current evidence. A version may have intentionally changed
  // a score, control binding or ending after an earlier successful replay.
  const observations=report.combination?.tests.filter(t=>t.passed).map(t=>
    t.actions.slice(0,72)+' → '+(t.field.startsWith('s.')?'game state':t.field)+' · '+t.outcome)??[]
  // Older in-flight plans have no architecture. Keep the last approved intent
  // separate from measured evidence and the bounded list of recent decisions.
  const architecture=inferred?prior?.architecture:design.architecture??prior?.architecture
  return {...recap,...(architecture?{architecture}:{}),
    decisions:compact(decisions,16,360),verified:compact([...measured,...observations],12,240)}
}
