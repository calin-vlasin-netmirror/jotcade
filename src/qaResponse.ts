import {inputs} from './creative/interactions'
import {createFree} from './creative/free/game'
import {freeRenderer} from './creative/free/render'
import type {CreativeProject} from './creative/types'
import type {LoadedArtwork} from './loadArtwork'
import type {ResponseProbe} from './director/jobs'

// QA bundle only. Two fresh sandboxes, the same seed, camera defaults,
// timestep and renderer. Repaint the control image to reject rendering noise.
export function comparePlayfield(game:CreativeProject,{actions,tick}:ResponseProbe,artwork?:LoadedArtwork){
  const steps=typeof actions==='string'&&actions.length<=200&&inputs(actions)
  if(!game.format||!steps||!Number.isInteger(tick)||tick<1||tick>600)throw Error('Invalid visual replay.')
  const active=createFree(game),idle=createFree(game)
  let used=false,work=0
  for(const {bits,duration} of steps){
    for(let n=0;n<duration&&active.state.tick<tick;n++){
      used ||= !!(bits&255)
      work+=active.step(bits)+idle.step()
      if(work>3_000_000||active.state.status!=='running'||idle.state.status!=='running')
        throw Error('Visual replay could not reach the sample.')
    }
    if(active.state.tick===tick)break
  }
  if(!used||active.state.tick!==tick||idle.state.tick!==tick)throw Error('Invalid sample tick.')
  const canvas=document.createElement('canvas')
  canvas.width=480
  canvas.height=270
  // The compact path uses the same drawFlat / WebGL scene as the player,
  // blitting synchronously so the drawing buffer cannot be discarded.
  const view=freeRenderer(canvas,game.format,true,artwork,game)
  const sample=(sim:typeof active)=>{
    const frame=sim.frame()
    view.draw({...frame,score:0,commands:frame.commands.filter(({op})=>
      op!=='text'&&op!=='worldLabel'&&(game.format!=='3d'||!['rect','sprite','triangle','line','circle'].includes(op)))})
    return canvas.getContext('2d')!.getImageData(0,24,480,222).data
  }
  try{
    const baseline=sample(idle),played=sample(active),control=sample(idle)
    let pixels=0
    for(let i=0;i<baseline.length;i+=4){
      for(let j=i;j<i+3;j++){
        if(Math.abs(baseline[j]-control[j])<=3&&Math.abs(played[j]-baseline[j])>=14){
          pixels++
          break
        }
      }
    }
    return {tick,pixels}
  }finally{view.dispose()}
}
