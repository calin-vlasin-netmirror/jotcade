import type {CreativeProject} from '../types'
import {decode} from '../tape'

// Letters and the day travel inside the ordinary recorded input, so a replay,
// a save and the server check see exactly what the player typed and which daily
// puzzle was played. No game uses all four directions at once, so that mask
// marks a typed key. The first word of a round may carry the day instead of a
// pointer position.
const typedMask=15
const names:Record<string,string>={Enter:'\r',Backspace:'\b'}
const calls=(project:CreativeProject,name:string)=>project.scripts.some(file=>new RegExp('\\b'+name+'\\s*\\(\\s*\\)').test(file.source))
export const usesTyping=(project:CreativeProject)=>calls(project,'typed')
export const usesToday=(project:CreativeProject)=>calls(project,'today')

/** Latin letters lose their accent, except ñ. Other alphabets keep theirs. */
export function foldLetter(letter:string){
  const upper=letter.normalize('NFC').toUpperCase()
  if(upper==='Ñ')return upper
  const plain=upper.normalize('NFD').replace(/\p{M}/gu,'')
  return /^[A-Z]$/.test(plain)?plain:upper.slice(0,1)
}
/** The character of a key press, or nothing for keys that type nothing. */
export function keyLetter(key:string){
  if(Object.hasOwn(names,key))return names[key]
  return key.length===1&&/[\p{L}\p{N}\p{P}\p{S}]/u.test(key)?foldLetter(key):''
}
export const packLetter=(letter:string)=>typedMask|letter.charCodeAt(0)<<8
export function readLetter(bits:number){
  if((bits&255)!==typedMask)return ''
  const letter=String.fromCharCode(bits>>>8&65535)
  return letter==='\r'?'Enter':letter==='\b'?'Backspace':letter
}

// Days since 1970 in UTC, the same day the daily leaderboard uses.
const [firstDay,lastDay]=[20000,30000]
export const dayNumber=(now=Date.now())=>Math.floor(now/86_400_000)
export const packDay=(day:number)=>(day&65535)<<8
/** A daily puzzle of another day can be played, but its score does not belong in today's ranks. */
export function otherDay(project:CreativeProject,tape:unknown,now=Date.now()){
  if(!usesToday(project)||typeof tape!=='string'||tape.length<4)return false
  const day=readDay(decode(tape,0))
  return !!day&&Math.abs(day-dayNumber(now))>1
}
export function readDay(bits:number){
  const day=bits>>>8&65535
  return bits&255||day<firstDay||day>=lastDay?0:day
}
