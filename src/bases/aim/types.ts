import {wordBook,type Common,type Part,type Twist} from '../kit'
import type {StageMap} from './map'

// Data that a model (or a person) chooses for one game about aiming: a sling
// at towers, a ball at a basket, arrows, minigolf, sliding stones, bowling or
// a table with pockets. The rules are in engine.ts and physics.ts.
export const views=['2d','3d'] as const
export const goals=['topple','hoop','targets','golf','slide','pins','pocket'] as const
export const floors=['grass','sand','snow','stone','wood','metal','felt','candy','crystal'] as const
export const acts=['none','bomb','split','dash','brake','curve','heavy'] as const
export const hazards=['wind','wall','mover','sand','water','ice','slope','bumper'] as const
/** What happened. Each of them can start the own mechanic. */
export const events=['shot','score','miss','level'] as const
export const triggers=[...events,'time','button'] as const
export const effects=['shot','sight','slow','points','time','magnet','boom','big'] as const
export const hooks=['init','step',...events,'draw'] as const
export type Goal=typeof goals[number]
export type Act=typeof acts[number]
export type Hazard=typeof hazards[number]
export type Trigger=typeof triggers[number]
export type Effect=typeof effects[number]
export type Hook=typeof hooks[number]

export const tuneKeys=['size','moves','time','sight'] as const
export type AimTune=Record<typeof tuneKeys[number],number>
export interface AimSpec extends Common{
  base:'aim'
  view:typeof views[number]
  goal:Goal
  /** Stages one after another, each harder: holes, towers, frames. */
  levels:number
  /** Throws in every stage. */
  shots:number
  /** What a stage asks for: targets to topple, baskets, hits, pins, balls or points. Minigolf always asks for the hole. */
  count:number
  /** How often a stage can be tried before the game is lost. */
  hearts:number
  world:{floor:typeof floors[number];ground:string;top:string;pattern:string;wall:string;decor:[string,string,string]}
  /** Who or what throws. */
  hero:Part
  /** Balls that take turns, with what E does while they fly or roll. */
  balls:(Part&{act:Act})[]
  /** What has to be hit: targets, the basket, the flag, the pins or the balls. */
  marks:Part[]
  /** Slides stones too. Only where stones slide to a circle. */
  rival:Part|null
  hazards:Hazard[]
  twist:Twist<Trigger,Effect,Hook>
  tune:AimTune
  /** Stages that a person changed by hand. */
  maps?:StageMap[]
  /** Figures drawn with a model that somebody chose. */
  models?:Record<string,string>
}
/** Seen from the side with a pull downwards, or a floor seen from above. */
export const upright=({goal}:Pick<AimSpec,'goal'>)=>goal==='topple'||goal==='hoop'||goal==='targets'
/** A lane that leads away from the player. */
export const lane=({goal}:Pick<AimSpec,'goal'>)=>goal==='slide'||goal==='pins'
export const fitting:Record<Goal,readonly Hazard[]>={
  topple:['wind','wall'],hoop:['wind','wall','mover'],targets:['wind','wall','mover'],
  golf:['wall','mover','sand','water','ice','slope','bumper'],slide:['sand','slope','bumper'],pins:['mover','slope','bumper'],pocket:['bumper','sand','ice'],
}
export const useful:Record<Goal,readonly Act[]>={
  topple:['none','bomb','split','dash','heavy'],hoop:['none','dash','brake','split'],targets:['none','split','dash','brake'],
  golf:['none','dash','brake','curve'],slide:['none','dash','brake','curve'],pins:['none','bomb','dash','curve','heavy','split'],pocket:['none','dash','curve','heavy'],
}
/** The most a stage can ask for. */
export const mostCount:Record<Goal,number>={topple:4,hoop:12,targets:15,golf:1,slide:12,pins:10,pocket:8}
export const needOf=({goal,count}:Pick<AimSpec,'goal'|'count'>)=>goal==='golf'?1:Math.min(mostCount[goal],count)

/** Units are the height of a step, time is in ticks. */
export const forces=({goal}:Pick<AimSpec,'goal'>)=>({
  topple:{pull:18,drag:0,speed:21.5,r:.42},hoop:{pull:.0222,drag:0,speed:.74,r:.38},targets:{pull:.0125,drag:0,speed:.86,r:.2},
  golf:{pull:0,drag:.0055,speed:.6,r:.27},slide:{pull:0,drag:.0042,speed:.43,r:.48},pins:{pull:0,drag:.0012,speed:.6,r:.44},pocket:{pull:0,drag:.0052,speed:.72,r:.36},
}[goal])

/** The texts a player can see, in this order. A custom language gives its own. */
export const wordKeys=['level','start','won','lost','next','late','again','aim','power','throw','own','hit','rival'] as const
export const wordsFor=wordBook(wordKeys,{
  en:'Stage|Play|Well aimed!|Not this time|Next stage!|Time is up|Try again|aim|power|Space or drag back|Q or tap|Hit!|Their turn',
  ro:'Etapa|Joacă|Ce ochi bun!|Nu de data asta|Etapa următoare!|Timpul a expirat|Mai încearcă|țintă|putere|Space sau trage înapoi|Q sau atinge|Lovit!|Rândul celuilalt',
  es:'Etapa|Jugar|¡Buena puntería!|Esta vez no|¡Siguiente etapa!|Se acabó el tiempo|Otra vez|apuntar|fuerza|Espacio o arrastra atrás|Q o toca|¡Acierto!|Turno rival',
  fr:'Étape|Jouer|Bien visé !|Pas cette fois|Étape suivante !|Temps écoulé|Réessaie|viser|force|Espace ou tire en arrière|Q ou touche|Touché !|À l’autre',
  de:'Runde|Spielen|Gut gezielt!|Diesmal nicht|Nächste Runde!|Zeit abgelaufen|Noch einmal|zielen|Kraft|Leertaste oder zurückziehen|Q oder tippen|Treffer!|Gegner am Zug',
})
