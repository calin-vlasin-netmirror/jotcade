import {directionSample} from '../server/director/controlRegression'
import {createFree,packFree} from './creative/free/game'
import {freeRenderer} from './creative/free/render'
import type {CreativeProject} from './creative/types'
import type {FreeFrame} from './creative/free/api'
import type {LoadedArtwork} from './loadArtwork'

export type DirectionReading={
  tick:number;tracking:boolean;left:number;right:number
  leftPixels:number;rightPixels:number;distinctPixels:number
}
export type DirectionEvidence={before:DirectionReading[];after:DirectionReading[];leftInput:number;rightInput:number}

// A direction arrow in a HUD or a changing label is not movement. Use the
// compact player renderer, including WebGL, to check the playfield itself.
function compare(a:Uint8ClampedArray,b:Uint8ClampedArray,idle:Uint8ClampedArray,repeat:Uint8ClampedArray){
  let pixels=0
  for(let i=0;i<a.length;i+=4){
    for(let channel=i;channel<i+3;channel++){
      if(Math.abs(idle[channel]-repeat[channel])<=3&&Math.abs(a[channel]-b[channel])>=14){
        pixels++
        break
      }
    }
  }
  return pixels
}

// Repeat the two masks received by the live player from fresh spawns with
// identical clocks. The previous game can only be supplied by the worker.
// Pixels stay in the isolated page. Only bounded measurements leave it.
export function measureDirections(game:CreativeProject,prior:CreativeProject,leftInput:number,rightInput:number,artwork?:LoadedArtwork):DirectionEvidence|undefined{
  if(leftInput!==1||rightInput!==2||!game.format||prior?.format!==game.format)return
  const canvas=document.createElement('canvas')
  canvas.width=480
  canvas.height=270
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  if(!ctx)return
  let work=0
  function charge(cost:number){
    work+=cost
    if(work>3_000_000)throw Error('Direction replay exceeded its simulation budget.')
  }
  function sample(project:CreativeProject){
    const runs=[0,leftInput,rightInput].map(mask=>({sim:createFree(project),bits:packFree(mask)}))
    const view=freeRenderer(canvas,project.format!,true,artwork,project)
    const shots:DirectionReading[]=[]
    const spatial=project.format==='3d'
    const draw=(frame:FreeFrame)=>{
      const commands=frame.commands.filter(({op})=>op!=='text'&&op!=='worldLabel'&&
        (!spatial||!['rect','circle','line','triangle','sprite'].includes(op)))
      ctx!.clearRect(0,0,480,270)
      view.draw({...frame,commands,score:0})
      return ctx!.getImageData(0,24,480,222).data
    }
    try{
      for(let tick=1;tick<=9;tick++){
        for(const {sim,bits} of runs){
          charge(sim.step(bits))
          if(sim.state.status!=='running'||sim.state.tick!==tick)return
        }
        if(tick!==3&&tick!==9)continue
        const frames=runs.map(({sim})=>{
          const f=sim.frame()
          charge(sim.drawCost()+f.commands.length*12)
          return f
        })
        const delta=directionSample(frames,spatial,tick)
        if(!delta)return
        const [idle,left,right]=frames.map(draw)
        const repeat=draw(frames[0])
        shots.push({tick,tracking:delta.tracking,left:delta.left,right:delta.right,
          leftPixels:compare(left,idle,idle,repeat),rightPixels:compare(right,idle,idle,repeat),
          distinctPixels:compare(left,right,idle,repeat)})
      }
      return shots
    }finally{view.dispose()}
  }
  const before=sample(prior),after=before&&sample(game)
  if(before&&after)return {before,after,leftInput,rightInput}
}
