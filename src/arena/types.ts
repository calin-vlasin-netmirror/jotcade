import type {TeamTactics} from './tactics'

export type Point = {x:number;y:number}
export type Team = 0|1
export const appearances=['knight','berserker','archer','hunter','sorcerer','oracle','rogue','witch','druid','priest','dragon','automaton'] as const
export const weathers=['dynamic','clear','rain','snow','ash','sand','sparks'] as const
export const timesOfDay=['dynamic','dawn','day','dusk','night'] as const
export const artStyles=['medieval','dark','cinematic','stylized','cyberpunk','scifi','anime','painted','custom'] as const
export const landscapes=['crossing','valley','highlands','delta'] as const
export const settlements=['citadel','ruins','village','outpost'] as const
export const armorStyles=['plate','leather','robes','scales','crystal'] as const
export const weapons=['sword','hammer','bow','staff','daggers','claws'] as const
export type ArtDirection={
  bridges?:boolean;weatherEffects?:boolean;boss?:boolean
  style:typeof artStyles[number];palette:string;landscape:typeof landscapes[number]
  settlement:typeof settlements[number];wildlife:boolean;intensity:number
}
export type HeroDesign={
  armor:typeof armorStyles[number];weapon:typeof weapons[number];accent:string;cape:boolean;scale:number
}
export type Terrain = Point & {kind:'tree'|'rock'|'camp'|'shop'}
export type ArenaRules = {
  towerHp:number; coreHp:number; creeps:number; xpRate:number
  goldRate:number; respawnSeconds:number; neutralPower:number
}
export const defaultRules:ArenaRules={towerHp:1400,coreHp:2400,creeps:4,xpRate:100,goldRate:100,respawnSeconds:6,neutralPower:100}
export type ArenaSpec = {
  /** Sparse native map overrides in arena units. Terrain uses terrain and removed. */
  mapEdits?:Record<string,Point>
  visualEdits?:Record<string,{r:[number,number,number],s:[number,number,number],color:string,height:number}>
  sculpt?:[number,number,number][]
  meshEdits?:Record<string,{bastion?:[number,number,number,number][],keystone?:[number,number,number,number][]}>
  studio?:import('../studio3d/scene').StudioScene
  modelSlots?:Partial<Record<'modelHero'|'modelEnemy'|'modelProp',string>>
  art?:ArtDirection
  lanes:1|2|3; teamSize:1|2|3|4|5; minutes:number
  weather?:typeof weathers[number];timeOfDay?:typeof timesOfDay[number]
  theme:'forest'|'desert'|'ice'|'volcanic'|'neon'
  fog:boolean; difficulty:'easy'|'normal'|'hard'
  towerPower:number; waveSeconds:number; startingGold:number
  heroes:string[]; terrain:Terrain[]; customHeroes?:Hero[]; customItems?:Item[]
  rules?:Partial<ArenaRules>; removed?:Point[]
}
export type ArenaInput = {move?:Point;target?:number;cast?:number;aim?:Point;buy?:string;sell?:number;use?:number;chop?:Point}
export type Ability = {
  name:string; description:string
  kind:'bolt'|'dash'|'nova'|'mend'|'frost'|'stun'|'haste'|'poison'|'meteor'|'drain'|'shield'|'blink'
  target:'self'|'point'|'enemy'; range:number; radius:number; power:number; mana:number; cooldown:number // seconds
}
export type Hero = {
  design?:HeroDesign
  appearance?:typeof appearances[number]
  id:string; name:string; color:string; role:'warden'|'ranger'|'mage'|'assassin'|'support'
  hp:number; mana:number; damage:number; range:number; speed:number; armor:number; attackSpeed:number
  abilities:Ability[]
}
export type Item = {
  id:string; name:string; cost:number; description:string; color:string; recipe:string[]
  stat:'hp'|'mana'|'damage'|'armor'|'speed'|'attackSpeed'|'regen'|'spell'|'lifesteal'|'crit'
  amount:number; active?:'heal'|'haste'|'shield'
}
export type Unit = Point & {
  boss?:boolean
  id:number; kind:'hero'|'creep'|'tower'|'core'|'neutral'; team:Team|2; radius:number
  hp:number; maxHp:number; mana:number; maxMana:number; armor:number; damage:number; speed:number; attackSpeed:number; range:number
  hero:string; bot:boolean; gold:number; xp:number; nextXp:number; level:number; items:string[]
  kills:number; deaths:number; assists:number; lane:number; target:number; goal:Point|null
  // All timers in remaining ticks at HZ. Units persist through death, creeps despawn.
  respawn:number; cooldowns:number[]; itemCd:number; attackCd:number
  stun:number; slow:number; poison:number; haste:number; shield:number; ward:number
  poisonBy:number; lastHit:number; lastBy:number; home:Point; waypoint:number
  route?:Point[]; destination?:Point; recent?:{id:number;tick:number}[]
  windup?:Windup; chop?:Point
}
export type Windup = {
  kind:'attack'|Ability['kind']; aim:Point; target:number; start:number; until:number
  power:number; slot?:number; chop?:boolean
}
export type Burst = Point & {
  from:number; team:Team|2; kind:Ability['kind']; radius:number; start:number; until:number
  power:number; slot:number
}
export type Effect = Point & {
  from:Point; kind:Ability['kind']|'attack'|'death'|'level'; team:Team|2; radius:number; ttl:number
  combo?:'Shatter'|'Wildfire'|'Rupture'; chop?:boolean
}
export type Projectile = Point & {
  from:number; target:number; damage:number; speed:number; team:Team|2
  origin?:Point; aim?:Point; height?:number; kind?:Ability['kind']; slot?:number
}
export type ArenaState = {
  // The room chooses its step rate once. Elapsed tick and durations stay in
  // tenths of a second, so v4 rooms advance in exact binary half ticks.
  hz?:20
  spec:ArenaSpec; seed:number; tick:number; winner:Team|null; kills:[number,number]
  units:Unit[]; nextId:number; paths:Point[][]; terrain:Terrain[]; projectiles:Projectile[]; effects:Effect[]
  // Per-match opt-in. Existing network matches and legacy replays retain their original rules.
  advanced?:{bursts?:Burst[]; spans?:number[]; tactics?:Partial<Record<Team,TeamTactics>>
    boss?:Point&{unitId:number;spawnAt:number}}
}
export const HZ=10
export const stepTicks=(s:ArenaState)=>HZ/(s.hz??HZ)
