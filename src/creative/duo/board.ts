import {freeRenderer} from '../free/render'
import {creativeRenderer} from '../renderer'
import {attachControls} from '../controls'
import {mixMap} from '../audioProfile'
import {preference,label} from '../free/rewards'
import {creativeSound} from '../sound'
import {scoreFor} from '../score'
import type {CreativeProject} from '../types'
import type {CreativeState} from '../physics'
import type {LoadedArtwork} from '../../loadArtwork'
import {packFree} from '../free/game'
import {keyboardBindings} from '../free/keyboard'
import {keyLetter,packLetter} from '../free/typing'
import {pack,HZ} from '../tape'
import type {DuoFrame} from './protocol'

const keys=keyboardBindings()
export function duoBoard(canvas:HTMLCanvasElement,project:CreativeProject,art:LoadedArtwork,send:(data:string)=>void,typing=false){
  const free=project.format?freeRenderer(canvas,project.format,false,art,project):null
  const fps=!free?creativeRenderer(canvas,project,false,art):null
  const sound=creativeSound(project.audio,mixMap(project),scoreFor(project))
  const locale=preference()
  let running=false,muted=false,x=480,y=270,previous:CreativeState|undefined,prior=-1,pending=0,touch:number|undefined
  const abort=new AbortController(),opt={signal:abort.signal},held=new Set<string>()
  const unlock=()=>{if(!muted)sound.unlock()}
  const pause=()=>{if(running)send('pause')}
  const controls=fps?attachControls(canvas,()=>running,pause,()=>send('resume'),unlock):null
  function button(key:string,down:boolean){
    if(down&&running){held.add(key);pending|=keys.get(key)??0;unlock()}
    else held.delete(key)
    controls?.set(key,down)
  }
  if(free){
    const physical=keyboardBindings(project.keyboard)
    const keyboard=(e:KeyboardEvent)=>{
      const down=e.type==='keydown'
      // Focus or modifiers can change between keydown and keyup, so a release
      // always counts. macOS sends no other keyup while Cmd is held.
      if(!down){
        if(e.key==='Meta')held.clear()
        else button(e.code,false)
      }
      if(e.metaKey||e.ctrlKey||e.altKey||!running||e.target instanceof HTMLInputElement)return
      const letter=typing&&down?keyLetter(e.key):''
      if(letter&&!(letter==='\r'&&e.target instanceof Element&&e.target.closest('button'))){
        e.preventDefault()
        if(!e.repeat||letter==='\b'){send(String(packLetter(letter)));unlock()}
        return
      }
      if(e.code==='KeyP'&&down&&!e.repeat)pause()
      if(physical.has(e.code)){
        // Cancel every repeat of a held key or the browser scrolls the page.
        e.preventDefault()
        if(down&&!e.repeat)button(e.code,true)
      }
    }
    window.addEventListener('keydown',keyboard,opt)
    window.addEventListener('keyup',keyboard,opt)
    window.addEventListener('blur',pause,opt)
    const point=(e:PointerEvent)=>{
      if(!running||touch!==undefined&&touch!==e.pointerId)return
      const r=canvas.getBoundingClientRect()
      x=(e.clientX-r.left)*960/r.width
      y=(e.clientY-r.top)*540/r.height
    }
    canvas.addEventListener('pointermove',point,opt)
    canvas.addEventListener('pointerdown',e=>{
      if(!running||touch!==undefined)return
      point(e)
      canvas.setPointerCapture(e.pointerId)
      canvas.focus({preventScroll:true})
      touch=e.pointerId
      pending|=128
      unlock()
    },opt)
    canvas.addEventListener('lostpointercapture',e=>{if(touch===e.pointerId)touch=undefined},opt)
  }
  const timer=setInterval(()=>{
    if(!running)return
    for(const key of held)pending|=keys.get(key)??0
    const bits=controls?pack(controls.sample()):packFree(pending|(touch!==undefined?128:0),x,y)
    pending=0
    if(bits!==prior||controls&&(bits&0x0fffc0))send(String(bits))
    prior=bits
  },1000/HZ)
  const observer=new ResizeObserver(()=>{free?.resize();fps?.resize()})
  observer.observe(canvas)
  return {
    button,
    active(value:boolean){
      running=value
      prior=-1
      if(!running){
        held.clear();pending=0;touch=undefined
        controls?.reset();sound.suspend()
      }
    },
    mute(value:boolean){muted=value;if(muted)sound.suspend();else unlock()},
    draw(m:DuoFrame){
      const {frame}=m
      if('commands' in frame){
        free?.draw(frame)
        if(running&&!muted)sound.frame(frame,{...m,stage:m.stage??1,spoken:m.spoken&&label(m.spoken,locale)},locale)
      }else if('hp' in frame){
        fps?.draw(frame)
        if(!muted&&previous)sound.update(frame,previous)
        previous=frame
      }
      canvas.dataset.tick=String(frame.tick)
    },
    dispose(){
      clearInterval(timer);abort.abort();observer.disconnect();controls?.dispose()
      free?.dispose();fps?.dispose();sound.close()
    },
  }
}
