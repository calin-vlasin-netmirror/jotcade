import {HZ} from '../src/creative/tape'
import {inputs,type InteractionResult} from '../src/creative/interactions'
import {readProviderInteraction,type Interaction} from './creativeInteractions'

type Wire=Record<string,unknown>
const object=(v:unknown):v is Wire=>!!v&&typeof v==='object'&&!Array.isArray(v)
const path=(actions:string)=>JSON.stringify(inputs(actions))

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
  return t.field===other.field&&t.op===other.op&&t.value===other.value&&path(t.actions)===path(other.actions)
}

// Two exclusive statuses or different exact values for the same command
// tape cannot both pass in a deterministic game. Keep both targets. The
// independent reviewer can propose different controls for the builder's
// mistaken input only, then the normal simulator and proof gates still run.
export function conflictingPrediction(tests:Interaction[],runs:InteractionResult[]){
  const misses=runs.flatMap((r,i)=>!r.passed?[i]:[])
  if(tests.length!==runs.length||misses.length!==1)return
  const index=misses[0],test=tests[index]
  if(test.op!=='eq'||!runs[index].outcome.startsWith('Observed '))return
  const status=(t:Interaction)=>['won','lost','running'].includes(t.field)&&t.value===1
  const other=tests.findIndex((t,i)=>i!==index&&t.op==='eq'&&path(t.actions)===path(test.actions)&&
    (t.field===test.field?t.value!==test.value:status(t)&&status(test)))
  if(other>=0)return {index,other}
}
