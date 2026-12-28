import type {ProgramKeyboard} from '../types'

export function validKeyboard(value:unknown):value is ProgramKeyboard {
  if(!value||typeof value!=='object'||Array.isArray(value))return false
  const fields=Object.entries(value)
  return fields.length>0&&fields.every(([key,v])=>
    (key==='horizontal'||key==='vertical')&&(v==='arrows'||v==='letters'))
}

const directions=[
  ['Left','A',1],['Right','D',2],['Up','W',4],['Down','S',8],
] as const
export function keyboardBindings(keyboard?:ProgramKeyboard){
  const keys=new Map<string,number>([['Space',16],['KeyF',16],['KeyE',32],['KeyQ',64]])
  for(const [direction,letter,bit] of directions){
    const policy=bit<=2?keyboard?.horizontal:keyboard?.vertical
    if(policy!=='letters')keys.set('Arrow'+direction,bit)
    if(policy!=='arrows')keys.set('Key'+letter,bit)
  }
  return keys
}

export function keyboardLabel(keys?:ProgramKeyboard){
  if(!keys)return 'arrows or WASD'
  if(keys.horizontal===keys.vertical)return keys.horizontal==='letters'?'WASD':'arrow keys'
  const horizontal=keys.horizontal==='arrows'?'← →':keys.horizontal==='letters'?'A D':'← → or A D'
  const vertical=keys.vertical==='arrows'?'↑ ↓':keys.vertical==='letters'?'W S':'↑ ↓ or W S'
  return horizontal+' for left/right and '+vertical+' for up/down'
}

// Keep explicit key pairs in authored HUD hints consistent with the mapping
// without rewriting creator scripts, translated prose, or arbitrary letters.
export function keyboardHint(text:string,keys:ProgramKeyboard){
  if(keys.horizontal==='arrows')text=text.replace(/\bA\s*(?:\/|\+|și|si|and|sau|or)\s*D\b/g,'←/→')
  if(keys.vertical==='arrows')text=text.replace(/\bW\s*(?:\/|\+|și|si|and|sau|or)\s*S\b/g,'↑/↓')
  if(keys.horizontal==='letters')text=text.replace(/←\s*\/?\s*→/g,'A/D')
  if(keys.vertical==='letters')text=text.replace(/↑\s*\/?\s*↓/g,'W/S')
  if(keys.horizontal==='arrows'||keys.vertical==='arrows'){
    const label=(keys.vertical==='arrows'?'↑':'W')+(keys.horizontal==='arrows'?'←':'A')+
      (keys.vertical==='arrows'?'↓':'S')+(keys.horizontal==='arrows'?'→':'D')
    text=text.replace(/\bWASD\b/g,label)
  }
  return text
}
