import {assetKind,type DrawCommand,type FreeFrame} from './creative/free/api'
import {createFree} from './creative/free/game'
import {freeRenderer} from './creative/free/render'
import type {CreativeProject} from './creative/types'
import type {LoadedArtwork} from './loadArtwork'
import type {ArtEvidence,ArtRole} from './director/jobs'

// Categories describe renderer assets, not user text or arbitrary state names.
// Geometric primitives remain uncategorized. Vision reviews their silhouettes.
const subjects=new Map<string,ArtRole>([
  ['hero','player'],['diver','player'],['rabbit','player'],
  ['enemy','enemy'],['wolf','enemy'],['rock','obstacle'],['crate','obstacle'],
  ['coin','item'],['key','item'],['gem','item'],['potion','item'],['chest','item'],
  ['door','goal'],['lighthouse','goal'],
])
function role(command:DrawCommand,format:CreativeProject['format']){
  if(command.op!==(format==='3d'?'model':'sprite'))return
  return subjects.get(assetKind(String(command.args[0])))
}
type Pixels=Uint8ClampedArray
// Robust luminance spread on the playfield, excluding top/bottom HUD bands.
// Never use this as an absolute quality gate: e.g. dark stealth scenes.
function contrast(pixels:Pixels){
  const histogram=new Uint32Array(256)
  for(let i=0;i<pixels.length;i+=4)
    histogram[(54*pixels[i]+183*pixels[i+1]+19*pixels[i+2])>>8]++
  function quantile(fraction:number){
    let count=pixels.length/4*fraction
    for(let i=0;i<histogram.length;i++)if((count-=histogram[i])<=0)return i
    return 255
  }
  return quantile(.95)-quantile(.05)
}

// Hold the same camera, lights, time and occluders. A model behind the
// camera or fully covered by foreground contributes no stable pixels. A
// third render suppresses changing shaders and non-deterministic effects.
function contribution(before:Pixels,without:Pixels,after:Pixels){
  let count=0
  for(let i=0;i<before.length;i+=4){
    for(let j=i;j<i+3;j++){
      if(Math.abs(before[j]-after[j])<=3&&Math.abs(before[j]-without[j])>=16){
        count++
        break
      }
    }
  }
  return count
}

// Test the opening independently of live keyboard input. Later spawns and
// intentionally off-screen objects must not be treated as missing assets.
export function inspectArt(game:CreativeProject,artwork?:LoadedArtwork):ArtEvidence|undefined{
  if(!game.format||game.studio)return
  const sim=createFree(game)
  const canvas=document.createElement('canvas')
  canvas.width=480
  canvas.height=270
  const context=canvas.getContext('2d',{willReadFrequently:true})
  if(!context)return
  const view=freeRenderer(canvas,game.format,true,artwork,game)
  const render=(frame:FreeFrame)=>{
    view.draw(frame)
    return context.getImageData(0,24,480,222).data
  }
  const ticks:number[]=[],spreads:number[]=[]
  const measured=new Map<ArtRole,ArtEvidence['subjects'][number]>()
  try{
    let work=0
    for(const tick of [1,12,40,84]){
      while(sim.state.tick<tick&&sim.state.status==='running'&&work<1_500_000)work+=sim.step()
      if(work>=1_500_000||sim.state.status!=='running')break
      const frame=sim.frame()
      work+=sim.drawCost()+frame.commands.length*12
      if(work>=1_500_000)break
      const roles=frame.commands.map(command=>role(command,game.format))
      const baseline=render(frame)
      ticks.push(tick)
      spreads.push(contrast(baseline))
      for(const item of new Set(roles)){
        if(!item)continue
        const stats=measured.get(item)??{role:item,drawn:0,visible:0,peakPixels:0,seenAt:[] as number[]}
        const without=render({...frame,commands:frame.commands.filter((_,i)=>roles[i]!==item)})
        const pixels=contribution(baseline,without,render(frame))
        stats.drawn++
        if(pixels>=8){stats.visible++;stats.seenAt.push(tick)}
        stats.peakPixels=Math.max(stats.peakPixels,pixels)
        measured.set(item,stats)
      }
    }
    if(!ticks.length)return
    return {ticks,contrast:Math.round(spreads.reduce((a,b)=>a+b,0)/ticks.length),subjects:[...measured.values()]}
  }finally{view.dispose()}
}
