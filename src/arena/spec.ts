import type {Ability, ArenaInput, ArenaSpec, Hero, Item, Point} from './types'
import {appearances,timesOfDay,weathers,artStyles,landscapes,settlements,armorStyles,weapons} from './types'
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
function ability(a:unknown):a is Ability{
  if(!fields(a,'name description kind target range radius power mana cooldown'))return false
  const target=one(a.kind,'blink dash frost meteor')?'point':one(a.kind,'bolt stun poison drain')?'enemy':'self'
  return text(a.name)&&text(a.description,160)&&one(a.kind,'blink dash frost meteor bolt stun poison drain nova shield haste mend')
    &&a.target===target&&int(a.range,target==='self'?0:20,220)&&int(a.radius,0,160)
    &&int(a.power,0,500)&&int(a.mana,0,120)&&num(a.cooldown,1,90)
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
  return fields(h,'id name color role hp mana damage range speed armor attackSpeed abilities appearance design')
    &&(!('design' in h)||validDesign(h.design))
    &&(!('appearance' in h)||appearances.some(a=>a===h.appearance))
    &&id(h.id)&&text(h.name)&&color(h.color)&&one(h.role,'warden ranger mage assassin support')
    &&int(h.hp,300,1800)&&int(h.mana,120,800)&&int(h.damage,15,120)&&int(h.range,20,155)
    &&int(h.speed,35,85)&&int(h.armor,0,90)&&num(h.attackSpeed,0.5,2.5)
    &&Array.isArray(h.abilities)&&h.abilities.length===4&&h.abilities.every(ability)
}
export function validItem(i:unknown):i is Item{
  return fields(i,'id name cost description color recipe stat amount active')&&id(i.id)&&text(i.name)
    &&text(i.description,160)&&color(i.color)&&int(i.cost,10,7500)&&Array.isArray(i.recipe)
    &&i.recipe.length<=3&&i.recipe.every(id)&&one(i.stat,'hp mana damage armor speed attackSpeed regen spell lifesteal crit')
    &&int(i.amount,1,one(i.stat,'hp mana')?1200:150)&&(!('active' in i)||one(i.active,'heal shield haste'))
}
import {validStudioScene} from '../studio3d/scene'
import {mapIssue} from './mapEdit'
import {validVisuals} from './visualEdits'
export function validArena(v:unknown):v is ArenaSpec {
  if(!fields(v,'lanes teamSize minutes theme fog difficulty towerPower waveSeconds startingGold heroes terrain customHeroes customItems rules removed weather timeOfDay art modelSlots studio mapEdits visualEdits sculpt meshEdits')
    ||!validVisuals(v)
    ||'studio' in v&&!validStudioScene(v.studio)
    ||'art' in v&&!validArt(v.art)
    ||!int(v.lanes,1,3)||!int(v.teamSize,1,5)||!int(v.minutes,5,45)
    ||'weather' in v&&!weathers.some(w=>w===v.weather)||'timeOfDay' in v&&!timesOfDay.some(t=>t===v.timeOfDay)
    ||!one(v.theme,'forest desert ice volcanic neon')||typeof v.fog!=='boolean'||!one(v.difficulty,'easy normal hard')
    ||!int(v.towerPower,50,200)||!int(v.waveSeconds,12,45)||!int(v.startingGold,0,3000)
    ||!Array.isArray(v.heroes)||v.heroes.length<1||v.heroes.length>30||new Set(v.heroes).size!==v.heroes.length
    ||!Array.isArray(v.terrain)||v.terrain.length>64||!v.terrain.every(t=>validPoint(t,true)&&'kind' in t&&one(t.kind,'tree rock camp shop')))return false
  if('removed' in v&&(!Array.isArray(v.removed)||v.removed.length>64||!v.removed.every(p=>validPoint(p))))return false
  if('rules' in v){
    const r=v.rules
    if(!fields(r,'towerHp coreHp creeps xpRate goldRate respawnSeconds neutralPower')
      ||'towerHp' in r&&!int(r.towerHp,500,5000)||'coreHp' in r&&!int(r.coreHp,1000,10000)
      ||'creeps' in r&&!int(r.creeps,1,12)||'xpRate' in r&&!int(r.xpRate,25,300)
      ||'goldRate' in r&&!int(r.goldRate,25,300)||'respawnSeconds' in r&&!int(r.respawnSeconds,3,60)
      ||'neutralPower' in r&&!int(r.neutralPower,25,300))return false
  }
  if('customHeroes' in v&&(!Array.isArray(v.customHeroes)||v.customHeroes.length>10
    ||!v.customHeroes.every(validHero)||new Set(v.customHeroes.map(h=>h.id)).size!==v.customHeroes.length))return false
  if('customItems' in v&&(!Array.isArray(v.customItems)||v.customItems.length>20
    ||!v.customItems.every(validItem)||new Set(v.customItems.map(i=>i.id)).size!==v.customItems.length))return false
  const spec=v as ArenaSpec
  if('mapEdits' in v&&mapIssue(spec))return false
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
