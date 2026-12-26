import type { StageSpec } from './stages'

export const weapons={blaster:'Blaster',boomerang:'Boomerang'}
export const powerups={shield:'Shield',magnet:'Magnet',both:'Shield + magnet'}

export function hasAbilities(stage?:StageSpec){
  return !!(stage?.powerups || stage?.weapon || stage?.doubleJump || stage?.dash)
}
