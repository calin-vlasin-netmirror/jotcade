import {useContext,useState,type ReactNode} from 'react'
import {Heart,Diamond,Shield,Swords,Wind,Crosshair,Leaf,WandSparkles,Droplet,Zap,X,Coins,Check,Maximize,Minimize,MousePointer2,Castle,Map,ScrollText} from 'lucide-react'
import {type Item,type Hero,type Ability,type ArenaSpec,HZ,rule} from '../types'
import {arenaItems,getHero,getItem} from '../catalog'
import {inShop,towersPerLane} from '../world'
import {itemPrice,ultimateLevel} from '../units'
import {bossName} from '../boss'
import {abilityFacts,itemFacts,ownItem} from '../facts'
import {HeroPictures} from '../pictures'
import {artUrl,heroSlot,portraitSlot} from '../../artwork'
import {type Round,hotkeys,colors} from './round'
import {HeroPortrait} from './HeroPortrait'
import {isFrostHero} from './appearance'
import {frostSpec} from './spec'

const kinds='blink dash frost meteor bolt stun poison drain nova shield haste mend'.split(' ')
const icons={hp:Heart,mana:Diamond,armor:Shield,damage:Swords,speed:Wind,attackSpeed:Crosshair,regen:Leaf,spell:WandSparkles,lifesteal:Droplet,crit:Zap}
const recommended:Record<Hero['role'],Item['stat'][]>={
  ranger:['damage','attackSpeed','crit','lifesteal'],assassin:['speed','damage','crit','lifesteal'],
  warden:['armor','hp','regen','damage'],mage:['spell','mana','speed','hp'],support:['mana','spell','regen','hp'],
}

export function Brand({title='Frostveil'}:{title?:string}){
  return <div className="fv-brand">
    <svg viewBox="0 0 48 50" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M24 1 29 14 24 24 19 14Z M3 9 16 16 24 31 32 16 45 9 36 29 24 46 12 29Z M3 21 12 25 24 41 36 25 45 21 M24 23V49 M13 9 10 3 17 6 17 10Z M35 9 38 3 31 6 31 10Z"/>
      <path d="m24 7 2 7-2 5-2-5z M5 12l9 8 7 14-8-10z M43 12l-9 8-7 14 8-10z" fill="currentColor"/>
    </svg><span title={title}>{title}</span></div>
}
export function Portrait({hero,large}:{hero:Hero;large?:boolean}){
  const id=useContext(HeroPictures)?.[portraitSlot(hero.id)]
  const [broken,skip]=useState('')
  if(id&&id!==broken)return <span aria-hidden className={'fv-portrait own'+(large?' large':'')} data-hero={hero.id}
    style={{background:hero.portrait?.backdrop??hero.color+'55'}}>
    <img src={artUrl(id)} alt="" decoding="async" draggable={false} onError={()=>skip(id)}/>
  </span>
  if(hero.portrait||!isFrostHero(hero))return <HeroPortrait hero={hero} large={large}/>
  const i=frostSpec.heroes.indexOf(hero.id)
  return <span aria-hidden className="fv-portrait" style={{backgroundPosition:(i%5*25)+'% '+Math.floor(i/5)*100+'%'}}/>
}
export function Gear({item}:{item:Item}){
  const Glyph=icons[item.stat]
  return <span className="fv-gear" style={{color:item.color}}><Glyph size={21}/>{item.active&&<b/>}</span>
}
/** The icon that was painted for this ability of this hero, or the one of its kind. */
export function SpellTile({spell,hero,i=0}:{spell:Ability;hero?:string;i?:number}){
  const strip=useContext(HeroPictures)?.[heroSlot('skills',hero??'')]
  const [broken,skip]=useState('')
  // All four are in one wide picture, from left to right.
  if(strip&&strip!==broken)return <span className="fv-tile own" aria-hidden>
    <img src={artUrl(strip)} alt="" decoding="async" draggable={false} style={{left:-100*i+'%'}} onError={()=>skip(strip)}/>
  </span>
  const k=kinds.indexOf(spell.kind)
  return <span className="fv-tile" aria-hidden style={{backgroundPosition:((k%4)*100/3)+'% '+Math.floor(k/4)*50+'%'}}/>
}
export function Spell({spell,i,hero,game,run}:{spell:Ability;i:number;hero:string;game?:Round;run?:()=>void}){
  const cd=game?game.me.cooldowns[i]/HZ:0
  const ultimate=game?ultimateLevel(game.state.spec):3
  const locked=!!game&&i===3&&game.me.level<ultimate
  const weak=game&&game.me.mana<spell.mana
  const [expanded,set]=useState(false)
  return <button type="button" className={'fv-spell'+(game?.aim===i?' aiming':'')+(locked||cd?' spent':'')+(weak?' weak':'')+(expanded?' expanded':'')}
    onClick={()=>run?run():set(!expanded)} onBlur={()=>set(false)} aria-label={hotkeys[i]+' · '+spell.name}>
    <SpellTile spell={spell} hero={hero} i={i}/>
    <kbd>{hotkeys[i]}</kbd>
    {game&&<small>{spell.mana}</small>}
    {(locked||!!cd)&&<strong>{locked?'Lv '+ultimate:Math.ceil(cd)}</strong>}
    <span className="fv-tip"><b>{spell.name}</b><em>{i===3?'Ultimate · Lv '+ultimate+' · ':''}{spell.target} · {spell.mana} mana · {spell.cooldown}s</em>
    {spell.description}{abilityFacts(spell)&&<em>{abilityFacts(spell)}</em>}{spell.range>0&&<em>Range {spell.range}{spell.radius?' · Area '+spell.radius:''}</em>}</span>
  </button>
}
export function Screen(){
  const [full,set]=useState(!!document.fullscreenElement)
  if(!document.fullscreenEnabled)return null
  return <button type="button" className="fv-icon" title="Fullscreen" onClick={async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }finally{set(!!document.fullscreenElement)}
  }}>{full?<Minimize/>:<Maximize/>}</button>
}
export function Modal({close,children,wide=false}:{close?:()=>void;children:ReactNode;wide?:boolean}){
  return <div className="fv-veil" onPointerDown={e=>{if(e.currentTarget===e.target)close?.()}}>
    <section className={'fv-box'+(wide?' wide':'')} role="dialog" aria-modal="true">
      {close&&<button className="fv-icon close" aria-label="Close" onClick={close}><X/></button>}
      {children}
    </section>
  </div>
}
export function Guide({close,spec}:{close:()=>void;spec:ArenaSpec}){
  const {minutes}=spec
  return <Modal close={close} wide>
    <div className="fv-cap">Field manual</div><h2>How to play</h2>
    <div className="fv-guide">
      <section><Castle/><h3>Break the core</h3><p>Push any lane behind your soldiers. Destroy {towersPerLane(spec)>1?'every tower of one lane':'a red tower'} to expose the enemy core in the northeast. Structures resist heroes without a friendly wave nearby.</p>
      <p>At {minutes} minutes, remaining core health weighs most, followed by towers, kills and hero strength.</p></section>
      <section><MousePointer2/><h3>Command your hero</h3><p>Click or tap the ground to move, or an enemy to chase and attack. Stand still to attack nearby threats. Use <kbd>S</kbd> to stop or <kbd>B</kbd> to walk home and heal.</p>
      <p>Press <kbd>Q W E R</kbd> or tap a spell, then aim on the field. Dodge red circles and interrupt windups with a stun. Right-click or Esc cancels aim. Unlock R at level {ultimateLevel(spec)}.</p></section>
      <section><Shield/><h3>Use cover</h3><p>Trees and rocks block shots and limit vision when fog of war is on. Tap a tree to chop it down. A meteor can clear a whole stand.</p><p>Watch the team call for help, ambushes and pushes. A warning ring fills as a spell lands.</p></section>
      <section><Zap/><h3>Chain spells</h3><p>Shatter a slowed target with a bolt, stun or meteor. Hit poisoned foes with nova or meteor to spread Wildfire. Dash or drain a stunned enemy for Rupture.</p></section>
      <section><Map/><h3>Scout the pass</h3><p>Click the minimap to travel. Right-click the map, use arrows or Shift-drag to scout. Scroll to zoom and press Space to follow. Enemies disappear outside allied vision.</p>
      <p>Press <kbd>A</kbd> to advance and attack. Click the ground to take over. Purple gates link tunnels. A crown marks {bossName(spec)}, a neutral boss that awards gold and a team shield. Dodge the expanding ring.</p></section>
      <section><ScrollText/><h3>Build your loadout</h3><p>Open the shop with <kbd>I</kbd>. Trade at your core or a gold diamond on the map. Owned components reduce upgrade prices. Tap an active item or press <kbd>1–6</kbd>. Actives share a {rule(spec,'itemCooldown')}s cooldown.</p>
      <p><kbd>Tab</kbd> scores &nbsp; <kbd>P</kbd> pause &nbsp; <kbd>H</kbd> help. Menus pause this solo battle.</p></section>
    </div>
    <button className="fv-gold" onClick={close}>Got it <Check/></button>
  </Modal>
}

export function Scores({game}:{game:Round}){
  const s=game.state
  return <div className="fv-scoregrid">{game.factions.map((f,t)=><div key={f}>
    <h3 style={{color:colors[t]}}>{f} <small>{s.kills[t]} kills</small></h3>
    <div className="fv-stats header"><span>Hero</span><span>Lane</span><span>Lv</span><span>K / D / A</span></div>
    {s.units.slice(t*s.spec.teamSize,(t+1)*s.spec.teamSize).map(u=><div key={u.id} className={'fv-stats'+(u===game.me?' self':'')}>
      <span><Portrait hero={getHero(s.spec,u.hero)!}/>{getHero(s.spec,u.hero)!.name}</span><span>{game.lanes[u.lane]}</span>
      <span>{u.level}</span><span>{u.kills} / {u.deaths} / {u.assists}</span>
    </div>)}
  </div>)}</div>
}

export function Shop({game,close,update}:{game:Round;close:()=>void;update:()=>void}){
  const s=game.state,u=game.me,spec:ArenaSpec=s.spec
  const [category,choose]=useState('Suggested')
  const [feedback,note]=useState('')
  const open=inShop(s,u)
  const items=arenaItems(spec)
  const tabs=['Suggested',...(spec.customItems?.length?['Relics']:[]),'Attack','Defense','Magic','All']
  const groups:Record<string,string[]>={Suggested:recommended[game.hero.role],Attack:['damage','attackSpeed','lifesteal','crit'],Defense:['armor','speed','regen','hp'],Magic:['mana','spell']}
  const price=(i:Item)=>itemPrice(u,i,spec)
  const filtered=items.filter(i=>category==='All'||(category==='Relics'?spec.customItems?.some(item=>item.id===i.id):groups[category].includes(i.stat)))
    .sort((a,b)=>price(a)-price(b)||a.name.localeCompare(b.name))
  return <Modal close={close} wide>
    <div className="fv-cap">Battle paused</div><h2>Relic shop <small><Coins/>{u.gold}</small></h2>
    <p>{open?'Buy equipment or sell it for '+rule(spec,'sellBack')+'% of its value. Components are traded in automatically.':'Browsing only. Return to your core or a gold diamond on the minimap to trade.'}</p>
    <div className="fv-tabs">{tabs.map(t=><button key={t} className={t===category?'chosen':''} onClick={()=>choose(t)}>{t}</button>)}</div>
    <div className="fv-stock" key={category}>{filtered.map(i=><button key={i.id} disabled={!open||price(i)>u.gold} onClick={()=>{
        note(game.trade(i.id)?'Equipped '+i.name:'Inventory full. Sell an item or choose an upgrade.');update()
    }}>
      <Gear item={i}/><span><b>{i.name}</b><small>{i.description}</small>{ownItem(spec,i)&&<small>{itemFacts(i)}</small>}{!!i.recipe.length&&<small>Uses {i.recipe.map(id=>getItem(spec,id)!.name).join(' + ')}</small>}</span><em>{price(i)}g</em>
    </button>)}</div>
    <div className="fv-cap">Inventory · {u.items.length}/6</div>
    <div className="fv-inventory">{u.items.map((id,k)=>{
      const i=getItem(spec,id)!
        return <button key={k} disabled={!open} onClick={()=>{if(game.trade(k))note('Sold '+i.name);update()}}><Gear item={i}/>{i.name}<small>Sell {Math.floor(i.cost*rule(spec,'sellBack')/100)}g</small></button>
    })}</div>
    <div className="fv-between"><p role="status">{feedback||'Items marked with a dot have an active power.'}</p><button className="fv-gold" onClick={close}>Back to battle</button></div>
  </Modal>
}
