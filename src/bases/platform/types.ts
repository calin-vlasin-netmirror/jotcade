import {wordBook,type Common,type Part,type Twist} from '../kit'
import type {PlatformMap} from './route'

// Data that a model (or a person) chooses for one game about running and
// jumping. The rules are in engine.ts, so a new game is a short description.
export const views=['2d','3d'] as const
export const goals=['exit','collect','climb','run'] as const
export const floors=['grass','sand','snow','stone','wood','metal','candy','cloud','crystal'] as const
export const pits=['void','lava','water','thorns','acid'] as const
export const leaps=['single','double','glide','wall'] as const
export const acts=['none','dash','shoot','swing','shield','bomb'] as const
export const rides=['light','heavy','quick','floaty'] as const
export const foeKinds=['walker','hopper','flyer','shooter','charger','spiky'] as const
export const bossActs=['charge','jump','shoot','summon'] as const
export const hazards=['spikes','saw','crumble','mover','lift','spring'] as const
/** What happened in the level. Each of them can start the own mechanic. */
export const events=['jump','prize','kill','hit','check'] as const
export const triggers=[...events,'time','button'] as const
export const effects=['shield','fast','slow','pulse','points','time','spring','heal','magnet','bridge'] as const
export const hooks=['init','step',...events,'draw'] as const
export type Goal=typeof goals[number]
export type Trigger=typeof triggers[number]
export type Effect=typeof effects[number]
export type Hook=typeof hooks[number]

export const tuneKeys=['foes','dangers','rise','time','power'] as const
export type PlatformTune=Record<typeof tuneKeys[number],number>
export interface PlatformSpec extends Common{
  base:'platform'
  view:typeof views[number]
  goal:Goal
  /** How many levels follow each other, each longer and harder. */
  levels:number
  /** Things to collect in every level before the exit opens. */
  count:number
  hearts:number
  world:{floor:typeof floors[number];pit:typeof pits[number];ground:string;top:string;pattern:string;pitColor:string;decor:[string,string,string]}
  hero:Part&{ride:typeof rides[number]}
  leap:typeof leaps[number]
  act:{act:typeof acts[number];name:string}
  foes:(Part&{kind:typeof foeKinds[number]})[]
  /** Waits at the end of the last level. */
  boss:(Part&{act:typeof bossActs[number]})|null
  hazards:typeof hazards[number][]
  prize:Part
  /** Where the levels end. */
  door:Part
  twist:Twist<Trigger,Effect,Hook>
  tune:PlatformTune
  /** Levels that a person changed by hand. */
  maps?:PlatformMap[]
  /** Figures drawn with a model that somebody chose. */
  models?:Record<string,string>
}
/** Numbers of a hero, in units and ticks. One unit is the height of a step. */
export const motion=({hero}:Pick<PlatformSpec,'hero'>)=>({
  light:{speed:.19,jump:.535,fall:.0445},heavy:{speed:.17,jump:.55,fall:.047},quick:{speed:.215,jump:.53,fall:.0465},floaty:{speed:.18,jump:.48,fall:.036},
}[hero.ride])

/** The texts a player can see, in this order. A custom language gives its own. */
export const wordKeys=['level','start','won','lost','next','late','move','jump','own','open','need','check'] as const
export const wordsFor=wordBook(wordKeys,{
  en:'Level|Play|You made it!|Not this time|Next level!|Time is up|move|jump|Q or tap|The way is open!|Collect more|Checkpoint!',
  ro:'Nivel|Joacă|Ai reușit!|Nu de data asta|Nivelul următor!|Timpul a expirat|mișcare|săritură|Q sau atinge|Drumul e deschis!|Mai adună|Punct de salvare!',
  es:'Nivel|Jugar|¡Lo lograste!|Esta vez no|¡Siguiente nivel!|Se acabó el tiempo|mover|saltar|Q o toca|¡El camino está abierto!|Recoge más|¡Punto de control!',
  fr:'Niveau|Jouer|Réussi !|Pas cette fois|Niveau suivant !|Temps écoulé|bouger|sauter|Q ou touche|La voie est libre !|Ramasses-en plus|Point de passage !',
  de:'Level|Spielen|Geschafft!|Diesmal nicht|Nächstes Level!|Zeit abgelaufen|bewegen|springen|Q oder tippen|Der Weg ist frei!|Sammle mehr|Kontrollpunkt!',
})
