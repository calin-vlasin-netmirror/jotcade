import {HZ} from '../src/creative/tape'
import {inputs,runInteractions,type InteractionResult} from '../src/creative/interactions'
import type {CreativeProject} from '../src/creative/types'
import {providerInteraction,readProviderInteraction,type Interaction} from './creativeInteractions'

type Wire=Record<string,unknown>
const object=(v:unknown):v is Wire=>!!v&&typeof v==='object'&&!Array.isArray(v)

// Compare the actual physical tape, including automatic releases and pointer
// quantization. Text, command boundaries and trace groups can differ.
function path(actions:string){
  const moves=inputs(actions)
  if(!moves)return
  const tape:{bits:number;duration:number}[]=[]
  for(const {bits,duration} of moves){
    const tail=tape.at(-1)
    if(tail?.bits===bits)tail.duration+=duration
    else tape.push({bits,duration})
  }
  return JSON.stringify(tape)
}

export function sameInputs(left:string,right:string){
  const a=path(left)
  return !!a&&a===path(right)
}

// A common generated route uses all 600 ticks for waiting *after*
// pressing a control. Keep every input and cap only its final release.
// This suggestion is admissible only for an actual terminal event: if
// the event hasn't happened by the cap, it still fails in the simulator.
export function trimTerminalWait(candidate:Wire){
  const graph=candidate.composition
  if(candidate.result!=='project'||!object(graph)||!Array.isArray(graph.tests)||graph.tests.length>4)return
  const indexes:number[]=[]
  const tests=graph.tests.map((test:unknown,index:number)=>{
    if(!object(test)||test.op!=='eq'||test.value!==1||(test.field!=='won'&&test.field!=='lost')||
      !Array.isArray(test.actions)||test.actions.length<2||test.actions.length>16||readProviderInteraction(test))return test
    const last=test.actions.at(-1)
    if(typeof last!=='string'||!/^wait [1-9]\d{0,2}$/.test(last))return test
    const prefix=test.actions.slice(0,-1)
    const active=readProviderInteraction({...test,actions:prefix})
    const steps=active&&inputs(active.actions)
    if(!steps?.some(s=>s.bits&255))return test
    const wait=20*HZ-steps.reduce((sum,s)=>sum+s.duration,0)
    if(wait<1||wait>=Number(last.slice(5)))return test
    const adjusted={...test,actions:[...prefix,'wait '+wait]}
    if(!readProviderInteraction(adjusted))return test
    indexes.push(index)
    return adjusted
  })
  if(indexes.length)return {candidate:{...candidate,composition:{...graph,tests}},indexes}
}

export function sameCheck(t:Interaction,other:Interaction){
  return t.field===other.field&&t.op===other.op&&t.value===other.value&&sameInputs(t.actions,other.actions)
}

const statuses=['won','lost','running']
function bounds({op,value}:Interaction){
  return {
    low:op==='lt'||op==='lte'?-Infinity:value,
    high:op==='gt'||op==='gte'?Infinity:value,
    accepts:(n:number)=>op==='eq'?n===value:op==='gt'?n>value:op==='gte'?n>=value:op==='lt'?n<value:n<=value,
  }
}

function contradictory(a:Interaction,b:Interaction){
  const first=bounds(a),second=bounds(b)
  if(statuses.includes(a.field)&&statuses.includes(b.field)){
    return !statuses.some(status=>first.accepts(Number(a.field===status))&&second.accepts(Number(b.field===status)))
  }
  if(a.field!==b.field)return false
  const low=Math.max(first.low,second.low),high=Math.min(first.high,second.high)
  return low>high||low===high&&!(first.accepts(low)&&second.accepts(low))
}

// Two exclusive statuses or disjoint value ranges for the same command
// tape cannot both pass in a deterministic game. Keep both targets. The
// independent reviewer can propose different controls for the builder's
// mistaken input only, then the normal simulator and proof gates still run.
export function conflictingPrediction(tests:Interaction[],runs:InteractionResult[]){
  const misses=runs.flatMap((r,i)=>!r.passed?[i]:[])
  if(tests.length!==runs.length||misses.length!==1)return
  const index=misses[0],test=tests[index]
  if(!runs[index].outcome.startsWith('Observed '))return
  const other=tests.findIndex((t,i)=>i!==index&&sameInputs(t.actions,test.actions)&&contradictory(t,test))
  if(other>=0)return {index,other}
}

// A short generated check can end before a projectile arrives, a cooldown
// expires or movement reaches the destination. Only lengthen the last
// command or release it. Never change the target or invent a new button.
function timedPredictions(test:Interaction){
  const steps=inputs(test.actions)
  if(!steps)return []
  const remaining=20*HZ-steps.reduce((sum,s)=>sum+s.duration,0)
  if(remaining<1)return []
  const terminal=test.field==='lost'
  const active=steps.some(s=>s.bits&255)
  if(!active&&test.field!=='lost')return []
  const commands=providerInteraction(test).actions
  const last=commands.at(-1)!.split(' ')[0]
  // A reward at the end of a course may be many seconds after the
  // final user action. Keep the same input path and the same trial count.
  // Extend only an already released score prediction through the horizon.
  const extra=terminal||test.field==='score'&&last==='wait'?remaining:Math.min(remaining,HZ)
  const paths=new Set<string>()
  const extend=(by:number)=>{
    if(last==='tap'||/^[abc]$/.test(last)&&steps.at(-1)!.duration===1)paths.add(test.actions+';wait '+by)
    else paths.add([...commands.slice(0,-1),last+' '+(steps.at(-1)!.duration+by)].join(';'))
  }
  if(!terminal)extend(1)
  extend(extra)
  if(terminal&&last!=='wait')paths.add(test.actions+';wait '+extra)
  return [...paths].flatMap(actions=>readProviderInteraction({...test,actions:actions.split(';')})??[])
}

/** Optional reviewer evidence. One bounded batch per candidate, including
 * a same-duration idle control for each active suggestion. This cannot edit
 * pinned checks, increase a score, mark an outcome or authorize a repair. */
export function measuredPrediction(project:CreativeProject,tests:Interaction[],runs:InteractionResult[],inherited:Interaction[],
  frames:{ticks:number;status:string}[],probe:{runs:number;ticks:number}){
  const misses=runs.flatMap((r,i)=>r.passed?[]:[i])
  if(!project.format||tests.length!==runs.length||misses.length!==1)return
  const index=misses[0],goal=tests[index],run=runs[index],frame=frames[index]
  if(!frame||frame.status!=='running'||!run.ticks||frame.ticks!==run.ticks||run.actions!==goal.actions||
    run.field!==goal.field||!run.outcome.startsWith('Observed ')||inherited.some(t=>sameCheck(t,goal)))return
  // Existing win-route diagnostics already test continuations and idle.
  // Never turn a failed negative check into an unrelated positive one.
  if(goal.field==='lost'){
    if(goal.op!=='eq'||goal.value!==1)return
  }else if(!(goal.field==='score'||goal.field.startsWith('s.'))||
    !(goal.op==='gt'&&goal.value>=0||(goal.op==='eq'||goal.op==='gte')&&goal.value>0))return
  const choices=timedPredictions(goal)
  if(!choices.length)return
  const active=inputs(goal.actions)!.some(s=>s.bits&255)
  const batch:Interaction[]=[]
  for(const choice of choices){
    batch.push(choice)
    if(active){
      const ticks=inputs(choice.actions)!.reduce((n,s)=>n+s.duration,0)
      batch.push({...goal,actions:'wait '+ticks})
    }
  }
  const results=runInteractions(project,batch)
  for(const r of results){
    if(r.ticks)probe.runs++
    probe.ticks+=r.ticks
  }
  if(!results.every(r=>r.outcome.startsWith('Observed ')))return
  for(let i=0;i<results.length;i+=active?2:1){
    const result=results[i],idle=results[i+1]
    if(!result.passed||active&&(idle.passed||idle.ticks>result.ticks&&goal.field!=='lost'))continue
    const test=providerInteraction(batch[i])
    return 'Current replay reached the unchanged target at tick '+result.ticks+
      (active?' and idle did not.':' while idle.')+' Candidate retest '+JSON.stringify({index,test})+
      '. Verify timing against the request. Only return this retest for a mistaken builder estimate. Report actual defects.'
  }
}
