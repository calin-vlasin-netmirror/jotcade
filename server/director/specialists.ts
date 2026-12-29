import {createFree} from '../../src/creative/free/game'
import {maxDrawCommands,type DrawCommand} from '../../src/creative/free/api'
import {inputs,type Interaction} from '../../src/creative/interactions'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {CreativeProject} from '../../src/creative/types'
import type {DirectorRole,GameDesign} from '../../src/director/types'
import {PreviewError} from '../openai'
import {libraryGroups} from '../../src/models3d/names'

// These same responsibilities travel to the engineer and independent model
// reviewer. Evidence below comes from the VM, never from the role's prose.
const tasks:Record<DirectorRole,string>={
  director:'Preserve the approved runtime and check every explicit creator replay.',
  design:'Trace a path from the opening to the intended ending. Never shorten or fake the goal to pass.',
  gameplay:'Implement a real input-triggered effect. Provide a deterministic replay that checks the changed state.',
  level:'Keep the route clear. Identify the playable stage at spawn and any transitions in the test route.',
  ai:'Implement agent behavior in simulation. Sample enemy positions without player input and review reaction triggers.',
  art:'Draw the playable subjects distinctly. Check opening draw primitives and palette before browser review.',
  audio:'Honor channel exclusions. Check music and emitted cues from spawn and on the tested action.',
  qa:'Replay the composition tests from independent starts. Flag any missing or unverified result.',
  performance:'Keep the first scene and action within the draw command budget. Sample interpreter draw work.',
}

export function assignments(design:GameDesign,index:number){
  const required=new Set<DirectorRole>(['director','design','gameplay','qa',...design.steps[index].roles])
  return design.roles.filter(item=>required.has(item.role)).map(item=>({...item,task:tasks[item.role]}))
}

function enemyPositions(commands:DrawCommand[]){
  return commands.flatMap(({op,args})=>
    (op==='model'||op==='sprite')&&(args[0]==='enemy'||args[0]==='wolf'||libraryGroups.monsters.includes(String(args[0])))?[args.slice(1,op==='model'?4:3).join(',')]:[]).sort()
}

// Sample only when these roles own part of this build. Work is bounded
// independently of the generated program and of the number of replay tests.
function sample(game:CreativeProject,report:PlaytestReport,roles:Set<DirectorRole>){
  const sim=createFree(game)
  const opening=sim.frame().commands
  const origin=enemyPositions(opening)
  const stages=new Set([sim.currentStage()])
  const tracks=new Set<string>()
  const cues=new Set<string>()
  let peak=opening.length,drawWork=sim.drawCost(),work=drawWork,agentMoved=false,frames=1
  if(sim.state.track)tracks.add(sim.state.track.style)
  function measure(run:typeof sim,bits?:number){
    if(run.state.status!=='running'||work>=2_000_000)return false
    work+=run.step(bits)
    report.ticks++
    stages.add(run.currentStage())
    const cue=run.takeCue()
    if(cue)cues.add(cue)
    if(run.state.track)tracks.add(run.state.track.style)
    return true
  }
  function render(run:typeof sim){
    const commands=run.frame().commands
    frames++
    work+=run.drawCost()
    peak=Math.max(peak,commands.length)
    drawWork=Math.max(drawWork,run.drawCost())
    return commands
  }
  if(roles.has('ai')&&origin.length){
    report.runs++
    for(let i=0;i<30&&measure(sim);i++){
      if(i%10===9||sim.state.status!=='running'){
        const current=enemyPositions(render(sim))
        if(origin.length===current.length&&origin.some((point,k)=>point!==current[k]))agentMoved=true
      }
    }
  }
  const route=report.combination?.tests.find(t=>t.passed&&inputs(t.actions)?.some(step=>step.bits&255))
  if(route&&work<2_000_000&&(roles.has('audio')||roles.has('level')||roles.has('performance'))){
    const run=createFree(game)
    report.runs++
    for(const {bits,duration} of inputs(route.actions)!){
      for(let i=0;i<duration&&run.state.tick<120&&measure(run,bits);i++)
        if(!i||i===duration-1||run.state.tick%15===0||run.state.status!=='running')render(run)
    }
  }
  const colors=new Set(opening.flatMap(c=>c.args.filter(a=>typeof a==='string'&&/^#[\da-f]{6}$/i.test(a))))
  const objects=opening.filter(({op})=>!['text','worldLabel','sky','gradient','camera','clear','backdrop'].includes(op)).length
  return {stages:[...stages],palette:colors.size,objects,tracks:[...tracks],cues:cues.size,agentMoved,frames,peak,drawWork}
}

export function reviewRoles(game:CreativeProject,design:GameDesign,index:number,report:PlaytestReport,explicit:Interaction[]){
  const owners=assignments(design,index)
  const roles=new Set(owners.map(item=>item.role))
  const checks:PlaytestReport['checks']=[]
  const add=(owner:DirectorRole,passed:boolean,evidence:string)=>{
    if(roles.has(owner))checks.push({origin:'specialist',requirement:'Specialist · '+owner,status:passed?'matched':'unverified',evidence})
  }
  const tested=report.combination?.tests.filter(t=>t.passed&&t.ticks>0)??[]
  if(explicit.some((check,i)=>tested[i]?.actions!==check.actions||tested[i].field!==check.field))
    throw new PreviewError(422,'An explicit creator check could not be verified. Review the requested inputs.','playtest')
  add('director',true,design.format.toUpperCase()+' format confirmed. '+(explicit.length?explicit.length+' creator replays passed.':'No explicit creator replay requested.'))
  add('design',report.won,report.won?'A winning route ran in the simulation.':'No winning route observed. Check the ending manually.')
  // A passing "score = 0" after a keypress is not a measured effect. Only
  // VM comparisons carry proof origin. Prefer the specific named control.
  const effect=report.checks.findLast(c=>c.origin==='proof'&&c.status==='matched')
  add('gameplay',!!effect,effect?.evidence??'No player effect was verified against an input-removed replay.')
  const missing=report.checks.filter(c=>c.status==='unverified').length
  add('qa',!!tested.length&&!missing,tested.length+' deterministic checks passed. '+missing+' review items remain unverified.')
  if(owners.some(({role})=>['ai','art','level','performance','audio'].includes(role))){
    let scene:ReturnType<typeof sample>
    try{scene=sample(game,report,roles)}
    catch{throw new PreviewError(422,'A scene failed during the specialist replay. Check the opening and first inputs.','playtest')}
    add('level',true,'Sampled stage IDs · '+scene.stages.join(', ')+'. Full route coverage is not measured here.')
    add('art',scene.objects>0,scene.objects+' opening scene primitives and '+scene.palette+' color values. Browser review checks the rendered image.')
    add('ai',scene.agentMoved,scene.agentMoved?'Enemy draw positions changed without input. Check tactical behavior separately.':'No comparable enemy movement observed in the idle sample.')
    const suppressed=game.audio==='silent'&&!scene.tracks.length&&!scene.cues
    add('audio',suppressed||!!scene.cues||!!scene.tracks.length,suppressed?'Both audio channels are disabled.':
      'Sampled music · '+(scene.tracks.join(', ')||'none')+'. Distinct cues · '+scene.cues+'. Playback quality needs a listening test.')
    add('performance',scene.peak<=maxDrawCommands,'Peak '+scene.peak+'/'+maxDrawCommands+' commands across '+scene.frames+
      ' sampled frames. Peak interpreter draw cost '+scene.drawWork+'. Browser FPS unmeasured.')
  }
  if(checks.some(c=>c.status==='unverified'))report.status='partial'
  report.checks.push(...checks)
  return checks.filter(c=>c.status==='matched').map(c=>c.requirement.slice('Specialist · '.length)+' · '+c.evidence)
}
