import type {CreativeProject} from './types'
import {inputs,parseInteraction,runInteractions,type Interaction} from './interactions'
import type {FreeFrame} from './free/api'

type Variant={step:number;omitted:string;actions:string}
export type Observation=Variant&{ticks:number;score:number;status:FreeFrame['status']}

// Replace exactly one gesture with neutral input. Keep the synthetic release
// ticks between repeated presses, so a changed deadline isn't a hidden variable.
export function withoutGesture(actions:string):Variant[]{
  if(!parseInteraction({actions,field:'won',op:'eq',value:1}))return []
  const commands=actions.toLowerCase().split(';').map(s=>s.trim().replace(/ +/g,' '))
  const original=inputs(actions)!
  const duration=original.reduce((n,t)=>n+t.duration,0)
  const choices:Variant[]=[]
  for(const [i,omitted] of commands.entries()){
    if(omitted.startsWith('wait'))continue
    const copy=commands.slice()
    copy[i]='wait'
    const remaining=inputs(copy.join(';'))?.reduce((n,t)=>n+t.duration,0)
    if(!remaining||remaining>duration)continue
    if(remaining<duration)copy[i]+=' '+(duration-remaining+1)
    const result=copy.join(';')
    if(result.length<=200&&inputs(result))choices.push({step:i+1,omitted,actions:result})
  }
  // Include the beginning and end of a long route, not just the first moves.
  return choices.length<=4?choices:[0,1,2,3].map(i=>choices[Math.round(i*(choices.length-1)/3)])
}

// These are observations, never additional pass criteria. No generated
// code path or textual result is trusted. Always start each run from spawn.
export function checkVariations(project:CreativeProject,actions:string):Observation[]{
  if(!project.format)return []
  const variants=withoutGesture(actions)
  const tests:Interaction[]=variants.map(v=>({actions:v.actions,field:'won',op:'eq',value:1}))
  const seen:Observation[]=[]
  const trials=runInteractions(project,tests,undefined,undefined,(frame,i)=>{
    if(frame.tick)seen[i]={...variants[i],ticks:frame.tick,status:frame.status,score:frame.score}
  })
  return seen.filter((v,i)=>v.ticks===trials[i].ticks&&trials[i].outcome.startsWith('Observed '))
}
