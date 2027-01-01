import {heroSlot,isHeroSlot} from '../../src/artwork'
import {imageModel} from './artGeneration'
import {lookName,paintLimits as limits,paintLooks,type CastHero,type CastOrder,type PaintLook,type PaintOrder} from '../../src/arena/paint/orders'

/** The names of these requests in the ledger of AI costs. */
export const heroOperations={splash:'jotcade_splash_v1',skills:'jotcade_skills_v1',cast:'jotcade_cast_v1'} as const
export const isPainting=(operation:string):operation is 'splash'|'skills'=>operation==='splash'||operation==='skills'
// The stronger model paints people. It takes about 45 seconds, four times as long
// as the quick one, for the same price per token. Icons have no faces.
export const heroModel='gpt-image-2.6-sunburst'
export const paintModel=(slot:PaintOrder['slot'])=>slot==='splash'?heroModel:imageModel

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const id=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v)
const line=(v:unknown,max:number):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v)
const list=(v:unknown,most:number,max:number):v is string[]=>Array.isArray(v)&&v.length<=most&&v.every(t=>line(t,max))
const look=(v:unknown):v is PaintLook=>paintLooks.some(l=>l.id===v)
const hero=(v:unknown):v is string=>typeof v==='string'&&isHeroSlot(heroSlot('splash',v))
const color=(v:unknown)=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v)
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)

export function parsePaintOrder(value:unknown):PaintOrder|undefined{
  if(!record(value))return
  const {slot,look:style,hero:who,game,colors,brief,icons,wish,like,base,...rest}=value as Partial<PaintOrder>
  if(Object.keys(rest).length||slot!=='splash'&&slot!=='skills'||!look(style)||!hero(who)||game!==undefined&&!id(game)||
    !Array.isArray(colors)||colors.length!==2||!colors.every(color)||wish!==undefined&&!line(wish,limits.wish)||
    like!==undefined&&!id(like)||base!==undefined&&!id(base)||!!like&&!!base)return
  if(slot==='splash'?!line(brief,limits.brief)||icons!==undefined:brief!==undefined||!list(icons,4,limits.icon)||icons.length!==4)return
  // A change without a word about it would only cost coins.
  if(base&&!wish)return
  return {slot,look:style,hero:who,colors,...(game?{game}:{}),...(brief?{brief:brief.trim()}:{}),...(icons?{icons}:{}),
    ...(wish?{wish:wish.trim()}:{}),...(like?{like}:{}),...(base?{base}:{})}
}
/** What the library keeps about a painting. The next one of this hero starts from it. */
export const paintNote=({brief,icons,wish}:PaintOrder)=>brief?brief+(wish?' '+wish:''):[...icons!,...(wish?[wish]:[])].join(' · ')
export const paintStyle=(order:PaintOrder)=>lookName(order.look)

const castHero=(v:unknown):v is CastHero=>record(v)&&Object.keys(v).every(k=>['id','name','facts','spells','wish'].includes(k))&&
  hero(v.id)&&line(v.name,limits.name)&&line(v.facts,limits.facts)&&list(v.spells,4,limits.spell)&&v.spells.length===4&&(v.wish===undefined||line(v.wish,limits.wish))
export function parseCastOrder(value:unknown):CastOrder|undefined{
  if(!record(value))return
  const {slot,look:style,language,title,world,heroes,wish,others,...rest}=value as Partial<CastOrder>
  if(Object.keys(rest).length||slot!=='cast'||!look(style)||!line(language,24)||!line(title,120)||!line(world,limits.world)||
    !Array.isArray(heroes)||!heroes.length||heroes.length>limits.heroes||!heroes.every(castHero)||new Set(heroes.map(h=>h.id)).size!==heroes.length||
    wish!==undefined&&!line(wish,limits.wish)||others!==undefined&&!list(others,30,limits.other))return
  return {slot,look:style,language,title,world,heroes,...(wish?{wish:wish.trim()}:{}),...(others?.length?{others}:{})}
}
