import {Color,type HemisphereLight,type DirectionalLight} from 'three'
import type {ArtDirection} from '../graphicsDirector'

type Lights={ambient:HemisphereLight;key:DirectionalLight;rim:DirectionalLight}

// Hold the active panorama and weather light values for a single draw. Posters
// reuse a WebGL context, so even a failed capture must restore the entire rig.
export function directRig({ambient,key,rim}:Lights,render:()=>void){
  const top=new Color(),bottom=new Color(),sun=new Color(),edge=new Color(),tone=new Color()
  return (look?:ArtDirection,feedback=0)=>{
    if(!look){render();return}
    top.copy(ambient.color)
    bottom.copy(ambient.groundColor)
    sun.copy(key.color)
    edge.copy(rim.color)
    const intensity=rim.intensity
    try{
      // Chromatic ambient fill keeps even upward-facing floors in the same
      // scene as the rim. Neutral light used to wash the grade out on warm maps.
      const neon=look.id==='neon'
      ambient.color.lerp(tone.set(look.shadow),neon?.93:.49)
      tone.set(look.light)
      key.color.lerp(tone,neon?.94:.73)
      if(neon)key.color.multiplyScalar(.58)
      ambient.groundColor.lerp(tone.set(look.shadow),neon?.94:.60)
      rim.color.lerp(tone.set(look.goal),neon?.98:.79)
      rim.intensity=intensity*(neon?2.25:1.45)+feedback*.85
      render()
    }finally{
      ambient.color.copy(top)
      ambient.groundColor.copy(bottom)
      key.color.copy(sun)
      rim.color.copy(edge)
      rim.intensity=intensity
    }
  }
}

// A gentle half-second response to a score increase. Time follows the game,
// so paused previews, playback speeds and skipped frames stay consistent.
export function scoreLight(enabled:boolean){
  let score:number|undefined,last=-1,event=-100
  return (tick:number,value:number)=>{
    if(!enabled)return 0
    if(tick<last){event=-100;score=undefined}
    if(score!==undefined&&value>score)event=tick
    score=value
    last=tick
    return Math.max(0,1-(tick-event)/15)**2
  }
}

// Apply color to the background only. Front sprites, explicit object swatches,
// uploaded decoration, HUD and the readable outline of text remain untouched.
export function tintBackdrop(ctx:CanvasRenderingContext2D,look:ArtDirection,feedback:number){
  const wash=ctx.createLinearGradient(210,-30,520,555)
  wash.addColorStop(0,look.light+'60')
  wash.addColorStop(.48,look.light+'06')
  wash.addColorStop(1,look.shadow+'92')
  ctx.fillStyle=wash
  ctx.fillRect(0,0,960,540)
  if(feedback>0){
    ctx.save()
    ctx.globalAlpha=.22*feedback
    const flare=ctx.createRadialGradient(480,265,170,480,265,550)
    flare.addColorStop(0,look.goal+'00')
    flare.addColorStop(1,look.goal)
    ctx.fillStyle=flare
    ctx.fillRect(0,0,960,540)
    ctx.restore()
  }
  return feedback>0?2:1
}
