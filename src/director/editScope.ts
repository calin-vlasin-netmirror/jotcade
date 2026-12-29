import {tokenizer} from 'acorn'
import type {CreativeProject,ProgramKeyboard} from '../creative/types'
import {projectBytes} from '../creative/free/modules'
import {visualEditOnly} from '../graphicsDirector'
import {saidIn} from '../pin'

const normalize=(text:string)=>text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').trim()
const arrows=/\b(?:sageti(?:le|lor)?|arrows?)\b/
const horizontal=/\b(?:stanga|dreapta|left|right|lateral(?:a|ly)?|horizontal(?:ly)?|orizontala?|ad)\b/
const vertical=/\b(?:sus|jos|up|down|vertical(?:a|ly)?|ws)\b/
const allowedWords=new Set((
  'schimba schimbi modifica modifici seteaza pune foloseste folosesc vreau doresc sa pot imi mi te rog doar numai exclusiv pe cu din in de la pentru si taste tastele tastelor tastatura '+
  'control controlul controale controalele comenzi comenzile miscare miscarea miscarii ma misc misca miste merg mearga personajul jucatorul banda benzile directia directiile lateral laterala orizontal orizontala vertical verticala '+
  'sageti sagetile sagetilor stanga dreapta sus jos loc locul lui inlocuieste '+
  'please i want to change switch replace set use bind map remap make move moving movement key keys keyboard controls bindings only just from with instead of the for on and '+
  'player character lane lanes laterally horizontal horizontally vertical vertically arrows arrow left right up down wasd ad ws'
).split(' '))

// Fast path for physical keyboard aliases only. Refuse questions, instructions
// with other changes, and mappings that require changing the game's logic.
function keyRequest(prompt:string):ProgramKeyboard|undefined{
  if(!prompt||prompt.length>240||prompt.includes('?'))return
  const text=normalize(prompt)
    .replace(/\b(?:pastreaza restul(?: la fel| neschimbat)?|nu (?:schimba|modifica) (?:altceva|restul|nimic altceva)|keep (?:the rest|everything else)(?: the same| unchanged)?)[.!]?$/,'')
    .replace(/←\s*→/g,' arrows left right ').replace(/↑\s*↓/g,' arrows up down ')
    .replace(/\ba(?:\s*(?:[+/,&-]|si|and)\s*|\s+)d\b/g,'ad')
    .replace(/\bw(?:\s*(?:[+/,&-]|si|and)\s*|\s+)s\b/g,'ws')
    .replace(/[.,!/+-]/g,' ').trim().replace(/\s+/g,' ')
  if(text.split(' ').some(word=>!allowedWords.has(word))||/\b(?:foloseste si|vreau si)\b/.test(text))return
  // A single binding or a reversed direction needs a real gameplay edit.
  const unpaired=text.replace(/\b(?:left (?:and )?right|up (?:and )?down|stanga (?:si )?dreapta|sus (?:si )?jos)\b/,'')
  if(/\b(?:left|right|up|down|stanga|dreapta|sus|jos)\b/.test(unpaired))return
  const letters=/\b(?:wasd|ad|ws)\b/
  let target=text
  if(arrows.test(text)&&letters.test(text)){
    const alternatives=text.split(/\b(?:instead of|in loc(?:ul)?(?: lui)?)\b/)
    const parts=text.split(/\b(?:to|in|cu|pe|with)\b/)
    target=alternatives.length===2&&alternatives[0].trim()?alternatives[0]:parts.at(-1)!
    if(letters.test(target)===arrows.test(target))return
  }
  if(!arrows.test(target)&&!letters.test(target))return
  const policy=arrows.test(target)?'arrows':'letters'
  const h=horizontal.test(text),v=vertical.test(text)
  if(h&&v&&!/\bwasd\b/.test(text))return
  if(h&&!v)return {horizontal:policy}
  if(v&&!h)return {vertical:policy}
  return {horizontal:policy,vertical:policy}
}

// Read executable references only. A tooltip mentioning i.left, a comment,
// or the generic touch-pad fallback cannot prove support for lane changes.
function movementInputs(project:CreativeProject){
  let mask=0
  const bits=new Map([['left',1],['right',2],['up',4],['down',8]])
  for(const file of project.scripts){
    if(file.id==='draw'||file.id==='init')continue
    const tokens=tokenizer(file.source,{ecmaVersion:2022})
    let previous=''
    for(const token of tokens){
      if(previous!=='.'&&token.type.label==='name'&&file.source.slice(token.start,token.end)==='i'&&tokens.getToken().type.label==='.'){
        const field=tokens.getToken()
        if(field.type.label==='name')mask|=bits.get(file.source.slice(field.start,field.end).replace(/^press/,'').toLowerCase())??0
      }
      previous=token.type.label
    }
  }
  return mask
}

/** A scoped keyboard edit cannot replace a level, alter input tapes or consume AI credits. */
export function remapControls(prompt:string,project:CreativeProject):CreativeProject|undefined{
  if(!project.format)return
  const request=keyRequest(prompt)
  if(!request)return
  let mask:number
  try{mask=movementInputs(project)}catch{return}
  if(!mask)return
  if(request.horizontal&&!request.vertical&&(mask&3)!==3)return
  if(request.vertical&&!request.horizontal&&(mask&12)!==12)return
  const keyboard={...project.keyboard,...request}
  if(keyboard.horizontal===project.keyboard?.horizontal&&keyboard.vertical===project.keyboard?.vertical)return project
  const next={...project,keyboard}
  if(new TextEncoder().encode(JSON.stringify({...next,studio:undefined})).length>projectBytes)return
  return next
}

function scope(request:string){
  const prompt=saidIn(request)
  if(keyRequest(prompt))return 'keys'
  if(visualEditOnly(prompt))return 'visual'
  const text=normalize(prompt)
  if(text.length>260||/\b(?:also|plus|adauga|add|and change|si schimba|si modifica|don't|do not|nu (?:modifica|schimba) doar)\b/.test(text))return
  if(/\b(?:doar|numai|only|just) (?:(?:change|edit|update|adjust|schimba|modifica) )?(?:the )?(?:movement |keyboard )?(?:taste(?:le)?|controale(?:le)?|comenzile|controls|keys|bindings)\b/.test(text))return 'keys'
}

const guidance={
  keys:'Only change control handling and on-screen key hints. Reuse init, objective, artwork, audio, layout, existing modules and all scoring, win and loss logic. Do not make a movement demo.',
  visual:'Only edit draw and visual environment settings. Reuse all other script files, objective, controls and audio unchanged.',
}
export function editGuidance(prompt:string):string|undefined{
  const kind=scope(prompt)
  return kind&&guidance[kind]
}

// Use executable tokens to avoid mistaking comments or labels for effects.
// Keep drawing commands (including assets and coordinates) unchanged except
// for their text labels. Input handlers may change, gameplay effects may not.
function protectedTokens(source:string,drawing:boolean){
  const result:string[]=[]
  let last='',before=''
  for(const token of tokenizer(source,{ecmaVersion:2022})){
    const value=source.slice(token.start,token.end)
    if(drawing){
      const label=token.type.label==='string'&&last==='('&&(before==='text'||before==='worldLabel')
      result.push(label?'':value)
    }else if(value==='('&&/^(?:win|lose|score|stage|enterScene|sound|music|sprite|model|box|circle|rect|triangle|line|backdrop|surface)$/.test(last))
      result.push(last)
    before=last;last=value
  }
  return JSON.stringify(result)
}

/** Gate narrowly scoped AI edits against the approved project, including on repair. */
export function editViolation(prompt:string,prior:CreativeProject,next:CreativeProject):string|undefined{
  const kind=scope(prompt)
  if(!kind)return
  const hint=guidance[kind]
  if(prior.format!==next.format||prior.objective!==next.objective||prior.audio!==next.audio)return hint
  const scripts=new Map(next.scripts.map(file=>[file.id,file.source]))
  if(prior.scripts.some(file=>!scripts.has(file.id)))return hint
  if(kind==='visual'){
    if(prior.keyboard?.horizontal!==next.keyboard?.horizontal||prior.keyboard?.vertical!==next.keyboard?.vertical||
      prior.scripts.some(file=>file.id!=='draw'&&scripts.get(file.id)!==file.source)||
      prior.scripts.length!==next.scripts.length)return hint
    return
  }
  if(JSON.stringify(prior.environments)!==JSON.stringify(next.environments))return hint
  for(const {id,source} of prior.scripts){
    const after=scripts.get(id)!
    if(source===after)continue
    if(id==='init')return hint
    try{
      if(protectedTokens(source,id==='draw')!==protectedTokens(after,id==='draw'))return hint
    }catch{return hint}
  }
}
