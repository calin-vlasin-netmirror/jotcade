import { packMazeInput } from './maze'

// Keep movement compatible with the virtual stick. Looking is independent
// so the right thumb can rotate the camera while the left thumb moves.
export const mazeKeys:Record<string,number>={
  KeyS:1,KeyW:2,KeyA:4,KeyD:8,KeyR:16,KeyF:64,Space:64,
  ArrowLeft:128,ArrowRight:256,ArrowUp:512,ArrowDown:1024,
}

type Binding = {
  input:(key:string,mask:number)=>void
  active:()=>boolean
  pause:()=>void
}

export function mazeControls(canvas:HTMLCanvasElement,{input,active,pause}:Binding){
  let dx=0,dy=0,locked=false
  let drag:{id:number;x:number;y:number}|undefined
  const down=(e:PointerEvent)=>{
    if(!active() || e.button!==0)return
    e.preventDefault()
    if(e.pointerType==='mouse'){
      input('mouse',64)
      if(document.pointerLockElement===canvas)return
      // Drag-to-look remains available where pointer lock is not supported.
      try{void canvas.requestPointerLock?.()?.catch(()=>{})}catch{/* optional */}
    }
    if(!drag){
      drag={id:e.pointerId,x:e.clientX,y:e.clientY}
      // Capturing the mouse while a pointer-lock request is pending throws
      // in Chromium. Touch drags still need capture at the canvas edge.
      if(e.pointerType!=='mouse')canvas.setPointerCapture(e.pointerId)
    }
  }
  const add=(x:number,y:number,sensitivity:number)=>{
    dx=Math.max(-180,Math.min(180,dx+x*sensitivity))
    dy=Math.max(-80,Math.min(80,dy-y*sensitivity))
  }
  const move=(e:PointerEvent)=>{
    if(!active() || drag?.id!==e.pointerId || document.pointerLockElement===canvas)return
    add(e.clientX-drag.x,e.clientY-drag.y,Math.max(.2,160/canvas.clientWidth))
    drag.x=e.clientX
    drag.y=e.clientY
  }
  const relative=(e:MouseEvent)=>{
    if(document.pointerLockElement===canvas && active())add(e.movementX,e.movementY,.18)
  }
  const up=(e:PointerEvent)=>{
    if(e.pointerType==='mouse')input('mouse',0)
    if(drag?.id===e.pointerId)drag=undefined
  }
  const lock=()=>{
    const hadLock=locked
    locked=document.pointerLockElement===canvas
    if(locked && !active())document.exitPointerLock()
    if(hadLock && !locked && active())pause()
  }
  function reset(){
    drag=undefined
    dx=dy=0
    if(document.pointerLockElement===canvas)document.exitPointerLock()
  }
  function sample(mask:number){
    const axis=(plus:number,minus:number)=>Number(!!(mask&plus))-Number(!!(mask&minus))
    const consume=(n:number)=>Math.max(-15,Math.min(15,Math.round(n)))
    const yaw=consume(dx),pitch=consume(dy)
    dx-=yaw
    dy-=pitch
    return packMazeInput(axis(2,1),axis(8,4),yaw+axis(256,128)*4,pitch+axis(512,1024)*2,!!(mask&64),!!(mask&16))
  }
  const events=new AbortController()
  const options={signal:events.signal}
  canvas.addEventListener('pointerdown',down,options)
  canvas.addEventListener('pointermove',move,options)
  canvas.addEventListener('pointercancel',up,options)
  window.addEventListener('pointerup',up,options)
  document.addEventListener('mousemove',relative,options)
  document.addEventListener('pointerlockchange',lock,options)
  return {sample,reset,dispose:()=>{events.abort();reset()}}
}
