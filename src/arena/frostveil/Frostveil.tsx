import {useContext,useEffect,useMemo,useRef,useState,useReducer} from 'react'
import {CircleHelp,Coins,Shield,Swords,Target,Pause,ListOrdered,Play,House,ChevronRight,Check,Minus,Plus,Crosshair,ArrowRight,RotateCcw} from 'lucide-react'
import {type ArenaSpec,type Hero,HZ,rule} from '../types'
import {arenaHeroes,getHero,getItem} from '../catalog'
import {coreOpen,inShop,homeBase,point,laneNames,towersPerLane} from '../world'
import {frostSpec,lore,preferredLane} from './spec'
import {appearanceOf,isFrostHero,waysOf} from './appearance'
import {supportsFrost} from './compatible'
import {ArenaLoading,ArenaWorld,palette} from '../ArenaCover'
import {Brand,Screen,Guide,Portrait,Spell,Modal,Shop,Scores,Gear} from './bits'
import {mountField} from './field'
import {FrostAudio} from './audio'
import {useArtwork} from '../../loadArtwork'
import {registerHeroModels} from './heroImport'
import {Volume2,VolumeX,Settings2,Clapperboard,Flag} from 'lucide-react'
import {graphics,remember,qualityLevels,type Quality} from './climate'
import {teamCall} from '../tactics'
import {Round,hotkeys,type Overlay,colors,clock,bound} from './round'
import './frost.css'
import './battle.css'
import './responsive.css'
import './cinema.css'
import './draft.css'
import {connectCheck,lastCheck} from '../visualCheck'
import HeroStage from './HeroStage'
import HeroStand from './HeroStand'
import {HeroPictures,HeroWays} from '../pictures'
import {heroSlot,portraitSlot} from '../../artwork'
import {HeroPainting} from '../paint/HeroPainting'

const difficulty=['easy','normal','hard'] as const
/** The words of the creator, or what the hero is and how to play it. */
const describe=(hero:Hero,{cast}:ArenaSpec)=>{
  const {title,story}=cast?.[hero.id]??{},usual=isFrostHero(hero)?lore[hero.id]:tipsFor(hero)
  return {epithet:title?<bdi translate="no">{title}</bdi>:usual.epithet,bio:story?<bdi translate="no">{story}</bdi>:usual.bio}
}
function tipsFor(hero:Hero){
  const tips={
    ranger:'Keep your distance. Fire from behind your minions and kite enemies as they close in.',
    mage:'Chain your spells from cover. Save enough mana for your ultimate when a fight breaks out.',
    warden:'Lead the charge. Hold the front line and draw fire away from your allies.',
    assassin:'Approach from the flank. Strike exposed targets, then slip away before reinforcements arrive.',
    support:'Stay close to your team. Protect your allies and help your minions break through the lane.',
  }
  return {epithet:appearanceOf(hero),bio:tips[hero.role]}
}
type Props={spec?:ArenaSpec;artwork?:import('../../artwork').Artwork;title?:string;exit?:()=>void;initialHero?:string;onStart?:()=>void
  /** Go straight into the battle with that hero. Leaving it leads to the hero screen. */
  instant?:boolean
  online?:{active:boolean;toggle:(active:boolean)=>void;actions:(id:string)=>React.ReactNode}}
export default function Frostveil({spec=frostSpec,artwork,title=supportsFrost(spec)?'Frostveil':'Battle Arena',exit,initialHero=spec.heroes[0],onStart,instant=false,online}:Props){
  const skins=useArtwork(artwork)
  const [quality,setQuality]=useState(graphics)
  const [settings,configure]=useState(false)
  function choose(level:Quality){setQuality(level);remember(level)}
  const [sound]=useState(()=>new FrostAudio())
  const [muted,mute]=useState(sound.silent)
  const toggle=()=>mute(sound.toggle())
  const audioButton=<button className="fv-icon fv-sound" title={muted?'Enable sound (M)':'Mute sound (M)'}
    aria-label={muted?'Enable sound':'Mute sound'} onClick={toggle}>{muted?<VolumeX/>:<Volume2/>}</button>
  const [id,pick]=useState(initialHero),[lane,setLane]=useState(preferredLane(spec,getHero(spec,initialHero)!.role))
  const [mode,setMode]=useState(spec.difficulty)
  const [game,launch]=useState<Round|null>(null)
  const [manual,guide]=useState(false)
  const [showcase,inspect]=useState(false)
  const [loading,load]=useState(false)
  const [err,error]=useState('')
  const hero=getHero(spec,id)!
  const profile=describe(hero,spec),lanes=laneNames(spec)
  const classic=supportsFrost(spec)&&isFrostHero(hero)
  const roster=useContext(HeroWays),ways=useMemo(()=>roster??waysOf(arenaHeroes(spec)),[roster,spec])
  // A painting fills the screen and a square picture stands in it. Every other hero stands there as a model.
  const pictures=useContext(HeroPictures),splash=pictures?.[heroSlot('splash',id)]
  const [missing,lose]=useState<string[]>([])
  const painting=splash&&!missing.includes(splash)?splash:undefined
  const square=!splash&&(!!pictures?.[portraitSlot(id)]||classic&&!hero.portrait)
  const [flat,flatten]=useState(false)
  const [sky,,horizon,light]=palette[spec.theme]
  const start=()=>{
    error('');load(true)
    window.setTimeout(()=>{
      try{
        if(!window.WebGL2RenderingContext)throw Error('WebGL 2 required')
        const settings={...spec,difficulty:mode}
        connectCheck(settings,spec)
        registerHeroModels(settings,skins)
        launch(new Round(id,lane,crypto.getRandomValues(new Uint32Array(1))[0],settings))
        onStart?.()
      }catch{error('This match needs a WebGL 2 browser with hardware acceleration.')}
      load(false);hurry(false)
    },60)
  }
  const [direct,hurry]=useState(instant),begun=useRef(false)
  useEffect(()=>{
    if(!direct||!skins||begun.current)return
    begun.current=true
    start()
  })
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){guide(false);configure(false);inspect(false)}
      if(e.ctrlKey||e.altKey||e.metaKey||e.repeat)return
      if(e.key.toLowerCase()==='m')mute(sound.toggle())
      else sound.unlock()
    }
    window.addEventListener('keydown',onKey)
    document.addEventListener('visibilitychange',sound.visibility)
    return ()=>{
      window.removeEventListener('keydown',onKey)
      document.removeEventListener('visibilitychange',sound.visibility)
      sound.dispose()
    }
  },[sound])
  const snow=Array.from({length:54},(_,i)=><b key={i} style={{left:(i*59%100)+'%',animationDuration:8+(i*5%13)+'s',animationDelay:-(i*1.41%17)+'s',opacity:.25+i%6*.12}}/>)
  if(direct&&!game)return <ArenaLoading spec={spec} artwork={artwork}/>
  return <div className="fv" onPointerDownCapture={()=>sound.unlock()} onClickCapture={e=>{
    const button=(e.target as Element).closest('button')
    if(button&&!button.disabled&&!button.classList.contains('fv-sound')){
      sound.unlock()
      sound.play(button.closest('.fv-stock,.fv-inventory')?'gold':'select')
    }
  }}>
    {game?<Match title={title} game={game} quality={quality} choose={choose} swap={launch} audioButton={audioButton} sound={sound} back={()=>launch(null)} again={start} fail={()=>{launch(null);error('Unable to start the 3D scene. Enable graphics acceleration and reopen the game.')}}/>:
      <div className={'fv-home'+(!classic?' fv-custom':id==='vaeli'?'':' alternate')+(painting?' fv-painted':'')} data-theme={spec.theme}
        style={{'--sky':sky,'--horizon':horizon,'--light':light} as React.CSSProperties}>
        <div className="fv-cover"/>
        {!classic&&!painting&&<ArenaWorld spec={spec} artwork={artwork}/>}
        {painting?<HeroPainting spec={spec} hero={id} id={painting} fail={()=>lose(list=>[...list,painting])}/>:
          !square&&!flat?skins&&<HeroStand hero={hero} spec={spec} ways={ways} skins={skins} label={hero.name} fail={()=>flatten(true)}/>:
          (!classic||id!=='vaeli'||!!hero.portrait)&&<div className="fv-art" key={`portrait-${id}`}><Portrait hero={hero} large/></div>}
        <div className="fv-snow" aria-hidden>{snow}</div>
        <div className="fv-top">
          <Brand title={title}/>
          <div>{exit&&<button onClick={exit}>Exit</button>}<button aria-label="How to play" onClick={()=>guide(true)}><CircleHelp/><span>How to play</span></button>
          <button className="fv-icon" aria-label="Graphics settings" onClick={()=>configure(true)}><Settings2/></button>
          {audioButton}<Screen/></div>
        </div>
        <div className="fv-hero" key={`profile-${id}`}>
          <div className="fv-cap"><i/>{hero.role} <span>◆</span> {profile.epithet}
            <button className="fv-inspect" disabled={!skins} onClick={()=>inspect(true)}>Inspect 3D</button>
          </div>
          <h1 data-long={hero.name.length>8}>{hero.name}</h1><p>{profile.bio}</p>
          <div className="fv-spells">{hero.abilities.map((spell,i)=><Spell key={i} spell={spell} hero={id} i={i}/>)}</div>
        </div>
        <section className={'fv-draft'+(online?' fv-mode-pick':'')}>
          {online?<div className="fv-tabs fv-mode" role="group" aria-label="Game mode">
            <button className={!online.active?'chosen':''} aria-pressed={!online.active} onClick={()=>online.toggle(false)}>Solo vs AI</button>
            <button className={online.active?'chosen':''} data-testid="frost-online" aria-pressed={online.active} onClick={()=>online.toggle(true)}>Online {spec.teamSize}v{spec.teamSize}</button>
          </div>:<div className="fv-cap"><Swords/>{spec.teamSize}v{spec.teamSize} &nbsp; / &nbsp; Solo vs AI</div>}
          <h2>Choose your hero</h2>
          <div className="fv-grid" data-scroll={spec.heroes.length>10}>
            {spec.heroes.map(k=><button key={k} title={getHero(spec,k)!.name} aria-label={getHero(spec,k)!.name} className={k===id?'chosen':''} aria-pressed={k===id}
              onClick={()=>{pick(k);setLane(preferredLane(spec,getHero(spec,k)!.role))}}>
              <Portrait hero={getHero(spec,k)!}/><span>{getHero(spec,k)!.name}</span>{k===id&&<i><Check size={13} strokeWidth={3}/></i>}
            </button>)}
          </div>
          {online?.active?online.actions(id):<><div className="fv-choice">
            <div><label>Starting lane</label><div className="fv-tabs">{lanes.map((name,i)=>
              <button key={name} className={lane===i?'chosen':''} onClick={()=>setLane(i)}>{name}</button>)}</div></div>
            <div><label>Bot difficulty</label><div className="fv-tabs">{difficulty.map(d=>
              <button key={d} className={mode===d?'chosen':''} onClick={()=>setMode(d)}>{d}</button>)}</div></div>
          </div>
          <button className="fv-gold deploy" disabled={loading||!skins} onClick={start}>{!skins?'Loading custom models…':loading?'Entering the arena…':'Enter battle'} <ArrowRight/></button>
          <p className="fv-foot">{err||spec.lanes+(spec.lanes===1?' lane':' lanes')+'  ·  Destroy the enemy core  ·  '+spec.minutes+' min limit'}</p></>}
        </section>
        {settings&&<Modal close={()=>configure(false)}>
          <div className="fv-cap">Display</div><h2>Graphics settings</h2>
          <Graphics quality={quality} choose={choose}/>
          <VoiceOption sound={sound}/>
          <button className="fv-gold" onClick={()=>configure(false)}>Done <Check/></button>
        </Modal>}
        {manual&&<Guide spec={spec} close={()=>guide(false)}/>}
        {showcase&&<HeroStage hero={hero} spec={spec} skins={skins??undefined} close={()=>inspect(false)}/>}
      </div>}
  </div>
}

type Display={quality:Quality;choose:(level:Quality)=>void}
function VoiceOption({sound}:{sound:FrostAudio}){
  const [enabled,set]=useState(sound.speech.enabled)
  const [support,detect]=useState(false)
  useEffect(()=>{
    if(typeof speechSynthesis==='undefined')return
    const refresh=()=>detect(sound.speech.voices.length>0)
    refresh()
    speechSynthesis.addEventListener('voiceschanged',refresh)
    return ()=>speechSynthesis.removeEventListener('voiceschanged',refresh)
  },[sound])
  return <button className="fv-voice" disabled={!support} aria-pressed={enabled} onClick={()=>{
    sound.speech.enabled=!enabled;set(!enabled);if(enabled)sound.speech.stop()
  }}>{support?'Local hero voices · '+(enabled?'On':'Off'):'Hero voices need an installed English voice'}</button>
}
function Graphics({quality,choose}:Display){
  const details={
    Low:'Lightweight rendering for slower devices.',
    Medium:'Soft shadows and smoother edges.',
    High:'Detailed surfaces, soft light and contact shadows.',
    Ultra:'Fine shadows, reflected light and smoother motion. Best on a dedicated GPU.',
  }
  return <div className="fv-quality">
    <div className="fv-tabs" role="group" aria-label="Graphics quality">
      {qualityLevels.map(level=><button key={level} aria-pressed={level===quality} className={level===quality?'chosen':''} onClick={()=>choose(level)}>{level}</button>)}
    </div>
    <p>{details[quality]}</p>
  </div>
}
function Match({title,game,back,again,fail,sound,audioButton,quality,choose,swap}:Display&{title:string;game:Round;swap:(round:Round)=>void;back:()=>void;again:()=>void;fail:()=>void;sound:FrostAudio;audioButton:React.ReactNode}){
  const canvas=useRef<HTMLCanvasElement>(null),overlay=useRef<HTMLCanvasElement>(null),map=useRef<HTMLCanvasElement>(null)
  const [,update]=useReducer(n=>n+1,0)
  const s=game.state,u=game.me,hero=game.hero,lanes=game.lanes
  const finished=s.winner!==null&&!game.source
  const replay=()=>swap(game.replay())
  const team=teamCall(game.view)
  const leaveReplay=()=>{if(game.source)swap(game.source)}
  useEffect(()=>{sound.setBattle(!game.paused,finished)},[game,game.paused,finished,sound])
  useEffect(()=>()=>sound.reset(),[game,sound])
  function panel(next:Overlay){
    game.aim=-1
    game.panel=game.panel===next?'':next
    update()
  }
  const close=()=>panel('')
  useEffect(()=>{
    let stop:()=>void
    try{stop=mountField(game,canvas.current!,overlay.current!,map.current!,update,sound,quality)}
    catch(e){console.error(e);fail();return}
    function key(e:KeyboardEvent){
      if(e.altKey||e.metaKey||e.ctrlKey||game.state.winner!==null)return
      const k=e.key.toUpperCase()
      if(['TAB',' ','ESCAPE'].includes(k))e.preventDefault()
      if(e.repeat)return
      if(k==='ESCAPE'){
        if(game.panel)close()
        else if(game.aim>=0){game.aim=-1;update()}
        else panel('pause')
        return
      }
      if(game.source&&k==='I')return
      if(k==='P'||k==='I'||k==='H'||k==='TAB'){panel(k==='P'?'pause':k==='I'?'shop':k==='H'?'guide':'scores');return}
      if(game.paused)return
      if(game.source){if(k===' ')game.resetView();return}
      if(hotkeys.includes(k))game.skill(hotkeys.indexOf(k))
      else if(k==='A')game.pushLane()
      else if(k===' ')game.resetView()
      else if(k==='S'||k==='B'){
        game.aim=-1;game.issue({move:point(k==='S'?u:homeBase(s,0))});game.resetView()
      }
      else if(/^[1-6]$/.test(k))game.use(Number(k)-1)
      else return
      update()
    }
    function autoPause(){if(document.hidden&&!game.paused)panel('pause')}
    window.addEventListener('keydown',key)
    document.addEventListener('visibilitychange',autoPause)
    return ()=>{stop();window.removeEventListener('keydown',key);document.removeEventListener('visibilitychange',autoPause)}
  },[game,quality])
  const ability=hero.abilities[game.aim]
  const open=coreOpen(s,1)
  const core=s.units.find(t=>t.team===1&&t.kind==='core')!
  const hint=game.noticeUntil>s.tick?game.notice:ability?ability.name+' · '+(ability.target==='enemy'?'Choose a foe':'Choose a position')
    :s.tick<95?'Click to move or attack  ·  '+lanes[u.lane]+' lane  ·  I to shop':''
  const strip=(t:number)=><div className={'fv-team t'+t}>{s.units.slice(t*s.spec.teamSize,(t+1)*s.spec.teamSize).map(v=>
    <span key={v.id} title={getHero(s.spec,v.hero)!.name} className={v.hp?'':'dead'}>
      <Portrait hero={getHero(s.spec,v.hero)!}/>{!v.hp&&<b>{Math.ceil(v.respawn/HZ)}</b>}</span>)}</div>
  return <div className="fv-match" data-tick={s.tick} data-theme={s.spec.theme} data-lanes={lanes.length} data-weather={s.spec.weather??'dynamic'}>
    <canvas ref={canvas} className="fv-field" aria-hidden/>
    <canvas ref={overlay} className="fv-field" aria-label="Battlefield"/>
    <div className="fv-shade"/>
    <div className="fv-left">
      <button title="Pause (P)" className="fv-icon" onClick={()=>panel('pause')}><Pause/></button>
      <button title="Scoreboard (Tab)" className="fv-icon" onClick={()=>panel('scores')}><ListOrdered/></button>
      <button title="How to play (H)" className="fv-icon" onClick={()=>panel('guide')}><CircleHelp/></button>
    </div>
    <button className="fv-ribbon" title="Scoreboard" onClick={()=>panel('scores')}>{strip(0)}
      <b style={{color:colors[0]}}>{s.kills[0]}</b>
      <span><Swords/>{clock(s.tick)}</span><b style={{color:colors[1]}}>{s.kills[1]}</b>{strip(1)}</button>
    <div className="fv-right">
      {audioButton}
      <button title="Zoom out" className="fv-icon" onClick={()=>game.zoom=bound(game.zoom*1.2,.62,1.85)}><Minus/></button>
      <button title="Zoom in" className="fv-icon" onClick={()=>game.zoom=bound(game.zoom/1.2,.62,1.85)}><Plus/></button>
      <Screen/>
    </div>
    <div className="fv-objective"><Target/> {!open?towersPerLane(s.spec)>1?'Destroy every tower of one lane':'Destroy a tower':'Enemy core  ·  '+Math.ceil(core.hp/core.maxHp*100)+'%'}</div>
    {team&&!game.source&&<div className="fv-order"><Flag size={13}/>{team}</div>}
    {game.source?<div className="fv-replay">
      <b><Clapperboard size={17}/>{game.ended?'Replay ended':'Replay'} · {clock(s.tick)} / {clock(game.source.state.tick)}</b>
      {!game.ended&&<button onClick={()=>{game.speed=game.speed===4?1:game.speed*2;update()}}>{game.speed}×</button>}
      <button aria-label="Restart replay" onClick={replay}><RotateCcw size={16}/></button>
      <button title="Follow nearby combat" aria-pressed={game.cinema} onClick={()=>{
        const active=!game.cinema;game.resetView();game.cinema=active;update()
      }}>{game.cinema?'Follow hero':'Cinema'}</button>
      <button onClick={leaveReplay}>{game.source.state.winner!==null?'Results':'Back to match'}</button>
    </div>:<button className="fv-push" title="Advance and attack in your lane (A)" disabled={!u.hp||!!u.stun}
      onClick={()=>{game.pushLane();update()}} aria-pressed={game.pushing}>
      <Swords/>{game.pushing?'Stop push':'Push '+lanes[u.lane]} <kbd>A</kbd>
    </button>}
    {!game.source&&s.tick<29&&!game.panel&&!game.tape.inputs.size&&<div className="fv-intro" style={{opacity:Math.min(1,(29-s.tick)/6)}}>
      <Portrait hero={hero}/><div><small>{describe(hero,s.spec).epithet}</small><strong>{hero.name}</strong></div>
    </div>}
    <div className="fv-feed">{game.feed.slice(0,4).map((v,i)=><span style={{color:colors[v.team]}} key={i}>{v.message}</span>)}</div>
    <div className="fv-map"><canvas ref={map} title="Click to move · Right-click to scout" aria-label="Minimap"/>
      <div><button className="fv-icon" onClick={()=>{game.issue({move:point(homeBase(s,0))});game.resetView()}} title="Walk home (B)"><House/></button>
      <button className={'fv-icon'+(game.follow?' active':'')} onClick={()=>game.resetView()} title="Center camera (Space)"><Crosshair/></button></div>
    </div>
    <div className="fv-dock">
      <div className="fv-face" onClick={()=>game.resetView()}><Portrait hero={hero}/><strong>{u.level}</strong></div>
      <div className="fv-vitals">
        <div><b>{hero.name}</b><small>{u.kills} / {u.deaths} / {u.assists}</small></div>
        <div className="fv-meter"><i style={{width:u.hp/u.maxHp*100+'%'}}/><span>{Math.ceil(u.hp)} / {u.maxHp}</span></div>
        <div className="fv-meter mp"><i style={{width:u.mana/u.maxMana*100+'%'}}/><span>{Math.ceil(u.mana)} / {u.maxMana}</span></div>
        <div className="fv-meter xp"><i style={{width:u.level>=rule(s.spec,'maxLevel')?'100%':u.xp/u.nextXp*100+'%'}}/></div>
        <div className="fv-values"><Swords/>{u.damage}<Shield/>{u.armor}<Target/>{u.range}</div>
      </div>
      <div className="fv-spells">{hero.abilities.map((a,i)=><Spell key={i} spell={a} hero={hero.id} i={i} game={game} run={()=>{game.skill(i);update()}}/>)}</div>
    </div>
    <div className="fv-loadout" inert={!!game.source}>
      <div>{Array.from({length:6},(_,i)=>{
        const item=getItem(s.spec,u.items[i])
        return <button key={i} title={item?item.name+' · '+item.description:'Empty slot'} onClick={()=>{game.use(i);update()}}>
          <kbd>{i+1}</kbd>{item&&<Gear item={item}/>}{item?.active&&!!u.itemCd&&<strong>{Math.ceil(u.itemCd/HZ)}</strong>}
        </button>
      })}</div>
      <button className={'fv-shopkey'+(inShop(s,u)?' available':'')} onClick={()=>panel('shop')}><Coins/>{u.gold}<span>Shop</span><ChevronRight/></button>
    </div>
    {hint&&!game.source&&(s.tick>=29||game.noticeUntil>s.tick||ability)&&<div role="status" className="fv-hint">{hint}{ability&&<button onClick={()=>{game.aim=-1;update()}}>Cancel</button>}</div>}
    {u.hp<=0&&!finished&&<div className="fv-dead">Respawning in {Math.ceil(u.respawn/HZ)}s</div>}
    {game.panel==='shop'&&<Shop game={game} close={close} update={update}/>}
    {game.panel==='guide'&&<Guide spec={s.spec} close={close}/>}
    {finished&&s.winner===0&&<div className="fv-triumph" aria-hidden>
      {Array.from({length:56},(_,i)=><i key={i} style={{left:(i*47%100)+'%',animationDelay:-(i*.61%5)+'s',animationDuration:3+(i%7)/2+'s'}}/>)}
    </div>}
    {(finished||game.panel==='scores')&&<Modal wide close={finished?undefined:close}>
      <div className="fv-cap">{finished?s.tick>=s.spec.minutes*60*HZ?'Time limit':'Core shattered':'Match paused'} · {clock(s.tick)}</div>
      <h2>{finished?s.winner===0?'Victory':'Defeat':'Scoreboard'}</h2>
      <Scores game={game}/>
      <div className="fv-between">{finished?<><button onClick={back}>Choose hero</button><button onClick={replay}><Clapperboard/> Watch replay</button><button className="fv-gold" onClick={again}>New match <RotateCcw/></button></>:<button className="fv-gold" onClick={close}>Resume battle <Play/></button>}</div>
    </Modal>}
    {['quit','pause'].includes(game.panel)&&<Modal close={close}><Brand title={title}/><h2>{game.panel==='quit'?'Leave this battle?':'Game paused'}</h2>
      <div className="fv-pause">
        <button className="fv-gold" onClick={close}>Resume <Play/></button>
        {game.panel==='pause'?<>
          <Graphics quality={quality} choose={choose}/>
          {lastCheck(s.spec)&&<small className="fv-metrics">{lastCheck(s.spec)?.summary}</small>}
          {game.source?<button onClick={leaveReplay}>Exit replay</button>:<>
            {s.tick>0&&<button onClick={replay}><Clapperboard/> Watch replay</button>}
            <button onClick={()=>panel('guide')}>How to play</button>
            <button onClick={()=>panel('quit')}>Leave match</button>
          </>}
        </>:<><p>Progress in this match will be lost.</p><button onClick={back}>Return to hero selection</button></>}
      </div>
    </Modal>}
  </div>
}
