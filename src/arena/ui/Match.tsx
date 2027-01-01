import {Component,lazy,Suspense,useCallback,useEffect,useRef,useState,type PointerEvent,type ReactNode} from 'react'
import type {FieldControls} from '../frostveil/OnlineField'
import type {Artwork} from '../../artwork'
import {Layers,Map as MapIcon} from 'lucide-react'
import {Coins,Crosshair,Expand,Focus,HelpCircle,Heart,Leaf,Lock,Pause,Play,Shield,Skull,Snowflake,Sparkles,Swords,Wind,Zap,CloudLightning,Orbit,Flame,Droplet,Minus,Plus,ArrowLeft,Volume2,VolumeX} from 'lucide-react'
import {createArena,getHero,getItem,HZ,stepArena,viewArena,type ArenaState,type ArenaSpec,type ArenaInput,type Ability,type Point} from '../index'
import {bossName} from '../boss'
import {abilityFacts} from '../facts'
import {Facts} from './Facts'
import {teamNames,towersPerLane} from '../world'
import {ultimateLevel} from '../units'
import type {ConnectMode} from '../net/protocol'
import type {useArenaNet} from '../net/client'
import {arenaPainter,Camera} from './draw'
import {teams} from './art'
import {Relic,Shop} from './Shop'
import {RatingStatus,RatingResult} from './Rating'
import {gateAt} from '../tunnels'

const OnlineField=lazy(()=>import('../frostveil/OnlineField'))
const TeamStrip=lazy(()=>import('./OnlineTeams'))
const SpellTile=lazy(()=>import('../frostveil/bits').then(m=>({default:m.SpellTile})))
// Only the view is replaced on a renderer failure. Keep the socket, seat and HUD alive.
class FieldBoundary extends Component<{children:ReactNode;fallback:()=>void}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){this.props.fallback()}
  render(){return this.state.failed?null:this.props.children}
}
type Props={spec:ArenaSpec;heroId:string;online?:ReturnType<typeof useArenaNet>;mode:ConnectMode;leave:()=>void
  three:boolean;setThree:(enabled:boolean)=>void;artwork?:Artwork}
const spellIcons={bolt:Zap,dash:Swords,nova:Orbit,mend:Heart,frost:Snowflake,stun:CloudLightning,
  haste:Wind,poison:Leaf,meteor:Flame,drain:Droplet,shield:Shield,blink:Sparkles}
export function Spell({ability}:{ability:Ability}){
  const Icon=spellIcons[ability.kind]
  return <Icon/>
}
const spellColors=['#79dcff','#e2a0ff','#95f8a8','#ffcd78']
const spellKeys='QWER'
function clock(seconds:number){return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')}
function relative(e:PointerEvent<HTMLCanvasElement>){
  const r=e.currentTarget.getBoundingClientRect()
  return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))}
}
function useTones(){
  const [muted,mute]=useState(()=>{try{return localStorage.getItem('jotcade.muted')==='true'}catch{return false}})
  const audio=useRef<AudioContext|null>(null)
  useEffect(()=>()=>{void audio.current?.close();audio.current=null},[])
  function sound(freq:number){
    if(muted)return
    try{
      const ac=audio.current??=new AudioContext()
      if(ac.state==='suspended')void ac.resume()
      const o=ac.createOscillator(),g=ac.createGain(),now=ac.currentTime
      o.type='triangle';o.frequency.setValueAtTime(freq,now);o.frequency.exponentialRampToValueAtTime(freq*1.4,now+.09)
      g.gain.setValueAtTime(.052,now);g.gain.exponentialRampToValueAtTime(.0001,now+.16)
      o.connect(g);g.connect(ac.destination);o.start(now);o.stop(now+.17)
    }catch{/* Sound may be disabled in an embedded window. */}
  }
  function toggle(){mute(!muted);try{localStorage.setItem('jotcade.muted',String(!muted))}catch{/* optional preference */}}
  return {muted,toggle,sound}
}

export function Match({spec:initialSpec,heroId,online,mode,leave,three,setThree,artwork}:Props){
  // A round pins one map. Replays clone each frame so camera state and the land texture must outlive a frame.
  const [spec]=useState(initialSpec)
  const board=useRef<HTMLCanvasElement>(null)
  const radar=useRef<HTMLCanvasElement>(null)
  const cam=useRef<Camera|null>(null)
  const controls=useRef<FieldControls|null>(null)
  const view=useRef<HTMLDivElement>(null)
  const {muted,toggle,sound}=useTones()
  const sides=teamNames(initialSpec),perLane=towersPerLane(initialSpec),ultimate=ultimateLevel(initialSpec)
  const [panel,show]=useState<'pause'|'help'|'shop'|'exit'|'teams'|null>(null)
  const [cast,aim]=useState<number>()
  const [topDown,setTopDown]=useState(false)
  const [notice,notify]=useState('')
  const fallback=useCallback(()=>{
    setThree(false)
    notify('3D unavailable. Continuing in 2D.')
  },[setThree])
  const [local]=useState(()=>online?null:createArena(spec,Math.floor(Math.random()*2**30),{0:heroId}))
  const [solo,frame]=useState(()=>local?viewArena(local,0):null)
  const queue=useRef<ArenaInput[]>([])
  const s=(online?online.state:solo)!
  const seat=online?online.seat:0
  const me=s.units.find(u=>u.id===seat)
  const hero=me&&getHero(spec,me.hero)
  const ended=s.winner!==null
  const paused=!online&&(panel==='pause'||panel==='help'||panel==='exit')
  const alive=me&&me.hp>0&&!ended
  const latest=useRef({s,seat,cast,paused,panel})
  latest.current={s,seat,cast,paused,panel}
  useEffect(()=>{
    if(!notice)return
    const timeout=setTimeout(()=>notify(''),1800)
    return ()=>clearTimeout(timeout)
  },[notice])
  useEffect(()=>{
    if(!local||paused||ended)return
    const timer=setInterval(()=>{
      const next=queue.current.shift()
      stepArena(local,next?{0:next}:{})
      frame(viewArena(local,0))
    },1000/HZ)
    return ()=>clearInterval(timer)
  },[local,paused,ended])
  useEffect(()=>{
    if(three)return
    const c=cam.current=new Camera(board.current!)
    if(topDown)c.tilt=1
    const motion=online?.motion
    const paint=arenaPainter(spec,c,radar.current!)
    let frameId=0,last=-40
    function render(t:number){
      const current=latest.current
      if(t-last>=(current.paused||current.s.winner!==null?220:1000/60-1)){
        paint(current.s,current.seat,current.cast,current.paused?0:t,motion?.sample(t))
        last=t
      }
      frameId=requestAnimationFrame(render)
    }
    frameId=requestAnimationFrame(render)
    function zoom(e:WheelEvent){
      if(!latest.current.panel&&e.ctrlKey===false){e.preventDefault();c.adjust(e.deltaY<0?1.1:1/1.1)}
    }
    c.canvas.addEventListener('wheel',zoom,{passive:false})
    return ()=>{cancelAnimationFrame(frameId);c.canvas.removeEventListener('wheel',zoom);cam.current=null}
  },[spec,three,online?.motion])
  function send(input:ArenaInput){
    if(!alive||paused)return
    if(online)online.send(input)
    else if(queue.current.length<5)queue.current.push(input)
    if(!three)sound(input.buy||input.sell!==undefined?622:input.cast!==undefined?392:191)
  }
  function spell(slot:number){
    if(!alive||!hero||!me||me.stun||me.cooldowns[slot]||slot===3&&me.level<ultimate)return
    const a=hero.abilities[slot]
    if(a.mana>me.mana)return
    if(a.target==='self'){send({cast:slot});aim(undefined)}
    else aim(slot===cast?undefined:slot)
  }
  function command(p:Point){
    if(!me||!alive)return
    if(cam.current)cam.current.mark={...p,when:performance.now()}
    const enemy=s.units.filter(u=>u.team!==me.team&&u.hp>0).map(u=>{
      const height=(u.kind==='tower'||u.kind==='core'?43:u.kind==='hero'?23:14)/(cam.current?.tilt??1)
      const y=Math.max(u.y-height,Math.min(p.y,u.y))
      return {u,d:Math.hypot(u.x-p.x,y-p.y)}
    }).filter(e=>e.d<e.u.radius+9).sort((a,b)=>a.d-b.d)[0]?.u
    if(cast!==undefined){
      const skill=hero?.abilities[cast]
      if(skill?.target==='enemy'&&!s.units.some(u=>u.team!==me.team&&u.hp>0&&u.kind!=='tower'&&u.kind!=='core'
        &&Math.hypot(u.x-me.x,u.y-me.y)<=skill.range+u.radius)){
        notify('No enemy in range. Move closer to cast.')
        aim(undefined)
        return
      }
      const target=hero?.abilities[cast]?.target==='enemy'&&enemy?{target:enemy.id}:{}
      send({cast,aim:p,...target});aim(undefined)
    }else if(enemy)send({target:enemy.id})
    else if(s.advanced){
      const gate=gateAt(s,p)
      const tree=s.terrain.find(t=>t.kind==='tree'&&Math.hypot(t.x-p.x,t.y-p.y)<17)
      if(gate)send({move:{x:gate.x,y:gate.y}})
      else if(tree)send({chop:{x:tree.x,y:tree.y}})
      else send({move:p})
    }else send({move:p})
  }
  const drag=useRef<{id:number;p:Point;origin:Point;panned:boolean}|null>(null)
  function down(e:PointerEvent<HTMLCanvasElement>){
    const c=cam.current
    if(!c||drag.current||ended)return
    e.preventDefault()
    if(e.button===2)aim(undefined)
    e.currentTarget.focus({preventScroll:true})
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current={id:e.pointerId,p:relative(e),origin:{x:c.x,y:c.y},panned:false}
  }
  function motion(e:PointerEvent<HTMLCanvasElement>){
    const c=cam.current
    if(!c)return
    const p=relative(e)
    c.aim=c.world(p.x,p.y)
    const d=drag.current
    if(d&&d.id===e.pointerId){
      const dx=(d.p.x-p.x)*c.w,dy=(d.p.y-p.y)*c.h
      if(d.panned||Math.hypot(dx,dy)>6){
        d.panned=true
        c.focus({x:d.origin.x+dx,y:d.origin.y+dy})
      }
    }
  }
  function up(e:PointerEvent<HTMLCanvasElement>){
    const d=drag.current
    if(!d||d.id!==e.pointerId)return
    if(!d.panned&&cam.current)command(cam.current.world(d.p.x,d.p.y))
    drag.current=null
  }
  function overview(e:PointerEvent<HTMLCanvasElement>){
    const p=relative(e)
    cam.current?.focus({x:p.x*1000,y:p.y*1000})
  }
  function center(){if(three)controls.current?.focus();else if(cam.current&&me)cam.current.focus(me,true)}
  function zoomBy(factor:number){(three?controls:cam).current?.adjust(factor)}
  function projection(){
    const c=cam.current
    if(!c)return
    c.tilt=topDown ? .76 : 1
    c.size();c.focus(c,c.follow)
    c.aim=undefined
    drag.current=null
    setTopDown(!topDown)
    notify(topDown?'Angled view':'Top-down view')
  }
  function modal(a:typeof panel){aim(undefined);show(a)}
  useEffect(()=>{
    if(!alive)aim(undefined)
  },[alive])
  useEffect(()=>{
    if(!local)return
    function blur(){if(document.hidden&&!ended)show('pause')}
    document.addEventListener('visibilitychange',blur)
    return ()=>document.removeEventListener('visibilitychange',blur)
  },[local,ended])
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.metaKey||e.altKey||e.ctrlKey||e.repeat||ended||document.querySelector('dialog[open]'))return
      const k=e.key.toUpperCase()
      if(k==='ESCAPE'&&(panel||cast!==undefined)){modal(null);e.preventDefault();return}
      if((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]'))return
      if(!online&&k==='P')modal(paused?null:'pause')
      else if(online&&k==='T'&&(!panel||panel==='teams'))modal(panel==='teams'?null:'teams')
      else if(me&&k==='B')modal(panel==='shop'?null:'shop')
      else if(panel)return
      else if(k===' ')center()
      else if(k==='V')projection()
      else if(k.length===1&&spellKeys.includes(k))spell(spellKeys.indexOf(k))
      else if(/^[1-6]$/.test(k)&&me&&getItem(spec,me.items[+k-1])?.active)send({use:+k-1})
      else if(k.startsWith('ARROW')&&cam.current){
        const c=cam.current
        c.focus({x:c.x+45*(+(k==='ARROWRIGHT')-+(k==='ARROWLEFT')),y:c.y+45*(+(k==='ARROWDOWN')-+(k==='ARROWUP'))})
      }else return
      e.preventDefault()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  async function expand(){
    if(document.fullscreenElement===view.current)await document.exitFullscreen().catch(()=>{})
    else await view.current?.requestFullscreen?.().catch(()=>{})
  }
  const ability=cast!==undefined?hero?.abilities[cast]:undefined
  const strip=(side:0|1,expanded=false)=>online&&<Suspense fallback={null}><TeamStrip spec={spec} side={side} state={s} expanded={expanded} people={online.people} seat={seat}/></Suspense>
  const time=clock(Math.max(0,spec.minutes*60-Math.floor(s.tick/HZ)))
  const score=<><b style={{color:teams[0]}}>{s.kills[0]}</b> {time} <b style={{color:teams[1]}}>{s.kills[1]}</b></>
  return <div className="rf-match" ref={view} data-tick={s.tick} data-view={three?'3d':'2d'} data-seat={seat??'watch'}>
    <div className="rf-top">
      <button className="rf-btn" data-testid="arena-leave" title="Leave match" aria-label="Leave match" onClick={()=>ended?leave():modal('exit')}><ArrowLeft/></button>
      {online?<span className="rf-note">{mode==='replay'?'Replay · 2×':mode==='watch'?'Spectating · delayed':online.room}
        {mode!=='replay'&&online.ping!==undefined&&<span className="rf-ping" title="Round trip to the match server">{online.ping} ms</span>}</span>:<span className="rf-note">Practice</span>}
      {online?<button className="rf-score rf-board-toggle" aria-label="Match scoreboard" title="Match scoreboard (T)" onClick={()=>modal('teams')}>
        {strip(0)}{score}{strip(1)}
      </button>:<div className="rf-score">{score}</div>}
      {online&&<button className="rf-btn rf-view" data-testid="arena-view" aria-label={'Switch to '+(three?'2D':'3D')}
        title="Switch view in this match" onClick={()=>{aim(undefined);setThree(!three)}}>{three?'2D':'3D'}</button>}
      {!three&&<button className="rf-btn" aria-pressed={topDown} title="Top-down view (V)" aria-label="Top-down view"
        data-testid="arena-projection" onClick={projection}>{topDown?<MapIcon/>:<Layers/>}</button>}
      <button className="rf-btn" onClick={toggle} aria-label={muted?'Enable sounds':'Mute sounds'}>{muted?<VolumeX/>:<Volume2/>}</button>
      <button className="rf-btn" aria-label="Show controls" onClick={()=>modal('help')}><HelpCircle/></button>
      {!online&&<button className="rf-btn" data-testid="arena-pause" onClick={()=>modal(paused?null:'pause')} aria-label={paused?'Resume':'Pause'}>{paused?<Play/>:<Pause/>}</button>}
      {!!document.fullscreenEnabled&&<button className="rf-btn" aria-label="Toggle fullscreen" onClick={expand}><Expand/></button>}
    </div>
    <div className="rf-field">
      {three&&online?<FieldBoundary fallback={fallback}>
        <Suspense fallback={<div className="rf-loading" role="status">Loading 3D battlefield…</div>}>
          <OnlineField state={s} seat={seat} cast={cast} aim={aim} send={send} muted={muted}
            blocked={!!panel} controls={controls} feed={online.surface} motion={online.motion} fallback={fallback} room={online.room} artwork={artwork}/>
        </Suspense>
      </FieldBoundary>:<>
      <canvas data-testid="arena-board" role="img" aria-label="Battlefield. Tap to move or attack. Drag to explore." ref={board} tabIndex={0}
        onPointerDown={down} onPointerMove={motion} onPointerUp={up} onPointerCancel={()=>drag.current=null} onContextMenu={e=>e.preventDefault()}/>
      <canvas className="rf-radar" data-testid="arena-radar" aria-label="Minimap. Tap to move camera." ref={radar} width={320} height={320}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);overview(e)}} onPointerMove={e=>{if(e.buttons)overview(e)}}/>
      </>}
      <div className="rf-tools">
        {me&&<button className="rf-btn" title="Follow hero (Space)" aria-label="Follow hero" onClick={center}><Focus/></button>}
        <button className="rf-btn" aria-label="Zoom in" onClick={()=>zoomBy(1.24)}><Plus/></button>
        <button className="rf-btn" aria-label="Zoom out" onClick={()=>zoomBy(1/1.24)}><Minus/></button>
      </div>
      {me&&!ended&&(me.respawn||ability||me.stun||notice||s.tick<60)?<div className="rf-hint">
        {me.respawn?<><Skull/>Respawn in {Math.ceil(me.respawn/HZ)}s</>:me.stun?'Stunned':
          ability?<><Crosshair/>{ability.name} · Tap {ability.target==='point'?'ground':'an enemy'}</>:notice||(three?'Tap to move or attack · Minimap to scout':'Tap to move or attack · Drag to look around')}
      </div>:null}
    </div>
    {me&&hero&&<div className="rf-hud">
      <div className="rf-status">
        <b style={{color:teams[me.team]}}>{hero.name} <span>Lv {me.level}</span></b>
        <div className="rf-meter"><i style={{width:me.hp/me.maxHp*100+'%'}}/>{Math.ceil(me.hp)} / {me.maxHp} HP</div>
        <div className="rf-meter"><i style={{width:me.mana/me.maxMana*100+'%'}}/>{Math.floor(me.mana)} MP</div>
        <div className="rf-meter" title={me.xp+' / '+me.nextXp+' XP'}><i style={{width:Math.min(100,me.xp/me.nextXp*100)+'%'}}/></div>
      </div>
      <div className="rf-skillbar">{hero.abilities.map((a,i)=>{
        const lock=i===3&&me.level<ultimate
        const cd=me.cooldowns[i]
        return <button key={i} aria-label={a.name} aria-pressed={cast===i} title={a.name+' · '+a.description+' · '+a.mana+' MP · '+a.cooldown+'s'}
          style={{color:spellColors[i]}} disabled={!alive||!!me.stun||!!cd||lock||me.mana<a.mana} onClick={()=>spell(i)}>
          {three?<Suspense fallback={<Spell ability={a}/>}><SpellTile spell={a} hero={hero.id} i={i}/></Suspense>:<Spell ability={a}/>}<span>{spellKeys[i]}</span>
          {cd?<strong>{Math.ceil(cd/HZ)}</strong>:lock?<strong><Lock/>{ultimate}</strong>:<em>{a.mana}</em>}
        </button>
      })}</div>
      <div className="rf-loadout">
        {Array.from({length:6},(_,i)=>{
          const item=getItem(spec,me.items[i])
          return <button key={i} disabled={!item?.active||!!me.itemCd||!alive} aria-label={item?.name??'Free slot '+(i+1)}
            title={item?item.name+' · '+item.description:'Free slot'} onClick={()=>send({use:i})}>
            {item?<><Relic item={item}/>{item.active&&me.itemCd>0&&<b>{Math.ceil(me.itemCd/HZ)}</b>}</>:i+1}
          </button>
        })}
      </div>
      <button data-testid="arena-shop" className="rf-btn rf-gold" onClick={()=>modal('shop')}><Coins/>{me.gold}<small>Shop</small></button>
    </div>}
    {!me&&online&&<p>{mode==='replay'?'Replay at 2× speed':'Delayed spectator view'} · Drag the map to explore.</p>}
    {me&&online?.matchmaking&&!ended&&<div className="rf-match-status">
      <RatingStatus info={online.matchmaking}/>
      {online.matchmaking.eligible&&<span>Rating {online.matchmaking.rating}</span>}
      <code>{online.room}</code>
    </div>}
    {(panel||ended)&&<div className="rf-veil">
      {!ended&&panel==='shop'&&me?<Shop s={s} me={me} send={send} close={()=>modal(null)}/>:<div className="rf-pop rf-dialog">
        {ended?<><small>Match complete</small>
          <h2>{me?(s.winner===me.team?'Victory':'Defeat'):sides[s.winner??0]+' wins'}</h2>
          <p>{sides[0]} {s.kills[0]} · {sides[1]} {s.kills[1]} · {clock(Math.floor(s.tick/HZ))}</p>
          {me&&<p>{me.kills} kills · {me.deaths} deaths · {me.assists} assists</p>}
          {me&&online?.matchmaking&&<RatingResult info={online.matchmaking}/>}
          {online&&<p>Room <code>{online.room}</code></p>}
          <button className="rf-btn rf-cta" onClick={leave}>Back to heroes</button>
        </>:panel==='teams'?<>
          <div className="rf-line"><h2>Scoreboard</h2><button className="rf-btn" onClick={()=>modal(null)}>Close</button></div>
          {strip(0,true)}{strip(1,true)}
          <p>Players outside your vision have hidden stats. The match continues while this panel is open.</p>
        </>:panel==='exit'?<>
          <h2>Leave match?</h2><p>{online?mode==='replay'||mode==='watch'?'Return to hero selection.':'A bot will take over your hero.':'Practice progress will be lost.'}</p>
          <div className="rf-line"><button className="rf-btn" onClick={()=>modal(null)}>Stay</button><button className="rf-btn rf-cta" data-testid="arena-confirm" onClick={leave}>Leave</button></div>
        </>:<>
          <h2>{panel==='pause'?'Paused':'How to play'}</h2>
          <p>Tap a destination or enemy. Your hero attacks nearby foes when idle. Push alongside your wave and destroy {perLane>1?'every tower of one lane':'a tower'} to unlock the enemy core.</p>
          <p>Tap the minimap to scout and press <Focus/> or Space to follow your hero. {three?'Switch to 2D for a lighter view of the same battle.':'Toggle top-down view with V.'}</p>
          {s.advanced&&<p>Trees block sight. Chop one to clear a path.{spec.art?.bridges?' A meteor can break a bridge for 18 seconds.':''}{spec.art?.boss?' Find '+bossName(spec)+' at the crown marker for a team reward.':''}</p>}
          {online&&<p>Room <code>{online.room}</code></p>}
          {hero&&<><p>Tap a skill or press Q W E R. Aim on the field or tap the skill again to cancel. Your fourth skill unlocks at level {ultimate}.</p>
            <p>Press B for the shop. Trade near base or gold diamonds. Use active items with keys 1–6.</p>
            {hero.abilities.map((a,i)=><p key={i}><b>{spellKeys[i]} · {a.name}</b> {a.description}{abilityFacts(a)&&<small> · <Facts text={abilityFacts(a)}/></small>}</p>)}</>}
          {online&&<small>The match continues while this view is open.</small>}
          <button className="rf-btn rf-cta" onClick={()=>modal(null)}>{online?'Close':'Resume'}</button>
        </>}
      </div>}
    </div>}
  </div>
}
