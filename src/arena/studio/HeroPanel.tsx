import {lazy,Suspense,useState} from 'react'
import {Copy,Paintbrush,RotateCcw,Trash2} from 'lucide-react'
import {appearances,attackEffects,defaultGrowth,extraEffects,type Ability,type ArenaSpec,type Hero,type Portrait,type WeaponPower} from '../types'
import {arenaHeroes,heroes} from '../catalog'
import {abilityLimits,extraLimits,fitAbility,frames,framings,growthLimits,hasStrength,helps,heroLimits,lasts,lights,regenLimits,spellLimits,strongest,weaponLimits} from '../spec'
import {ordinaryEffect,weaponFacts} from '../facts'
import {Facts} from '../ui/Facts'
import {ordinarySpell} from '../kit'
import {Choice,Group,NumberField,TextField,compact} from './controls'
import {Costume} from './Costume'
const HeroPortrait=lazy(()=>import('../frostveil/HeroPortrait').then(m=>({default:m.HeroPortrait})))

const roles=[['warden','Warden'],['ranger','Ranger'],['mage','Mage'],['assassin','Assassin'],['support','Support']] as const
const kinds=[['bolt','Bolt'],['dash','Dash'],['nova','Blast around the hero'],['mend','Heal'],['frost','Frost'],['stun','Stun'],['haste','Haste'],
  ['poison','Poison'],['meteor','Meteor'],['drain','Drain'],['shield','Shield'],['blink','Blink']] as const
const effects={stun:'Stun',slow:'Slow',poison:'Poison',push:'Push away',pull:'Pull closer',heal:'Heal',shield:'Shield',haste:'Haste'} as const
const numbers=[['hp','Health',1],['mana','Mana',1],['damage','Attack damage',1],['armor','Armor value',1],['speed','Movement speed',1],
  ['range','Attack range',1],['attackSpeed','Attacks per second',.01]] as const
const growthNames=[['hp','Health per level',1],['mana','Mana per level',1],['damage','Damage per level',1],['armor','Armor per level',1],['attackSpeed','Attack speed per level (%)',1]] as const
const weaponNames=[['crit','Critical hits (%)'],['lifesteal','Lifesteal (%)'],['pierce','Armor ignored (%)'],['splash','Splash radius']] as const
const usualRegen={hp:3,mana:7}
const original=(id:string)=>heroes.find(h=>h.id===id)

function Spell({spell,first,slot,mana,change}:{spell:Ability;first?:Ability;slot:number;mana:number;change:(a:Ability)=>void}){
  const usual=first?.kind===spell.kind?first:ordinarySpell(spell.kind,slot)!,effect=ordinaryEffect[spell.kind]
  const set=(patch:Partial<Ability>)=>change(fitAbility({...spell,...patch}))
  const allowed=extraEffects.filter(k=>!helps(spell.kind)||k==='heal'||k==='shield'||k==='haste')
  return <div className="rd-spell">
    <b>{slot===3?'Fourth ability':'Ability '+(slot+1)} · {spell.name}</b>
    <div className="rd-grid">
      <Choice label="What it does" value={spell.kind} options={kinds} change={kind=>{
        const next=ordinarySpell(kind,slot)!
        change({...next,mana:Math.min(next.mana,mana)})
      }}/>
      <TextField label="Name" value={spell.name} max={38} change={name=>set({name})}/>
      {spell.kind!=='blink'&&<NumberField label="Power" value={spell.power} range={spellLimits.power} usual={usual.power} change={power=>set({power})}/>}
      {spell.target!=='self'&&<NumberField label="Range" value={spell.range} range={spellLimits.range} usual={usual.range} change={range=>set({range})}/>}
      {usual.radius>0&&<NumberField label="Area" value={spell.radius} range={spellLimits.radius} usual={usual.radius} change={radius=>set({radius})}/>}
      <NumberField label="Mana cost" value={spell.mana} range={[0,Math.min(spellLimits.mana[1],mana)]} usual={usual.mana} change={mana=>set({mana})}/>
      <NumberField label="Cooldown (s)" value={spell.cooldown} range={spellLimits.cooldown} step={.1} usual={usual.cooldown} change={cooldown=>set({cooldown})}/>
      {effect&&lasts(spell.kind)&&<NumberField label="Lasts (s)" value={spell.seconds??effect.seconds} range={abilityLimits.seconds} step={.1} usual={effect.seconds} change={seconds=>set({seconds})}/>}
      {effect?.strength!==undefined&&hasStrength(spell.kind)&&<NumberField value={spell.strength??effect.strength} usual={effect.strength} range={[5,strongest(spell.kind)]}
        label={spell.kind==='poison'?'Damage every second':spell.kind==='frost'?'Slows by (%)':'Faster by (%)'} change={strength=>set({strength})}/>}
      <Choice label="Second effect" value={spell.also?.kind??'none'} options={[['none','None'],...allowed.map(k=>[k,effects[k]] as const)]} change={kind=>{
        const {also:_,...plain}=spell
        if(kind==='none')return change(plain)
        const [min,max]=extraLimits[kind]
        change({...plain,also:{kind,amount:min>=10?Math.min(max,80):Math.min(max,1.5)}})
      }}/>
      {spell.also&&<NumberField value={spell.also.amount} range={extraLimits[spell.also.kind]} step={extraLimits[spell.also.kind][0]>=10?1:.1}
        label={spell.also.kind==='push'||spell.also.kind==='pull'?'Distance':spell.also.kind==='heal'||spell.also.kind==='shield'?'Points':'Lasts (s)'}
        change={amount=>set({also:{kind:spell.also!.kind,amount}})}/>}
    </div>
    <TextField label="Description for players" value={spell.description} max={160} change={description=>set({description})}/>
  </div>
}
function Weapon({hero,change}:{hero:Hero;change:(h:Hero)=>void}){
  const w=hero.attack??{}
  function set(patch:WeaponPower){
    const {attack:_,...plain}=hero
    const next:WeaponPower={...w,...patch}
    // Zero is the same as no power at all.
    for(const [key] of weaponNames)if(!next[key])delete next[key]
    if(!next.effect){delete next.chance;delete next.seconds}
    const attack=compact(next)
    change({...plain,...(attack?{attack}:{})})
  }
  const ranged=hero.range>=70
  return <>
    <p>Attack damage, range and speed are above. These powers work on every basic attack.</p>
    <div className="rd-grid">
      {weaponNames.map(([key,label])=><NumberField key={key} label={label} value={w[key]??0} usual={0} range={weaponLimits[key]} change={n=>set({[key]:n})}/>)}
      {ranged&&<NumberField label="Shot speed" value={w.shotSpeed??420} usual={420} range={weaponLimits.shotSpeed} change={shotSpeed=>set({shotSpeed})}/>}
      <Choice label="Hit effect" value={w.effect??'none'} options={[['none','None'],...attackEffects.map(k=>[k,effects[k]] as const)]}
        change={effect=>set(effect==='none'?{effect:undefined}:{effect})}/>
      {w.effect&&<>
        <NumberField label="Chance (%)" value={w.chance??20} usual={20} range={weaponLimits.chance} change={chance=>set({chance})}/>
        <NumberField label="Effect lasts (s)" value={w.seconds??(w.effect==='stun'?.5:2)} usual={w.effect==='stun'?.5:2} step={.1} range={weaponLimits.seconds} change={seconds=>set({seconds})}/>
      </>}
    </div>
    {weaponFacts(hero)&&<p><Facts text={weaponFacts(hero)}/></p>}
  </>
}
const framingNames={face:'Face',bust:'Half figure',full:'Full figure'} as const
const lightNames={studio:'Studio',sunset:'Sunset',moon:'Moonlight',magic:'Magic glow'} as const
const frameNames={none:'None',gold:'Gold',silver:'Silver',arcane:'Arcane'} as const
function PortraitEditor({hero,change}:{hero:Hero;change:(h:Hero)=>void}){
  const p=hero.portrait??{}
  const set=(patch:Portrait)=>change({...hero,portrait:{...p,...patch}})
  return <div className="rd-portrait">
    <div className="rd-portrait-view" data-testid="portrait-preview">
      <Suspense fallback={null}><HeroPortrait hero={hero}/><HeroPortrait hero={hero} large/></Suspense>
    </div>
    <div className="rd-stack">
      <p>The picture players see when they choose a hero, drawn from the 3D costume. A painted or uploaded picture takes its place.</p>
      <div className="rd-grid">
        <Choice label="Framing" value={p.framing??'usual'} options={[['usual','Usual'],...framings.map(k=>[k,framingNames[k]] as const)]}
          change={framing=>{
            const {framing:_,...rest}=p
            const portrait=framing==='usual'?compact(rest):{...rest,framing}
            const {portrait:__,...plain}=hero
            change({...plain,...(portrait?{portrait}:{})})
          }}/>
        <Choice label="Light" value={p.light??'studio'} options={lights.map(k=>[k,lightNames[k]] as const)} change={light=>set({light})}/>
        <Choice label="Frame" value={p.frame??'none'} options={frames.map(k=>[k,frameNames[k]] as const)} change={frame=>set({frame})}/>
        <label>Backdrop<input type="color" value={p.backdrop??hero.color} onChange={e=>set({backdrop:e.target.value})}/></label>
        <label>Turn · {p.angle??15}°<input type="range" min="-60" max="60" step="5" value={p.angle??15} onChange={e=>set({angle:+e.target.value})}/></label>
      </div>
      {hero.portrait&&<div><button onClick={()=>{const {portrait:_,...plain}=hero;change(plain)}}>Use the usual portrait</button></div>}
    </div>
  </div>
}

/** `paint` opens the window with the paintings. It leaves the editor, so it waits until nothing here is unsaved. */
export function HeroPanel({spec,edit,paint,saved}:{spec:ArenaSpec;edit:(s:ArenaSpec)=>void;paint?:(hero:string)=>void;saved?:boolean}){
  const team=arenaHeroes(spec),custom=spec.customHeroes??[]
  const [selected,pick]=useState(spec.heroes[0])
  const h=team.find(x=>x.id===selected)??team[0]
  const others=custom.filter(other=>other.id!==h.id),full=others.length>=10
  const base=original(h.id)
  function change(next:Hero){
    // Undoing every change by hand frees the custom slot again.
    edit({...spec,customHeroes:JSON.stringify(base)===JSON.stringify(next)?others:[...others,next]})
  }
  function copy(){
    let n=2
    const taken=new Set([...heroes,...custom].map(x=>x.id)),stem=h.id.replace(/-\d+$/,'').slice(0,18)
    while(taken.has(stem+'-'+n))n++
    const next:Hero={...structuredClone(h),id:stem+'-'+n,name:(h.name.replace(/ \d+$/,'')+' '+n).slice(0,38)}
    edit({...spec,heroes:[...spec.heroes,next.id],customHeroes:[...custom,next]})
    pick(next.id)
  }
  const grow={...defaultGrowth,...h.growth},regen={...usualRegen,...h.regen}
  const changedGrowth=growthNames.filter(([k])=>grow[k]!==defaultGrowth[k]).length+(['hp','mana'] as const).filter(k=>regen[k]!==usualRegen[k]).length
  function tune(part:'growth'|'regen',key:string,value:number){
    const usual:Record<string,number>=part==='growth'?defaultGrowth:usualRegen
    const values:Record<string,number>={...h[part],[key]:value}
    if(value===usual[key])delete values[key]
    const next={...h}
    if(Object.keys(values).length)Object.assign(next,{[part]:values})
    else delete next[part]
    change(next)
  }
  return <div className="rd-stack">
    <div className="rd-tools">
      <label>Edit a hero<select aria-label="Hero to edit" value={h.id} onChange={e=>pick(e.target.value)}>{team.map(x=><option key={x.id} value={x.id} translate="no">{x.name}</option>)}</select></label>
      <button disabled={custom.length>=10||spec.heroes.length>=30} onClick={copy}><Copy size={15}/>New hero from this one</button>
      {base?others.length<custom.length&&<button onClick={()=>edit({...spec,customHeroes:others})}><RotateCcw size={15}/>Restore the original</button>:
        <button disabled={spec.heroes.length<2} onClick={()=>edit({...spec,heroes:spec.heroes.filter(id=>id!==h.id),customHeroes:others})}><Trash2 size={15}/>Delete this hero</button>}
      {paint&&<button disabled={!saved} title={saved?undefined:'Preview or undo your changes first.'} onClick={()=>paint(h.id)}><Paintbrush size={15}/>Paint this hero</button>}
    </div>
    {full?<p>All ten custom slots are in use. Restore or delete one hero to change another.</p>:<>
      <Group title="Name and numbers" open>
        <div className="rd-grid">
          <TextField label="Hero name" value={h.name} max={38} change={name=>change({...h,name})}/>
          <Choice label="Role" value={h.role} options={roles} change={role=>change({...h,role})}/>
          <label>Color<input type="color" value={h.color} onChange={e=>change({...h,color:e.target.value})}/></label>
          {numbers.map(([key,label,step])=><NumberField key={key} label={label} step={step} value={h[key]} usual={base?.[key]}
            // Abilities have to stay affordable.
            range={key==='mana'?[Math.max(heroLimits.mana[0],...h.abilities.map(a=>a.mana)),heroLimits.mana[1]]:heroLimits[key]} change={n=>change({...h,[key]:n})}/>)}
        </div>
      </Group>
      <Group title="Growth with every level" changed={changedGrowth} reset={()=>{const {growth:_,regen:__,...plain}=h;change(plain)}}>
        <div className="rd-grid">
          {growthNames.map(([key,label,step])=><NumberField key={key} label={label} step={step} value={grow[key]} usual={defaultGrowth[key]} range={growthLimits[key]} change={n=>tune('growth',key,n)}/>)}
          <NumberField label="Health back every second" value={regen.hp} usual={usualRegen.hp} range={regenLimits.hp} change={n=>tune('regen','hp',n)}/>
          <NumberField label="Mana back every second" value={regen.mana} usual={usualRegen.mana} range={regenLimits.mana} change={n=>tune('regen','mana',n)}/>
        </div>
      </Group>
      <Group title="Weapon powers" changed={Object.keys(h.attack??{}).length} reset={()=>{const {attack:_,...plain}=h;change(plain)}}><Weapon hero={h} change={change}/></Group>
      <Group title="Abilities">{h.abilities.map((spell,i)=><Spell key={i} spell={spell} first={base?.abilities[i]} slot={i} mana={h.mana}
        change={next=>change({...h,abilities:h.abilities.map((old,n)=>n===i?next:old)})}/>)}</Group>
      <Group title="Portrait" changed={Object.keys(h.portrait??{}).length}><PortraitEditor hero={h} change={change}/></Group>
      <Group title="3D costume"><div className="rd-grid"><Costume hero={h} change={change}/></div></Group>
    </>}
    <h3>Who can be played</h3>
    <p>Tap a hero to add or remove it. Up to 30 heroes can be in one match.</p>
    <div className="rd-list">{[...new Map([...heroes,...custom].map(x=>[x.id,x])).values()].map(x=>{
      const on=spec.heroes.includes(x.id)
      return <button key={x.id} aria-pressed={on} onClick={()=>edit({...spec,heroes:on?spec.heroes.filter(id=>id!==x.id):[...spec.heroes,x.id]})}>
        <b style={{color:x.color}}>{x.name} · {x.role}</b>
        <small>{x.hp} HP · {x.damage} attack · {x.mana} mana</small>
        <small>{x.abilities.map(a=>a.name).join(' / ')}</small></button>
    })}</div>
    <Group title="3D models">
    <p>3D models for selected heroes. Auto uses their role and identity. A custom model takes one of ten custom hero slots.</p>
    <div className="rd-grid">{team.map(x=>{
      const rest=custom.filter(other=>other.id!==x.id)
      return <label key={x.id}><bdi>{x.name}</bdi><select aria-label={x.name+' model'} value={x.appearance??''} disabled={rest.length>=10}
        onChange={e=>{
          const next={...x}
          if(e.target.value)next.appearance=e.target.value as typeof appearances[number]
          else delete next.appearance
          edit({...spec,customHeroes:JSON.stringify(original(x.id))===JSON.stringify(next)?rest:[...rest,next]})
        }}>
        <option value="">Auto</option>{appearances.map(a=><option key={a} value={a}>{a}</option>)}
      </select></label>
    })}</div>
    </Group>
  </div>
}
