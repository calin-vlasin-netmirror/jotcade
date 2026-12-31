import {lazy,Suspense,useEffect,useId,useMemo,useRef,useState,type CSSProperties} from 'react'
import {flushSync} from 'react-dom'
import type {LoadedArtwork} from '../../loadArtwork'
import {Gamepad2,MousePointerClick,Play,Pause,RotateCcw,Volume2,VolumeX,Star} from 'lucide-react'
import type {CreativeProject} from '../types'
import type {Callbacks} from '../session'
import {freeSession} from './session'
import {usedModels} from './usedModels'
import {dresser} from './dressing'
import {loadModels,readyModel} from '../../models3d/library'
import {HZ} from '../tape'
import {AdaptiveResolution} from '../../game3d/AdaptiveResolution'
import {badges,copy,earned,label,languages,localeKey,preference,rewardKey,type Locale} from './rewards'
import {awardSession,type AwardAccount} from './achievementSync'
import type {FreeFrame} from './api'
import '../creative-player.css'
import './play.css'
import {Modal} from '../../ui'
import {ControlRows,howTo} from './ControlHelp'
import {controlGuide,pointer,type ControlGuide} from './controlGuide'
import {TouchControls} from './TouchControls'
import {ShareResult} from './ShareResult'
import type {Outcome} from './daily'

const PointTool=lazy(()=>import('./PointTool'))
/** Only the Studio can point. `start` opens the tool at the first picture. */
export type StudioPointing=import('./PointTool').Pointing&{start?:boolean
  /** The round is over for the creator: they asked for a change and wait for it. Playing on ends the wait. */
  waits?:(waiting:boolean)=>void
  /** The AI is working on a change that was asked from inside the game. */
  coming?:boolean}
type Props=Callbacks&{pointing?:StudioPointing;/** Starts in this language without changing the visitor's saved choice. */language?:Locale;onRecording?:(clip?:import('../recording').Recording)=>void;project:CreativeProject;guide?:ControlGuide;account?:AwardAccount;artwork?:LoadedArtwork;autoPlay?:boolean;resume?:string;onRestart?:()=>void;onExit?:()=>void}
type Phase='loading'|'running'|'paused'|'won'|'lost'|'error'
// Falls once behind the result. Plain styles, so a won game costs no canvas.
const confetti=Array.from({length:36},(_,i)=>({
  left:(i*61%100)+'%',background:['#ffd75e','#ff7a90','#7ce7ff','#8dffb0','#c9a4ff'][i%5],
  animationDelay:(i*37%90)/100+'s',animationDuration:1.9+(i*29%130)/100+'s',
  '--turn':(i%2?1:-1)*(240+i*47%360)+'deg','--drift':(i*53%120)-60+'px',
}) as CSSProperties)

export default function FreePlayer(props:Props){
  const {project,artwork,resume,onExit,guide}=props
  const controls=useMemo(()=>guide??controlGuide(project),[guide,project])
  const objectiveId=useId()
  const [pressed,setPressed]=useState(0)
  const [help,showHelp]=useState(false)
  const listeners=useRef(props)
  listeners.current=props
  const canvas=useRef<HTMLCanvasElement>(null)
  const controller=useRef<ReturnType<typeof freeSession>>(undefined)
  const [score,setScore]=useState(0)
  const [dialogue,caption]=useState('')
  const [phase,setPhase]=useState<Phase>('loading')
  const [error,setError]=useState('')
  const [outcome,setOutcome]=useState<Outcome>()
  const [muted,setMuted]=useState(()=>{try{return localStorage.getItem('jotcade.muted')==='true'}catch{return false}})
  const [run,setRun]=useState(0)
  const [locale,choose]=useState<Locale>(()=>props.language??preference())
  const speaking=useRef(locale)
  speaking.current=locale
  const [awards,updateAwards]=useState(0)
  const [synced,setSynced]=useState(false)
  const tracker=useRef<ReturnType<typeof awardSession>>(undefined)
  const [recent,announce]=useState(0)
  const screen=useRef<HTMLDivElement>(null)
  const [aiming,aim]=useState<{state?:import('./game').FreeSnapshot;tape:string}>()
  const [asked,ask]=useState(false)
  const localized=copy[locale]
  useEffect(()=>{
    const session=awardSession(rewardKey(project),props.account,(mask,cloud)=>{updateAwards(mask);setSynced(cloud)})
    tracker.current=session
    return ()=>{tracker.current=undefined;session.close()}
  },[project,props.account?.slug,props.account?.release,props.account?.playerId])
  function language(value:Locale){
    choose(value)
    controller.current?.language(value)
    if(props.language)return
    try{localStorage.setItem(localeKey,value)}catch{/* optional preference */}
  }
  async function point(){
    const control=controller.current
    if(!control||listeners.current.pointing?.coming)return
    control.pause()
    const state=await control.look()
    if(controller.current===control)aim({state,tape:control.tape()})
  }
  function resume_(){aim(undefined);controller.current?.resume()}
  useEffect(()=>{
    if(phase!=='running')return
    ask(false);listeners.current.pointing?.waits?.(false)
  },[phase])
  useEffect(()=>{
    if(!recent)return
    const timer=setTimeout(()=>announce(0),5000)
    return ()=>clearTimeout(timer)
  },[recent])
  useEffect(()=>{
    if(!dialogue)return
    const timer=setTimeout(()=>caption(''),6500)
    return ()=>clearTimeout(timer)
  },[dialogue])
  useEffect(()=>{
    caption('')
    setPhase('loading')
    setPressed(0)
    setOutcome(undefined)
    showHelp(false)
    aim(undefined)
    let previous:FreeFrame|undefined,control:ReturnType<typeof freeSession>|undefined,gone=false
    announce(0)
    const begin=()=>{
    if(gone)return
    try{
      control=freeSession(project,canvas.current!,run?'':resume??'',muted,{
        onInput:setPressed,onDialogue:caption,onOutcome:setOutcome,
        onStarted(){
          setPhase('running');listeners.current.onStarted?.()
          if(!run&&!resume&&listeners.current.pointing?.start)queueMicrotask(()=>void point())
        },
        phase(paused){setPhase(paused?'paused':'running')},
        frame(frame){
          setScore(frame.score)
          const next=tracker.current?.earn(earned(previous,frame))
          previous=frame
          if(next)announce(next)
        },
        fail(message){setPhase('error');setError(message)},
        onSave(tape,state){listeners.current.onSave?.(tape,state)},
        onFinish(points,won){setPhase(won?'won':'lost');listeners.current.onFinish?.(points,won)}
      },artwork)
      controller.current=control
      control.language(speaking.current)
    }catch{
      setPhase('error');setError(project.format==='3d'?'This game needs WebGL 2. Check hardware acceleration.':'The game could not load.')
    }
    }
    // Library models arrive before the first tick, so nobody meets a placeholder.
    const missing=usedModels(project).filter(kind=>!readyModel(kind))
    // The scenery may take a moment longer, but it never holds a game back for long.
    const around=(dresser(project)?.models??[]).filter(kind=>!readyModel(kind))
    if(missing.length||around.length)void Promise.all([loadModels(missing),loadModels(around,1800)]).then(begin)
    else begin()
    return ()=>{
      gone=true
      if(!control)return
      controller.current=undefined
      listeners.current.onRecording?.(control.recording(20*HZ))
      control.dispose()
    }
  },[project,artwork,run,resume])
  function toggle(){
    setMuted(!muted)
    controller.current?.mute(!muted)
    try{localStorage.setItem('jotcade.muted',String(!muted))}catch{/* optional */}
  }
  const running=phase==='running',paused=phase==='paused'
  // While the AI works on the game, the Studio takes the tool away.
  const aimed=props.pointing&&aiming
  const coming=paused&&asked&&!!props.pointing?.coming
  const canPoint=!!props.pointing&&!props.pointing.coming&&phase!=='loading'&&phase!=='error'
  return <div className="creative-player free-player" data-phase={phase} data-pointing={!!aimed||undefined}>
    <div className="creative-bar">
      <b dir="auto">{project.title}</b>
      <span data-testid="free-score"><Star fill="currentColor"/>{score}</span>
      {guide&&(paused||running)&&<button className="icon" aria-label={howTo[locale]} title={howTo[locale]} aria-haspopup="dialog"
        onClick={()=>{controller.current?.pause();showHelp(true)}}><Gamepad2/></button>}
      {canPoint&&!aimed&&<button className="icon" aria-label="Point and change" title="Point and change" onClick={()=>void point()}><MousePointerClick/></button>}
      {project.audio!=='silent'&&<button className="icon" onClick={e=>{
        toggle()
        if(e.detail&&running)canvas.current?.focus({preventScroll:true})
      }} aria-label={muted?localized.unmute:localized.mute}>{muted?<VolumeX/>:<Volume2/>}</button>}
      <button className="icon" aria-label={paused?localized.continue:localized.pause} aria-keyshortcuts="P" disabled={!paused&&!running}
        onClick={()=>paused?resume_():controller.current?.pause()}>{paused?<Play/>:<Pause/>}</button>
    </div>
    <div className="creative-screen" ref={screen}>
      <canvas key={project.format+'-'+run} ref={canvas} tabIndex={0} className="creative-board" role="img"
        aria-label={project.title} aria-describedby={objectiveId} data-pointer={!!(controls.mask&pointer)} data-testid="free-play"/>
      {phase==='won'&&!aimed&&<div className="creative-confetti" aria-hidden="true">{confetti.map((style,i)=><i key={i} style={style}/>)}</div>}
      {!running&&!aimed&&<div className="creative-overlay" role="status">
        <strong>{phase==='error'?error:paused?coming?'Your change is on its way':localized.paused:phase==='won'?localized.won:phase==='lost'?localized.lost:localized.loading}</strong>
        {coming&&<p>The new version opens here. You can play on until then.</p>}
        {(phase==='won'||phase==='lost')&&<>{localized.score} {score}</>}
        {(phase==='won'||phase==='lost')&&outcome&&<ShareResult title={project.title} name={rewardKey(project)} outcome={outcome} locale={locale}/>}
        {phase!=='loading'&&<div>
          {paused&&<button className="primary" onClick={()=>controller.current?.resume()}><Play/>{localized.resume}</button>}
          <button className={paused?'outline':'primary'} onClick={props.onRestart??(()=>setRun(v=>v+1))}><RotateCcw/>{paused?localized.restart:localized.again}</button>
          {canPoint&&<button className="outline" onClick={()=>void point()}><MousePointerClick/>Point and change</button>}
          {onExit&&<button className="outline" onClick={onExit}>{paused?localized.save:localized.exit}</button>}
        </div>}
      </div>}
    </div>
    {aimed&&props.pointing&&screen.current&&<Suspense fallback={<p role="status">Opening tool…</p>}>
      <PointTool project={project} state={aimed.state} tape={aimed.tape} screen={screen.current}
        pointing={{...props.pointing,ask(request){aim(undefined);ask(true);props.pointing?.waits?.(true);props.pointing?.ask(request)}}}
        show={frame=>controller.current?.show(frame)} close={()=>aim(undefined)}/>
    </Suspense>}
    {paused&&!aimed&&project.format==='3d'&&<AdaptiveResolution locale={locale}/>}
    {guide&&help&&paused&&<Modal title={howTo[locale]} close={()=>showHelp(false)}>
      <div className="control-help" lang={locale}>
        <div className="control-reference">
          <p>{label(project.objective,locale)}</p>
          <ControlRows guide={guide} locale={locale}/>
        </div>
        <button className="primary" onClick={()=>{
          // Close the native modal first. Until it unmounts the board is
          // inert and closing the dialog would restore focus to Help.
          flushSync(()=>showHelp(false))
          controller.current?.resume()
        }}><Play/>{localized.resume}</button>
      </div>
    </Modal>}
    {dialogue&&<p role="status" lang={locale} style={{overflowWrap:'anywhere'}}>{dialogue}</p>}
    <TouchControls guide={controls} locale={locale} running={running} pressed={pressed}
      press={(key,bits)=>controller.current?.press(key,bits)}/>
    <p lang={locale} id={objectiveId}>{label(project.objective,locale)}</p>
    {guide?<ControlRows guide={guide} locale={locale} pressed={pressed} compact/>:<small lang={locale}>{localized.controls}</small>}
    <div className="free-extras" lang={locale}>
      <details>
        <summary><Star aria-hidden/>{localized.awards} · {badges.filter(b=>awards&b.bit).length}/3</summary>
        <div className="free-badges">
          {badges.map(b=><div key={b.bit} data-unlocked={!!(awards&b.bit)}>
            <strong>{awards&b.bit?'✓ ':''}{b[locale][0]}</strong>
            <span>{b[locale][1]}</span>
          </div>)}
          <small>{synced?localized.cloud:localized.saved}</small>
          <small>{localized.intro}</small>
        </div>
      </details>
      <div role="group" aria-label="Language">
        {(Object.keys(languages) as Locale[]).map(l=><button type="button" key={l} lang={l} aria-pressed={locale===l}
          aria-label={languages[l]} onClick={()=>language(l)}>{l.toUpperCase()}</button>)}
      </div>
    </div>
    <small className="free-award" aria-live="polite">{recent!==0&&localized.unlocked+' · '+badges.filter(b=>recent&b.bit).map(b=>b[locale][0]).join(' · ')}</small>
  </div>
}
