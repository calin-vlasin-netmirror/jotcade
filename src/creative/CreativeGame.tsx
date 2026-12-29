import {useMemo,useRef,useState} from 'react'
import {Share2,Users} from 'lucide-react'
import {DuoPlayer} from './duo/DuoPlayer'
import {keyboardHint} from './free/keyboard'
import {GameIntro,GameLinks,PlayHelp,PlayerHeader,type PlayerProps,SaveInfo,ShareDialog,summary} from '../Player'
import type {WorldSpec} from '../game2d/rules'
import {builtins,type Game} from '../catalog'
import {thumbnail} from '../thumbnail'
import type {PlaySave} from '../progress'
import {useProgress} from '../useProgress'
import {useReviews} from '../useReviews'
import {Reviews} from '../Reviews'
import {api,hosted} from '../projects'
import {playIcon} from '../ui'
import {WorldArt} from '../game2d/WorldArt'
import CreativePlayer from './CreativePlayer'
import FreePlayer from './free/FreePlayer'
import {LaunchControls} from './free/ControlHelp'
import {controlGuide} from './free/controlGuide'
import {preference} from './free/rewards'
import {SupportLink} from '../Support'
import {TimeTrial} from './TimeTrial'
import {useArtwork} from '../loadArtwork'
import {Challenge,PlayTools} from '../Challenge'

type Round={id:string;tape:string}
export default function CreativeGame({game,onExit,save,embedded,onRecording,pointing,resume}:PlayerProps<WorldSpec>){
  const project=game.config.creative!
  const artwork=useArtwork(game.artwork)
  const guide=useMemo(()=>!embedded&&!game.preview&&project.format?controlGuide(project):undefined,[embedded,game.preview,project])
  const state=useProgress(game)
  const {manager}=state
  const reviews=useReviews(game,manager.release)
  const finish=useRef<ReturnType<typeof reviews.beginReview>>(undefined)
  const [round,setRound]=useState<Round|undefined>(()=>embedded?{id:crypto.randomUUID(),tape:resume??''}:undefined)
  const [problem,setProblem]=useState('')
  const [share,setShare]=useState(false)
  const [duo,openDuo]=useState(()=>typeof location!=='undefined'&&new URLSearchParams(location.search).has('duo'))
  const canInvite=hosted&&!game.preview&&game.release&&game.creator
  const [finished,setFinished]=useState(false)
  const [lastScore,score]=useState<number>()
  const [loading,setLoading]=useState(false)
  const started=useRef('')
  const saved=state.save
  async function play(previous?:PlaySave){
    if(loading)return
    setLoading(true);setProblem('')
    try{
      if(game.release && game.creator && !game.preview){
        const {game:latest}=await api<{game:Game}>('/api/play/'+game.slug)
        if(latest.release?.gameId!==game.release.gameId||latest.release.number!==game.release.number){location.reload();return}
      }
      setFinished(false)
      score(undefined)
      setRound({id:previous?.round??crypto.randomUUID(),tape:previous?.checkpoint.tape??''})
      window.scrollTo(0,0)
    }catch(e){setProblem((e as Error).message)}
    finally{setLoading(false)}
  }
  const Engine=project.format?FreePlayer:CreativePlayer
  const engine=round&&(!artwork?<p role="status">Loading artwork…</p>:<Engine key={round.id} project={project} artwork={artwork} autoPlay resume={round.tape}
    {...(guide?{guide}:{})}
    {...(project.format&&embedded&&game.preview?{onRecording,pointing}:{})}
    {...(project.format&&state.player&&game.release&&game.creator&&!game.preview?{account:{slug:game.slug,release:game.release.number,playerId:state.player.id}}:{})}
    onStarted={()=>{
      if(started.current===round.id||round.tape||game.preview)return
      window.dispatchEvent(new CustomEvent('jotcade:round',{detail:{type:'start',game:game.slug,tick:0,score:0}}))
      started.current=round.id
      finish.current=reviews.beginReview(round.id)
      if(game.creator)void api('/api/play/'+game.slug,{round:round.id,release:game.release?.number}).catch(()=>{})
    }}
    onSave={(tape,run)=>{
      if(run.status==='lost'||run.status==='won'){
        score(run.score)
        if(!game.preview)window.dispatchEvent(new CustomEvent('jotcade:round',{detail:{type:run.status==='won'?'win':'loss',game:game.slug,score:run.score,tick:run.tick}}))
      }
      const checkpoint=manager.recordWorld(run,tape,round.id)
      if(checkpoint&&run.status!=='running'&&finish.current)void finish.current(checkpoint)
    }}
    onFinish={()=>{setFinished(true)}}
    onRestart={()=>void play()}
    onExit={embedded?undefined:()=>{setRound(undefined);setFinished(false);setProblem('')}}
  />)
  if(embedded)return engine
  if(duo&&canInvite&&game.release)return <div className="page player">
    {artwork?<DuoPlayer slug={game.slug} version={game.release.number} project={project} artwork={artwork}
      close={()=>{openDuo(false);if(location.search.includes('duo='))history.replaceState(null,'',location.pathname)}}/>:<p role="status">Loading artwork…</p>}
  </div>
  return <div className={'page player creative-guest'+(round?' active':'')}>
    <PlayerHeader game={game} onExit={onExit} active={!!round} progress={state} share={round?undefined:()=>setShare(true)}/>
    <main className="play-page">
      <div className="arena">{engine??(builtins.includes(game)?
        <div className="stage showcase-stage"><img className="showcase-cover" alt="" width="1178" height="661"
          {...thumbnail(game.slug,'(max-width: 900px) 93vw, (max-width: 1418px) 61vw, 860px')}/></div>:
        <div className="stage"><WorldArt spec={game.config} artwork={game.artwork}/></div>)}</div>
      {!round?<div className="details">
        <GameIntro game={game} deferLinks mode={'Creative ' + (project.format?.toUpperCase()??'3D')} reviews={reviews}/>
        <p>{project.keyboard?keyboardHint(game.description,project.keyboard):game.description}</p>
        {problem&&<p role="alert">{problem}</p>}
        {saved?.status==='paused'&&!state.conflict&&<>
          <p className="run-summary">{summary(saved)}</p>
          <button className="primary" disabled={loading} onClick={()=>void play(saved)}>{playIcon}Continue game</button>
        </>}
        <button className={saved?.status==='paused'?'outline':'primary'} disabled={loading||!state.ready||!!state.conflict}
          onClick={()=>void play()}>{playIcon}{saved?.status==='paused'?'New game':'Play now'}</button>
        {save??(!game.preview&&!state.player&&!saved&&<small>No account needed</small>)}
        {canInvite&&<button className="outline" data-testid="duo-open" onClick={()=>{openDuo(true);window.scrollTo(0,0)}}><Users size={18}/>Play together</button>}
        <div className="guest-links"><GameLinks game={game}/></div>
        <SupportLink game={game}/><SaveInfo progress={state} choose/>
      </div>:<><SaveInfo progress={state} choose={false}/>{finished&&<SupportLink game={game}/>}</>}
      {loading&&<p role="status">Checking release…</p>}
      {round&&problem&&<p role="alert">{problem}</p>}
      {!round&&(guide?<LaunchControls guide={guide} locale={preference()}/>:<PlayHelp>{game.config.instructions}</PlayHelp>)}
    </main>
    {finished&&lastScore!==undefined&&!game.preview&&<div className="score-actions">
      <Challenge game={game} score={lastScore}/><button className="outline" onClick={()=>setShare(true)}><Share2 aria-hidden/>Share score</button>
    </div>}
    <PlayTools game={game} reviews={reviews} playing={!!round&&!finished}/>
    {state.player&&game.release&&!game.preview&&<TimeTrial slug={game.slug} release={game.release.number} active={!!round&&!finished}/>}
    {(!round||finished)&&reviews.enabled&&<Reviews game={game} reviews={reviews}/>}
    {share&&<ShareDialog release={game.release?.number} score={finished?lastScore:undefined} close={()=>setShare(false)}/>}
  </div>
}
