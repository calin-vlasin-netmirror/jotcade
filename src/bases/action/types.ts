import type {backdropKinds} from '../../creative/free/api'
import type {FieldMap} from './map'

/**
 * A complete wave action game as a short list of choices. The base turns them
 * into ordinary, editable game files, so a new game costs one short answer
 * instead of a few thousand lines of code, and a number can change without AI.
 */
export const cameras=['arena2d','arena3d','scroll2d','scroll3d','side2d'] as const
export const goals=['clear','defend','survive','harvest'] as const
export const rhythms=['steady','swarm','duel','ambush','march'] as const
export const fields=['open','pillars','pools','shrinking'] as const
export const weapons=['blaster','spread','beam','blades','swing','mines','boomerang','chain','seeker','pulse'] as const
export const skills=['dash','nova','shield','slow','blink','decoy','rocket'] as const
export const acts=['chaser','weaver','shooter','charger','splitter','brute','bomber','orbiter','ghost','nest'] as const
export const bossMoves=['ring','spiral','charge','summon','sweep','rain','wall','fan'] as const
export const cardIds=['dmg','rate','speed','hp','heal','more','pierce','size','crit','pull','ward','regen','skill','twist'] as const
export const floors=['grid','tiles','tufts','planks','waves','cracks','rings','stars','streets','dots'] as const
export const finishes=['flat','neon','ink','shade'] as const
export const huds=['bar','corners','bottom'] as const
export const levels=['easy','normal','hard'] as const
export const locales=['en','ro','es','fr','de','custom'] as const
export const triggers=['kills','time','button','hurt','still','moving','gather','lowhp','wave','combo','graze'] as const
export const effects=['nova','freeze','shield','clone','turret','rage','heal','storm','grow','convert','trail','pull','swap'] as const
export const moods=['calm','drive','battle'] as const

export type Camera=typeof cameras[number]
export type Weapon=typeof weapons[number]
export type Act=typeof acts[number]
export type CardId=typeof cardIds[number]
export type Backdrop=typeof backdropKinds[number]
/** Original art as short lines, for example `circle 0 0 .5 body`. */
export type Figure={id:string;turn:boolean;parts:string[]}
export type Foe={name:string;figure:string;act:Act;color:string;trim:string;size:number;tough:number;speed:number}
export type Boss={name:string;figure:string;color:string;trim:string;moves:(typeof bossMoves[number])[]}
export type Rule={on:typeof triggers[number];every:number;effect:typeof effects[number]}
/** Lines the game's own mechanic runs at each moment. All of them are optional. */
export type Hooks={init:string[];step:string[];kill:string[];hurt:string[];wave:string[];draw:string[]}
export type Twist={name:string;hint:string;rule:Rule;code:Hooks|null}
export type Tune={damage:number;fireRate:number;heroSpeed:number;foeSpeed:number;foeHealth:number;foeCount:number;bossHealth:number}
export type ActionSpec={
  base:'action'
  title:string;objective:string;locale:typeof locales[number]
  camera:Camera;goal:typeof goals[number];rhythm:typeof rhythms[number];field:typeof fields[number]
  waves:number;seconds:number;level:typeof levels[number]
  look:{floor:typeof floors[number];finish:typeof finishes[number];hud:typeof huds[number];backdrop:Backdrop
    ground:string;pattern:string;ink:string;accent:string;danger:string;good:string;decor:string[];music:typeof moods[number]}
  hero:{name:string;figure:string;color:string;trim:string;hp:number;speed:number;glide:boolean
    weapon:Weapon;shot:string;skill:typeof skills[number];skillName:string}
  foes:Foe[];boss:Boss|null
  core:{name:string;figure:string;color:string}|null
  relic:{name:string;figure:string;color:string}
  cards:{id:CardId|Weapon;name:string}[]
  figures:Figure[]
  twist:Twist
  /** Per cent, 100 is the balance the base chose. */
  tune:Tune
  /** The field, when a person changed it by hand. */
  maps?:FieldMap[]
  /** Figures drawn with a model that somebody chose. */
  models?:Record<string,string>
  words:string[]
}
export const tuneKeys=['damage','fireRate','heroSpeed','foeSpeed','foeHealth','foeCount','bossHealth'] as const
export const defaultTune:Tune={damage:100,fireRate:100,heroSpeed:100,foeSpeed:100,foeHealth:100,foeCount:100,bossHealth:100}
export const flatCamera=(camera:Camera)=>camera.endsWith('2d')
export const wordKeys=['wave','boss','choose','start','core','time','won','lost','level','move','pick','incoming'] as const
export type Words=Record<typeof wordKeys[number],string>
const table:Record<Exclude<ActionSpec['locale'],'custom'>,string[]>={
  en:['Wave','Boss','Choose an upgrade','Press any key or tap to begin','Core','Time','Victory!','Defeated','Level','Arrows to move','Left, Right, then Space','Incoming!'],
  ro:['Valul','Șef','Alege o îmbunătățire','Apasă o tastă sau atinge ca să începi','Nucleu','Timp','Victorie!','Înfrânt','Nivel','Săgeți pentru mișcare','Stânga, Dreapta, apoi Spațiu','Vin!'],
  es:['Oleada','Jefe','Elige una mejora','Pulsa una tecla o toca para empezar','Núcleo','Tiempo','¡Victoria!','Derrota','Nivel','Flechas para moverte','Izquierda, Derecha y Espacio','¡Ya vienen!'],
  fr:['Vague','Chef','Choisis une amélioration','Appuie ou touche pour commencer','Noyau','Temps','Victoire !','Vaincu','Niveau','Flèches pour bouger','Gauche, Droite, puis Espace','Ils arrivent !'],
  de:['Welle','Boss','Wähle ein Upgrade','Taste drücken oder tippen','Kern','Zeit','Sieg!','Besiegt','Stufe','Pfeile zum Bewegen','Links, Rechts, dann Leertaste','Sie kommen!'],
}
export function wordsFor(spec:Pick<ActionSpec,'locale'|'words'>):Words{
  const list=spec.locale==='custom'?spec.words:table[spec.locale]
  return Object.fromEntries(wordKeys.map((key,k)=>[key,list[k]??table.en[k]])) as Words
}
