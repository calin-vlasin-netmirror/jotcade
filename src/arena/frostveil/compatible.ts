import {getHero} from '../catalog'
import type {ArenaSpec,Hero} from '../types'

// Select only the legacy Frostveil art and paired draft. Every valid arena
// supports 3D, including modified copies that no longer match this roster.
const pairs:Record<Hero['role'],string[]>={
  ranger:['vaeli','tharro'],warden:['orrun','brynja'],support:['meiri','hallowe'],
  mage:['selyth','veyro'],assassin:['kaiv','nyvra'],
}
export function supportsFrost(spec:ArenaSpec){
  return spec.theme==='ice'&&spec.teamSize===5&&spec.lanes===3&&spec.heroes.length===10&&
    Object.entries(pairs).every(([role,ids])=>ids.every(id=>spec.heroes.includes(id)&&getHero(spec,id)?.role===role))
}
