import {createFree,validFreeTape} from './free/game'
import type {FreeFrame} from './free/api'
import type {CreativeProject} from './types'
import {decode,HZ} from './tape'
import {parseInteraction,type Interaction,type InteractionResult} from './interactions'

// Preview input is already quantized by the player. Always use the exact tape
// for a regression, including pointer positions, release ticks and held keys.
export type Recording={tape:string;score:number;status:FreeFrame['status']}
export type LocalCheck=Interaction&{clip?:Recording}
export const captureLimit=20*HZ
export function recordedCheck(clip:Recording):LocalCheck{
  return {actions:'Recorded run ('+clip.tape.length/4+' ticks)',field:clip.status,op:'eq',value:1,clip}
}
export function localCheck(raw:unknown):LocalCheck|undefined{
  if(!raw||typeof raw!=='object'||!('clip' in raw))return parseInteraction(raw)
  const c=raw.clip as Recording
  if(!c||typeof c!=='object'||Object.keys(c).length!==3||!validFreeTape(c.tape)||!c.tape.length||c.tape.length>captureLimit*4||
    !Number.isInteger(c.score)||c.score<0||c.score>999999999||!['running','won','lost'].includes(c.status))return
  return recordedCheck({tape:c.tape,score:c.score,status:c.status})
}
export function playRecording(project:CreativeProject,c:Recording,observe:(frame:FreeFrame,mask:number,bits?:number)=>void):InteractionResult{
  const {actions,field}=recordedCheck(c)
  const result={ticks:0,actions,field,outcome:'',passed:false}
  let work=0,prior=0
  try{
    const sim=createFree(project)
    function sample(bits:number){
      const frame=sim.frame()
      work+=sim.drawCost()+12*frame.commands.length
      observe(frame,bits&255,bits)
    }
    sample(0)
    for(let n=0;n<c.tape.length&&sim.state.status==='running';n+=4){
      const bits=decode(c.tape,n)
      work+=sim.step(bits)
      const mask=bits&255
      result.ticks=sim.state.tick
      if(prior!==mask||result.ticks%15===0||n+4===c.tape.length||sim.state.status!=='running')sample(bits)
      prior=mask
      if(work>3000000)return {...result,outcome:'Simulation budget reached.'}
    }
    sim.snapshot()
    const {status,score,tick}=sim.state
    result.passed=status===c.status&&score===c.score&&tick===c.tape.length/4
    result.outcome='Observed '+status+' with '+score+' points. Expected '+c.status+' with '+c.score+' at tick '+c.tape.length/4+'.'
  }catch{result.outcome='Simulation or drawing error near tick '+result.ticks+'.'}
  return result
}
