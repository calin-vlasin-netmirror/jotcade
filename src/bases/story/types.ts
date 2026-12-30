import {wordBook,type Common,type Part,type Twist} from '../kit'
import type {StoryMap} from './map'

// Data that a model (or a person) chooses for one adventure: places, people
// who talk, quests, things in a bag and what can be made of them. The rules
// are in engine.ts, so a new story is a description and never a program.
export const views=['2d','3d'] as const
/** The shape of a place: open country, houses around a square, one room, or a long narrow room such as a wagon or a bridge. */
export const placeKinds=['wild','town','hall','road'] as const
export const floors=['grass','sand','snow','stone','wood','metal','carpet','soil'] as const
export const edges=['trees','rocks','wall','water','void'] as const
export const weapons=['none','blade','bow','magic'] as const
/** How a thing is found. work: hit its source with the tool, such as wood from a tree. */
export const sources=['ground','work','foe','gift','made'] as const
export const uses=['none','heal','shield','haste'] as const
export const foeKinds=['wander','chase','shoot','guard'] as const
export const bossActs=['charge','shoot','summon'] as const
export const tasks=['bring','beat','meet','answer'] as const
export const gifts=['none','heart','power','speed','item'] as const
/** What happened in the world. Each of them can start the own mechanic. */
export const events=['talk','item','kill','hit','quest','place','make'] as const
export const triggers=[...events,'time','button'] as const
export const effects=['shield','fast','slow','pulse','points','heal','magnet','power'] as const
export const hooks=['init','step',...events,'draw'] as const
export type Trigger=typeof triggers[number]
export type Effect=typeof effects[number]
export type Hook=typeof hooks[number]

export type Place={name:string;kind:typeof placeKinds[number];floor:typeof floors[number];edge:typeof edges[number];ground:string;pattern:string;border:string;decor:[string,string,string]}
export type Person=Part&{place:number;says:string}
/** `source` is the figure that gives it (work) or the number of an enemy as text (foe). */
export type Item=Part&{place:number;from:typeof sources[number];source:string;use:typeof uses[number];line:string}
export type Recipe={makes:number;needs:{item:number;count:number}[]}
export type Foe=Part&{place:number;kind:typeof foeKinds[number]}
export type Option={text:string;reply:string;good:boolean}
/** `target` is an item (bring), an enemy or -1 for the boss (beat), a person (meet). */
export type Quest={title:string;who:number;main:boolean;task:typeof tasks[number];target:number;count:number;ask:string;done:string;options:Option[];gift:typeof gifts[number];item:number}

export const tuneKeys=['foes','work','power'] as const
export type StoryTune=Record<typeof tuneKeys[number],number>
export interface StorySpec extends Common{
  base:'story'
  view:typeof views[number]
  hearts:number
  /** How often the hero may faint before the story is lost. */
  lives:number
  hero:Part&{weapon:typeof weapons[number];act:string}
  /** Follows the hero and fetches things. */
  pal:Part|null
  places:Place[]
  people:Person[]
  items:Item[]
  recipes:Recipe[]
  foes:Foe[]
  boss:(Part&{place:number;act:typeof bossActs[number]})|null
  quests:Quest[]
  /** The last sentence of the story. */
  ending:string
  twist:Twist<Trigger,Effect,Hook>
  tune:StoryTune
  /** Places that a person changed by hand. */
  maps?:StoryMap[]
  /** Figures drawn with a model that somebody chose. */
  models?:Record<string,string>
}

/** The texts a player can see, in this order. A custom language gives its own. */
export const wordKeys=['start','won','lost','move','act','bag','own','talk','next','got','made','make','empty','closed','fell','use','task','ready','wrong','people'] as const
export const wordsFor=wordBook(wordKeys,{
  en:'Play|The end|The story ends here|move|act and talk|bag|Q or tap|Talk to|Next|New:|Made:|Make|Nothing yet|Not yet. First:|You wake up here again|Use|New task|Done! Go back to|Think again|People',
  ro:'Joacă|Sfârșit|Povestea se oprește aici|mișcare|acțiune și vorbă|rucsac|Q sau atinge|Vorbește cu|Mai departe|Nou:|Ai făcut:|Fă|Încă nimic|Încă nu. Mai întâi:|Te trezești din nou aici|Folosește|Misiune nouă|Gata! Întoarce-te la|Mai gândește-te|Oameni',
  es:'Jugar|Fin|La historia acaba aquí|mover|actuar y hablar|mochila|Q o toca|Habla con|Seguir|Nuevo:|Hecho:|Hacer|Nada todavía|Aún no. Primero:|Despiertas aquí de nuevo|Usar|Nueva misión|¡Listo! Vuelve con|Piénsalo otra vez|Gente',
  fr:'Jouer|Fin|L’histoire s’arrête ici|bouger|agir et parler|sac|Q ou touche|Parle à|Suite|Nouveau :|Fabriqué :|Fabriquer|Rien encore|Pas encore. D’abord :|Tu te réveilles ici|Utiliser|Nouvelle mission|Fini ! Retourne voir|Réfléchis encore|Gens',
  de:'Spielen|Ende|Die Geschichte endet hier|bewegen|handeln und reden|Tasche|Q oder tippen|Sprich mit|Weiter|Neu:|Gemacht:|Machen|Noch nichts|Noch nicht. Zuerst:|Du wachst hier wieder auf|Benutzen|Neue Aufgabe|Fertig! Zurück zu|Denk noch einmal nach|Leute',
})
