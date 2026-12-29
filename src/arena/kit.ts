import {heroes} from './catalog'
import type {Ability} from './types'

const spells=heroes.flatMap(h=>h.abilities.slice(0,3))
/** The usual numbers of an ability. They come from the first three slots of every
 * role, and the fourth slot is stronger, slower and dearer than any of them. */
export function ordinarySpell(kind:string,slot:number):Ability|undefined{
  const ref=spells.find(s=>s.kind===kind)
  return ref&&(slot===3?{...ref,power:Math.round(ref.power*2),cooldown:22,mana:75}:{...ref})
}
