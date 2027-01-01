import type {Ability, ArenaInput, ArenaSpec, Hero, Item, Point} from './types'
import {appearances,timesOfDay,weathers,artStyles,landscapes,settlements,armorStyles,weapons,attackEffects,extraEffects,roadNames,ruleLimits,type RuleName} from './types'
import {heroes, getHero, getItem, arenaItems} from './catalog'

export function defaultArena():ArenaSpec {
  return {lanes:3,teamSize:5,minutes:10,theme:'forest',fog:true,difficulty:'normal',
    towerPower:100,waveSeconds:22,startingGold:450,heroes:heroes.map(h=>h.id),terrain:[]}
}
function fields(v:unknown,allowed:string):v is Record<string,unknown>{
  if(!v||typeof v!=='object'||Array.isArray(v))return false
  const keys=allowed.split(' ')
  return Object.keys(v).every(k=>keys.includes(k))
}
const num=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&n>=min&&n<=max
const int=(n:unknown,min:number,max:number):n is number=>num(n,min,max)&&Number.isInteger(n)
const one=(s:unknown,keys:string)=>typeof s==='string'&&keys.split(' ').includes(s)
const id=(s:unknown)=>typeof s==='string'&&/^[a-z][a-zA-Z0-9_-]{0,23}$/.test(s)
const text=(s:unknown,n=38)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\u0000-\u001f<>]/.test(s)
const color=(s:unknown)=>typeof s==='string'&&/^#[a-f\d]{6}$/i.test(s)
const validPoint=(p:unknown,terrain=false):p is Point=>fields(p,terrain?'x y kind':'x y')&&num(p.x,0,1000)&&num(p.y,0,1000)
/** The limits of a second effect: seconds, health or distance. */
export const extraLimits={stun:[.2,4],slow:[.5,10],poison:[1,12],haste:[1,12],push:[10,160],pull:[10,160],heal:[10,2000],shield:[10,2000]} as const
export const matchLimits={minutes:[5,45],startingGold:[0,10000],towerPower:[10,500],waveSeconds:[8,90]} as const
export const heroLimits={hp:[100,6000],mana:[50,3000],damage:[1,400],armor:[0,300],speed:[25,100],range:[20,155],attackSpeed:[.3,4]} as const
export const spellLimits={power:[0,2000],range:[20,220],radius:[0,160],mana:[0,500],cooldown:[1,120]} as const
export const itemLimits=(stat:Item['stat']):readonly [number,number]=>[1,stat==='hp'||stat==='mana'?5000:stat==='damage'||stat==='armor'||stat==='spell'?500:150]
function validExtra(v:unknown,friendly:boolean){
  if(!fields(v,'kind amount'))return false
  const kind=extraEffects.find(k=>k===v.kind)
  if(!kind||friendly&&!one(kind,'heal shield haste'))return false
  const [min,max]=extraLimits[kind]
  return min>=10?int(v.amount,min,max):num(v.amount,min,max)
}
export const growthLimits={hp:[0,600],mana:[0,300],damage:[0,80],armor:[0,30],attackSpeed:[0,25]} as const
export const regenLimits={hp:[0,200],mana:[0,200]} as const
export const weaponLimits={crit:[0,100],lifesteal:[0,100],pierce:[0,100],splash:[0,80],shotSpeed:[150,900],chance:[1,100],seconds:[.2,4]} as const
const within=(v:Record<string,unknown>,limits:Record<string,readonly [number,number]>)=>
  Object.keys(limits).every(k=>!(k in v)||num(v[k],limits[k][0],limits[k][1]))
const validGrowth=(g:unknown)=>fields(g,Object.keys(growthLimits).join(' '))&&within(g,growthLimits)
const validRegen=(r:unknown)=>fields(r,'hp mana')&&within(r,regenLimits)
function validWeapon(w:unknown){
  return fields(w,Object.keys(weaponLimits).join(' ')+' effect')&&within(w,weaponLimits)
    &&(!('effect' in w)||attackEffects.some(e=>e===w.effect))&&('effect' in w||!('chance' in w||'seconds' in w))
}
export const framings=['face','bust','full'] as const,lights=['studio','sunset','moon','magic'] as const,frames=['none','gold','silver','arcane'] as const
function validPortrait(p:unknown){
  return fields(p,'framing angle light backdrop frame')&&(!('framing' in p)||framings.some(v=>v===p.framing))
    &&(!('angle' in p)||int(p.angle,-60,60))&&(!('light' in p)||lights.some(v=>v===p.light))
    &&(!('backdrop' in p)||color(p.backdrop))&&(!('frame' in p)||frames.some(v=>v===p.frame))
}
const lasting='stun frost poison haste shield',strong='frost haste poison',helping='mend haste shield'
export const lasts=(kind:string)=>one(kind,lasting),hasStrength=(kind:string)=>one(kind,strong),helps=(kind:string)=>one(kind,helping)
export const abilityLimits={seconds:[.2,15],strength:[5,500]} as const
/** Frost cannot stop a hero completely, and haste has a top speed. Poison is damage per second. */
export const strongest=(kind:string)=>kind==='frost'?90:kind==='haste'?150:abilityLimits.strength[1]
/** Drop or limit the extras that an ability of this kind cannot have. */
export function fitAbility(a:Ability):Ability{
  const next={...a},fit=(n:number,[min,max]:readonly [number,number])=>Math.max(min,Math.min(max,n))
  if(next.seconds!==undefined)if(one(a.kind,lasting))next.seconds=Math.round(fit(next.seconds,abilityLimits.seconds)*10)/10
  else delete next.seconds
  if(next.strength!==undefined)if(one(a.kind,strong))next.strength=Math.round(fit(next.strength,[5,strongest(a.kind)]))
  else delete next.strength
  if(next.also){
    const {kind,amount}=next.also,limits=extraLimits[kind]
    if(!limits||one(a.kind,helping)&&!one(kind,'heal shield haste'))delete next.also
    else next.also={kind,amount:limits[0]>=10?Math.round(fit(amount,limits)):Math.round(fit(amount,limits)*10)/10}
  }
  return next
}
function ability(a:unknown):a is Ability{
  if(!fields(a,'name description kind target range radius power mana cooldown seconds strength also'))return false
  if('seconds' in a&&!(one(a.kind,lasting)&&num(a.seconds,.2,15)))return false
  if('strength' in a&&!(one(a.kind,strong)&&int(a.strength,5,strongest(String(a.kind)))))return false
  if('also' in a&&!validExtra(a.also,one(a.kind,helping)))return false
  const target=one(a.kind,'blink dash frost meteor')?'point':one(a.kind,'bolt stun poison drain')?'enemy':'self'
  return text(a.name)&&text(a.description,160)&&one(a.kind,'blink dash frost meteor bolt stun poison drain nova shield haste mend')
    &&a.target===target&&int(a.range,target==='self'?0:20,220)&&int(a.radius,0,160)
    &&int(a.power,...spellLimits.power)&&int(a.mana,...spellLimits.mana)&&num(a.cooldown,...spellLimits.cooldown)
}
function validArt(a:unknown){
  return fields(a,'style palette landscape settlement wildlife intensity bridges weatherEffects boss')&&artStyles.some(style=>style===a.style)
    &&(!('boss' in a)||typeof a.boss==='boolean')
    &&(!('bridges' in a)||typeof a.bridges==='boolean')&&(!('weatherEffects' in a)||typeof a.weatherEffects==='boolean')
    &&landscapes.some(v=>v===a.landscape)&&settlements.some(v=>v===a.settlement)
    &&color(a.palette)&&typeof a.wildlife==='boolean'&&int(a.intensity,0,100)
}
function validDesign(d:unknown){
  return fields(d,'armor weapon accent cape scale')&&armorStyles.some(v=>v===d.armor)
    &&weapons.some(v=>v===d.weapon)&&color(d.accent)&&typeof d.cape==='boolean'&&num(d.scale,.85,1.2)
}
export function validHero(h:unknown):h is Hero{
  return fields(h,'id name color role hp mana damage range speed armor attackSpeed abilities appearance design growth regen attack portrait')
    &&(!('growth' in h)||validGrowth(h.growth))&&(!('regen' in h)||validRegen(h.regen))
    &&(!('attack' in h)||validWeapon(h.attack))&&(!('portrait' in h)||validPortrait(h.portrait))
    &&(!('design' in h)||validDesign(h.design))
    &&(!('appearance' in h)||appearances.some(a=>a===h.appearance))
    &&id(h.id)&&text(h.name)&&color(h.color)&&one(h.role,'warden ranger mage assassin support')
    &&int(h.hp,...heroLimits.hp)&&int(h.mana,...heroLimits.mana)&&int(h.damage,...heroLimits.damage)&&int(h.range,...heroLimits.range)
    &&int(h.speed,...heroLimits.speed)&&int(h.armor,...heroLimits.armor)&&num(h.attackSpeed,...heroLimits.attackSpeed)
    &&Array.isArray(h.abilities)&&h.abilities.length===4
    // An ability that costs more than a full mana bar could never be used.
    &&h.abilities.every(a=>ability(a)&&a.mana<=Number(h.mana))
}
const itemStat=(v:Record<string,unknown>)=>one(v.stat,'hp mana damage armor speed attackSpeed regen spell lifesteal crit')
  &&int(v.amount,...itemLimits(v.stat as Item['stat']))
export const itemPowerLimits={heal:[5,100],shield:[20,5000],haste:[1,15]} as const
function validPower(i:Record<string,unknown>){
  const limits=itemPowerLimits[i.active as keyof typeof itemPowerLimits]
  return !!limits&&int(i.power,limits[0],limits[1])
}
export function validItem(i:unknown):i is Item{
  return fields(i,'id name cost description color recipe stat amount active extra power')&&id(i.id)&&text(i.name)
    &&text(i.description,160)&&color(i.color)&&int(i.cost,10,7500)&&Array.isArray(i.recipe)
    &&i.recipe.length<=3&&i.recipe.every(id)&&itemStat(i)&&(!('active' in i)||one(i.active,'heal shield haste'))
    &&(!('extra' in i)||Array.isArray(i.extra)&&i.extra.length<=3&&i.extra.every(e=>fields(e,'stat amount')&&itemStat(e)))
    &&(!('power' in i)||validPower(i))
}
export const castLimits={title:40,story:240} as const
function validCast(c:unknown){
  return !!c&&typeof c==='object'&&!Array.isArray(c)&&Object.keys(c).length<=40&&Object.entries(c).every(([hero,h])=>
    id(hero)&&fields(h,'title story face')&&(!('title' in h)||text(h.title,castLimits.title))&&(!('story' in h)||text(h.story,castLimits.story))
    &&(!('face' in h)||Array.isArray(h.face)&&h.face.length===2&&h.face.every(n=>int(n,0,100))))
}
import {validStudioScene} from '../studio3d/scene'
import {mapIssue} from './mapEdit'
import {validVisuals} from './visualEdits'
export function validArena(v:unknown):v is ArenaSpec {
  if(!fields(v,'lanes teamSize minutes theme fog difficulty towerPower waveSeconds startingGold heroes terrain customHeroes customItems rules removed weather timeOfDay art modelSlots studio mapEdits visualEdits sculpt meshEdits roads names cast')
    ||!validVisuals(v)
    ||'studio' in v&&!validStudioScene(v.studio)
    ||'art' in v&&!validArt(v.art)
    ||!int(v.lanes,1,3)||!int(v.teamSize,1,5)||!int(v.minutes,...matchLimits.minutes)
    ||'weather' in v&&!weathers.some(w=>w===v.weather)||'timeOfDay' in v&&!timesOfDay.some(t=>t===v.timeOfDay)
    ||!one(v.theme,'forest desert ice volcanic neon')||typeof v.fog!=='boolean'||!one(v.difficulty,'easy normal hard')
    ||!int(v.towerPower,...matchLimits.towerPower)||!int(v.waveSeconds,...matchLimits.waveSeconds)||!int(v.startingGold,...matchLimits.startingGold)
    ||!Array.isArray(v.heroes)||v.heroes.length<1||v.heroes.length>30||new Set(v.heroes).size!==v.heroes.length
    ||!Array.isArray(v.terrain)||v.terrain.length>64||!v.terrain.every(t=>validPoint(t,true)&&'kind' in t&&one(t.kind,'tree rock camp shop')))return false
  if('removed' in v&&(!Array.isArray(v.removed)||v.removed.length>64||!v.removed.every(p=>validPoint(p))))return false
  if('rules' in v){
    const r=v.rules
    if(!fields(r,Object.keys(ruleLimits).join(' '))
      ||!Object.entries(r).every(([k,n])=>int(n,ruleLimits[k as RuleName][1],ruleLimits[k as RuleName][2])))return false
  }
  if('roads' in v&&(!Array.isArray(v.roads)||v.roads.length!==v.lanes||!v.roads.every(road=>roadNames.some(k=>k===road)
    ||Array.isArray(road)&&road.length>0&&road.length<=4&&road.every(p=>validPoint(p)&&int(p.x,24,976)&&int(p.y,24,976)))))return false
  if('cast' in v&&!validCast(v.cast))return false
  if('names' in v&&(!fields(v.names,'blue red boss')||!Object.values(v.names).every(n=>text(n,18))))return false
  if('customHeroes' in v&&(!Array.isArray(v.customHeroes)||v.customHeroes.length>10
    ||!v.customHeroes.every(validHero)||new Set(v.customHeroes.map(h=>h.id)).size!==v.customHeroes.length))return false
  if('customItems' in v&&(!Array.isArray(v.customItems)||v.customItems.length>20
    ||!v.customItems.every(validItem)||new Set(v.customItems.map(i=>i.id)).size!==v.customItems.length))return false
  const spec=v as ArenaSpec
  if(('mapEdits' in v||'roads' in v||(spec.rules?.towersPerLane??1)>1)&&mapIssue(spec))return false
  if('modelSlots' in v){
    if(!fields(v.modelSlots,'modelHero modelEnemy modelProp'))return false
    const ids=Object.values(v.modelSlots)
    if(new Set(ids).size!==ids.length||!ids.every(key=>typeof key==='string'&&spec.heroes.includes(key)))return false
  }
  for(const i of spec.customItems?.length?arenaItems(spec):[]){
    const cost=i.recipe.reduce((total,part)=>total+(getItem(spec,part)?.cost??Infinity),0)
    if(cost>=i.cost)return false
  }
  return spec.heroes.every(k=>id(k)&&!!getHero(spec,k))
}
export function validArenaInput(i:unknown):i is ArenaInput{
  return fields(i,'move target cast aim buy sell use chop')
    &&(!('chop' in i)||validPoint(i.chop)&&!('move' in i||'target' in i||'cast' in i))
    &&(!('move' in i)||validPoint(i.move))&&(!('target' in i)||int(i.target,0,999999))
    &&(!('cast' in i)||int(i.cast,0,3))&&(!('aim' in i)||validPoint(i.aim))
    &&(!('buy' in i)||id(i.buy))&&(!('use' in i)||int(i.use,0,5))&&(!('sell' in i)||int(i.sell,0,5))
}
