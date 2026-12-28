import type { CreativeInput } from './physics'
import {controller} from './gamepad'

export function attachControls(canvas:HTMLCanvasElement,active:()=>boolean,pause:()=>void,resume:()=>void,unlock:()=>void){
  let dx=0,dy=0,x=0,z=0,locked=false
  let speed=1,vertical=1
  const held=new Set<string>(),taps=new Set<string>()
  let drag:{id:number;x:number;y:number}|undefined
  function set(key:string,down:boolean){
    if(down&&active()){
      held.add(key)
      taps.add(key)
    }else held.delete(key)
  }
  function steer(right:number,forward:number){x=right;z=forward}
  function shift(a:number,b:number,sensitivity:number){
    dx=Math.max(-180,Math.min(180,dx+a*sensitivity*speed))
    dy=Math.max(-84,Math.min(84,dy-b*sensitivity*speed*vertical))
  }
  function reset(){
    dx=dy=x=z=0
    held.clear();taps.clear()
    drag=undefined
    if(document.pointerLockElement===canvas)document.exitPointerLock()
  }
  const abort=new AbortController(),options={signal:abort.signal}
  const listener=(e:KeyboardEvent)=>{
    const down=e.type==='keydown'
    // Focus or modifiers can change between keydown and keyup, so a release
    // always counts. macOS sends no other keyup while Cmd is held.
    if(!down){
      if(e.key==='Meta')held.clear()
      else set(e.code,false)
    }
    if(e.ctrlKey||e.altKey||e.metaKey)return
    if(e.target instanceof HTMLElement && (e.target.isContentEditable||
      e.target.closest('input,textarea,select,[role="dialog"]')))return
    if(down&&(e.code==='KeyP'||e.code==='Escape')){
      if(e.repeat)return
      if(active())pause()
      else if(e.code==='KeyP')resume()
      return
    }
    if(!active()||!['KeyW','KeyS','KeyA','KeyD','KeyE','KeyR','KeyF','Space',
      'ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.code))return
    // A held key repeats. Cancel every repeat or the browser scrolls the page.
    e.preventDefault()
    if(!down||e.repeat)return
    unlock()
    set(e.code,true)
  }
  window.addEventListener('keydown',listener,options)
  window.addEventListener('keyup',listener,options)
  window.addEventListener('blur',pause,options)
  window.addEventListener('pagehide',pause,options)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()},options)
  document.addEventListener('focusin',e=>{
    if(e.target instanceof HTMLElement&&e.target.closest('textarea,input,select,[role="dialog"]'))pause()
  },options)
  document.addEventListener('pointerlockchange',()=>{
    const was=locked
    locked=document.pointerLockElement===canvas
    if(locked&&!active())document.exitPointerLock()
    if(was&&!locked&&active())pause()
  },options)
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||!active())return
    e.preventDefault()
    unlock()
    canvas.focus({preventScroll:true})
    if(e.pointerType==='mouse'){
      set('mouse',true)
      if(document.pointerLockElement===canvas)return
      try{void canvas.requestPointerLock?.()?.catch(()=>{})}catch{/* Drag fallback. */}
    }
    if(drag)return
    if(e.pointerType!=='mouse')canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY}
  },options)
  document.addEventListener('mousemove',e=>{
    if(document.pointerLockElement===canvas&&active())shift(e.movementX,e.movementY,.165)
  },options)
  canvas.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId||!active()||document.pointerLockElement===canvas)return
    shift(e.clientX-drag.x,e.clientY-drag.y,Math.max(.19,148/canvas.clientWidth))
    drag.x=e.clientX;drag.y=e.clientY
  },options)
  function release(e:PointerEvent){
    if(drag?.id===e.pointerId)drag=undefined
    if(e.pointerType==='mouse')set('mouse',false)
  }
  window.addEventListener('pointerup',release,options)
  window.addEventListener('pointercancel',release,options)
  function sample():CreativeInput{
    const key=(k:string)=>held.has(k)||taps.has(k)
    const consume=(n:number)=>Math.max(-25,Math.min(25,Math.round(n*2)/2))
    const yaw=consume(dx),pitch=consume(dy)
    const pad=controller()
    dx-=yaw;dy-=pitch
    const v={
      forward:z+Number(key('KeyW'))-Number(key('KeyS'))-(pad?.y??0),
      right:x+Number(key('KeyD'))-Number(key('KeyA'))+(pad?.x??0),
      look:pitch+3*speed*vertical*(Number(key('ArrowUp'))-Number(key('ArrowDown'))+(pad?.look??0)),
      turn:yaw+4*speed*(Number(key('ArrowRight'))-Number(key('ArrowLeft'))+(pad?.turn??0)),
      jump:key('Space')||!!pad?.jump,fire:key('KeyF')||key('mouse')||!!pad?.fire,
      use:key('KeyE')||!!pad?.use,reload:key('KeyR')||!!pad?.reload,
    }
    taps.clear()
    return v
  }
  return {sample,reset,set,steer,aim(sensitivity:number,invert:boolean){
    speed=sensitivity;vertical=invert?-1:1
  },dispose(){abort.abort();reset()}}
}
