import {inputs} from './creative/interactions'
import {createFree} from './creative/free/game'
import {freeRenderer} from './creative/free/render'
import type {CreativeProject} from './creative/types'
import type {LoadedArtwork} from './loadArtwork'

export type AnimationProbe={actions:string;ticks:number[]}
export type AnimationPair={tick:number;active:string;idle:string}
const overlay=new Set(['rect','circle','line','triangle','sprite'])

// Only the isolated QA player exposes this replay. The caller can provide a
// bounded sequence of ordinary controls, never a frame, URL or game state.
export function animationFrames(game:CreativeProject,probe:AnimationProbe,artwork?:LoadedArtwork):AnimationPair[]{
  const {actions,ticks}=probe??{}
  const steps=typeof actions==='string'&&actions.length<=200&&inputs(actions)
  if(!game.format||!steps||!Array.isArray(ticks)||!ticks.length||ticks.length>6)
    throw Error('Invalid animation replay.')
  let last=0
  for(const tick of ticks){
    if(!Number.isInteger(tick)||tick<=last||tick>600)throw Error('Invalid animation sample.')
    last=tick
  }
  let length=0,used=false
  for(const {bits,duration} of steps){
    if(length<last&&bits&255)used=true
    length+=duration
  }
  if(length<last||!used)throw Error('Animation samples must cover a player input.')

  const active=createFree(game),idle=createFree(game)
  const canvas=document.createElement('canvas')
  canvas.width=480
  canvas.height=270
  const context=canvas.getContext('2d')
  if(!context)throw Error('Animation capture unavailable.')
  // The same compact renderer as jotcadeResponse, including actual WebGL
  // readback for 3D. Only use the artwork already loaded by the test player.
  const view=freeRenderer(canvas,game.format,true,artwork,game)
  const pairs:AnimationPair[]=[]
  let work=0
  function charge(cost:number){
    work+=cost
    if(work>3_000_000)throw Error('Animation replay exceeded its simulation budget.')
  }
  const capture=(sim:typeof active)=>{
    const frame=sim.frame()
    charge(sim.drawCost()+frame.commands.length*12)
    const commands=frame.commands.filter(({op})=>op!=='text'&&op!=='worldLabel'&&(game.format==='2d'||!overlay.has(op)))
    view.draw({...frame,score:0,commands})
    // Hide the same HUD bands excluded by the 2D playfield comparator.
    if(game.format==='2d'){
      context.clearRect(0,0,480,24)
      context.clearRect(0,246,480,24)
    }
    const data=canvas.toDataURL('image/jpeg',.82)
    if(!data.startsWith('data:image/jpeg;base64,')||data.length>192*1024)
      throw Error('Animation frame unavailable.')
    return data
  }
  try{
    for(const {bits,duration} of steps){
      for(let n=0;n<duration;n++){
        charge(active.step(bits)+idle.step())
        if(active.state.status!=='running'||idle.state.status!=='running')
          throw Error('Animation replay ended before the last sample.')
        const tick=ticks[pairs.length]
        if(active.state.tick===tick&&idle.state.tick===tick){
          pairs.push({tick,active:capture(active),idle:capture(idle)})
          if(tick===last)return pairs
        }
      }
    }
    throw Error('Animation replay missed a sample.')
  }finally{view.dispose()}
}
