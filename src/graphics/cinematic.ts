import type * as T from 'three'
import {adaptiveEnabled} from '../game3d/resolution'
import {graphicsLevel} from './preferences'
import {createFilm} from './film'

// Scripted scenes may run at 30 Hz. Do not mistake their cadence for a GPU
// problem or react to shader compilation, focus changes and paused frames.
export class FilmBudget{
  private previous=0
  private frames=0
  private elapsed=0
  private slow=0
  private fast=0
  private recovery=4000
  limited=false
  sample(time:number){
    const dt=time-this.previous
    this.previous=time
    if(dt>=250||dt<0){
      this.frames=this.elapsed=this.slow=this.fast=0
      return
    }
    if(dt<3)return
    this.frames++;this.elapsed+=dt
    if(this.elapsed<550)return
    const cost=this.elapsed/this.frames
    this.slow=cost>41?this.slow+this.elapsed:0
    this.fast=cost<35.8?this.fast+this.elapsed:0
    if(this.slow>=1400)this.limited=true
    if(this.limited&&this.fast>=this.recovery){
      this.limited=false;this.fast=0
      this.recovery=Math.min(this.recovery*2,30000)
    }
    this.elapsed=this.frames=0
  }
}

export function cinematic(device:T.WebGLRenderer,{compact,poster}:{compact:boolean,poster:boolean}){
  const supported=!poster&&device.extensions.has('EXT_color_buffer_float')
  let film:ReturnType<typeof createFilm>|undefined,ultra=false
  let budget=new FilmBudget()
  const canvas=device.domElement
  let prior=graphicsLevel(compact)
  function render(scene:T.Scene,camera:T.PerspectiveCamera,hud?:T.Mesh){
    const tier=graphicsLevel(compact)
    if(prior!==tier){budget=new FilmBudget();prior=tier}
    if(adaptiveEnabled())budget.sample(performance.now())
    const use=supported&&(tier==='High'||tier==='Ultra')&&(!budget.limited||!adaptiveEnabled())
      &&canvas.width*canvas.height<=5_000_000
    if(!poster){
      const label=use?tier:'Direct'
      if(canvas.dataset.film!==label)canvas.dataset.film=label
    }
    if(!use){
      film?.invalidate()
      if(film&&tier!=='High'&&tier!=='Ultra'){film.dispose();film=undefined}
      device.render(scene,camera);return
    }
    if(!film||ultra!==(tier==='Ultra')){
      film?.dispose()
      ultra=tier==='Ultra'
      film=createFilm(device,{ultra,arena:false})
    }
    // Render authored text and screen controls after resolving light. Render
    // the existing camera child in-place so its parent and layers survive.
    const drawHUD=hud?.visible
    if(drawHUD)hud!.visible=false
    try{film.render(scene,camera)}finally{if(drawHUD)hud!.visible=true}
    if(hud&&drawHUD){
      const clear=device.autoClear,reset=device.info.autoReset
      device.autoClear=false;device.info.autoReset=false
      try{device.render(hud,camera)}
      finally{device.autoClear=clear;device.info.autoReset=reset}
    }
  }
  return {render,dispose(){film?.dispose();film=undefined;if(!poster)delete canvas.dataset.film}}
}
