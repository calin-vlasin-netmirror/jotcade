import {createFree} from './free/game'
import {localCheck,type Recording} from './recording'
import {decode} from './tape'
import type {CreativeProject} from './types'

// Each encoded sample is exactly four characters, including pointer coordinates.
// Presenting fewer frames on a slow device must never skip a simulation step.
export function highlightReplay(project:CreativeProject,clip:Recording){
  if(!localCheck({clip})||!project.format)throw Error('Invalid recording')
  const {tape,score,status}=clip
  const length=tape.length/4
  const sim=createFree(project)
  let work=0
  return {length,frame(tick:number){
    if(!Number.isInteger(tick)||tick<sim.state.tick||tick>length)throw Error('Invalid replay position')
    while(sim.state.tick<tick){
      if(sim.state.status!=='running')throw Error('Recorded run ended early')
      work+=sim.step(decode(tape,sim.state.tick*4))
    }
    const frame=sim.frame()
    work+=sim.drawCost()+12*frame.commands.length
    if(work>30000000)throw Error('Replay exceeds simulation budget')
    if(tick===length&&(score!==frame.score||status!==frame.status))throw Error('Recorded result changed')
    return frame
  }}
}

export function highlightFormat(supports:(type:string)=>boolean){
  // No audio codec or audio track. MP4 is useful for browsers without WebM output.
  for(const type of ['video/webm;codecs=vp8','video/webm','video/mp4']){
    if(supports(type))return type
  }
}
