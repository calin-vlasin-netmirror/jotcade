import {lazy,Suspense,useEffect,useMemo,useRef,useState,type CSSProperties} from 'react'
import {createPortal} from 'react-dom'
import {ArenaCover,ArenaLoading} from '../ArenaCover'
import {supportsFrost} from '../frostveil/compatible'
import {ArrowLeft,Check,ChevronRight,Copy,DoorOpen,Eye,Gamepad2,Play,Radio,RotateCcw,Swords,Trophy,Users,X} from 'lucide-react'
import {arenaHeroes,getHero} from '../catalog'
import {teamNames} from '../world'
import {abilityFacts,weaponFacts} from '../facts'
import {Facts} from './Facts'
import {HeroPictures,HeroWays} from '../pictures'
import {paintingFor} from '../paint/painting'
import {HeroPainting} from '../paint/HeroPainting'
import {heroSlot} from '../../artwork'
import {waysOf} from '../frostveil/appearance'
import {api} from '../../projects'
import {useArenaNet} from '../net/client'
import type {ArenaSpec,Hero} from '../types'
import type {ConnectMode} from '../net/protocol'
import {halo,mask,signature,teams} from './art'
import {Match,Spell} from './Match'
import {Queue} from './Rating'
import './arena.css'
import './online.css'
const Frostveil=lazy(()=>import('../frostveil/Frostveil'))
const HeroFace=lazy(()=>import('../frostveil/bits').then(m=>({default:m.Portrait})))
const SpellTile=lazy(()=>import('../frostveil/bits').then(m=>({default:m.SpellTile})))

type Props={spec:ArenaSpec;artwork?:import('../../artwork').Artwork;release?:string;releaseNumber?:number;title?:string;onExit?:()=>void;demo?:boolean}
type Net=ReturnType<typeof useArenaNet>
export const tint=(color:string)=>({'--r-accent':color} as CSSProperties)

function Portrait({hero}:{hero:Hero}){
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const c=canvas.current!.getContext('2d')!
    c.resetTransform();c.clearRect(0,0,120,120);c.translate(60,64);c.scale(3.5,3.5)
    halo(c,hero.color+'aa',17)
    mask(c,hero,signature(hero))
  },[hero])
  return <canvas ref={canvas} aria-hidden="true" width={120} height={120}/>
}
// The same portraits as in the 3D battle. The quick drawing stays until they are
// ready, and each one waits a turn so a long roster never blocks the page.
function HeroTile({hero,turn=0}:{hero:Hero;turn?:number}){
  const [ready,set]=useState(false)
  useEffect(()=>{
    const timer=setTimeout(()=>set(true),60+turn*45)
    return ()=>clearTimeout(timer)
  },[turn])
  const sketch=<Portrait hero={hero}/>
  return <span className="rf-tile">{ready?<Suspense fallback={sketch}><HeroFace hero={hero}/></Suspense>:sketch}</span>
}

function Roster({net,spec,mode}:{net:Net;spec:ArenaSpec;mode:ConnectMode}){
  const [copy,copied]=useState(false)
  const quick=mode==='quick'||net.quick
  const spectator=mode==='watch'
  return <div className="rf-card rf-lobby">
    <div className="rf-line">
      <div><small>{quick?'Quick match':'Private room'}</small>
          <h2>{net.phase==='connecting'?'Connecting…':net.phase==='error'?'Room unavailable':spectator?'Joining as spectator':quick?'Finding players':'Waiting for players'}</h2>
      </div>
      <button className="rf-btn" data-testid="arena-leave" onClick={net.leave}><ArrowLeft/>Back</button>
    </div>
    {net.error&&<div className="rf-error" role="alert">{net.error}</div>}
    {net.phase==='lobby'&&<>
      {quick&&!spectator&&<Queue net={net} seats={spec.teamSize*2}/>}
      <div className="rf-teams">
        {[0,1].map(team=><div key={team} style={tint(teams[team])}>
          <small>{teamNames(spec)[team]}</small>
          {Array.from({length:spec.teamSize},(_,i)=>{
            const person=net.people.find(p=>p.seat===team*spec.teamSize+i)
            const hero=person&&getHero(spec,person.hero)
            return <div key={i} className="rf-row">
              {hero?<span className="rf-headshot"><Suspense fallback={<Users/>}><HeroFace hero={hero}/></Suspense></span>:<Users/>}
              <b>{hero?.name??'Open seat'}</b>
              {person&&(person.seat===net.seat?'You':person.connected?'Ready':'Away')}
            </div>
          })}
        </div>)}
      </div>
      {spectator?<p>To protect hidden locations the spectator feed starts 15 seconds after the match begins.</p>:quick?null:<>
        <div className="rf-line"><code data-testid="arena-room">{net.room}</code>
          <button className="rf-btn" onClick={async()=>{
            try{await navigator.clipboard.writeText(net.invite);copied(true)}
            catch{document.querySelector<HTMLInputElement>('.rf-invite')?.select()}
          }}>{copy?<Check/>:<Copy/>}{copy?'Copied':'Copy invite'}</button>
        </div>
        <input className="rf-invite" aria-label="Room invite link" readOnly value={net.invite} onClick={e=>e.currentTarget.select()}/>
        {net.host?<div className="rf-line"><p>Bots will fill open seats.</p>
          <button data-testid="arena-start" className="rf-btn rf-cta" onClick={net.start}><Play/>Start match</button>
        </div>:<p>The host will start the match.</p>}
      </>}
    </>}
  </div>
}
function Rankings({net,close}:{net:Net;close:()=>void}){
  const [month,chooseMonth]=useState(false)
  const {self,rankings}=month&&net.season?net.season:net
  const games=self?self.wins+self.losses:0
  return <div className="rf-card">
    <div className="rf-line"><h2>Rankings</h2><button className="rf-btn" onClick={close}><X/>Close</button></div>
    {net.season&&<div className="rf-line">
      <button className="rf-btn" aria-pressed={!month} onClick={()=>chooseMonth(false)}>All time</button>
      <button className="rf-btn" data-testid="arena-season" aria-pressed={month} onClick={()=>chooseMonth(true)}>Season {net.season.month}</button>
    </div>}
    {month&&<p>Season ratings restart at 1000 each month at 00:00 UTC. Matchmaking uses your all-time rating.</p>}
    {self&&<div className="rf-line rf-settlement" data-testid="arena-self">
      <b>Your rating</b><span>{self.wins} wins · {self.losses} losses{games?' · '+Math.round(self.wins*100/games)+'% wins':''}</span>
      <strong><Trophy/>{self.rating}</strong>
    </div>}
    <p>New players start at 1000. Sign in and choose Quick match to earn a rating. Teams need equal numbers of human players. Practice, private rooms and guest games are unranked.</p>
    <div className="rf-row"><b>Player</b><span>Wins · Losses</span><strong>Rating</strong></div>
    {rankings.map(({name,wins,losses,rating},i)=><div className="rf-row" key={i}>
      <b>{i+1}. {name}</b><span>{wins} · {losses}</span><strong>{rating}</strong>
    </div>)}
    {net.error?<p role="alert">{net.error}</p>:!rankings.length&&<p>No rankings to display yet.</p>}
  </div>
}
export default function ArenaPlayer(props:Props){
  const ways=useMemo(()=>waysOf(arenaHeroes(props.spec)),[props.spec])
  return <HeroPictures.Provider value={props.artwork}><HeroWays.Provider value={ways}><Arena {...props}/></HeroWays.Provider></HeroPictures.Provider>
}
function Arena({spec,artwork,release,releaseNumber,title,onExit,demo=false}:Props){
  const net=useArenaNet(release)
  const roster=arenaHeroes(spec)
  const [heroId,select]=useState(spec.heroes[0])
  const selected=roster.find(h=>h.id===heroId)??roster[0],own=spec.cast?.[selected.id]?.title
  const [practice,solo]=useState(false)
  const [arena3D,open3D]=useState(false)
  const [mode,gameMode]=useState<ConnectMode>('private')
  const [ranking,rank]=useState(false)
  const [code,roomCode]=useState(net.room??'')
  const [join,showJoin]=useState(!!code)
  const [online,toggleOnline]=useState(()=>!!code||new URLSearchParams(location.search).get('online')==='1')
  const [three,setThree]=useState(true)
  // Without WebGL 2 there is only the flat map.
  const solid=typeof WebGL2RenderingContext!=='undefined'
  // A finished game with painted heroes opens on them, like Frostveil. Exit leads to its card, with the
  // shop and the flat map. In Studio that card stays next to the tools.
  const [lost,lose]=useState<string[]>([]),[left,leaveStage]=useState(false)
  const painting=paintingFor(spec,artwork,selected.id),stage=demo||!!release&&!!painting&&solid&&!left
  function connect(m:ConnectMode,id=selected.id){
    select(id)
    gameMode(m);net.connect(m,id,m==='private'||m==='quick'?undefined:code.trim())
    if(three)void import('../frostveil/OnlineField').catch(()=>{})
  }
  function leave(){
    if(practice)solo(false)
    else {if(net.room)roomCode(net.room);net.leave()}
  }
  const playing=practice||!!net.state&&(net.phase==='playing'||net.phase==='finished')
  const counted=useRef<string>('')
  useEffect(()=>{
    if(!practice&&net.phase==='idle')counted.current=''
    if(demo||!release||!playing||!practice&&net.seat===null)return
    const round=practice?'practice':net.room
    if(counted.current===round)return
    counted.current=round
    void api('/api/play/'+release,{round:crypto.randomUUID(),release:releaseNumber}).catch(()=>{})
  },[release,releaseNumber,playing,practice,net.phase,net.room,net.seat,demo])
  function options(id:string){
    return <div className="fv-online" data-testid="online-options">
      {join?<><div className="fo-buttons">
        <input placeholder="12-character room code" aria-label="Room code" data-testid="arena-code" maxLength={12}
          value={code} autoCapitalize="characters" onChange={e=>roomCode(e.target.value.trim().toUpperCase())}/>
        <button className="fv-gold" data-testid="arena-join" disabled={code.length!==12} onClick={()=>connect('join',id)}>Join room</button>
      </div>
      <div className="fo-buttons">
        <button onClick={()=>showJoin(false)}><ArrowLeft/>Back</button>
        <button data-testid="arena-watch" disabled={code.length!==12} onClick={()=>connect('watch',id)}><Eye/>Watch</button>
        <button data-testid="arena-replay" disabled={code.length!==12} onClick={()=>connect('replay',id)}><RotateCcw/>Replay</button>
      </div>
      <p className="fv-foot">Join as your selected hero or watch with a 15-second delay.</p></>:<>
      <div className="fo-buttons">
        <button data-testid="arena-private" onClick={()=>connect('private',id)}><Radio/>Private room</button>
        <button data-testid="arena-invite" onClick={()=>showJoin(true)}><DoorOpen/>Enter code</button>
        <button data-testid="arena-rankings" title="Rankings" aria-label="Rankings" onClick={()=>{select(id);rank(true);net.refreshRankings()}}><Trophy/></button>
      </div>
      <button className="fv-gold deploy" data-testid="arena-quick" onClick={()=>connect('quick',id)}><Swords/>Quick match</button>
      <p className="fv-foot">Invite friends in a private room. Guests play unranked.</p></>}
    </div>
  }
  if(arena3D||stage&&net.phase==='idle'&&!ranking)return createPortal(
    <Suspense fallback={<ArenaLoading spec={spec} artwork={artwork}/>}>
      <Frostveil spec={spec} artwork={artwork} title={title} initialHero={selected.id} instant={arena3D&&!painting}
        exit={demo?onExit:()=>{leaveStage(true);open3D(false)}}
        online={stage?{active:online,toggle:toggleOnline,actions:options}:undefined}
        onStart={()=>{if(release&&!demo)void api('/api/play/'+release,{round:crypto.randomUUID(),release:releaseNumber}).catch(()=>{})}}/>
    </Suspense>,document.body)
  return <div className={'rf'+(release?' rf-public':'')+(playing&&!practice?' rf-connected':'')+(demo?' rf-winter':'')} data-testid="arena" data-phase={practice?'practice':net.phase}>
    {release&&!playing&&<div className="rf-nav"><a href="/"><ArrowLeft/>Back to Jotcade</a><b>{title}</b></div>}
    {playing?<Match key={practice?'solo':net.room} spec={practice?spec:net.state!.spec} heroId={selected.id}
      online={practice?undefined:net} mode={mode} leave={leave} artwork={artwork} three={!practice&&three} setThree={setThree}/>:
    ranking?<Rankings net={net} close={()=>rank(false)}/>:
    net.phase!=='idle'?<Roster net={net} spec={spec} mode={mode}/>:
    <div className="rf-card rf-pick">
      <div className={'rf-cover'+(painting?' rf-painted':'')}>{painting&&!lost.includes(painting.id)?
        <HeroPainting spec={spec} hero={painting.hero} id={painting.id} fail={()=>lose(list=>[...list,painting.id])}/>:<ArenaCover spec={spec} artwork={artwork}/>}{title&&<b>{title}</b>}</div>
      <div className="rf-line rf-head">
        <div><small>{spec.teamSize}v{spec.teamSize} · {spec.lanes} {spec.lanes===1?'lane':'lanes'} · {spec.theme} · {spec.minutes} min</small>
          <h2>Choose your hero</h2></div>
        {release&&<button className="rf-btn" aria-label="Rankings" title="Rankings" data-testid="arena-rankings" onClick={()=>{rank(true);net.refreshRankings()}}><Trophy/></button>}
        {onExit&&<button className="rf-btn" aria-label="Exit" onClick={onExit}><X/></button>}
      </div>
      <div className="rf-columns">
        <div className="rf-profile" style={tint(selected.color)}>
          <div className="rf-hero">
            <HeroTile hero={selected}/>
            <div><small>{selected.role}{own&&<> · <bdi translate="no">{own}</bdi></>}</small><h3>{selected.name}</h3>
              <p>{selected.hp} HP · {selected.damage} ATK · {selected.range} range</p>
              {weaponFacts(selected)&&<p className="rf-effect"><Facts text={weaponFacts(selected)}/></p>}</div>
          </div>
          <div className="rf-skills">
            {selected.abilities.map((a,i)=><div key={i} title={a.description+' · '+a.mana+' mana'}>
              <span>{artwork?.[heroSlot('skills',selected.id)]?<Suspense fallback={<Spell ability={a}/>}><SpellTile spell={a} hero={selected.id} i={i}/></Suspense>:<Spell ability={a}/>}</span>
              <div><b>{a.name}</b><p>{a.description}</p><p className="rf-ability-cost">{a.mana} MP · {a.cooldown}s cooldown</p>{abilityFacts(a)&&<p className="rf-effect"><Facts text={abilityFacts(a)}/></p>}</div>
            </div>)}
          </div>
          <div className="rf-stats">
            <div><b>{selected.armor}</b>Armor</div>
            <div><b>{selected.speed}</b>Speed</div>
            <div><b>{selected.mana}</b>Mana</div>
            <div><b>{selected.attackSpeed}/s</b>Attack</div>
          </div>
        </div>
        <div>
          <div className="rf-roster" aria-label="Available heroes">
            {roster.map((h,i)=><button key={h.id} style={tint(h.color)} title={h.name+' · '+h.role} aria-label={h.name}
              aria-pressed={h.id===selected.id} onClick={()=>select(h.id)}>
              <HeroTile hero={h} turn={i+1}/><span>{h.name}</span>
            </button>)}
          </div>
          <p>Push with your wave, destroy a tower and break the enemy core. Tap to move or attack.</p>
        </div>
      </div>
      {release&&<div className="rf-line rf-switch">
        <div><small>Online multiplayer</small>Choose your view. Everyone plays in the same room.</div>
        <div role="group" aria-label="Online graphics">{[true,false].map(v=><button key={String(v)} className="rf-btn"
          aria-pressed={three===v} onClick={()=>setThree(v)}>{v?'3D':'2D'}</button>)}</div>
      </div>}
      {release&&join&&<div className="rf-join">
        <input aria-label="Room code" data-testid="arena-code" placeholder="Room code" value={code} maxLength={16}
          onChange={e=>roomCode(e.target.value.trim())}/>
        <button className="rf-btn rf-cta" data-testid="arena-join" disabled={!code} onClick={()=>connect('join')}>Join<ChevronRight/></button>
        <button className="rf-btn" data-testid="arena-watch" disabled={!code} onClick={()=>connect('watch')}><Eye/>Watch</button>
        <button className="rf-btn" data-testid="arena-replay" disabled={!code} onClick={()=>connect('replay')}><RotateCcw/>Replay</button>
      </div>}
      {net.error&&<p role="alert" className="rf-error">{net.error}</p>}
      <div className="rf-actions">
        {solid&&<button className="rf-btn rf-cta" data-testid={supportsFrost(spec)?'frostveil-practice':'arena-3d'} onClick={()=>open3D(true)}><Gamepad2/>Play in 3D</button>}
        {release?<><button className="rf-btn" data-testid="arena-quick" title="Match by rating. Guests play unranked." onClick={()=>connect('quick')}><Swords/>Quick match</button>
          <button className="rf-btn" data-testid="arena-private" onClick={()=>connect('private')}><Radio/>Private room</button>
          <button className="rf-btn" data-testid="arena-invite" onClick={()=>showJoin(!join)} aria-expanded={join}><DoorOpen/>{join?'Hide code':'Enter code'}</button></>
          :null}
      </div>
      <p className="rf-queue-info">{release?'Quick match pairs similar ratings. Guests play in a separate unranked queue. Private rooms fill empty seats with bots.':'Publish to unlock 3D online play, spectator links and replays.'}</p>
      {solid?<p className="rf-flat">Slow device? <button data-testid="arena-practice" onClick={()=>solo(true)}>Play the simple flat map</button></p>:
        <button className="rf-btn rf-cta" data-testid="arena-practice" onClick={()=>solo(true)}><Gamepad2/>Practice vs bots</button>}
    </div>}
  </div>
}
