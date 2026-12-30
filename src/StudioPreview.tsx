import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Palette, FlaskConical, Bot, Box, Camera, ChevronsRight, ChevronsUp, Clock3, Coins, Crosshair, Crown, Gamepad2, Magnet, Map, Maximize, Minimize, Moon, MoveHorizontal, RotateCcw, Shield, Sparkles, Square, Store, Undo2, Volume2, Waves } from 'lucide-react'
import { worldGame, type Game } from './catalog'
import {controlGuide} from './creative/free/controlGuide'
import {activeKit,kitNames} from './artKits'
import { isRunnerConfig } from './game/engine'
import { isWorldSpec } from './game2d/rules'
import { bossInfo, stageWorld, worldName, type StageSpec } from './game2d/stages'
import { styleLabel, type ArtStyle } from './game2d/appearance'
import { audioLabel } from './game2d/audioSettings'
import { hasAbilities, powerups, weapons } from './game2d/ability-ui'
import { questFor } from './game2d/quests'
import { GuidePortrait } from './game2d/GuidePortrait'
import { usePreviewAudio } from './game2d/world-audio'
import { GameArt } from './GameArt'
import { sceneLabel } from './game3d/SceneSettings'
import { SceneHints } from './game3d/SceneControls'
import type { Scene3D } from './game3d/spec'
import { projectFormat } from './creative/source'
import { environmentSummary,previewMap } from './game3d/environmentUi'
import { spatialFor } from './game3d/spatialEnvironment'
import type { PlaytestReport } from './creative/playtest'
import { PlaytestPanel } from './creative/PlaytestPanel'
import { Player, type PlayerProps } from './Player'
import type { Draft } from './projects'
import { playIcon } from './ui'
import './studio-preview.css'

const LookEditor=lazy(()=>import('./creative/free/LookEditor'))
const PlayLab=lazy(()=>import('./creative/PlayLab'))

type Pointing=import('./creative/free/PointTool').Pointing
type Props = { bench?:import('react').ReactNode|((point:()=>void)=>import('react').ReactNode); pointing?:Pointing; coming?:boolean; draft: Draft; hidden?: boolean; onStyle?:(style:ArtStyle)=>void; busy?:boolean; project?:PlayerProps['project']; playtest?:PlaytestReport
  onOccupied?:(occupied:boolean)=>void
  onLook?:(next:import('./creative/types').CreativeProject)=>void
  /** Opens the window that makes 3D models, for one figure of the game. */
  onModels?:(kind:string)=>void; pinScope?:string; onReview?:(message:string)=>void; initialStage?:number; onStageChange?:(index:number)=>void; previewScenery?:boolean }

function StagePicker({stages,index,choose,shop,quests,npcChat,scene}:{stages:StageSpec[];index:number;choose:(i:number)=>void;shop?:boolean;quests?:boolean;npcChat?:boolean;scene?:Scene3D}) {
  const stage=stages[index]
  const quest=quests && stage.world?questFor(stage,index+1,shop):undefined
  const boss=stage.boss && stage.world ? bossInfo(stage.world) : undefined
  const rank=stage.world ? Math.floor(5*index/stages.length) : Math.max(0,Math.min(4,Math.round((120-stage.width)/12)))
  return <div className="preview-stages">
    {stage.world && <div role="group" aria-label="Preview worlds" className="preview-worlds">
      {stages.map(({world},i)=>{
        if (!world || stages[i-1]?.world===world) return null
        const Icon=world===1 ? Moon : world===2 ? Waves : Sparkles
        return <button key={world} type="button" aria-pressed={stage.world===world} data-region={world}
          title={worldName(world)} aria-label={'Preview world '+world} onClick={()=>choose(i)}>
          <Icon aria-hidden="true"/>
          <span>World {world}<strong>{worldName(world)}</strong></span>
        </button>
      })}
    </div>}
    <div className="preview-stage-summary" aria-live="polite" aria-atomic="true">
      <strong><span>Stage {index+1}/{stages.length}</span> {stage.name}</strong>
      <div>
        <span><i aria-hidden="true">{[0,1,2,3,4].map(i=><b key={i} style={{height:(i+2)*2}} data-lit={i<=rank}/>)}</i>
          {['Easy','Moderate','Tricky','Hard','Expert'][rank]}</span>
        <span><Coins aria-hidden="true"/>{stage.required} {stage.required===1?'coin':'coins'}</span>
        <span><Clock3 aria-hidden="true"/>{stage.seconds}s</span>
        {scene ? <>
          <span><Box aria-hidden="true"/>{sceneLabel(scene.route)} route</span>
          <span><Camera aria-hidden="true"/>{sceneLabel(scene.camera)}</span>
        </> : stage.mapWidth && <span title="Scrolling map size"><Map aria-hidden="true"/>{stage.mapWidth} × {stage.mapHeight}</span>}
        {shop && <span className="preview-shop"><Store aria-hidden="true"/>In-game shop</span>}
      </div>
      {stage.environment && <div className="preview-environment" data-testid="preview-environment">
        <span><i style={{backgroundColor:stage.environment.accent}}/>{stage.environment.biome}</span>
        <span>{stage.environment.lighting}</span><span>{stage.environment.weather}</span>
      </div>}
      {(stage.enemies || stage.moving || boss) && <div className="preview-encounters">
        {stage.enemies && <span><Bot aria-hidden="true"/>Patrolling enemies</span>}
        {stage.moving && <span><MoveHorizontal aria-hidden="true"/>Moving platforms</span>}
        {boss && <span className="preview-boss"><Crown aria-hidden="true"/>Boss · {boss.name} · {boss.hp} HP</span>}
      </div>}
      {hasAbilities(stage) && <div className="preview-abilities">
        {stage.doubleJump && <span><ChevronsUp aria-hidden="true"/>Double jump</span>}
        {stage.dash && <span><ChevronsRight aria-hidden="true"/>Dash</span>}
        {stage.weapon && <span>{stage.weapon==='boomerang'?<Undo2 aria-hidden="true"/>:<Crosshair aria-hidden="true"/>}{weapons[stage.weapon]}</span>}
        {stage.powerups && <span>{stage.powerups==='magnet'?<Magnet aria-hidden="true"/>:<Shield aria-hidden="true"/>}{powerups[stage.powerups]}</span>}
      </div>}
      {quest && <div className="preview-quest" data-guide={quest.guide} title={quest.objective}>
        <span><i><GuidePortrait region={quest.guide}/></i>{quest.name} · {quest.title}</span>
        {npcChat && <span><Sparkles aria-hidden="true"/>AI chat</span>}
      </div>}
    </div>
    {stages.length>1 && <div role="group" aria-label="Preview stages" className="preview-stage-path">
      {stages.map(({name,world,boss},n)=>world===stage.world && <button key={n} type="button" aria-pressed={n===index}
        title={boss && world ? name+' · Boss · '+bossInfo(world).name : name}
        aria-label={'Preview stage '+(n+1)} onClick={()=>choose(n)}>
        {n+1}{boss && <Crown aria-hidden="true"/>}
      </button>)}
    </div>}
  </div>
}

export function StudioPreview(props: Props) {
  const {draft}=props
  const { config, art } = draft
  const valid = useMemo(() => isRunnerConfig(config) || isWorldSpec(config), [config])
  if (!valid) return <p role="alert">Fix the game settings to preview this draft.</p>
  // A free change saves a new version. The round goes on from the same moment.
  const carry=useRef<string|undefined>(undefined)
  const {pointing}=props
  const onward=useMemo(()=>pointing&&{...pointing,async keep(...change:Parameters<Pointing['keep']>){
    carry.current=change[2]
    const saved=await pointing.keep(...change)
    if(!saved)carry.current=undefined
    return saved
  }},[pointing])
  // Keep the same simulation while typing and saving. A different game or a
  // modal releases the worker, canvas and input handlers, leaving the cover.
  return <PreviewSession key={JSON.stringify([config, art, draft.artwork, draft.kit,props.pinScope])} {...props} pointing={onward} carry={carry}/>
}

type Carry={carry:{current:string|undefined}}
type Capture={recording:{current:import('./creative/recording').Recording|undefined}}
function PreviewSession(props:Props&Carry){
  const recording=useRef<import('./creative/recording').Recording|undefined>(undefined)
  return <Panel key={props.hidden?'hidden':'visible'} {...props} recording={recording}/>
}

function Panel({ draft, bench, hidden, onStyle, onLook, onModels, busy, project, playtest, initialStage, onStageChange, previewScenery, pinScope, onReview, recording, onOccupied, pointing, coming, carry }: Props & Capture & Carry) {
  const scope = useRef<HTMLElement>(null)
  const unlockAudio = usePreviewAudio(scope)
  const poster = useRef<HTMLButtonElement>(null)
  const [session, setSession] = useState<{ id: number; game: Game; resume?: string; point?: boolean }>()
  const [styling,style]=useState(false)
  const [testing,test]=useState(false)

  const [expanded, setExpanded] = useState(false)
  // After a request from inside the game the next version may replace the paused round.
  const [waiting,wait]=useState(false)
  const occupied=!waiting&&(!!session||expanded)||testing||styling
  useLayoutEffect(()=>{
    if(!occupied||!onOccupied)return
    onOccupied(true)
    return ()=>onOccupied(false)
  },[occupied,onOccupied])
  const { title, description, config, art } = draft
  const kit=activeKit(draft)
  const world = worldGame(config)
  const scene = world ? config.scene3d : undefined
  const stages = world ? config.stages : undefined
  const creative=world ? config.creative : undefined
  const hints=useMemo(()=>{
    if(!creative?.format)return
    const {mask}=controlGuide(creative)
    const directions=[
      ...(creative.keyboard?.horizontal==='letters'?['A','D']:['←','→']),
      ...(creative.keyboard?.vertical==='letters'?['W','S']:['↑','↓']),
    ].filter((_,i)=>mask&(1<<i))
    const movement=directions.length===4&&!creative.keyboard?'Arrows or WASD':directions.join(' ')
    return [movement,mask&16?'Space':'',mask&32?'E':'',mask&64?'Q':'',
      mask&128?'Tap or click':'','P to pause'].filter(Boolean).join(' · ')
  },[creative])
  const maps=creative && !creative.format && (creative.environments?.length||previewScenery) ? creative.scenes : undefined
  const [index,choose] = useState(initialStage && (stages?.[initialStage]||maps?.[initialStage]) ? initialStage : 0)
  const map=maps?.[index]
  const atmosphere=world ? config.atmosphere??spatialFor(creative,map?.id) : undefined
  const startingMap=useMemo(()=>{
    if(!world || !map || index===0)return
    const sample=previewMap(config,index)
    // Entry scripts can assume the player arrived through another map.
    // Keep the full run available if those scripts fail the startup checks.
    return isWorldSpec(sample)?sample:undefined
  },[config,world,map,index])
  const stage = useMemo(()=>world && config.stages ? stageWorld(config,index) : undefined,[config,index,world])
  const solo=stages && stage && index>0 ? {stage:stages[index],number:index+1,total:stages.length} : undefined
  const playLabel=solo ? 'Play stage '+solo.number : 'Play preview'

  useEffect(() => {
    const update = () => setExpanded(document.fullscreenElement === scope.current)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  async function fullscreen() {
    const node = scope.current
    if (!node) return
    node.focus({ preventScroll: true })
    if (expanded) {
      if (document.fullscreenElement === node) await document.exitFullscreen().catch(() => {})
      else setExpanded(false)
      return
    }
    // iOS and embedded browsers may only support fullscreen for video.
    if (document.fullscreenEnabled && node.requestFullscreen) {
      try { await node.requestFullscreen(); return } catch { /* use an expanded panel */ }
    }
    setExpanded(true)
  }

  function play(resume?: string, point?: boolean) {
    if (world && config.audio) unlockAudio()
    scope.current?.focus({ preventScroll: true })
    setSession(previous => ({
      id: (previous?.id ?? 0) + 1, resume, point,
      game: { title, description, config:solo && stage ? stage : startingMap??config, art, artwork:draft.artwork, kit, slug: 'studio-preview', preview: true },
    }))
  }

  useEffect(()=>{
    const tape=carry.current
    if(tape===undefined)return
    carry.current=undefined
    play(tape)
  },[])

  return <section className="studio-screen" aria-label="Game preview" ref={scope} tabIndex={-1}
    data-world={world} data-expanded={expanded} data-stages={!!stages} data-scene={!!scene||!!(world&&(config.creative||config.arena))}
    data-format={world ? config.creative?.format : undefined}
    onKeyDownCapture={event => {
      if (expanded && event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        void fullscreen()
      }
    }}>
    <div className="screen-tools">
      <h2><Gamepad2 aria-hidden="true" />Preview</h2>
      {kit?<span>{kitNames[kit.family]} HD</span>:world && config.arena ? <span>MOBA · {config.arena.teamSize}v{config.arena.teamSize}</span> : world && config.creative ? <span>Creative · {projectFormat(config.creative)}</span> : scene ? <span>{scene.maze?'3D · Maze FPS':'3D · '+sceneLabel(scene.style)}</span> : world && onStyle && !session && !expanded ?
        <div className="preview-style" role="group" aria-label="Preview art style">
          {(['pixel','smooth'] as const).map(style=><button key={style} type="button"
            disabled={hidden || busy} aria-pressed={(config.style??'pixel')===style}
            onClick={()=>onStyle(style)}>{styleLabel(style)}</button>)}
        </div> : <span>{world ? styleLabel(config.style) : 'Runner'}</span>}
      {onLook&&creative?.format&&!session&&!expanded&&<button className="lab-open look-open" aria-label="Art direction" title="Art direction" disabled={busy||hidden||testing||styling}
        onClick={()=>style(true)}><Palette aria-hidden="true"/><span>Art direction</span></button>}
      {creative?.format&&!session&&!expanded&&<button className="lab-open" disabled={busy||hidden||testing}
        onClick={()=>test(true)}><FlaskConical aria-hidden="true"/>Test game</button>}
      {session && <>
        <button className="icon" aria-label="Restart preview" title="Restart preview" onClick={()=>play()}>
          <RotateCcw aria-hidden="true" />
        </button>
        <button className="icon" aria-label="Stop preview" title="Stop preview" onClick={() => {
          setSession(undefined)
          requestAnimationFrame(() => poster.current?.focus({ preventScroll: true }))
        }}><Square fill="currentColor" aria-hidden="true" /></button>
      </>}
      <button className="icon" aria-label={expanded ? 'Exit fullscreen' : 'Fullscreen preview'}
        title={expanded ? 'Exit fullscreen' : 'Fullscreen preview'} disabled={hidden} onClick={() => void fullscreen()}>
        {expanded ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
      </button>
    </div>
    {!session&&!expanded&&!styling&&!testing&&(typeof bench==='function'?bench(()=>play(undefined,true)):bench)}
    {styling&&creative?.format&&onLook&&<Suspense fallback={<p role="status">Opening art direction…</p>}>
      <LookEditor project={creative} artwork={draft.artwork} close={()=>style(false)} preview={next=>{style(false);onLook(next)}}
        make={onModels&&(kind=>{style(false);onModels(kind)})}/>
    </Suspense>}
    {testing&&creative?.format&&<Suspense fallback={<p role="status">Opening checks…</p>}>
      <PlayLab preview={onLook} recording={recording.current} pinScope={pinScope} onReview={onReview} project={creative} artwork={draft.artwork} close={()=>test(false)}/>
    </Suspense>}
    {!session && !expanded && playtest && <PlaytestPanel report={playtest} version={project?.version}/>}
    {session ? <Player key={session.id} game={session.game} resume={session.resume} pointing={creative?.format&&pointing?{...pointing,start:session.point,waits:wait,coming}:undefined} onRecording={clip=>{recording.current=clip}} embedded={scope} stagePreview={solo} project={project}/> : <>
      {world && stages && <StagePicker stages={stages} index={index} choose={i=>{choose(i);onStageChange?.(i)}}
        shop={config.shop} quests={config.quests} npcChat={config.npcChat} scene={scene}/>}
      {(atmosphere || previewScenery || maps) && <div className="spatial-preview">
        {maps && maps.length>1 && <label>Preview map
          <select data-testid="preview-map" value={index} onChange={event=>{
            const next=Number(event.target.value)
            choose(next)
            onStageChange?.(next)
          }}>
            {maps.map((s,i)=><option key={s.id} value={i}>Map {i+1} · {s.name}</option>)}
          </select>
        </label>}
        <p data-testid="preview-environment" aria-live="polite">{environmentSummary(atmosphere)}</p>
        {startingMap && <small>Isolated preview with fresh inventory. Choose Map 1 for the full game.</small>}
        {map && index>0 && !startingMap && <small>This map needs progress from earlier maps. The preview starts at Map 1.</small>}
      </div>}
      <button className="screen-poster" ref={poster} aria-label={playLabel} onClick={()=>play()} disabled={hidden}
        data-start-right={!scene && !!stages && stages[index].platforms[0][0]>(stages[index].mapWidth??800)/2}
        aria-describedby={world && config.audio ? 'preview-audio' : undefined}>
        <GameArt game={stage || startingMap ? {config:stage??startingMap!, artwork:draft.artwork} : draft} />
        <span className="primary">{playIcon}{playLabel}</span>
      </button>
      {world && config.audio && <p className="screen-audio" id="preview-audio">
        <Volume2 aria-hidden="true"/>{audioLabel(config.audio)}
      </p>}
      <p className="screen-help">{stage ? <>
        <strong>{solo?'Single-stage test':'Full playthrough'}</strong> · {scene && stages ?
          <SceneHints stage={stages[index]} final={index===stages.length-1}/> : stage.instructions}
        {scene && ' Press C or tap the camera to switch views.'}
      </> : world ? (hints??config.instructions) :
        <>Tap or press <kbd>Space</kbd> to jump. {config.jumpCount === 2 && 'Jump again in midair. '}
          Use <kbd>←</kbd> <kbd>→</kbd> to change pace.</>}</p>
    </>}
  </section>
}
