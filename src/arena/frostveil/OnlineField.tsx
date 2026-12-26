import {useEffect,useLayoutEffect,useRef} from 'react'
import type {ArenaInput,ArenaState} from '../types'
import type {Artwork} from '../../artwork'
import {useArtwork} from '../../loadArtwork'
import type {LocalMotion} from '../net/motion'
import {roomVisualSeed} from '../net/protocol'
import {FrostAudio} from './audio'
import {graphics} from './climate'
import {mountField} from './field'
import {registerHeroModels} from './heroImport'
import {OnlineRound} from './onlineRound'
import {bound} from './round'
import './onlineField.css'

export type FieldControls={focus:()=>void;adjust:(factor:number)=>void}
type Props={
  state:ArenaState;room:string;seat:number|null;cast?:number;aim:(slot?:number)=>void
  send:(input:ArenaInput)=>void;muted:boolean;blocked:boolean;artwork?:Artwork
  controls:{current:FieldControls|null};fallback:()=>void
  motion?:LocalMotion
  feed?:{current:{room:string;receive:(state:ArenaState)=>void}|null}
}

export default function OnlineField(props:Props){
  const {seat,room,controls,artwork,feed}=props
  const canvas=useRef<HTMLCanvasElement>(null),overlay=useRef<HTMLCanvasElement>(null),map=useRef<HTMLCanvasElement>(null)
  const notice=useRef<HTMLSpanElement>(null),game=useRef<OnlineRound|null>(null)
  const latest=useRef(props),sound=useRef<FrostAudio|null>(null)
  const skins=useArtwork(artwork)
  useLayoutEffect(()=>{
    latest.current=props
    const round=game.current
    if(!round||round.seat!==props.seat)return
    round.aim=props.cast??-1
    round.blocked=props.blocked
    round.receive(props.state)
    sound.current?.setMuted(props.muted)
  })
  useEffect(()=>{
    const surface=canvas.current!,events=new AbortController()
    const audio=sound.current=new FrostAudio()
    let dispose:(()=>void)|undefined,timer:number|undefined,failed=false
    const fail=()=>{
      if(failed||events.signal.aborted)return
      failed=true
      latest.current.fallback()
    }
    const alert=(text:string)=>{
      if(!notice.current)return
      notice.current.textContent=text
      clearTimeout(timer)
      timer=window.setTimeout(()=>{if(notice.current)notice.current.textContent=''},1700)
    }
    try{
      const round=game.current=new OnlineRound(latest.current.state,seat,roomVisualSeed(room),
        input=>latest.current.send(input),alert,latest.current.motion)
      round.aim=latest.current.cast??-1
      round.blocked=latest.current.blocked
      // Optional socket fast path. receive() coalesces ticks, so a later
      // layout effect can safely deliver the same or a stale snapshot.
      if(feed)feed.current={room,receive:next=>round.receive(next)}
      registerHeroModels(round.state.spec,skins)
      controls.current={
        focus:()=>round.resetView(),
        adjust:factor=>{round.zoom=bound(round.zoom/factor,.62,1.85)}
      }
      const update=()=>{
        if(round.aim!==(latest.current.cast??-1))latest.current.aim(round.aim<0?undefined:round.aim)
      }
      audio.setMuted(latest.current.muted,false)
      audio.setBattle(true)
      const opts={signal:events.signal}
      document.addEventListener('visibilitychange',audio.visibility,opts)
      for(const key of ['pointerdown','keydown'] as const)window.addEventListener(key,()=>audio.unlock(),{...opts,capture:true})
      surface.addEventListener('webglcontextlost',fail,opts)
      dispose=mountField(round,surface,overlay.current!,map.current!,update,audio,graphics(),fail)
    }catch{fail()}
    return ()=>{
      clearTimeout(timer)
      events.abort()
      if(feed)feed.current=null
      controls.current=null
      game.current=null
      sound.current=null
      audio.dispose()
      dispose?.()
    }
  },[room,seat,controls,skins,feed])
  return <>
    <canvas ref={canvas} data-testid="arena-3d-canvas" data-seat={seat??'observer'} aria-hidden="true"/>
    <canvas ref={overlay} tabIndex={0} role="img" data-testid="arena-board" className="rf-webgl-overlay"
      aria-label={seat===null?'Spectator view. Drag to explore.':'3D battlefield. Tap to move or attack. Shift-drag to explore.'}/>
    <canvas ref={map} width={440} height={440} className="rf-radar" data-testid="arena-radar" aria-label="Minimap. Tap to move camera."/>
    <span ref={notice} role="status" className="rf-webgl-notice"/>
  </>
}
