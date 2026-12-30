import type {Figure} from '../action/types'
import type {GroundMap} from './map'

// Data that a model (or a person) chooses for one building game. The rules are
// in engine.ts, so a new game is a short description, never a new program.
export const views=['2d','3d'] as const
export const goals=['waves','stock','people'] as const
export const shapes=['bend','snake','spiral','zigzag','fork','cross','twin','open','none'] as const
export const levels=['easy','normal','hard'] as const
export const floors=['grass','sand','snow','stone','metal','water','wood','soil'] as const
export const finishes=['soft','flat','neon','paper'] as const
export const roles=['gun','cannon','frost','beam','sniper','chain','poison','trap','booster','maker','works','home'] as const
export const foeKinds=['walker','runner','brute','swarm','shield','healer','flyer','splitter','ghost'] as const
export const bossActs=['charge','summon','shield','mend','jam'] as const
export const triggers=['kill','leak','build','upgrade','wave','make','time','button'] as const
export const effects=['money','goods','slow','freeze','blast','repair','boost','bounty','discount'] as const
export const hooks=['init','step','kill','leak','build','wave','make','draw'] as const
export const locales=['en','ro','es','fr','de','custom'] as const
export type Goal=typeof goals[number]
export type Shape=typeof shapes[number]
export type Role=typeof roles[number]
export type FoeKind=typeof foeKinds[number]
export type Trigger=typeof triggers[number]
export type Effect=typeof effects[number]
export type Hook=typeof hooks[number]

export type Part={name:string;figure:string;color:string;trim:string}
/** price 1 cheap, 2 normal, 3 dear. makes and needs are places in goods, -1 for nothing. near is the building beside which it works better, -1 for none. */
export type Building=Part&{role:Role;price:number;makes:number;needs:number;near:number}
export type Foe=Part&{kind:FoeKind}
export type Good={name:string;color:string}
export const tuneKeys=['foeHealth','foeCount','foeSpeed','damage','income','target','time','core'] as const
export type BuildTune=Record<typeof tuneKeys[number],number>
export const defaultTune:BuildTune={foeHealth:100,foeCount:100,foeSpeed:100,damage:100,income:100,target:100,time:100,core:100}
export interface BuildSpec{
  base:'build'
  title:string
  objective:string
  locale:typeof locales[number]
  view:typeof views[number]
  goal:Goal
  /** Waves of enemies. 0 only for a peaceful building game. */
  waves:number
  /** Minutes for the goals stock and people. */
  minutes:number
  level:typeof levels[number]
  map:{shape:Shape;floor:typeof floors[number];ground:string;pattern:string;path:string;decor:[string,string];richName:string;rich:string}
  look:{ink:string;accent:string;good:string;danger:string;finish:typeof finishes[number];backdrop:string;music:'calm'|'drive'|'battle'}
  goods:Good[]
  core:Part
  buildings:Building[]
  foes:Foe[]
  boss:(Part&{act:typeof bossActs[number]})|null
  figures:Figure[]
  twist:{name:string;hint:string;rule:{on:Trigger;every:number;effect:Effect};code:Record<Hook,string[]>|null}
  tune:BuildTune
  words:string[]
  /** The field, when a person changed it by hand. */
  maps?:GroundMap[]
  /** Figures drawn with a model that somebody chose. */
  models?:Record<string,string>
}

/** What each building costs and does at its first level. Ranges are in fields, times in ticks of 1/30 s. */
export const powers:Record<Role,{cost:number;range:number;damage:number;rest:number}>={
  gun:{cost:50,range:2.6,damage:10,rest:15},cannon:{cost:85,range:2.5,damage:24,rest:44},frost:{cost:60,range:2.2,damage:4,rest:14},
  beam:{cost:110,range:2.4,damage:1,rest:1},sniper:{cost:100,range:4.7,damage:62,rest:66},chain:{cost:95,range:2.6,damage:15,rest:32},
  poison:{cost:70,range:2.5,damage:3,rest:26},trap:{cost:45,range:.75,damage:36,rest:34},booster:{cost:80,range:1.6,damage:0,rest:0},
  maker:{cost:60,range:0,damage:0,rest:120},works:{cost:90,range:0,damage:0,rest:150},home:{cost:75,range:0,damage:0,rest:150},
}
export const armed=(role:Role)=>['gun','cannon','frost','beam','sniper','chain','poison','trap'].includes(role)
export const trades=(role:Role)=>role==='maker'||role==='works'||role==='home'
export const foeStats:Record<FoeKind,{hp:number;speed:number;pay:number;bite:number;many:number;size:number}>={
  walker:{hp:42,speed:.95,pay:6,bite:1,many:1,size:.3},runner:{hp:26,speed:1.65,pay:6,bite:1,many:1.1,size:.26},brute:{hp:140,speed:.58,pay:16,bite:2,many:.45,size:.42},
  swarm:{hp:14,speed:1.2,pay:3,bite:1,many:2.2,size:.2},shield:{hp:62,speed:.8,pay:10,bite:1,many:.7,size:.34},healer:{hp:56,speed:.85,pay:11,bite:1,many:.5,size:.31},
  flyer:{hp:32,speed:1.05,pay:8,bite:1,many:.8,size:.29},splitter:{hp:72,speed:.75,pay:9,bite:2,many:.55,size:.36},ghost:{hp:44,speed:.95,pay:9,bite:1,many:.75,size:.3},
}

/** The texts a player can see, in this order. A custom language gives its own. */
export const wordKeys=['wave','next','start','won','lost','upgrade','sell','top','dear','taken','people','income','needs','time','pick','boost','calm','how'] as const
type Words=Record<typeof wordKeys[number],string>
const table:Record<string,string>={
  en:'Wave|Next wave|Play|You made it!|It is lost|Upgrade|Sell|Highest level|Not enough|No room here|Residents|Makes|Needs|Time|Pick a building, then a free field|Faster beside|Calm|Tap or click · Arrows, Space, E next building, Q upgrade',
  ro:'Valul|Valul următor|Joacă|Ai reușit!|S-a pierdut|Îmbunătățește|Vinde|Nivel maxim|Nu ajunge|Aici nu e loc|Locuitori|Produce|Cere|Timp|Alege o clădire, apoi un loc liber|Mai rapid lângă|Liniște|Atinge sau clic · Săgeți, Space, E altă clădire, Q îmbunătățește',
  es:'Oleada|Siguiente oleada|Jugar|¡Lo lograste!|Se ha perdido|Mejorar|Vender|Nivel máximo|No alcanza|Aquí no cabe|Habitantes|Produce|Necesita|Tiempo|Elige un edificio y luego un campo libre|Más rápido junto a|Calma|Toca o haz clic · Flechas, Espacio, E otro edificio, Q mejorar',
  fr:'Vague|Vague suivante|Jouer|Réussi !|C’est perdu|Améliorer|Vendre|Niveau maximal|Pas assez|Pas de place ici|Habitants|Produit|Demande|Temps|Choisis un bâtiment, puis une case libre|Plus rapide près de|Calme|Touche ou clic · Flèches, Espace, E autre bâtiment, Q améliorer',
  de:'Welle|Nächste Welle|Spielen|Geschafft!|Verloren|Verbessern|Verkaufen|Höchste Stufe|Reicht nicht|Hier ist kein Platz|Bewohner|Liefert|Braucht|Zeit|Wähle ein Gebäude, dann ein freies Feld|Schneller neben|Ruhe|Tippen oder Klick · Pfeile, Leertaste, E nächstes Gebäude, Q verbessern',
}
export function wordsFor({locale,words}:Pick<BuildSpec,'locale'|'words'>):Words{
  const list=locale==='custom'?words:table[locale].split('|')
  return Object.fromEntries(wordKeys.map((key,k)=>[key,list[k]])) as Words
}
