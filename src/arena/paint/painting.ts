import type {CSSProperties} from 'react'
import {heroSlot,type Artwork} from '../../artwork'
import type {ArenaSpec} from '../types'
import {usualFace} from './orders'

/** The painting of this hero, or else of the first one in the roster who has one. */
export function paintingFor(spec:ArenaSpec,artwork?:Artwork,hero=spec.heroes[0]){
  for(const one of [hero,...spec.heroes]){
    const id=artwork?.[heroSlot('splash',one)]
    if(id&&spec.heroes.includes(one))return {hero:one,id}
  }
}
/** The heroes stand on the left. One that was painted on the right turns around, so that no list covers a face. */
export function paintingStyle(spec:ArenaSpec,hero:string):CSSProperties{
  const [x,y]=spec.cast?.[hero]?.face??usualFace,turned=x>55
  return {'--face':(turned?100-x:x)/100,objectPosition:x+'% '+y+'%',...(turned?{transform:'scaleX(-1)'}:{})} as CSSProperties
}
