import { attachControls } from './controls'
import { creativeRenderer } from './renderer'
import type {LoadedArtwork} from '../loadArtwork'
import { creativeSound } from './sound'
import { scoreFor } from './score'
import { HZ, MAX_TICKS, validCreativeTape } from './tape'
import type { CreativeState } from './physics'
import type { CreativeProject } from './types'

export type Callbacks={
  onStarted?:()=>void;onFinish?:(score:number,won:boolean)=>void
  onSave?:(tape:string,state:Pick<CreativeState,'tick'|'status'|'score'>)=>void
}
type Listener=Callbacks & {
  paused:(v:boolean)=>void; frame:(s:CreativeState)=>void;fail:(msg:string)=>void
}

export function session(project:CreativeProject,canvas:HTMLCanvasElement,resumeTape:string,muted:boolean,handlers:Listener,artwork?:LoadedArtwork){
  let current:CreativeState|undefined,prior:CreativeState|undefined
  let stopped=false,paused=false,busy=true,animation=0,lastSave=resumeTape.length/4
  let tape=resumeTape,count=0,stamp=performance.now(),sent=stamp,arrived=stamp
  const period=1000/HZ
  const view=creativeRenderer(canvas,project,false,artwork)
  const sound=creativeSound(undefined,[],scoreFor(project))
  const worker=new Worker(new URL('./creative.worker.ts',import.meta.url),{type:'module'})
  const controls=attachControls(canvas,()=>!!current&&!stopped&&!paused,pause,resume,unlock)
  const observer=new ResizeObserver(()=>{
    if(!current)return
    view.resize();view.draw(current)
  })
  observer.observe(canvas)
  function unlock(){if(!muted&&!paused&&!stopped)sound.unlock()}
  function save(){
    if(current&&current.tick>lastSave){
      lastSave=current.tick
      handlers.onSave?.(tape,current)
    }
  }
  function pause(){
    if(!current||paused||stopped)return
    paused=true
    controls.reset()
    sound.suspend()
    save()
    handlers.paused(true)
  }
  function resume(){
    if(!current||stopped||!paused)return
    paused=false
    handlers.paused(false)
    stamp=sent=performance.now()
    prior=undefined
    canvas.focus({preventScroll:true})
    unlock()
  }
  function halt(){
    stopped=true
    window.clearInterval(watchdog)
    cancelAnimationFrame(animation)
    controls.dispose()
    worker.terminate()
    canvas.removeEventListener('webglcontextlost',contextLost)
  }
  function fail(message:string){
    if(stopped)return
    halt();sound.close()
    handlers.fail(message)
  }
  const watchdog=window.setInterval(()=>{
    if(busy&&!document.hidden&&performance.now()-sent>(current?3500:14000))
      fail('The game stopped responding. Try restarting.')
  },500)
  function contextLost(){fail('The graphics context was lost. Close other tabs and try again.')}
  canvas.addEventListener('webglcontextlost',contextLost)
  function loop(now:number){
    if(stopped)return
    if(current&&!paused){
      if(prior){
        const t=Math.min(1,Math.max(0,(now-arrived)/period))
        view.draw(current,prior,t)
        if(t===1)prior=undefined
      }
      if(!busy&&now-stamp>=period){
        count=Math.min(4,Math.floor((now-stamp)/period))
        stamp=Math.max(stamp+period*count,now-period)
        busy=true;sent=now
        worker.postMessage(Array.from({length:count},()=>controls.sample()))
      }
    }
    animation=requestAnimationFrame(loop)
  }
  worker.onmessage=({data}:MessageEvent<{frame:CreativeState;inputs:string}|null>)=>{
    if(stopped)return
    const f=data?.frame
    if(!busy||!f||!validCreativeTape(data?.inputs)||!Number.isInteger(f.tick)||f.tick>MAX_TICKS||
      (f.tick-tape.length/4)*4!==data.inputs.length||data.inputs.length>count*4||
      (count>0&&!data.inputs.length)||!Number.isFinite(f.x+f.z+f.y+f.pitch+f.yaw)||
      !Number.isInteger(f.score)||!['running','won','lost'].includes(f.status)||
      f.entities.length!==project.scenes.find(scene=>scene.id===f.scene)?.entities.length){
      fail('This game could not run. Check the project rules or try a new game.')
      return
    }
    busy=false
    tape+=data.inputs
    prior=current;current=f
    arrived=performance.now()
    if(!prior||paused||f.status!=='running')view.draw(f)
    handlers.frame(f)
    if(!prior){
      handlers.onStarted?.()
      stamp=arrived
      if(document.hidden||resumeTape)pause()
      else canvas.focus({preventScroll:true})
      animation=requestAnimationFrame(loop)
    }else if(!paused&&!muted)sound.update(f,prior)
    if(f.tick-lastSave>=HZ*5||paused||f.status!=='running')save()
    if(f.status!=='running'){
      halt()
      handlers.onFinish?.(f.score,f.status==='won')
    }
  }
  worker.onerror=()=>fail('The simulation could not load. Check your connection and try again.')
  worker.onmessageerror=()=>fail('The simulation sent an unreadable frame.')
  worker.postMessage({project,resume:resumeTape})
  return {pause,resume,steer:controls.steer,button(key:string,down:boolean){
    if(down)unlock()
    controls.set(key,down)
  },configure(options:{volume:number;sensitivity:number;invert:boolean}){
    controls.aim(options.sensitivity/100,options.invert)
    sound.level(options.volume/100)
  },mute(on:boolean){
    muted=on
    if(muted)sound.suspend()
    else unlock()
  },dispose(){
    halt();observer.disconnect();view.dispose();sound.close()
  }}
}
