import type {CreativeProject} from '../../src/creative/types'
import {createFree} from '../../src/creative/free/game'
import {HZ} from '../../src/creative/tape'
import {checkProject} from '../../src/creative/project'
import {PreviewError} from '../openai'

// Only additive, read-only labels. A countdown, a new counter with rules
// or a mixed request still needs a normal program patch.
export function displayAddition(prompt:string){
  const text=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
  if(text.length>360||!/^(?:(?:please|te rog) )?(?:adauga doar|add only|only add|just add)\b/.test(text))return false
  if(/\b(?:if|when|win|lose|after|limit\w*|countdown|reset\w*|daca|cand|castig\w*|pierz\w*|dupa|invers\w*|schimba|modifica|change|remove|also|plus|apoi)\b/.test(text))return false
  const display=text.split(/[.!?]\s*(?:keep|preserve|pastreaza)\b/)[0]
  if(/\b(?:and|si)\b/.test(display))return false
  return /\b(?:un cronometru|an? (?:elapsed )?timer)\b/.test(display)&&/\b(?:elapsed|scurs\w*)\b/.test(display)||
    /\b(?:o eticheta (?:pe ecran|in hud)|a (?:hud|screen) label)\b/.test(display)
}

const integer=(minimum:number,maximum:number)=>({type:'integer',minimum,maximum})
const properties={
  result:{type:'string',enum:['project','rights','unsafe','unsupported']},
  label:{type:'string'},suffix:{type:'string'},value:{type:'string'},
  x:integer(0,960),y:integer(1,540),size:integer(12,42),
  color:{type:'string'},align:{type:'string',enum:['left','center','right']},
}
export const displaySpec={
  name:'jotcade_display_addition',
  schema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
  instructions:'Add only the requested HUD label to the current 960x540 screen. Existing drawings, controls and simulation are locked. Return result project, or rights, unsafe or unsupported if necessary. Supply label, value, suffix for a single text line. Use value "time" for elapsed whole seconds, "" for literal text or a single existing scalar field such as "s.hp". Include requested punctuation and spaces. Use #RRGGBB, readable coordinates and alignment inside the screen, avoiding existing text. No code.',
}

export function appendDisplay(project:CreativeProject,data:Record<string,unknown>){
  const {result,label,value,suffix,x,y,size,color,align}=data
  if(result==='unsafe'||result==='rights'||result==='unsupported')throw new PreviewError(422,'Try an original display label.',result)
  const literal=(s:unknown):s is string=>typeof s==='string'&&s.length<=80&&!/[<>\x00-\x1f]/.test(s)
  const within=(n:unknown,a:number,b:number)=>typeof n==='number'&&Number.isInteger(n)&&n>=a&&n<=b
  if(result!=='project'||!literal(label)||!literal(suffix)||!literal(value)||!(label+value+suffix).trim()||
    value!==''&&value!=='time'&&!/^s\.[A-Za-z][A-Za-z0-9_]*$/.test(value)||
    !within(x,0,960)||!within(y,1,540)||!within(size,12,42)||
    typeof color!=='string'||!/^#[\da-f]{6}$/i.test(color)||typeof align!=='string'||!['left','center','right'].includes(align))
    throw new PreviewError(422,'Use a single label with elapsed seconds, literal text or a saved scalar.','rules')
  const expression=[JSON.stringify(label),value==='time'?'floor(time)':value,suffix&&JSON.stringify(suffix)].filter(Boolean).join('+')
  const line=`text(${expression},${x},${y},${size},'${color}','${align}');`
  const draw=project.scripts.find(f=>f.id==='draw')
  if(!draw||draw.source.includes(line))throw new PreviewError(422,'This label is already present.','no_change')
  const next={...project,scripts:project.scripts.map(f=>f!==draw?f:{...f,source:f.source+'\n'+line})}
  const [error]=checkProject(next)
  if(error)throw new PreviewError(422,error,'rules')
  return next
}

// Compare the renderer output in both versions instead of asking a reviewer
// to infer a label's visibility and elapsed time from source alone.
export function displayEvidence(base:CreativeProject,next:CreativeProject){
  const prior=createFree(base),updated=createFree(next)
  const samples=[]
  for(let tick=0;tick<=2*HZ;tick++){
    if(tick){
      if(prior.state.status!=='running')break
      prior.step()
      updated.step()
    }
    if(tick%HZ)continue
    const original=prior.frame(),current=updated.frame()
    const label=current.commands.at(-1)
    if(label?.op!=='text'||JSON.stringify(original)!==JSON.stringify({...current,commands:current.commands.slice(0,-1)}))
      throw new PreviewError(422,'The new HUD label must appear on top of the unchanged scene.','rules')
    samples.push({tick,seconds:tick/HZ,text:label.args})
  }
  return samples
}
