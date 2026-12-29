import type {Locale} from './rewards'

// A game with a puzzle of the day tells the page how the day went and gives a
// short line without the answer. The row of days stays in this browser.
export type Outcome={/** Won the puzzle of the day, or not. Missing for other rounds. */daily?:boolean;share?:string}
type Row={day:number;streak:number;best:number;won:boolean}
export const outcomeOf=(read:(name:string)=>unknown):Outcome|undefined=>{
  const daily=read('daily'),share=read('share')
  const result:Outcome={...(daily===1||daily===0?{daily:daily===1}:{}),...(typeof share==='string'&&share?{share:share.slice(0,160)}:{})}
  return result.daily===undefined&&!result.share?undefined:result
}
/** The first finish of a day counts. A missed or lost day starts the row again. */
export function nextRow(before:Row|undefined,day:number,won:boolean):Row{
  if(before&&before.day>=day)return before
  const streak=won?(before?.won&&before.day===day-1?before.streak:0)+1:0
  return {day,streak,best:Math.max(streak,before?.best??0),won}
}
const whole=(value:unknown):value is number=>Number.isSafeInteger(value)&&(value as number)>=0
export function readRow(text:string|null):Row|undefined{
  try{
    const row=JSON.parse(text??'') as Row
    if(whole(row.day)&&whole(row.streak)&&whole(row.best)&&typeof row.won==='boolean')return {day:row.day,streak:row.streak,best:row.best,won:row.won}
  }catch{/* No row yet. */}
}
/** Saves today's result. Without storage the page only shows today. */
export function countDay(key:string,day:number,won:boolean):Row{
  const name='jotcade.daily.'+key
  let before:Row|undefined
  try{before=readRow(localStorage.getItem(name))}catch{/* Storage is off. */}
  const row=nextRow(before,day,won)
  try{localStorage.setItem(name,JSON.stringify(row))}catch{/* Storage is off or full. */}
  return row
}
/** Only the public address of a game goes out, never a private or preview link. */
export const publicLink=({origin,pathname}:{origin:string;pathname:string})=>/^\/(?:play|c)\/[\w-]+\/?$/.test(pathname)?origin+pathname:''
export const shareText=(title:string,share:string,link:string)=>[title,share,link].filter(Boolean).join('\n')

const plural=(n:number,one:string,many:string)=>n+' '+(n===1?one:many)
export const dailyCopy:Record<Locale,{share:string;copied:string;select:string;next:string;row:(n:number)=>string;best:(n:number)=>string}>={
  en:{share:'Share result',copied:'Copied',select:'Select the text and copy it',next:'A new puzzle comes tomorrow.',row:n=>plural(n,'day','days')+' in a row',best:n=>'Best: '+n},
  ro:{share:'Trimite rezultatul',copied:'Copiat',select:'Selectează textul și copiază-l',next:'Mâine vine un puzzle nou.',row:n=>(n===1?'o zi':n+(n%100>=20||n%100===0?' de zile':' zile'))+' la rând',best:n=>'Record: '+n},
  es:{share:'Compartir resultado',copied:'Copiado',select:'Selecciona el texto y cópialo',next:'Mañana llega un puzle nuevo.',row:n=>plural(n,'día seguido','días seguidos'),best:n=>'Récord: '+n},
  fr:{share:'Partager le résultat',copied:'Copié',select:'Sélectionnez le texte et copiez-le',next:'Un nouveau puzzle arrive demain.',row:n=>plural(n,"jour d'affilée","jours d'affilée"),best:n=>'Record : '+n},
  de:{share:'Ergebnis teilen',copied:'Kopiert',select:'Text markieren und kopieren',next:'Morgen kommt ein neues Rätsel.',row:n=>plural(n,'Tag','Tage')+' in Folge',best:n=>'Rekord: '+n},
}
