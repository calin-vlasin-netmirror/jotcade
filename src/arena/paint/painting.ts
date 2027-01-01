import type {CSSProperties} from 'react'
import {heroSlot,type Artwork} from '../../artwork'
import type {ArenaSpec} from '../types'
import {usualFace} from './orders'

/** From the middle of a face up to the top of a crown or a hat, in percent of the painting. */
const head=24

/** The painting of this hero, or else of the first one in the roster who has one. */
export function paintingFor(spec:ArenaSpec,artwork?:Artwork,hero=spec.heroes[0]){
  for(const one of [hero,...spec.heroes]){
    const id=artwork?.[heroSlot('splash',one)]
    if(id&&spec.heroes.includes(one))return {hero:one,id}
  }
}
/** The heroes stand on the left. One that was painted on the right turns around, so that no list covers a face.
    A flat frame keeps the whole head. `--drop` moves a head that touches the upper edge down, clear of the name
    of the game, where a screen has one. */
export function paintingStyle(spec:ArenaSpec,hero:string):CSSProperties{
  const [x,y]=spec.cast?.[hero]?.face??usualFace,turned=x>55
  const top=Math.min(100,Math.max(0,(y-head)*3)),drop=Math.min(10,Math.max(0,usualFace[1]-y))
  return {'--face':(turned?100-x:x)/100,'--drop':drop/100,objectPosition:x+'% '+top+'%',...(turned?{transform:'scaleX(-1)'}:{})} as CSSProperties
}
