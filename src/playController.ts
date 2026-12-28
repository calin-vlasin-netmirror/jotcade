import {controller} from './creative/gamepad'
export function keys(pad:ReturnType<typeof controller>,fps:boolean){
  const result=new Set<string>()
  if(!pad)return result
  const {x,y,turn,look,bits,jump,reload,fire}=pad
  if(x<-.35)result.add('KeyA')
  if(x>.35)result.add('KeyD')
  if(y<-.35)result.add('KeyW')
  if(y>.35)result.add('KeyS')
  if(fps){
    if(turn<-.35)result.add('ArrowLeft')
    if(turn>.35)result.add('ArrowRight')
    if(look>.35)result.add('ArrowUp')
    if(look<-.35)result.add('ArrowDown')
    if(reload)result.add('KeyR')
  }
  if(fire)result.add('KeyF')
  if(jump)result.add('Space')
  if(bits&32)result.add('KeyX')
  return result
}
// Creative reads the device directly. Bridge standard pads for Runner and World only.
export function installController(){
  let previous=new Set<string>(),target:HTMLElement|undefined
  // Embedded players accept only keys from inside their own panel. Send them
  // from the player and let them bubble to the listeners on window.
  function send(type:string,code:string){
    (target?.isConnected?target:window).dispatchEvent(new KeyboardEvent(type,{code,bubbles:true,cancelable:true}))
  }
  function set(next:Set<string>){
    for(const code of previous)if(!next.has(code))send('keyup',code)
    for(const code of next)if(!previous.has(code))send('keydown',code)
    previous=next
  }
  let frame=0
  function poll(){
    const pad=document.hasFocus()&&!document.hidden?controller():undefined
    const player=pad&&document.querySelector<HTMLElement>('.player.active')
    if(player&&!document.querySelector('dialog[open],[role=dialog],input:focus,textarea:focus')&&
      (player.classList.contains('world-player')||player.querySelector('[data-testid=game]'))){
      if(player!==target){
        set(new Set())
        target=player
      }
      set(keys(pad,player.dataset.maze==='true'))
    }else if(previous.size)set(new Set())
    frame=requestAnimationFrame(poll)
  }
  const reset=()=>set(new Set())
  window.addEventListener('blur',reset)
  if(typeof navigator.getGamepads==='function')poll()
  return ()=>{cancelAnimationFrame(frame);window.removeEventListener('blur',reset);reset()}
}
