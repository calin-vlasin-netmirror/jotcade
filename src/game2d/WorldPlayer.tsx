import {known} from '../i18n/translate'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronsRight, ChevronsUp, Clock3, Coins, Crosshair, Crown, Heart, LockKeyholeOpen, Magnet, Pause, RotateCcw, Share2, Shield, Star, Undo2, Volume2, VolumeX } from 'lucide-react'
import type { Game } from '../catalog'
import {Challenge,PlayTools} from '../Challenge'
import { GameIntro, PlayHelp, PlayerHeader, summary, SaveInfo, ShareDialog, type PlayerProps } from '../Player'
import { ReviewShortcut, Reviews } from '../Reviews'
import {SupportLink} from '../Support'
import { useReviews } from '../useReviews'
import { playIcon } from '../ui'
import { api } from '../projects'
import type { PlaySave } from '../progress'
import { useProgress } from '../useProgress'
import { FRAME_RATE, timeLimitTicks, type WorldSpec } from './rules'
import { WorldArt } from './WorldArt'
import { AdaptiveResolution } from '../game3d/AdaptiveResolution'
import { useArtwork } from '../loadArtwork'
import { startSession } from './session'
import { WorldAudio } from './world-audio'
import { bossInfo, stageWorld, worldName, type StageSpec } from './stages'
import { hasAbilities, weapons } from './ability-ui'
import { inventory, type Inventory } from './shop'
import { useRunShop } from './RunShop'
import { decodeChain, questFor } from './quests'
import { questPath } from './QuestChain'
import { useQuestPanel, type QuestState } from './QuestPanel'
import { StoryEnding } from './story'
import './world-player.css'
import {showcaseId,showcaseRenderer} from './showcase/renderer'
import {activeKit,grades} from '../artKits'
import './showcase/showcase.css'
import { SceneCamera, SceneControls, SceneHints } from '../game3d/SceneControls'
import { MazeHud } from '../game3d/MazeHud'
import type { MazeState } from '../game3d/maze'

type Phase = 'ready' | 'loading' | 'running' | 'paused' | 'won' | 'lost' | 'error'
type Session = ReturnType<typeof startSession>
const buttons = [
  ['Left',1,<ArrowLeft/>],['Right',2,<ArrowRight/>],['Up',4,<ArrowUp/>],['Down',8,<ArrowDown/>],
  ['Action',16,'Action'],['Secondary',32,'B'],
  ['Jump',16,<><ChevronsUp/>Jump</>],['Fire',8,<><Crosshair/>Fire</>],['Dash',32,<><ChevronsRight/>Dash</>],
] as const

type Stats={
  score:number;seconds:number;lives?:number;level?:number;stage?:number;collected?:number
  progress?:number;checkpoint?:number;notice?:boolean
  bossHp?:number;battle?:boolean;flash?:boolean
  ward?:boolean;magnet?:number;air?:number;dashWait?:number;charging?:boolean;bag?:Inventory;mission?:QuestState
}

function AbilityHud({stage,stats}:{stage:StageSpec;stats:Stats}){
  const weapon=stage.weapon && weapons[stage.weapon]
  const wait=stats.dashWait??0
  const magnet=stats.magnet??0
  const jumps=1+Number(!!stage.doubleJump)+(stats.bag?.boots??0)
  const pull=stats.bag?.pull??0
  return <div className="ability-hud" role="group" aria-label="Abilities and power-ups" data-testid="ability-hud">
    {weapon && <span data-ability="weapon" data-ready={!stats.charging}
      title={weapon+(stats.charging?' recharging':' ready')+'. Hold Fire to hit enemies and collect coins.'}>
      {stage.weapon==='boomerang'?<Undo2 aria-hidden="true"/>:<Crosshair aria-hidden="true"/>}
      <b>{weapon}</b>
    </span>}
    {jumps>1 && <span data-ability="doubleJump" data-ready={!!stats.air}
      title={stats.air?'Jump again in the air. Remaining jumps · '+stats.air:'Air jumps recharge on landing.'}>
      <ChevronsUp aria-hidden="true"/><b>Jump ×{jumps}</b>
    </span>}
    {stage.dash && <span data-ability="dash" data-ready={!wait}
      title={wait?'Dash ready in '+wait.toFixed(1)+' seconds.':'Dash ready. Burst in the direction you face.'}>
      <ChevronsRight aria-hidden="true"/><b>{wait?wait.toFixed(1)+'s':'Dash'}</b>
    </span>}
    {(stats.ward || (stage.powerups && stage.powerups!=='magnet')) &&
      <span data-ability="shield" data-ready={!!stats.ward}
        title={stats.ward?'Shield active. Blocks one hit.':'Collect a shield to block one hit.'}>
        <Shield aria-hidden="true" fill={stats.ward?'currentColor':'none'}/><b>Shield</b>
      </span>}
    {(pull>0 || (stage.powerups && stage.powerups!=='shield')) &&
      <span data-ability="magnet" data-ready={magnet>0 || pull>0}
        title={magnet?'Magnet boost for '+magnet+'s.':pull?'Coin magnet · Level '+pull:'Collect a magnet to attract nearby coins.'}>
        <Magnet aria-hidden="true"/><b>{magnet?magnet+'s':pull?'Lv. '+pull:'Magnet'}</b>
      </span>}
  </div>
}

function BossHealth({boss,stats,near}:{boss:ReturnType<typeof bossInfo>;stats:Stats;near:boolean}){
  const hp=stats.bossHp??boss.hp
  if(!near)return <div className="boss-tracker">
    <Crown aria-hidden="true"/><strong><span className="boss-intro">Boss ahead ·</span> {boss.name}</strong><b>{boss.hp} HP</b>
  </div>
  return <div className="boss-tracker" data-hit={stats.flash} data-defeated={hp===0}
    data-testid="boss-health" role="meter" aria-label={boss.name+' health'}
    aria-valuemin={0} aria-valuemax={boss.hp} aria-valuenow={hp}
    aria-valuetext={hp===0?'Defeated':hp+' of '+boss.hp+' HP'}>
    {hp===0 ? <Check aria-hidden="true"/> : <Crown aria-hidden="true"/>}
    <strong>{boss.name}</strong>
    <div className="boss-segments" aria-hidden="true">
      {Array.from({length:boss.hp},(_,i)=><i key={i} data-lit={i<hp}/>)}
    </div>
    <b>{hp}/{boss.hp} HP</b>
  </div>
}

// Measure progress from spawn to gate, including routes that run right to left.
function routeProgress({platforms}:StageSpec,x:number){
  const start=platforms[0][0],end=platforms[platforms.length-1][0]
  return end===start ? 0 : Math.max(0,Math.min(100,Math.round((x-start)*100/(end-start))))
}
function largeMap({mapWidth=800,mapHeight=480}:Pick<WorldSpec,'mapWidth'|'mapHeight'>){
  return mapWidth>800 || mapHeight>480
}

export function WorldPlayer({game,onExit,save,embedded,stagePreview,project}:PlayerProps<WorldSpec>){
  const autoStart=!!embedded && game.preview
  const artwork=useArtwork(game.artwork)
  const Body=embedded?'div':'main'
  const [phase,setPhase]=useState<Phase>(autoStart?'loading':'ready')
  const [share,setShare]=useState(false)
  const [problem,setProblem]=useState('')
  const [round,setRound]=useState<{id:string;tape:string}|undefined>(()=>
    autoStart?{id:crypto.randomUUID(),tape:''}:undefined)
  const [stats,setStats]=useState<Stats>({score:0,seconds:0})
  const view=useRef<HTMLCanvasElement>(null)
  const mazeFrame=useRef<MazeState|undefined>(undefined)
  const fps=!!game.config.scene3d?.maze
  const session=useRef<Session|undefined>(undefined)
  const entering=useRef(false)
  const state=useProgress(game)
  const {manager}=state
  const reviews=useReviews(game,manager.release)
  const {beginReview}=reviews
  const active=phase==='running'||phase==='paused'
  const finished=phase==='won'||phase==='lost'
  const spec=game.config
  const showcase=showcaseId(game)
  const kit=activeKit(game)
  // Creator edits may change win conditions and reassign Action.
  const original=kit?undefined:showcase
  const actionLabel=original==='petal-post'?'Reset':original==='pulse-patrol'?'Fire':'Action'
  const instructions=original==='petal-post'
    ? 'Push a parcel onto each flower. Use Reset if a parcel gets stuck.'
    : original==='pulse-patrol'?'Move left and right. Hold Fire to hit 12 drones before three cross the defense line.':spec.instructions
  const [camera,setCamera]=useState(spec.scene3d?.camera)
  const scrolling=largeMap(spec) || spec.stages?.some(largeMap)
  const number=stagePreview?.number ?? stats.stage ?? 1
  const count=stagePreview?.total ?? spec.stages?.length
  const worlds=spec.stages?.at(-1)?.world
  const preview=stagePreview?.stage
  const stage=preview ?? spec.stages?.[number-1]
  const bag=spec.shop && active ? stats.bag : undefined
  const abilities=hasAbilities(stage) || !!(bag?.pull || bag?.ward || bag?.boots)
  const touchAbilities=abilities || !!spec.shop
  const paused=phase==='paused'
  const shop=useRunShop(bag,paused,session,embedded,{
    magnet:stats.magnet??0,air:stats.air??0,doubleJump:!!stage?.doubleJump,
  })
  const variant=stats.mission?.questVariant??0
  const missionCode=stats.mission?.questCount?stats.mission.questChain:0
  const path=useMemo(()=>missionCode && spec.npcChat && stage?.world && number>=1 && number<=15
    ? questPath(decodeChain(missionCode),stage,number,!!spec.shop):undefined,[spec,stage,number,missionCode])
  const quest=useMemo(()=>spec.quests && stage?.world && Number.isInteger(number) && number>=1 && number<=15
    ? path?.steps[stats.mission?.questIndex??0]??questFor(stage,number,spec.shop,variant):undefined,
    [spec,stage,number,variant,path,stats.mission?.questIndex])
  const chat=spec.npcChat ? (game.preview ? project??'preview' as const
    : game.release && state.player ? {slug:game.slug,release:game.release.number} : 'guest' as const) : undefined
  const guide=useQuestPanel(active && stage && quest && stats.mission ?
    {quest,state:stats.mission,number,stages:spec.stages,stage,chat,path,round:round?.id,npcChat:!!spec.npcChat}:undefined,paused,session,embedded)
  const collected=stats.collected ?? 0
  const boss=stage?.boss && stage.world ? bossInfo(stage.world) : undefined
  const nearBoss=!!boss && (stats.battle || (stats.checkpoint??0)>=2 || (stats.progress??0)>=75 || (stats.bossHp??boss.hp)<boss.hp)
  const unlocked=stage && collected>=stage.required && (!boss || stats.bossHp===0)
  const current=useMemo(()=>spec.stages ? stageWorld(spec,number-1) : spec,[spec,number])
  const sound=useMemo(()=>spec.audio ? new WorldAudio(spec) : undefined,[spec])
  const [muted,setMuted]=useState(sound?.muted)
  const rules=current.rules.join('\n')
  const moveX=/\b(left|right|pressLeft|pressRight)\b/.test(rules)
  const moveY=/\b(up|down|pressUp|pressDown)\b/.test(rules)
  const action=/\b(action|pressAction)\b/.test(rules)
  const secondary=/\b(secondary|pressSecondary)\b/.test(rules)

  useEffect(()=>{
    if(!sound)return
    // The session removes its own listeners at victory. Silence the final
    // jingle as well if the player immediately backgrounds the tab.
    const hide=()=>{if(document.hidden)sound.pause()}
    document.addEventListener('visibilitychange',hide)
    return ()=>{
      document.removeEventListener('visibilitychange',hide)
      sound.close()
    }
  },[sound])

  async function start(previous?:PlaySave){
    if(entering.current)return
    entering.current=true
    session.current?.cleanup()
    setCamera(spec.scene3d?.camera)
    sound?.reset()
    sound?.unlock()
    setPhase('loading')
    try{
      if(game.release && game.creator && !game.preview){
        const fresh=await api<{game:Game}>('/api/play/'+game.slug)
        if(fresh.game.release?.gameId!==game.release.gameId||fresh.game.release.number!==game.release.number){
          location.reload()
          return
        }
      }
      setRound({id:previous?.round??crypto.randomUUID(),tape:previous?.checkpoint.tape??''})
      if(embedded)embedded.current?.focus({preventScroll:true})
      else window.scrollTo(0,0)
    }catch(e){
      sound?.close()
      setProblem((e as Error).message)
      setPhase('error')
    }finally{entering.current=false}
  }

  useEffect(()=>{
    if(!round || !view.current || !artwork)return
    const canvas=view.current
    const deadline=timeLimitTicks(spec)
    let finishReview:ReturnType<typeof beginReview>
    let last=''
    let lastCheckpoint:number|undefined, noticeUntil=0
    const broadcast=(type:string,score:number,tick:number)=>{
      const source=navigator.webdriver?'test':game.preview?'preview':'demo'
      window.dispatchEvent(new CustomEvent('jotcade:round',{detail:{
        type,score,tick,source,game:game.preview?'preview':game.slug,
      }}))
    }
    const fail=(error:string)=>{sound?.close();setProblem(error);setPhase('error')}
    try{
      if(embedded)sound?.unlock(embedded)
      session.current=startSession(spec,canvas,round.tape,{
        draw2D:showcase?showcaseRenderer(showcase,canvas,kit):undefined,
        camera:setCamera,
        ready(restored){
          setPhase(restored?'paused':'running')
          if(restored){sound?.pause();return}
          if(!document.hidden)sound?.resume()
          broadcast('start',0,0)
          finishReview=beginReview(round.id)
          if(game.creator && !game.preview){
            void api('/api/play/'+game.slug,{round:round.id,release:game.release?.number}).catch(()=>{})
          }
        },
        change(frame){
          mazeFrame.current=frame.maze
          sound?.change(frame)
          const {lives,level,collected}=frame.variables
          const stage=frame.stage
          const route=preview ?? (stage ? spec.stages?.[stage-1] : undefined)
          const limit=route ? route.seconds*FRAME_RATE : deadline
          const seconds=Math.max(0,Math.ceil((limit-(frame.stageTick??frame.tick))/FRAME_RATE))
          const progress=route?.mapWidth ? routeProgress(route,frame.objects.find(o=>o.id==='hero')?.x ?? route.platforms[0][0]) : undefined
          const checkpoint=route?.mapWidth ? frame.variables.checkpoint : undefined
          const bossHp=route?.boss ? frame.variables.bossHp : undefined
          const battle=route?.boss && frame.variables.battle===1
          const flash=route?.boss && frame.variables.flash>0
          // Update countdowns only when the visible value changes.
          const bag=spec.shop ? inventory(frame.variables) : undefined
          const {quest,questStep,questDone,journal,questVariant,questHistory}=frame.variables
          const {questIndex=0,questCount=0,questChain=0,chainJournal=0}=frame.variables
          const mission=spec.quests?{quest,questStep,questDone,journal,questVariant,questHistory,
            questIndex,questCount,questChain,chainJournal}:undefined
          const ward=(spec.shop || route?.powerups) && frame.variables.ward===1
          const magnet=route?.powerups ? Math.ceil((frame.variables.magnet??0)/FRAME_RATE) : undefined
          const air=(spec.shop || route?.doubleJump) ? frame.variables.air??0 : undefined
          const dashWait=route?.dash ? Math.ceil(10*frame.variables.dashWait/FRAME_RATE)/10 : undefined
          // The single projectile must also finish its flight before firing again.
          const charging=route?.weapon && (frame.variables.firing>0 ||
            frame.objects.some(o=>(o.id==='shot' || o.id==='boomerang') && (o.vx!==0 || o.vy!==0)))
          if(checkpoint!==lastCheckpoint){
            // Announce new checkpoints, never one already reached in a restored save.
            noticeUntil=lastCheckpoint!==undefined && checkpoint && checkpoint>lastCheckpoint ? frame.tick+2*FRAME_RATE : 0
            lastCheckpoint=checkpoint
          }
          const notice=frame.tick<noticeUntil
          const value=[frame.score,seconds,lives,level,stage,collected,progress,checkpoint,notice,bossHp,battle,flash,ward,magnet,air,dashWait,charging,
            bag?.wallet,bag?.pull,bag?.hearts,bag?.boots,bag?.guard,quest,questStep,questDone,journal,questVariant,questHistory,
            questIndex,questCount,questChain,chainJournal].join('/')
          if(value!==last){
            last=value
            setStats({score:frame.score,seconds,lives,level,stage,collected,progress,checkpoint,notice,bossHp,battle,flash,ward,magnet,air,dashWait,charging,bag,mission})
          }
          if(navigator.webdriver||import.meta.env.MODE==='qa')canvas.dataset.tick=String(frame.tick)
          if(import.meta.env.MODE==='qa'&&frame.maze)Object.assign(canvas.dataset,{
            keys:frame.maze.keys.filter(key=>key.taken).length,ammo:frame.maze.ammo,z:frame.maze.z
          })
        },
        save(frame,tape){
          const checkpoint=manager.recordWorld(frame,tape,round.id)
          if(frame.status==='won'||frame.status==='lost'){
            if(checkpoint && finishReview)void finishReview(checkpoint)
            setPhase(frame.status)
            broadcast(frame.status==='won'?'win':'loss',frame.score,frame.tick)
          }
        },
        pause:paused=>{
          if(paused)sound?.pause()
          else sound?.resume()
          setPhase(paused?'paused':'running')
        },
        fail,
      },embedded?.current,artwork)
    }catch{
      fail('This browser could not start the game. Try refreshing the page.')
    }
    return ()=>{session.current?.cleanup();session.current=undefined;sound?.reset()}
  },[round,manager,game,spec,beginReview,embedded,sound,preview,artwork,showcase,kit])

  function touch(button:typeof buttons[number]){
    const [label,mask,glyph]=button
    const release=(e:PointerEvent<HTMLButtonElement>)=>session.current?.input('p'+e.pointerId,0)
    return <button key={label} aria-label={label==='Action'?actionLabel:label} disabled={phase==='paused'}
      className={'world-key key-'+mask}
      onPointerDown={e=>{
        e.currentTarget.setPointerCapture(e.pointerId)
        session.current?.input('p'+e.pointerId,mask)
      }}
      onLostPointerCapture={release} onPointerCancel={release} onPointerUp={release}
      onClick={e=>{
        if(e.detail!==0)return
        session.current?.input('assist',mask)
        session.current?.input('assist',0)
      }}>{label==='Action'?actionLabel:glyph}</button>
  }
  const keys=<p className="keys">
    {fps ? <><kbd>WASD</kbd> Move <kbd>Mouse / arrows</kbd> Aim <kbd>Click / F</kbd> Fire <kbd>R</kbd> Reload</> : spec.scene3d ? <><kbd>WASD</kbd> or arrows to move <kbd>C</kbd> Camera</> :
      (moveX || moveY) && <><kbd>{touchAbilities?'← →':'Arrows'}</kbd> Move</>}
    {!fps && (spec.scene3d || action) && <><kbd>Space</kbd> {stage?.doubleJump && bag?.boots?'Triple jump':stage?.doubleJump || bag?.boots?'Double jump':stage?'Jump':actionLabel}</>}
    {stage?.weapon && <><kbd>F</kbd> Hold to fire</>}
    {stage?.dash ? <><kbd>Shift</kbd> Dash</> : secondary && <><kbd>X</kbd> Secondary</>}
    {spec.shop && <><kbd>B</kbd> Shop <kbd>I</kbd> Inventory</>}
    {spec.quests && <><kbd>E</kbd> Talk <kbd>Q</kbd> Quest log</>}
    <kbd>P</kbd> Pause
  </p>
  const saved=state.save
  let hint=spec.scene3d && stage?<SceneHints stage={stage} final={number===count} playing/>:current.instructions
  if(showcase)hint=instructions
  if(fps)hint=<><span className="scene-touch-hint">Drag the view to aim. </span>Collect the cards marked by colored rings. Reach the green exit before time runs out.</>
  if(unlocked)hint=number===count?'Reach the heart to finish the rescue.':'The gate is open. Reach it to continue.'
  if(nearBoss && boss && stage){
    const missing=stage.required-collected
    hint=stats.bossHp===0
      ? <>{boss.name} defeated! {unlocked ? hint : 'Collect '+missing+' more '+(missing===1?'coin.':'coins.')}</>
      : 'Jump on '+boss.name+(stage.weapon?' or fire at it':'')+'. Avoid its body and jump over ground waves.'
  }
  return <div className={'page player world-player'+(active?' active':'')} data-campaign={!!stage} data-boss={!!boss} data-showcase={showcase}
    data-abilities={touchAbilities} data-shop={!!spec.shop} data-quests={!!quest} data-scene={!!spec.scene3d} data-maze={fps}>
    {!embedded && <PlayerHeader game={game} onExit={onExit} active={active} progress={state}
      share={()=>{session.current?.pause();setShare(true)}}/>}
    {!embedded&&<PlayTools game={game} reviews={reviews} playing={active}/>}
    <Body className={'play-page'+(finished?' finished':'')}>
      <div className="arena">
        {active && <div className="world-hud">
          <div className="run-vitals">
            <span>{showcase==='pulse-patrol'?<Crosshair/>:<Star fill="currentColor"/>}<output aria-label="Score" aria-live="off">{stats.score}</output>
              {original&&<b className="demo-goal">{original==='petal-post'?'/ 2':'/ 12'}</b>}
            </span>
            {stats.lives!==undefined && <span><Heart fill="currentColor" className="world-lives"/><output aria-label="Lives" aria-live="off">{stats.lives}</output></span>}
          </div>
          {stage && <div className="stage-strip">
          <div className="stage-tracker" key={number} data-region={stage.world}>
            <div className="stage-tracker-title" role="status" aria-atomic="true">
              {stage.world && <span>World {stage.world}</span>}
              <b data-testid="stage-number">Stage {number}/{count}</b>
              <strong data-checkpoint={stats.notice}>
                {stats.notice ? 'Checkpoint '+stats.checkpoint+' reached!' : stage.name}
              </strong>
            </div>
            <div className="stage-target" data-open={unlocked}>
              {unlocked ? <LockKeyholeOpen aria-hidden="true"/> : <Coins aria-hidden="true"/>}
              <output aria-label="Coins collected toward goal">{Math.min(collected,stage.required)}/{stage.required}</output>
            </div>
            {boss && <BossHealth boss={boss} stats={stats} near={nearBoss}/>}
            {stats.progress!==undefined && <div className="stage-progress" role="progressbar" aria-label="Map progress"
              aria-valuenow={stats.progress}>
              <div style={{transform:'scaleX('+stats.progress/100+')'}}/>
              {[1,2].map(n=><i key={n} data-reached={(stats.checkpoint??0)>=n}/>)}
            </div>}
          </div>
          {guide.launchers}
          </div>}
          {!stage && stats.level!==undefined && <span>Lv. {stats.level}</span>}
          <span className="world-clock"><Clock3/>{Math.floor(stats.seconds/60)}:{String(stats.seconds%60).padStart(2,'0')}</span>
          {shop.launchers}
          {sound && <button type="button" className="icon" aria-label={muted?'Unmute sound':'Mute sound'}
            title={muted?'Unmute sound':'Mute sound'} onClick={event=>{
              setMuted(sound.toggle())
              if(event.detail)embedded?.current?.focus({preventScroll:true})
            }}>{muted?<VolumeX/>:<Volume2/>}</button>}
          <button aria-label={paused?'Continue':'Pause'} className="icon" onClick={()=>{
            if(paused)session.current?.resume()
            else session.current?.pause()
          }}>{paused?playIcon:<Pause fill="currentColor"/>}</button>
          {abilities && stage && <AbilityHud stage={stage} stats={stats}/>}
        </div>}
        <div className="stage">
          {!active && !finished && !(spec.scene3d && phase==='loading') && (showcase
            ? <img className="demo-poster" style={kit?{filter:grades[kit.grade]}:undefined} alt="" src={'/brand/'+showcase+'-hd.webp'}/>
            : <WorldArt spec={spec} artwork={game.artwork}/>)}
          <canvas key={spec.scene3d?'scene':scrolling?'scroll':'fixed'} ref={view} width={800} height={480} className="world-board" hidden={!active&&!finished}
            style={kit?{filter:grades[kit.grade]}:undefined} data-kit={kit?.family}
            data-testid={spec.scene3d?'scene-play':'game'} role="img" aria-label={game.title+' — '+(active && !showcase ? current.instructions : instructions)}/>
          {fps && phase==='running' && <MazeHud state={mazeFrame}/>}
          {spec.scene3d && !fps && phase==='running' && <SceneCamera mode={camera??spec.scene3d.camera} toggle={()=>{
            session.current?.switchCamera()
            embedded?.current?.focus({preventScroll:true})
          }}/>}
          {paused && <div className="veil">
            <h2>Paused</h2>
            <div>
              <button className="primary" onClick={()=>session.current?.resume()}>{playIcon}Resume</button>
              <button className="outline" onClick={()=>void start()}><RotateCcw/>Restart</button>
            </div>
            {manager.release && saved?.round===round?.id && <button className="exit-run" onClick={()=>{
              sound?.close()
              setRound(undefined);setPhase('ready')
            }}>Save &amp; exit</button>}
          </div>}
          {phase==='loading' && <div className="veil" role="status">Loading game…</div>}
        </div>
        {active && (spec.scene3d ? <SceneControls input={(name,mask)=>session.current?.input(name,mask)}
          paused={paused} dash={!!stage?.dash} fps={fps} weapon={fps || !!stage?.weapon}/> : <div className="world-controls">
          <div className={'world-move'+(!touchAbilities&&moveX&&moveY?' dpad':'')}>
            {moveX && <>{touch(buttons[0])}{touch(buttons[1])}</>}
            {!touchAbilities && moveY && <>{touch(buttons[2])}{touch(buttons[3])}</>}
          </div>
          <div className="world-actions">
            {touchAbilities?<>{stage?.dash && touch(buttons[8])}{stage?.weapon && touch(buttons[7])}{touch(buttons[6])}</>:
              <>{secondary && touch(buttons[5])}{action && touch(buttons[4])}</>}
          </div>
        </div>)}
      </div>
      <div className="details">
        {!active && state.favoriteError && <p role="alert">{state.favoriteError}</p>}
        {phase==='error'?<>
          <h1>Couldn’t play this game</h1><p role="alert">{problem}</p>
          <button className="primary" onClick={()=>void start()}><RotateCcw/>Try again</button>
        </>:finished?<>
          <h1 role="status">{phase==='won'?(stagePreview?'Stage cleared!':'You win!'):'Game over'}</h1>
          {phase==='won' && !stagePreview && spec.npcChat && stats.mission && <StoryEnding state={stats.mission} count={spec.stages?.length??1}/>}
          {stage && <p className="stage-result">{phase==='won' && !stagePreview
            ? 'All '+count+' stages cleared' : (stage.world ? worldName(stage.world)+' · ' : '')+'Stage '+number+'/'+count+' · '+stage.name}</p>}
          <div className="final-score">Score<strong>{stats.score}</strong></div>
          <Challenge game={game} score={stats.score}/>
          <button className="primary" disabled={!!state.conflict} onClick={()=>void start()}><RotateCcw/>Play again</button>
          <SaveInfo progress={state} choose/>
          {save}<SupportLink game={game}/>
          {!game.preview && <button className="outline" onClick={()=>setShare(true)}><Share2/>Share score</button>}
          <ReviewShortcut reviews={reviews} finished/>
        </>:active?<>
          {paused && spec.scene3d && <AdaptiveResolution/>}
          {paused && <SaveInfo progress={state} choose={false}/>}
          <p>{stage?.world && <strong className="stage-result">{worldName(stage.world)} · </strong>}{hint}</p>
          {keys}
        </>:<>
          <GameIntro game={game} mode={fps?'3D FPS':spec.scene3d?'3D Game':'2D Game'} reviews={reviews}/>
          {worlds && <strong className="stage-result">
            {worlds} {worlds===1?'world':'worlds'} · {count} stages · 2 checkpoints per stage
          </strong>}
          <p dir="auto">{known(game.description)}</p>
          {saved?.status==='paused' && !state.conflict && <>
            <p className="run-summary">{summary(saved)}</p>
            <button className="primary" disabled={phase==='loading'} onClick={()=>void start(saved)}>{playIcon}Continue game</button>
          </>}
          <button className={saved?.status==='paused'?'outline':'primary'}
            disabled={!state.ready || phase==='loading' || !!state.conflict} onClick={()=>void start()}>
            {playIcon}{saved?.status==='paused'?'New game':'Play now'}
          </button>
          {save ?? (!game.preview && !state.player && !saved && <small>No account needed</small>)}
          <SupportLink game={game}/><SaveInfo progress={state} choose/>
        </>}
      </div>
      {phase==='ready' && <PlayHelp keys={keys}>
        {spec.scene3d && stage ? <SceneHints stage={stage} final={number===count}/> : instructions}
      </PlayHelp>}
    </Body>
    {shop.dialog}
    {guide.dialog}
    {!active && phase!=='loading' && reviews.enabled && <Reviews game={game} reviews={reviews} finished={finished}/>}
    {share && <ShareDialog release={game.release?.number} score={finished?stats.score:undefined} close={()=>setShare(false)}/>}
  </div>
}
