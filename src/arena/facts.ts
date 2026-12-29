import type {Ability,ArenaSpec,Hero,Item} from './types'
import {itemPower} from './units'

// Short facts read from the numbers of a spell, weapon or item. A description
// is written once by a person or the AI. These always match the current rules.
const statNames:Record<Item['stat'],string>={
  hp:'health',mana:'mana',damage:'attack',armor:'armor',speed:'speed',attackSpeed:'% attack speed',
  regen:'health per second',spell:'% spell power',lifesteal:'% lifesteal',crit:'% critical chance',
}
const stat=(e:{stat:Item['stat'];amount:number})=>'+'+e.amount+(statNames[e.stat][0]==='%'?'':' ')+statNames[e.stat]
export function itemFacts(item:Item){
  const facts=[stat(item),...(item.extra??[]).map(stat)]
  const power=item.active&&(item.power??itemPower[item.active])
  if(item.active)facts.push(item.active==='heal'?'Heals '+power+'%':item.active==='shield'?'Shield '+power:'Haste '+power+'s')
  return facts.join(' · ')
}
/** What an ability does when a creator leaves its duration and strength alone. */
export const ordinaryEffect:Partial<Record<Ability['kind'],{seconds:number;strength?:number}>>={
  stun:{seconds:1.5},frost:{seconds:3,strength:52},poison:{seconds:5,strength:20},haste:{seconds:5,strength:40},shield:{seconds:6},
}
const extras={stun:'Stun',slow:'Slow',poison:'Poison',push:'Push',pull:'Pull',heal:'Heal',shield:'Shield',haste:'Haste'} as const
/** Only what the ordinary spell of this kind does not already say. */
export function abilityFacts(a:Ability){
  const facts:string[]=[]
  if(a.seconds!==undefined&&ordinaryEffect[a.kind])facts.push(a.seconds+'s')
  if(a.strength!==undefined)facts.push(a.kind==='poison'?a.strength+' damage per second':a.kind==='frost'?'-'+a.strength+'% speed':'+'+a.strength+'% speed')
  if(a.also)facts.push(extras[a.also.kind]+' '+a.also.amount+(['stun','slow','poison','haste'].includes(a.also.kind)?'s':''))
  return facts.join(' · ')
}
export function weaponFacts(hero:Hero){
  const w=hero.attack,facts:string[]=[]
  if(!w)return ''
  if(w.crit)facts.push(w.crit+'% critical hits')
  if(w.lifesteal)facts.push(w.lifesteal+'% lifesteal')
  if(w.pierce)facts.push('Ignores '+w.pierce+'% armor')
  if(w.splash)facts.push('Splash '+w.splash)
  if(w.effect)facts.push((w.chance??20)+'% chance to '+w.effect)
  return facts.join(' · ')
}
export const ownItem=(spec:ArenaSpec,item:Item)=>!!spec.customItems?.some(i=>i.id===item.id)
