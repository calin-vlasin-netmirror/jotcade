import type {ArenaSpec,ArenaState} from './types'
import {createArena} from './units'

// Generate both legs from the same all-bot draft. A hero stays in the
// corresponding lane and seat on the opposite side. Keep authored terrain,
// economy, post-draft random state and all other match settings identical.
export function createPairedArena(spec:ArenaSpec,seed:number,mirrored:boolean):ArenaState{
  const base=createArena(spec,seed)
  if(!mirrored)return base
  const picks:Record<number,string>={}
  const n=spec.teamSize
  for(let i=0;i<n*2;i++)picks[i]=base.units[(i+n)%(n*2)].hero
  const match=createArena(spec,seed,picks)
  match.seed=base.seed
  for(let i=0;i<n*2;i++)match.units[i].bot=true
  return match
}
