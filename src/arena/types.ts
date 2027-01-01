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
// Every match rule with its ordinary value and limits. All of them are whole
// numbers and optional in a saved game: leaving one out plays the ordinary value,
// so games made before a rule existed never change.
export const ruleLimits={
  towerHp:[1400,200,20000],coreHp:[2400,500,40000],creeps:[4,1,12],xpRate:[100,10,1000],
  goldRate:[100,10,1000],respawnSeconds:[6,1,90],neutralPower:[100,10,1000],
  // Towers and core. Backdoor is the share of hero damage that lands without a wave nearby.
  towersPerLane:[1,1,3],towerArmor:[12,0,300],towerRange:[136,60,200],towerSpeed:[100,20,500],backdoor:[22,0,100],
  coreArmor:[20,0,300],coreDamage:[86,0,1000],
  // Soldiers. Percentages of the ordinary soldier. Ranged ones out of every four.
  creepHp:[100,10,1000],creepDamage:[100,10,1000],creepSpeed:[39,20,80],creepArmor:[0,0,300],rangedCreeps:[1,0,4],
  siegePower:[100,0,500],creepGrowth:[100,0,500],
  // Camps and the river boss
  neutralRespawn:[45,15,180],bossHp:[100,10,1000],bossDamage:[100,10,1000],bossSpawn:[30,10,600],bossRespawn:[90,30,600],
  bossGold:[320,0,5000],bossShield:[145,0,3000],
  // Gold for each kind of kill, before the overall gold rate
  passiveGold:[3,0,50],killGold:[240,0,3000],creepGold:[44,0,500],towerGold:[160,0,3000],campGold:[135,0,2000],
  deathGold:[40,0,1000],sellBack:[60,0,100],
  // Levels, critical hits and items
  maxLevel:[20,1,30],ultimateLevel:[3,1,15],respawnPerLevel:[1,0,5],critPower:[200,110,400],spellPierce:[0,0,100],
  itemCooldown:[18,3,90],
} as const satisfies Record<string,readonly [number,number,number]>
export type RuleName=keyof typeof ruleLimits
export type ArenaRules=Record<RuleName,number>
export const defaultRules=Object.fromEntries(Object.entries(ruleLimits).map(([k,v])=>[k,v[0]])) as ArenaRules
export const rule=(spec:{rules?:Partial<ArenaRules>},key:RuleName)=>spec.rules?.[key]??defaultRules[key]

// Named lane routes. Each one is mirrored across the river, so both teams walk the same distance.
export const roadNames=['top','upper','windingTop','diagonal','winding','windingBottom','lower','bottom'] as const
export type Road=typeof roadNames[number]|Point[]
/** Shown instead of the ordinary names. */
export type ArenaNames={blue?:string;red?:string;boss?:string}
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
  /** One route for each lane, from the top left to the bottom right. */
  roads?:Road[]
  names?:ArenaNames
  /** What players read about each hero before the battle. Built-in heroes have their own texts. */
  cast?:Record<string,HeroStory>
}
/** `face`: where the face is in the wide painting, in percent from the top left. */
export type HeroStory={title?:string;story?:string;face?:[number,number]}
export type ArenaInput = {move?:Point;target?:number;cast?:number;aim?:Point;buy?:string;sell?:number;use?:number;chop?:Point}
export type Ability = {
  name:string; description:string
  kind:'bolt'|'dash'|'nova'|'mend'|'frost'|'stun'|'haste'|'poison'|'meteor'|'drain'|'shield'|'blink'
  target:'self'|'point'|'enemy'; range:number; radius:number; power:number; mana:number; cooldown:number // seconds
  /** How long its stun, slow, poison, haste or shield lasts. */
  seconds?:number
  /** Frost: percent of speed lost. Haste: percent gained. Poison: damage each second. */
  strength?:number
  also?:{kind:typeof extraEffects[number];amount:number}
}
export const attackEffects=['slow','poison','stun'] as const
export const extraEffects=['stun','slow','poison','push','pull','heal','shield','haste'] as const
/** What a hero gains with every level. */
export type Growth={hp:number;mana:number;damage:number;armor:number;attackSpeed:number}
export const defaultGrowth:Growth={hp:75,mana:19,damage:6,armor:2,attackSpeed:3}
/** How the basic weapon behaves, besides damage, range and speed. */
export type WeaponPower={
  crit?:number;lifesteal?:number;pierce?:number;splash?:number;shotSpeed?:number
  effect?:typeof attackEffects[number];chance?:number;seconds?:number
}
export type Portrait={
  framing?:'face'|'bust'|'full';angle?:number;light?:'studio'|'sunset'|'moon'|'magic';backdrop?:string
  frame?:'none'|'gold'|'silver'|'arcane'
}
export type Hero = {
  design?:HeroDesign
  appearance?:typeof appearances[number]
  id:string; name:string; color:string; role:'warden'|'ranger'|'mage'|'assassin'|'support'
  hp:number; mana:number; damage:number; range:number; speed:number; armor:number; attackSpeed:number
  abilities:Ability[]
  growth?:Partial<Growth>
  /** Health and mana that come back every second. */
  regen?:{hp?:number;mana?:number}
  attack?:WeaponPower
  portrait?:Portrait
}
export type Item = {
  id:string; name:string; cost:number; description:string; color:string; recipe:string[]
  stat:'hp'|'mana'|'damage'|'armor'|'speed'|'attackSpeed'|'regen'|'spell'|'lifesteal'|'crit'
  amount:number; active?:'heal'|'haste'|'shield'
  /** Further stats of the same item. */
  extra?:{stat:Item['stat'];amount:number}[]
  /** Strength of the active: percent of health, shield points or seconds of haste. */
  power?:number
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
  // Only set by abilities and weapons with their own strength
  slowBy?:number; hasteBy?:number; poisonPower?:number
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
