import {createPairedArena,stepArena,HZ,type ArenaSpec} from '..'
import type {Appearance,Result} from './balanceReport'

/** One bot match to its end. The mirrored one has the same draft with the sides swapped. */
export function playDraft(spec:ArenaSpec,seed:number,mirrored:boolean):Result{
  const state=createPairedArena(spec,seed,mirrored)
  while(state.winner===null)stepArena(state)
  const heroes:Appearance[]=[]
  for(const h of state.units)if(h.kind==='hero'&&h.team!==2)heroes.push({hero:h.hero,team:h.team,kills:h.kills,deaths:h.deaths})
  return {winner:state.winner,seconds:state.tick/HZ,atLimit:state.tick>=spec.minutes*60*HZ,heroes}
}
