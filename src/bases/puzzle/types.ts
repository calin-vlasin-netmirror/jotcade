import type {Figure} from '../action/types'

/**
 * A complete puzzle or word game as a short list of choices and its content.
 * The base turns them into ordinary, editable game files with a new puzzle for
 * every round, and the same puzzle for everybody on one day.
 */
export const wordPuzzles=['guess','search','cross','groups','wheel','quiz','pairs'] as const
export const boardPuzzles=['pipes','mirrors','lights','push','sort','merge','blocks','numbers','match'] as const
export const puzzles=[...wordPuzzles,...boardPuzzles] as const
export const limits=['none','time','mistakes','moves'] as const
export const scenes=['plain','dots','waves','rays','tiles','hills'] as const
export const finishes=['card','glass','neon','paper','block'] as const
export const levels=['easy','normal','hard'] as const
export const triggers=['good','miss','move','time','streak','round','button'] as const
export const effects=['points','time','heart','hint','freeze','shield','star','lock','bomb'] as const
export const hooks=['init','step','good','miss','move','round','draw'] as const

export type Puzzle=typeof puzzles[number]
export type Limit=typeof limits[number]
export type Hooks=Record<typeof hooks[number],string[]>
export type Rule={on:typeof triggers[number];every:number;effect:typeof effects[number]}
export type Twist={name:string;hint:string;rule:Rule;code:Hooks|null}
/** What an entry means depends on the puzzle, see `contentGuide`. */
export type Entry={name:string;items:string[]}
export type Piece={name:string;figure:string;color:string;trim:string}
export type PuzzleTune={time:number;tries:number;moves:number;points:number}
export type PuzzleSpec={
  base:'puzzle'
  title:string;objective:string;locale:Locale
  puzzle:Puzzle;limit:Limit;level:typeof levels[number];rounds:number;daily:boolean;hidden:boolean
  look:{scene:string;top:string;bottom:string;tile:string;ink:string;accent:string;good:string;bad:string;finish:typeof finishes[number];music:'calm'|'drive'|'battle'}
  pieces:Piece[];figures:Figure[];content:Entry[]
  twist:Twist;tune:PuzzleTune;words:string[]
}
export const locales=['en','ro','es','fr','de','custom'] as const
export type Locale=typeof locales[number]
export const tuneKeys=['time','tries','moves','points'] as const
export const defaultTune:PuzzleTune={time:100,tries:0,moves:100,points:100}

/** The limits under which each puzzle is fair. The first is used when the choice does not fit. */
export const fitting:Record<Puzzle,readonly Limit[]>={
  guess:['mistakes'],search:['time','none'],cross:['none','time','mistakes'],groups:['mistakes'],wheel:['none','time'],
  quiz:['mistakes','time'],pairs:['time','moves','none'],pipes:['moves','time','none'],mirrors:['moves','time','none'],
  lights:['moves','time','none'],push:['none','time'],sort:['none','time'],merge:['none','time'],blocks:['none','time'],
  numbers:['mistakes','time','none'],match:['moves'],
}
/** How many of the creator's own pieces each puzzle shows, and what the first ones are. */
export const pieceRoles:Record<Puzzle,{least:number;most:number;roles:string}>={
  guess:{least:0,most:1,roles:'a mascot'},search:{least:0,most:1,roles:'a mascot'},cross:{least:0,most:1,roles:'a mascot'},
  groups:{least:0,most:1,roles:'a mascot'},wheel:{least:0,most:1,roles:'a mascot'},quiz:{least:0,most:1,roles:'a mascot'},
  pairs:{least:0,most:10,roles:'the pictures on the cards, 6 to 10 different ones, when content is empty'},
  pipes:{least:2,most:2,roles:'the source, then what every open end feeds'},
  mirrors:{least:2,most:2,roles:'the lamp that sends the beam, then the crystal it must light'},
  lights:{least:1,most:1,roles:'what stands on every field and is switched on'},
  push:{least:3,most:3,roles:'the player, the thing that is pushed, the place where it belongs'},
  sort:{least:7,most:7,roles:'seven things to sort, each with its own clear colour'},
  merge:{least:8,most:11,roles:'a chain from the smallest to the greatest, every two equal ones become the next'},
  blocks:{least:5,most:7,roles:'the colours of the shapes'},
  numbers:{least:0,most:1,roles:'a mascot'},
  match:{least:5,most:6,roles:'the things to swap, each with its own clear shape and colour'},
}
export const contentGuide:Record<Puzzle,string>={
  guess:'one entry, name is the theme, items are 40 to 90 common words that all have the same number of letters (4 to 7)',
  search:'6 to 12 entries, name is a theme, items are 8 to 12 words of 3 to 10 letters that belong to it',
  cross:'24 to 48 entries, name is a short clue that does not contain the answer, items is [answer], one word of 3 to 9 letters',
  groups:'12 to 20 entries, name says what four things have in common, items are 4 to 6 words of at most 12 letters that belong only there',
  wheel:'8 to 16 entries, name is 5 to 7 letters written together (a real word), items are 6 to 12 real words of 3 or more letters made only from those letters, each letter used once',
  quiz:'16 to 40 entries, name is the question, items are 4 short answers and the FIRST is the right one',
  pairs:'10 to 24 entries, name and items [match] belong together, both at most 14 characters. Empty when pictures should be matched',
  pipes:'empty',mirrors:'empty',lights:'empty',push:'empty',sort:'empty',merge:'empty',blocks:'empty',numbers:'empty',match:'empty',
}

export const wordKeys=['round','start','daily','free','solved','won','lost','hint','undo','again','moves','time','ok','clear','shuffle','almost','known','short','answer','tomorrow','goal','tap'] as const
export type Words=Record<typeof wordKeys[number],string>
const table:Record<Exclude<Locale,'custom'>,string[]>={
  en:['Round','Play','Puzzle of the day','Free play','Solved!','You did it!','Out of luck','Hint','Undo','Restart','Moves','Time','OK','Clear','Shuffle','One away!','Already found','Too short','The answer was','A new one tomorrow','Goal','Tap, click or use the arrows and Space'],
  ro:['Runda','Joacă','Puzzle-ul zilei','Joc liber','Rezolvat!','Ai reușit!','N-a mers','Indiciu','Înapoi','De la capăt','Mutări','Timp','OK','Șterge','Amestecă','Încă unul!','Găsit deja','Prea scurt','Răspunsul era','Mâine e altul','Țintă','Atinge, dă clic sau folosește săgețile și Spațiu'],
  es:['Ronda','Jugar','Reto del día','Juego libre','¡Resuelto!','¡Lo lograste!','No pudo ser','Pista','Deshacer','Reiniciar','Movimientos','Tiempo','OK','Borrar','Mezclar','¡Falta uno!','Ya encontrada','Muy corta','La respuesta era','Mañana hay otro','Meta','Toca, haz clic o usa flechas y Espacio'],
  fr:['Manche','Jouer','Défi du jour','Partie libre','Résolu !','Réussi !','Raté','Indice','Annuler','Recommencer','Coups','Temps','OK','Effacer','Mélanger','Presque !','Déjà trouvé','Trop court','La réponse était','Un nouveau demain','But','Touche, clique ou flèches et Espace'],
  de:['Runde','Spielen','Rätsel des Tages','Freies Spiel','Gelöst!','Geschafft!','Leider nicht','Tipp','Zurück','Neu','Züge','Zeit','OK','Löschen','Mischen','Fast!','Schon gefunden','Zu kurz','Die Lösung war','Morgen ein neues','Ziel','Tippen, klicken oder Pfeile und Leertaste'],
}
export function wordsFor(spec:Pick<PuzzleSpec,'locale'|'words'>):Words{
  const list=spec.locale==='custom'?spec.words:table[spec.locale]
  return Object.fromEntries(wordKeys.map((key,k)=>[key,list[k]??table.en[k]])) as Words
}
export const isWordPuzzle=(puzzle:Puzzle)=>(wordPuzzles as readonly string[]).includes(puzzle)
