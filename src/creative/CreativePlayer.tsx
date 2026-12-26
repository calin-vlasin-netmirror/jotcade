import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type {LoadedArtwork} from '../loadArtwork'
import { AlarmClock, ChevronsUp, Crosshair, Hand, Heart, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react'
import type { CreativeProject, SceneFile } from './types'
import { HZ, MAX_TICKS } from './tape'
import type { CreativeState } from './physics'
import { session, type Callbacks } from './session'
import './creative-player.css'
import {MissionIntro} from './MissionIntro'
import {effectsOf} from './sceneTools'
import {readOptions,optionKey,standard,type FpsOptions} from './fpsOptions'
import {AdaptiveResolution} from '../game3d/AdaptiveResolution'
import {setGraphicsLevel} from '../graphics/preferences'
import {setAdaptiveResolution} from '../game3d/resolution'

function radar(view:HTMLCanvasElement,file:SceneFile,s:CreativeState){
  const c=view.getContext('2d')!
  const cells=Math.min(24,Math.max(file.map.length,file.map[0].length))
  const scale=view.width/cells
  const x0=Math.max(0,Math.min(file.map[0].length-cells,s.x-cells/2))
  const z0=Math.max(0,Math.min(file.map.length-cells,s.z-cells/2))
  c.setTransform(scale,0,0,scale,-x0*scale,-z0*scale)
  c.fillStyle='#0a1020'
  c.fillRect(x0,z0,cells,cells)
  c.fillStyle='#516480'
  for(let i=Math.floor(z0);i<z0+cells;i++)for(let j=Math.floor(x0);j<x0+cells;j++)
    if(file.map[i]?.[j]==='.')c.fillRect(j,i,1.02,1.02)
  for(const e of s.entities){
    if(!e.visible||e.open||e.kind==='light')continue
    c.fillStyle=e.kind==='guard'?'#ff4469':e.color
    if(e.kind==='door'||e.kind==='exit')c.fillRect(e.x-.44,e.z-.44,.88,.88)
    else{c.beginPath();c.arc(e.x,e.z,.285,0,Math.PI*2);c.fill()}
  }
  c.translate(s.x,s.z);c.rotate(s.yaw)
  c.fillStyle='#fff';c.strokeStyle='#060a1d';c.lineWidth=.12
  c.beginPath();c.moveTo(0,-.93);c.lineTo(.56,.45);c.lineTo(0,.24);c.lineTo(-.56,.45);c.closePath();c.stroke();c.fill()
}
function stats(s:CreativeState,scene:SceneFile){
  const action=s.entities.find(e=>e.id===s.focus&&e.visible)
  return {name:scene.name,health:s.hp,weapon:s.weapon,ammo:s.ammo,reserve:s.reserve,reloading:!!s.reload,
    detected:s.entities.some(e=>e.visible&&e.seen),hurt:s.tick-s.hurtAt<=6,
    focus:action?.label||action?.id||'',score:s.score,message:s.tick<s.until?s.message:'',
    seconds:Math.ceil((MAX_TICKS-s.tick)/HZ)}
}
const buttons=[['KeyF','Fire',Crosshair],['KeyE','Use',Hand],['Space','Jump',ChevronsUp],['KeyR','Reload',RotateCw]] as const
type Props=Callbacks & {project:CreativeProject;artwork?:LoadedArtwork;autoPlay?:boolean;resume?:string;onRestart?:()=>void;onExit?:()=>void}

export default function CreativePlayer(props:Props){
  const {project,artwork,autoPlay,resume,onExit}=props
  const listeners=useRef(props)
  listeners.current=props
  const canvas=useRef<HTMLCanvasElement>(null),map=useRef<HTMLCanvasElement>(null)
  const controller=useRef<ReturnType<typeof session>|undefined>(undefined)
  const [phase,setPhase]=useState<'ready'|'loading'|'running'|'paused'|'won'|'lost'|'error'>(autoPlay?'loading':'ready')
  const [run,setRun]=useState(autoPlay?1:0)
  const [intro,brief]=useState(()=>!resume&&effectsOf(project).intro.has(project.scenes[0].id))
  const [status,setStatus]=useState<ReturnType<typeof stats>>()
  const [error,setError]=useState('')
  const [muted,setMuted]=useState(()=>{try{return localStorage.getItem('jotcade.muted')==='true'}catch{return false}})
  const stick=useRef<number|undefined>(undefined)
  const [options,change]=useState(readOptions)
  function configure(patch:Partial<FpsOptions>){
    const next={...options,...patch}
    change(next)
    controller.current?.configure(next)
    try{localStorage.setItem(optionKey,JSON.stringify(next))}catch{/* settings last this session */}
  }
  useEffect(()=>{
    if(!run||!canvas.current||intro)return
    setPhase('loading')
    setStatus(undefined)
    let last=''
    try{
      const game=session(project,canvas.current,run===1?resume??'':'',muted,{
        onStarted(){setPhase('running');listeners.current.onStarted?.()},
        onFinish(score,won){setPhase(won?'won':'lost');listeners.current.onFinish?.(score,won)},
        onSave(tape,frame){listeners.current.onSave?.(tape,frame)},
        frame(s){
          const scene=project.scenes.find(file=>s.scene===file.id)!
          if(map.current)radar(map.current,scene,s)
          const next=stats(s,scene)
          const digest=JSON.stringify(next)
          if(digest!==last){setStatus(next);last=digest}
        },
        paused(p){setPhase(p?'paused':'running')},
        fail(msg){setError(msg);setPhase('error')},
      },artwork)
      game.configure(options)
      controller.current=game
      return ()=>{controller.current=undefined;game.dispose()}
    }catch{
      setError('This game needs WebGL 2. Enable hardware acceleration or try another browser.')
      setPhase('error')
    }
  },[project,artwork,resume,run,intro])
  function toggle(){
    controller.current?.mute(!muted)
    setMuted(!muted)
    try{localStorage.setItem('jotcade.muted',String(!muted))}catch{/* optional */}
  }
  function point(e:PointerEvent<HTMLDivElement>){
    if(e.pointerId!==stick.current)return
    const {left,top,width,height}=e.currentTarget.getBoundingClientRect()
    const x=(e.clientX-left)/width*2-1,z=(e.clientY-top)/height*2-1
    const scale=Math.max(.58,Math.hypot(x,z))
    controller.current?.steer(x/scale,-z/scale)
    e.currentTarget.style.setProperty('--dx',x/scale*75+'%')
    e.currentTarget.style.setProperty('--dy',z/scale*75+'%')
  }
  function stop(e:PointerEvent<HTMLDivElement>){
    if(e.pointerId!==stick.current)return
    stick.current=undefined;controller.current?.steer(0,0)
    e.currentTarget.style.removeProperty('--dx')
    e.currentTarget.style.removeProperty('--dy')
  }
  const running=phase==='running',paused=phase==='paused'
  const start=()=>setRun(previous=>previous+1)
  if(intro&&run)return <MissionIntro project={project} artwork={artwork} start={()=>brief(false)}/>
  return <div className="creative-player" data-phase={phase} data-contrast={options.contrast} data-lefty={options.lefty}>
    <div className="creative-bar" data-testid="creative-hud">
      <span><Heart fill="currentColor" aria-hidden/>{status?.health??100}</span>
      <b>{status?.name??project.scenes[0].name}</b>
      {status&&<>
        <span className={status.weapon?'creative-ammo':undefined}>
          {status.weapon?<strong>{status.weapon==='automatic'?'Auto':'Pistol'}</strong>:<Crosshair aria-hidden/>}
          {status.reloading?'…':status.ammo+' / '+status.reserve}
        </span>
        <span><AlarmClock aria-hidden/>{Math.floor(status.seconds/60)}:{String(status.seconds%60).padStart(2,'0')}</span>
      </>}
      <button className="icon" onClick={toggle} aria-label={muted?'Unmute sound':'Mute sound'}>{muted?<VolumeX/>:<Volume2/>}</button>
      <button className="icon" aria-label={paused?'Continue':'Pause'} disabled={!paused&&!running}
        onClick={()=>paused?controller.current?.resume():controller.current?.pause()}>{paused?<Play/>:<Pause/>}</button>
    </div>
    <div className="creative-screen" data-hit={status?.hurt}>
      <canvas ref={canvas} className="creative-board" tabIndex={0} role="img" aria-label={project.title} data-testid="creative-play"/>
      <canvas ref={map} aria-label="Mission map" className="creative-radar" hidden={!running} width={240} height={240}/>
      {running&&<>
        <i className="creative-reticle" aria-hidden/>
        {status?.detected&&<span className="creative-alert">Detected</span>}
        <div className="creative-prompt" role="status">
          {status?.message&&<b>{status.message}</b>}
          {status?.focus&&<span><kbd>E</kbd> Use · {status.focus}</span>}
        </div>
      </>}
      {!running&&<div className="creative-overlay" role="status">
        <strong>{phase==='error'?error:paused?'Paused':phase==='won'?'You win!':phase==='lost'?'Game over':phase==='loading'?'Loading game…':project.title}</strong>
        {(phase==='won'||phase==='lost')&&<>Score {status?.score}</>}
        {phase!=='loading'&&<div>
          {paused&&<button className="primary" onClick={()=>controller.current?.resume()}><Play/>Resume</button>}
          <button className={paused?'outline':'primary'} onClick={!run?start:props.onRestart??start}><RotateCcw/>{!run?'Play now':paused?'Restart':'Play again'}</button>
          {onExit&&<button className="outline" onClick={onExit}>{paused&&props.onSave?'Save & exit':'Exit'}</button>}
        </div>}
      </div>}
    </div>
    {(paused||phase==='ready')&&<details key={phase} className="fps-options" open={paused}>
      <summary>Game settings</summary>
      <div>
        <label>Sound volume <output>{muted?'Muted · ':''}{options.volume}%</output>
          <input aria-label="Sound volume" type="range" min={0} max={100} step={5} value={options.volume}
            onChange={e=>{configure({volume:+e.target.value});if(muted&&+e.target.value)toggle()}}/></label>
        <label>Aim sensitivity <output>{options.sensitivity}%</output>
          <input aria-label="Aim sensitivity" type="range" min={25} max={250} step={5} value={options.sensitivity}
            onChange={e=>configure({sensitivity:+e.target.value})}/></label>
        {([['invert','Invert vertical aim'],['lefty','Swap touch controls'],['contrast','High contrast']] as const).map(([id,label])=>
          <label key={id}><input type="checkbox" checked={options[id]} onChange={e=>configure({[id]:e.target.checked})}/>{label}</label>)}
        <AdaptiveResolution/>
        <button type="button" onClick={()=>{configure(standard);setAdaptiveResolution(true);setGraphicsLevel('Auto')}}>Reset settings</button>
      </div>
    </details>}
    <div className="creative-touch" data-testid="creative-touch">
      <div role="group" className="creative-stick" aria-label="Move" onPointerDown={e=>{
        if(!running||stick.current!==undefined)return
        stick.current=e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        point(e)
      }} onPointerMove={point} onPointerUp={stop} onLostPointerCapture={stop} onPointerCancel={stop}><i/></div>
      <div>{buttons.map(([key,label,Icon])=><button key={key} type="button" disabled={!running} aria-label={label}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);controller.current?.button(key,true)}}
        onPointerUp={()=>controller.current?.button(key,false)}
        onLostPointerCapture={()=>controller.current?.button(key,false)}
        onPointerCancel={()=>controller.current?.button(key,false)}
        onClick={e=>{if(!e.detail){controller.current?.button(key,true);controller.current?.button(key,false)}}}>
        <Icon aria-hidden/>{label}</button>)}</div>
    </div>
    <p>{project.objective}</p>
    <small>WASD move · Mouse or arrows aim · F fire · E use · R reload · Space jump · P pause &amp; settings</small>
  </div>
}
