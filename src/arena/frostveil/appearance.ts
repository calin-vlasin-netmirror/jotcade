import type {Hero} from '../types'

export type Appearance=NonNullable<Hero['appearance']>
type Role=Hero['role']

// Legacy art has ten authored faces. No generated hero is required to use
// those IDs, and even a reused ID can choose a different model explicitly.
const classic=new Map<string,Appearance>([
  ['vaeli','archer'],['orrun','berserker'],['selyth','sorcerer'],['kaiv','rogue'],['meiri','druid'],
  ['tharro','hunter'],['brynja','knight'],['veyro','oracle'],['nyvra','witch'],['hallowe','priest'],
])

const silhouettes:Record<Appearance,Role>={
  archer:'ranger',hunter:'ranger',knight:'warden',berserker:'warden',
  sorcerer:'mage',oracle:'mage',rogue:'assassin',witch:'assassin',
  druid:'support',priest:'support',dragon:'assassin',automaton:'warden',
}
const fallback:Record<Role,[Appearance,Appearance]>={
  ranger:['archer','hunter'],warden:['knight','berserker'],mage:['sorcerer','oracle'],
  assassin:['rogue','witch'],support:['druid','priest'],
}

export function isFrostHero(hero:Hero){
  const style=classic.get(hero.id)
  return !!style&&!hero.appearance&&!hero.design&&hero.name.toLowerCase()===hero.id&&hero.role===silhouettes[style]
}

// A stable seed keeps imported, published and replayed characters identical.
// Renaming or rebalancing a character does not reroll its equipment or crest.
export function heroPattern(id:string){
  let hash=2166136261
  for(let i=0;i<id.length;i++)hash=Math.imul(hash^id.charCodeAt(i),16777619)
  return (hash^(hash>>>16))>>>0
}
export function appearanceOf(hero:Hero):Appearance{
  if(hero.appearance)return hero.appearance
  const original=classic.get(hero.id)
  if(original&&silhouettes[original]===hero.role)return original
  return fallback[hero.role][heroPattern(hero.id)&1]
}
export const silhouetteOf=(form:Appearance)=>silhouettes[form]
