import {wordBook,type Common,type Part,type Twist} from '../kit'
import type {Cup} from './cup'
import type {TrackMap} from './map'

// Data that a model (or a person) chooses for one racing or driving game. The
// rules are in engine.ts, so a new game is a short description, never a program.
export const cameras=['top2d','turn2d','chase3d','high3d'] as const
export const goals=['race','trial','collect','deliver','survive'] as const
export const shapes=['oval','bean','hook','crown','snake','zigzag','street','eight'] as const
export const lengths=['short','medium','long'] as const
export const widths=['narrow','normal','wide'] as const
export const edges=['slow','wall','fall'] as const
export const floors=['grass','sand','snow','stone','metal','water','stars','streets'] as const
export const roads=['asphalt','dirt','ice','water','wood','neon'] as const
export const rides=['grip','slide','heavy','swift'] as const
export const styles=['steady','sprinter','rammer','drifter','tricky'] as const
export const moves=['along','against','cross'] as const
export const acts=['turbo','drift','jump','shield','shot','mine','pulse'] as const
export const fuels=['time','prize','box'] as const
/** What happened in the race. Each of them can start the own mechanic. */
export const events=['lap','prize','pass','hit','jump'] as const
export const triggers=[...events,'time','button'] as const
export const effects=['turbo','shield','slow','pulse','points','time','jump','heal'] as const
export const hooks=['init','step',...events,'draw'] as const
export type Goal=typeof goals[number]
export type Shape=typeof shapes[number]
export type Act=typeof acts[number]
export type Trigger=typeof triggers[number]
export type Effect=typeof effects[number]
export type Hook=typeof hooks[number]

export const tuneKeys=['speed','rivals','dangers','time','power'] as const
export type RaceTune=Record<typeof tuneKeys[number],number>
export interface RaceSpec extends Common{
  base:'race'
  camera:typeof cameras[number]
  goal:Goal
  laps:number
  /** The worst place that still wins a race. */
  place:number
  /** Things to collect or deliveries to make. */
  count:number
  /** Hits that end the game, outside of races and time trials. */
  hearts:number
  track:{shape:Shape;length:typeof lengths[number];width:typeof widths[number];edge:typeof edges[number];floor:typeof floors[number];road:typeof roads[number]
    ground:string;pattern:string;path:string;kerb:string;decor:[string,string,string]}
  hero:Part&{ride:typeof rides[number]}
  /** Racers in a race, hunters in every other game. */
  rivals:(Part&{style:typeof styles[number]})[]
  traffic:(Part&{move:typeof moves[number]})[]
  blocks:Part[]
  prize:Part|null
  pads:{boost:number;slick:number;ramp:number}
  powers:{act:Act;name:string}[]
  fuel:typeof fuels[number]
  twist:Twist<Trigger,Effect,Hook>
  /** More races on other tracks, with points and a garage. Only for the goal race. Left out when there is just one. */
  cup?:Cup
  /** Tracks that a person changed by hand. */
  maps?:TrackMap[]
  /** Figures drawn with a model that somebody chose. */
  models?:Record<string,string>
  tune:RaceTune
}
export const flatCamera=(camera:RaceSpec['camera'])=>camera.endsWith('2d')
/** Games in which a hit costs a heart. */
export const fragile=({goal}:Pick<RaceSpec,'goal'>)=>goal!=='race'&&goal!=='trial'
export const timed=({goal}:Pick<RaceSpec,'goal'>)=>goal==='trial'||goal==='collect'||goal==='deliver'

/** The texts a player can see, in this order. A custom language gives its own. */
export const wordKeys=['lap','start','won','lost','go','back','last','time','place','speed','steer','brake','own'] as const
export const wordsFor=wordBook(wordKeys,{
  en:'Lap|Play|You made it!|Not this time|GO!|Turn around!|Last lap!|Time|Place|km/h|steer|brake|E or tap',
  ro:'Tura|Joacă|Ai reușit!|Nu de data asta|START!|Întoarce!|Ultima tură!|Timp|Locul|km/h|direcția|frâna|E sau atinge',
  es:'Vuelta|Jugar|¡Lo lograste!|Esta vez no|¡YA!|¡Da la vuelta!|¡Última vuelta!|Tiempo|Puesto|km/h|girar|frenar|E o toca',
  fr:'Tour|Jouer|Réussi !|Pas cette fois|PARTEZ !|Demi-tour !|Dernier tour !|Temps|Place|km/h|tourner|freiner|E ou touche',
  de:'Runde|Spielen|Geschafft!|Diesmal nicht|LOS!|Umdrehen!|Letzte Runde!|Zeit|Platz|km/h|lenken|bremsen|E oder tippen',
})
