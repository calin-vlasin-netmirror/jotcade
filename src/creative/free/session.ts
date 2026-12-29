import type { CreativeProject } from '../types'
import {controller} from '../gamepad'
import {creativeSound} from '../sound'
import {scoreFor} from '../score'
import {mixMap} from '../audioProfile'
import type {StageEvents} from '../stageAudio'
import type {Callbacks} from '../session'
import {HZ,MAX_TICKS} from '../tape'
import type {FreeFrame} from './api'
import {label,localizedFrame,preference,type Locale} from './rewards'
import {packFree,validFreeTape,type FreeSnapshot} from './game'
import {keyboardBindings} from './keyboard'
import {dayNumber,keyLetter,packDay,packLetter,usesToday,usesTyping} from './typing'
import {freeRenderer} from './render'
import type {Outcome} from './daily'
import type {LoadedArtwork} from '../../loadArtwork'

type Handler=Callbacks&{onDialogue?:(line:string)=>void;onInput?:(mask:number)=>void;onOutcome?:(outcome:Outcome)=>void;phase:(paused:boolean)=>void;frame:(f:FreeFrame)=>void;fail:(error:string)=>void}
type Reply=StageEvents&{frame:FreeFrame;inputs:string;error?:string;outcome?:Outcome;look?:FreeSnapshot}
export function freeSession(project:CreativeProject,canvas:HTMLCanvasElement,resumeTape:string,muted:boolean,events:Handler,artwork?:LoadedArtwork){
  const bindings=keyboardBindings(project.keyboard)
  // In a game that reads typed keys a letter is a letter, never a button.
  const typing=usesTyping(project),letters:string[]=[]
  if(typing)for(const code of [...bindings.keys()])if(code.startsWith('Key'))bindings.delete(code)
  let dated=!!resumeTape||!usesToday(project)
  const view=freeRenderer(canvas,project.format!,false,artwork,project)
  const sound=creativeSound(project.audio,mixMap(project),scoreFor(project))
  const worker=new Worker(new URL('./free.worker.ts',import.meta.url),{type:'module'})
  const held=new Map<string,number>()
  const period=1000/HZ
  let pending=0,x=480,y=270,pointer:number|undefined
  let frame:FreeFrame|undefined,tape=resumeTape,last=tape.length
  // Another picture of the same moment, while the creator tries a color.
  let shown:FreeFrame|undefined
  let final:FreeSnapshot|undefined,answer:((state?:FreeSnapshot)=>void)|undefined
  let locale=preference()
  let stopped=false,paused=false,waiting=true,request=0,sent=performance.now(),stamp=sent,count=0
  let lastInput=0,startHeld=false
  function indicate(mask:number){
    if(import.meta.env.MODE==='qa'&&mask)canvas.dataset.lastInput=String(mask)
    if(!events.onInput||lastInput===mask)return
    lastInput=mask
    events.onInput(mask)
  }
  function unlock(){if(!muted&&!stopped&&!paused)sound.unlock()}
  function save(){
    if(frame&&tape.length>last){
      last=tape.length
      events.onSave?.(tape,frame)
    }
  }
  function pause(){
    if(paused||!frame||stopped)return
    paused=true;pending=0;held.clear();letters.length=0;pointer=undefined;indicate(0)
    sound.suspend()
    save()
    events.phase(true)
  }
  function resume(){
    if(!paused||stopped)return
    paused=false;stamp=sent=performance.now()
    if(shown)show()
    events.phase(false)
    canvas.focus({preventScroll:true})
    unlock()
  }
  function show(next?:FreeFrame){
    shown=next
    if(frame)view.draw(localizedFrame(shown??frame,locale))
  }
  function press(key:string,bits:number){
    if(!frame||paused||stopped)return
    if(bits){held.set(key,bits);pending|=bits;unlock()}
    else held.delete(key)
  }
  function sample(gamepad:number){
    if(!dated){dated=true;return packDay(dayNumber())}
    if(letters.length){indicate(0);return packLetter(letters.shift()!)}
    for(const v of held.values())pending|=v
    const input=packFree(pending|gamepad,x,y)
    indicate(input&255)
    pending=0
    return input
  }
  const listeners=new AbortController()
  const options={signal:listeners.signal}
  function onKey(e:KeyboardEvent){
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.target instanceof Element&&
       e.target.closest('dialog,textarea,input,select,[contenteditable=true],[role=textbox]'))return
    if(e.code==='KeyP'&&(!typing||paused)||e.code==='Escape'){
      if(!e.repeat){if(paused&&e.code==='KeyP')resume();else pause()}
      return
    }
    const letter=typing&&frame&&!paused?keyLetter(e.key):''
    if(letter&&!(letter==='\r'&&e.target instanceof Element&&e.target.closest('button,summary,a,[role=button]'))){
      e.preventDefault()
      if(letters.length<12&&(!e.repeat||letter==='\b')){letters.push(letter);unlock()}
      return
    }
    if(paused||!bindings.has(e.code)||e.repeat&&e.target!==canvas)return
    if(e.code==='Space'&&e.target instanceof Element&&e.target.closest('button,summary,[role=button]'))return
    e.preventDefault()
    if(!e.repeat)press(e.code,bindings.get(e.code)!)
  }
  window.addEventListener('keydown',onKey,options)
  // Focus or modifiers can change between keydown and keyup. Release just
  // that physical key even in Chat, without consuming the editor's events.
  window.addEventListener('keyup',e=>{
    if(bindings.has(e.code))held.delete(e.code)
  },{...options,capture:true})
  window.addEventListener('blur',pause,options)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()},options)
  function point(e:PointerEvent){
    if(pointer!==undefined&&pointer!==e.pointerId)return
    const r=canvas.getBoundingClientRect()
    if(!r.width||!r.height)return
    x=(e.clientX-r.left)*960/r.width
    y=(e.clientY-r.top)*540/r.height
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!frame||pointer!==undefined||paused||e.button!==0)return
    canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId)
    pointer=e.pointerId;point(e);press('pointer',128)
  },options)
  canvas.addEventListener('pointermove',point,options)
  function release(e:PointerEvent){
    if(pointer!==e.pointerId)return
    pointer=undefined;press('pointer',0)
  }
  canvas.addEventListener('pointerup',release,options)
  canvas.addEventListener('lostpointercapture',release,options)
  canvas.addEventListener('pointercancel',release,options)
  canvas.addEventListener('webglcontextlost',()=>fail('Graphics context lost. Try restarting.'),options)
  const observer=new ResizeObserver(()=>{
    if(!frame||!canvas.clientWidth)return
    view.resize();show(shown)
  })
  observer.observe(canvas)
  function stop(){
    stopped=true;listeners.abort()
    clearInterval(watchdog);cancelAnimationFrame(request)
    worker.terminate()
  }
  function fail(error:string){
    if(stopped)return
    stop();indicate(0);sound.close();events.fail(error)
  }
  const watchdog=window.setInterval(()=>{
    if(waiting&&!document.hidden&&performance.now()-sent>(frame?3500:14000))fail('Game took too long to respond.')
  },500)
  function loop(now:number){
    if(stopped)return
    // Sample Start even during pause. A held button must not resume the
    // game, toggle it behind Help or pull focus out of Studio's editor.
    const pad=controller()
    const start=pad?.start??false
    if(start&&!startHeld&&document.hasFocus()&&!document.hidden&&!document.querySelector('dialog[open]')&&
       canvas.closest('.free-player')?.contains(document.activeElement)){
      if(paused)resume()
      else pause()
    }
    startHeld=start
    if(!paused&&!waiting&&now-stamp>=period){
      count=Math.min(4,Math.floor((now-stamp)/period))
      stamp=Math.max(stamp+period*count,now-period)
      waiting=true;sent=now
      worker.postMessage(Array.from({length:count},()=>sample(pad?.bits??0)))
    }
    request=requestAnimationFrame(loop)
  }
  worker.onmessage=({data}:MessageEvent<Reply>)=>{
    if(stopped)return
    if(data.error){fail('Game stopped. '+data.error);return}
    if(!data.frame&&answer){answer(data.look);answer=undefined;return}
    final=data.look
    const {frame:next,inputs}=data
    if(!waiting||!next||!validFreeTape(inputs)||!Number.isInteger(next.tick)||next.tick>MAX_TICKS||
      tape.length+inputs.length!==next.tick*4||inputs.length>count*4||(count>0&&!inputs.length)){
      fail('Invalid simulation frame.');return
    }
    const first=!frame
    waiting=false;frame=next;tape+=inputs
    let missing=''
    try{missing=view.draw(localizedFrame(next,locale),data.cue,data.source)}catch{fail('Could not draw this frame. Check your project files.');return}
    events.frame(next)
    if(first){
      stamp=performance.now()
      events.onStarted?.()
      if(resumeTape||document.hidden)pause()
      else canvas.focus({preventScroll:true})
      request=requestAnimationFrame(loop)
    }else if(!paused){
      const spoken=data.spoken&&label(data.spoken,locale)
      if(spoken)events.onDialogue?.(spoken)
      if(!muted)sound.frame(next,{...data,cue:data.cue||missing,spoken},locale)
    }
    if(paused||tape.length-last>=HZ*5*4||next.status!=='running')save()
    if(next.status!=='running'){stop();indicate(0);if(data.outcome)events.onOutcome?.(data.outcome);events.onFinish?.(next.score,next.status==='won')}
  }
  worker.onerror=()=>fail('Game worker could not load. Please reload and try again.')
  worker.onmessageerror=()=>fail('Could not read the game frame.')
  worker.postMessage({project,resume:resumeTape})
  return {pause,resume,press,recording(maxTicks:number){
    if(!frame||!frame.tick||frame.tick>maxTicks)return
    return {tape,score:frame.score,status:frame.status}
  },language(value:Locale){locale=value;show(shown)},
    show,tape:()=>tape,
    /** The state behind the picture on the screen. */
    look(){
      if(stopped)return Promise.resolve(final)
      return new Promise<FreeSnapshot|undefined>(resolve=>{
        answer?.()
        answer=resolve
        worker.postMessage({look:true})
        setTimeout(()=>{if(answer===resolve){answer=undefined;resolve(undefined)}},3000)
      })
    },
    mute(value:boolean){muted=value;if(muted)sound.suspend();else unlock()},
    dispose(){stop();observer.disconnect();sound.close();view.dispose()}}
}
