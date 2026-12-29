import {known} from './i18n/translate'
import { hostedProduction } from './deploymentTarget'
import { lazy, Suspense, useEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUp, Check, Compass, Copy, Gamepad2, Link2, Pause, RotateCcw, Share, Share2 } from 'lucide-react'
import { builtins, worldGame, type Game } from './catalog'
import { activeKit, grades, kitCover } from './artKits'
import type { RunnerConfig } from './game/engine'
import { Brand, Modal, playIcon } from './ui'
import {thumbnail} from './thumbnail'
import { useArtwork } from './loadArtwork'
import { createRun, pause, resume, START_X, type Input, type Run } from './game/engine'
import './player.css'
import './guest-play.css'
import { api, hosted } from './projects'
import { PlayerAccount } from './PlayerAccount'
import { useProgress } from './useProgress'
import { checkpoint, restoreCheckpoint } from './game/checkpoint'
import type { PlaySave } from './progress'
import { Cloud, HardDrive, RotateCw, Heart } from 'lucide-react'
import { useReviews } from './useReviews'
import { Reviews, ReviewShortcut } from './Reviews'
import {GameCommunity} from './Discovery'
import {Sponsorship} from './Sponsorship'
import {SupportLink} from './Support'
import {Challenge,PlayTools,scoreLink} from './Challenge'

const GameArt=lazy(()=>import('./GameArt').then(m=>({default:m.GameArt})))

export function summary(save:PlaySave){
  return (save.status==='paused'?(save.checkpoint.schema===2?'Paused':save.percent+'% complete'):save.status==='won'?'Finished':'Game over')+
    ' · '+save.score+' points · '+new Date(save.updated).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
}

export function SaveInfo({progress,choose}:{progress:ReturnType<typeof useProgress>;choose:boolean}){
  const {manager,save,player,guest,incompatible,pending,syncing,conflict,notice,localError}=progress
  if(!manager.release || !progress.ready)return null
  const label=conflict?'Save conflict':syncing?'Syncing…':pending?'Sync pending':player?'Saved to cloud':'Saved on this device'
  return <div className="save-info">
    {save && (!localError||player) && <div className="save-label" role="status">
      {player?<Cloud/>:<HardDrive/>}{label} · Best {save.best.toLocaleString()}
    </div>}
    {localError && <p role="alert">Device storage unavailable. {(!player||pending)&&'Progress may be lost if you leave.'}</p>}
    {notice && <p role="alert">{notice}</p>}
    {pending && !conflict && !syncing && <button className="text-action" onClick={()=>void manager.sync()}><RotateCw/>Retry sync</button>}
    {choose && conflict && save && <div className="save-choice">
      <strong>Which run should you keep?</strong>
      <p>Keeping one save replaces the other. Compare your progress and the last save time.</p>
      <p><HardDrive aria-hidden="true"/> Device · {summary(save)}</p>
      <p><Cloud aria-hidden="true"/> Cloud · {summary(conflict)}</p>
      <button className="outline" onClick={()=>manager.resolve('local')}>Keep this device</button>
      <button className="outline" onClick={()=>manager.resolve('cloud')}>Use cloud save</button>
    </div>}
    {choose && guest && !conflict && !pending && <div className="save-choice">
      <strong>Import your guest run?</strong>
      <p>{summary(guest)}</p>
      <button className="outline" onClick={manager.importGuest}>Import guest save</button>
      <button className="text-action" onClick={manager.dismissImport}>Skip</button>
    </div>}
    {choose && incompatible && <p>This update changed the course. Your earlier progress is kept separately.</p>}
    {choose && incompatible && progress.previousRun && !guest && !save && <div className="save-choice">
      <strong>Continue from v{progress.previousRun.number}?</strong>
      <p>We’ll replay your inputs and copy the save only if the game reaches the same state. Your original stays safe.</p>
      <button className="outline" disabled={syncing} onClick={manager.migrate}>{syncing?'Checking run…':'Check & copy save'}</button>
    </div>}
    {choose && !player && hosted && <PlayerAccount player={null} inline/>}
  </div>
}

export function ShareDialog({ score, close, release }: { score?: number; close: () => void; release?:number }) {
  const [message, setMessage] = useState('')
  const url = scoreLink(location.origin + location.pathname,score,release)
  const title = document.title.replace(' • Jotcade', '')
  const text = score === undefined ? 'Play ' + title + ' on Jotcade!' : 'I scored ' + score + ' in ' + title + '. Can you beat it?'
  const field = useRef<HTMLInputElement>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(field.current!.value)
      setMessage('Copied')
    } catch {
      field.current?.focus()
      field.current?.select()
      setMessage('Select the link and copy it manually.')
    }
  }
  return <Modal title={score === undefined ? 'Share game' : 'Share score'} close={close}>
    <div className="share-details">
      <strong>{text}</strong>
      <p>Anyone with this link can play. Your saved progress stays private.</p>
      <label><Link2 aria-hidden="true"/>Share link
        <input aria-label="Share link" ref={field} readOnly onFocus={e => e.target.select()}
          value={score === undefined ? url : text + ' ' + url} />
      </label>
    </div>
    <button className="primary" onClick={copy}>
      {message === 'Copied' ? <><Check />Copied</> : <><Copy />{score === undefined ? 'Copy link' : 'Copy score and link'}</>}
    </button>
    {typeof navigator.share === 'function' && <button className="outline" onClick={() => {
      navigator.share({ title, text, url }).catch(e => {
        if (e.name !== 'AbortError') setMessage('Copy the link to share this game.')
      })
    }}><Share />Share</button>}
    <span className="share-status" role="status">{message}</span>
  </Modal>
}

export function PlayerHeader({ game, onExit, progress, active, share }: {
  game: Game
  onExit?: () => void
  progress: ReturnType<typeof useProgress>
  active: boolean
  share?: () => void
}) {
  const { player, ready, favorite, favoriting, syncing, manager } = progress
  const favoriteLabel = favorite ? 'Remove from favorites' : 'Add to favorites'
  return <header className="top">
    <Brand href={game.creator || (hosted && !game.preview) ? '/explore' : '/'} />
    {onExit ? <button className="back" onClick={onExit}><ArrowLeft />Back</button> :
      !game.preview && <>
        {!active && <a href="/explore" className="player-discover"><Compass aria-hidden="true"/>Explore games</a>}
        <div className="player-menu">
          {hosted && !active && ready && <PlayerAccount player={player} disabled={syncing}/>}
          {!active && player && <button className="icon" aria-pressed={favorite} disabled={favoriting}
            onClick={manager.toggleFavorite} aria-label={favoriteLabel} title={favoriteLabel}>
            <Heart fill={favorite ? 'currentColor' : 'none'}/>
          </button>}
          {share && <button className="icon" aria-label="Share game" title="Share game" onClick={share}><Share2 /></button>}
        </div>
      </>}
  </header>
}

export function GameIntro({ game, mode, reviews, deferLinks }: {
  deferLinks?: boolean
  game: Game
  mode: string
  reviews: ReturnType<typeof useReviews>
}) {
  return <div className="game-intro">
    <div className="game-meta">
      <span>{mode}</span>
      <ReviewShortcut reviews={reviews}/>
    </div>
    <h1 dir="auto">{game.title}</h1>
    <Challenge game={game}/>
    <span className="game-byline">
      {game.premiumEdition ? 'Premium edition · v'+game.premiumEdition+' by @'+game.creator :
        game.preview ? 'Private preview' : game.creator ? 'by @' + game.creator : 'by Jotcade'}
      {game.release && !game.preview && ' · Release ' + game.release.number}
      {game.creator && !game.preview && <MadeWithAi game={game}/>}
    </span>
    {!game.preview&&game.origin&&<a className="dc-settings" href={'/play/'+game.origin.slug}>Remixed from @{game.origin.owner} · v{game.origin.release}</a>}
    {!deferLinks&&<GameLinks game={game}/>}
  </div>
}

// Games from a ready-made format have no AI in them until their rules change.
function MadeWithAi({game}:{game:Game}){
  const project=worldGame(game.config)?game.config.creative:undefined
  const format=!game.artwork&&!!project?.scripts[0]?.source.startsWith('// @jotcade-kit ')
  const [ai,set]=useState(!format)
  useEffect(()=>{if(format)void import('./kits').then(kits=>set(!kits.readKit(project))).catch(()=>set(true))},[format,project])
  return ai?<> · Made with AI</>:null
}

export function GameLinks({game}:{game:Game}){
  return <>
    {hosted&&!hostedProduction&&game.creator&&!game.preview&&!game.slug.startsWith('u/')&&<Sponsorship slug={game.slug}/>}
    {hosted&&!game.preview&&!game.slug.startsWith('u/')&&!('arena' in game.config && game.config.arena)&&<GameCommunity game={game}/>}
    {hosted && !game.preview && !game.creator && builtins.includes(game) &&
      <a className="remake-demo" href={'/studio?template='+game.slug}><Copy aria-hidden="true"/>Make your own version</a>}
  </>
}

export function PlayHelp({ children, keys }: { children: React.ReactNode; keys?: React.ReactNode }) {
  return <section className="play-help">
    <h2><Gamepad2 aria-hidden="true"/>How to play</h2>
    <p className="how">{children}</p>
    {keys}
  </section>
}

type Phase = 'ready' | 'loading' | 'error' | Run['status']
const WorldPlayer = lazy(() => import('./game2d/WorldPlayer').then(module => ({default:module.WorldPlayer})))
const CreativeGame = lazy(()=>import('./creative/CreativeGame'))
const ArenaPlayer=lazy(()=>import('./arena/ui/ArenaPlayer'))
export type PlayerProps<C extends Game['config'] = Game['config']> = {
  game: Game<C>
  /** Studio-only capture of a short preview, held in memory until the panel closes. */
  onRecording?:(clip?:import('./creative/recording').Recording)=>void
  /** Studio only. The creator taps something in the running game and changes it. */
  pointing?:import('./creative/free/FreePlayer').StudioPointing
  /** Studio only. Continues a round after a free change. */
  resume?:string
  /** Only a saved project can use its private guide conversation in Studio. */
  project?: {projectId:string;version:number}
  /** A single-stage test is a standalone Studio preview, never a release. */
  stagePreview?: {stage:import('./game2d/stages').StageSpec;number:number;total:number}
  onExit?: () => void
  save?: React.ReactNode
  /** The Studio panel owns focus and navigation. Only previews start on mount. */
  embedded?: React.RefObject<HTMLElement | null>
}
export function Player({ game, onExit, save, embedded, stagePreview, project, onRecording, pointing, resume }: PlayerProps) {
  if(worldGame(game.config)&&game.config.arena)return <Suspense fallback={<p>Loading arena…</p>}>
    <ArenaPlayer spec={game.config.arena} artwork={game.artwork} title={game.title} release={game.release&&!game.preview?game.slug:undefined} releaseNumber={game.release?.number} onExit={onExit}/>
  </Suspense>
  if(worldGame(game.config)&&game.config.creative)return <Suspense fallback={<p>Loading Creative…</p>}>
    <CreativeGame onRecording={onRecording} pointing={pointing} resume={resume} game={game as Game<import('./game2d/rules').WorldSpec>} onExit={onExit} save={save} embedded={embedded}/>
  </Suspense>
  if(worldGame(game.config)) return <Suspense fallback={<div className="page" role="status">Loading game…</div>}>
    <WorldPlayer game={game as Game<import('./game2d/rules').WorldSpec>} onExit={onExit} save={save} embedded={embedded} stagePreview={stagePreview} project={project}/>
  </Suspense>
  return <RunnerPlayer game={game as Game<RunnerConfig>} onExit={onExit} save={save} embedded={embedded}/>
}
function RunnerPlayer({ game, onExit, save, embedded }: PlayerProps<RunnerConfig>) {
  const kit=activeKit(game)
  const showcase=kitCover(game)??(!game.creator && !game.preview && !game.artwork && builtins.includes(game) ? game.slug : undefined)
  const autoStart = !!embedded && game.preview
  const Body = embedded ? 'div' : 'main'
  const [phase, setPhase] = useState<Phase>(autoStart ? 'loading' : 'ready')
  const artwork=useArtwork(game.artwork)
  const [share, setShare] = useState(false)
  const [round, setRound] = useState(autoStart ? 1 : 0)
  const [problem, setProblem] = useState('')
  const [score, setScore] = useState(0)
  const run = useRef<Run | null>(null)
  const holder = useRef<HTMLDivElement>(null)
  const progress = useRef<HTMLProgressElement>(null)
  const input = useRef<Input>({})
  const progressState=useProgress(game)
  const {manager}=progressState
  const reviews=useReviews(game,manager.release)
  const {beginReview}=reviews
  const saved=progressState.save
  const savedRun=useRef<PlaySave|null>(null)
  const roundId=useRef('')
  const finished = phase === 'lost' || phase === 'won'
  const active = phase === 'running' || phase === 'paused'
  async function start(continuing?:PlaySave) {
    if(game.release && game.creator && !game.preview){
      setPhase('loading')
      try{
        const fresh=await api<{game:Game}>('/api/play/'+game.slug)
        if(fresh.game.release?.gameId!==game.release.gameId || fresh.game.release.number!==game.release.number){
          location.reload()
          return
        }
      }catch(e){
        setProblem((e as Error).message)
        setPhase('error')
        return
      }
    }
    savedRun.current=continuing??null
    roundId.current=continuing?.round??crypto.randomUUID()
    input.current = {}
    setScore(0)
    setPhase('loading')
    setRound(v => v + 1)
    if (embedded) embedded.current?.focus({ preventScroll: true })
    else window.scrollTo(0, 0)
  }
  function stop() {
    input.current = {}
    if (run.current?.status !== 'running') return
    pause(run.current)
    manager.record(run.current,roundId.current)
    setPhase('paused')
  }
  function unpause() {
    if (run.current?.status !== 'paused') return
    input.current = {}
    resume(run.current)
    setPhase('running')
    embedded?.current?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!round || !artwork) return
    if (!roundId.current) roundId.current = crypto.randomUUID()
    const parent = holder.current!
    let disposed = false
    let destroy: (() => void) | undefined
    let lastTick = performance.now()
    let previousScore = 0
    function fail(reason: string) {
      if (disposed) return
      setProblem(reason)
      setPhase('error')
      cleanup()
    }
    const watchdog = setInterval(() => {
      if (run.current && run.current.status !== 'running') lastTick = performance.now()
      else if (!document.hidden && performance.now() - lastTick > (run.current ? 4000 : 15000)) {
        fail(run.current ? 'The game clock stopped.' : 'The game took too long to load.')
      }
    }, 500)
    function cleanup() {
      if (disposed) return
      disposed = true
      clearInterval(watchdog)
      destroy?.()
      run.current = null
    }
    const source = navigator.webdriver ? 'test' : game.preview ? 'preview' : 'demo'
    const previous=savedRun.current
    const restored=previous && restoreCheckpoint(game.config,previous.checkpoint,source)
    if(previous && !restored){
      fail('Could not restore this run. Start a fresh game.')
      return cleanup
    }
    const state = restored??createRun(game.config, source)
    let finishReview: ReturnType<typeof beginReview>
    let lastSave=state.tick
    function broadcast() {
      window.dispatchEvent(new CustomEvent('jotcade:round', {
        detail: { ...state.events.at(-1), game: game.preview ? 'preview' : game.slug },
      }))
    }
    function frame() {
      if (disposed) return
      lastTick = performance.now()
      if (state.score !== previousScore) {
        setScore(state.score)
        previousScore = state.score
      }
      if (progress.current) progress.current.value = (state.x - START_X) / (state.finishX - START_X)
      if (source === 'test' || import.meta.env.MODE === 'qa') {
        // Read-only observation for the browser player. No clock or movement overrides.
        parent.dataset.tick = String(state.tick)
        parent.dataset.x = String(state.x)
        parent.dataset.y = String(state.y)
        parent.dataset.jumps = String(state.jumps)
      }
      if (state.status === 'lost' || state.status === 'won') {
        manager.record(state,roundId.current)
        if (finishReview) void finishReview(checkpoint(state))
        setPhase(state.status)
        broadcast()
        cleanup()
      }else if(state.tick-lastSave>=300){
        lastSave=state.tick
        manager.record(state,roundId.current)
      }
    }
    import('./game/scene').then(({ mount }) => {
      if (disposed) return
      destroy = mount(parent, state, game.art, () => input.current, {
        ready() {
          if (disposed) return
          run.current = state
          frame()
          if(!restored){
            broadcast()
            finishReview=beginReview(roundId.current)
          }
          setPhase(restored?'paused':'running')
          if (game.creator && !game.preview && !restored) {
            void api('/api/play/' + game.slug, { round: roundId.current,release:game.release?.number }).catch(() => {})
          }
          if (document.hidden || (embedded && !embedded.current?.contains(document.activeElement))) stop()
        },
        frame, fail,
      },artwork,showcase,kit?.atmosphere)
    }).catch(() => fail('The player could not load. Check your connection.'))
    return cleanup
  }, [round, game,manager,beginReview,embedded,artwork,showcase,kit])

  useEffect(() => {
    const orientation = matchMedia('(orientation: portrait)')
    const hide = () => { if (document.hidden) stop() }
    const scope = embedded?.current
    const leave = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node) || !scope?.contains(event.relatedTarget)) stop()
    }
    const key = (e: KeyboardEvent) => {
      const down = e.type === 'keydown'
      // Focus or modifiers can change between keydown and keyup, so a release
      // always counts. macOS sends no other keyup while Cmd is held.
      if (!down) {
        const all = e.key === 'Meta'
        if (all || e.code === 'ArrowLeft' || e.code === 'KeyA') input.current.left = false
        if (all || e.code === 'ArrowRight' || e.code === 'KeyD') input.current.right = false
      }
      const state = run.current
      if (!state || e.target instanceof Element && e.target.closest('dialog,input,select,textarea,[contenteditable=true]')) return
      if (scope && (!(e.target instanceof Node) || !scope.contains(e.target) ||
        (e.code === 'Space' && e.target instanceof HTMLButtonElement))) return
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (down && !e.repeat) state.status === 'paused' ? unpause() : stop()
        return
      }
      if (state.status !== 'running' || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.current.left = down
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') input.current.right = down
      else if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) {
        if (down && !e.repeat) input.current.jump = true
      } else return
      e.preventDefault()
    }
    window.addEventListener('blur', stop)
    scope?.addEventListener('focusout', leave)
    window.addEventListener('pagehide', stop)
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    document.addEventListener('visibilitychange', hide)
    orientation.addEventListener('change', stop)
    return () => {
      window.removeEventListener('blur', stop)
      scope?.removeEventListener('focusout', leave)
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
      document.removeEventListener('visibilitychange', hide)
      orientation.removeEventListener('change', stop)
    }
  }, [manager, embedded])

  function hold(action: 'left' | 'right') {
    const release = () => { input.current[action] = false }
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        e.currentTarget.setPointerCapture(e.pointerId)
        input.current[action] = true
      },
      onLostPointerCapture: release, onPointerUp: release, onPointerCancel: release,
    }
  }
  const jump = () => { if (run.current?.status === 'running') input.current.jump = true }
  return <div className={'page player ' + (active ? 'active' : '')}>
    {!embedded && <PlayerHeader game={game} onExit={onExit} active={active} progress={progressState}
      share={() => { stop(); setShare(true) }}/>}
    <Body className={'play-page ' + (finished ? 'finished' : '')}>
      <div className="arena">
        <div className={'stage'+(showcase?' showcase-stage':'')}>
          {showcase && !kit ? <img className="showcase-cover" width="1178" height="661" alt=""
            {...thumbnail(showcase,'(max-width: 900px) 93vw, (max-width: 1418px) 61vw, 860px')} /> :
            <Suspense fallback={null}><GameArt game={game} /></Suspense>}
          <div ref={holder} className={'canvas ' + (finished || phase === 'ready' || phase === 'error' ? 'hidden' : '')}
            style={kit?{filter:grades[kit.grade]}:undefined} data-kit={kit?.family}
            aria-label={game.title} data-testid="game" onPointerDown={jump} />
          {active && <div className="hud">
            <span className="points">{showcase ? <span className="score-coin" aria-hidden="true"/> : <img src="/art/coin.svg" alt="" />}<output aria-label="Score" aria-live="off">{score}</output></span>
            <progress ref={progress} max="1" aria-label="Course progress" />
            <button aria-label={phase === 'running' ? 'Pause' : 'Continue'} className="icon"
              onClick={phase === 'paused' ? unpause : stop}>
              {phase === 'paused' ? playIcon : <Pause fill="currentColor" />}
            </button>
          </div>}
          {phase === 'paused' && <div className="veil">
            <h2>Paused</h2>
            <div><button className="primary" onClick={unpause}>{playIcon}Resume</button>
              <button className="outline" onClick={()=>start()}><RotateCcw />Restart</button></div>
            {manager.release && saved && <button className="exit-run" onClick={()=>{
              setRound(0);setPhase('ready')
            }}>Save &amp; exit</button>}
          </div>}
          {phase === 'loading' && <div className="veil" role="status">Loading game…</div>}
        </div>
        {active && <div className="controls">
          <div>
            <button className="outline" aria-label="Slow down" {...hold('left')}><ArrowLeft /></button>
            <button className="outline" aria-label="Speed up" {...hold('right')}><ArrowRight /></button>
          </div>
          <button className="primary" onPointerDown={jump}
            onClick={e => { if (!e.detail) jump() }}><ArrowUp />Jump</button>
        </div>}
      </div>
      <div className="details">
        {!active && progressState.favoriteError && <p role="alert">{progressState.favoriteError}</p>}
        {phase === 'error' ? <>
          <h1>Couldn’t start the run</h1><p role="alert">{problem}</p>
          <button className="primary" onClick={()=>start()}><RotateCcw />Try again</button>
        </> : finished ? <>
          <h1 role="status">{phase === 'won' ? 'You win!' : 'Game over'}</h1>
          <div className="final-score">Score<strong>{score}</strong></div>
          <Challenge game={game} score={score}/>
          <button className="primary" disabled={!!progressState.conflict} onClick={()=>start()}><RotateCcw />Play again</button>
          <SupportLink game={game}/><SaveInfo progress={progressState} choose/>
          {save}
          {!game.preview && <button className="outline" onClick={() => setShare(true)}><Share2 />Share score</button>}
          <ReviewShortcut reviews={reviews} finished/>
        </> : active ? <>
          {phase==='paused' && <SaveInfo progress={progressState} choose={false}/>}
          <p className="instructions">Follow the coins. {game.config.jumpCount === 2 ? 'Jump twice to go higher.' : 'Jump just before the edge.'}</p>
          <p className="keys"><kbd>Space</kbd> Jump <kbd>←</kbd><kbd>→</kbd> Pace <kbd>P</kbd> Pause</p>
        </> : <>
          <GameIntro deferLinks game={game} mode={'Runner · ' + game.config.durationSeconds + 's'} reviews={reviews}/>
          <p dir="auto">{known(game.description)}</p>
          {saved?.status==='paused' && !progressState.conflict && <>
            <p className="run-summary">{summary(saved)}</p>
            <button className="primary" disabled={phase==='loading'} onClick={()=>start(saved)}>{playIcon}Continue game</button>
          </>}
          <button className={saved?.status==='paused'?'outline':'primary'}
            disabled={!progressState.ready || phase === 'loading' || !!progressState.conflict}
            onClick={()=>start()}>{playIcon}{saved?.status==='paused'?'New game':'Play now'}</button>
          {save ?? (!game.preview && !progressState.player && !saved && <small>No account needed</small>)}
          {!game.preview&&<div className="guest-links"><GameLinks game={game}/></div>}
          <SupportLink game={game}/><SaveInfo progress={progressState} choose/>
        </>}
      </div>
      {phase === 'ready' && <PlayHelp>Your character runs automatically. Tap or press <kbd>Space</kbd> to jump.{game.config.jumpCount === 2 && ' Jump again in midair.'} Use the arrows to change pace.</PlayHelp>}
    </Body>
    {!embedded&&<PlayTools game={game} reviews={reviews} playing={active}/>}
    {!active && phase!=='loading' && reviews.enabled && <Reviews game={game} reviews={reviews} finished={finished}/>}
    {share && <ShareDialog release={game.release?.number} score={finished ? score : undefined} close={() => setShare(false)} />}
  </div>
}
