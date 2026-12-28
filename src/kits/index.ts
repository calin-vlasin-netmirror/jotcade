import type {CreativeProject} from '../creative/types'
import {bricksKit} from './games/bricks'
import {catchKit} from './games/catch'
import {glideKit} from './games/glide'
import {lanesKit} from './games/lanes'
import {memoryKit} from './games/memory'
import {popKit} from './games/pop'
import {quizKit,starterQuestions} from './games/quiz'
import {snakeKit} from './games/snake'
import {stackKit} from './games/stack'
import {swapKit} from './games/swap'
import {hexColor,looks} from './looks'
import {sharedModule} from './shared'
import {kitIds,levels,type Kit,type KitId,type KitSpec,type Level,type LookId,type Question,type Role} from './types'

export {looks,lookList} from './looks'
export * from './types'
export {starterQuestions}
export const kits:Kit[]=[catchKit,swapKit,quizKit,lanesKit,memoryKit,stackKit,glideKit,bricksKit,popKit,snakeKit]
export const kitOf=(id:KitId)=>kits.find(k=>k.id===id)!
export const kitLimits={title:40,brand:28,question:140,answer:52,minQuestions:3,maxQuestions:15,minSeconds:20,maxSeconds:180}
const defaultLooks:Record<KitId,LookId>={catch:'reef',swap:'candy',quiz:'night',lanes:'sunset',memory:'meadow',stack:'frost',
  glide:'space',bricks:'night',pop:'meadow',snake:'paper'}

export function starterSpec(id:KitId):KitSpec{
  const kit=kitOf(id)
  const role=(name:Role)=>kit.roles[name]?.choices[0]??''
  return {kit:id,title:kit.name,brand:'JOTCADE',look:defaultLooks[id],accent:'',level:'normal',seconds:kit.seconds,goal:0,same:false,
    hero:role('hero'),good:role('good'),bad:role('bad'),questions:id==='quiz'?starterQuestions:[]}
}
export function suggestedGoal(spec:KitSpec){
  return Math.max(10,kitOf(spec.kit).goal(spec.level,spec.seconds,spec))
}

const unsafe=/[<>\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u
const fail=(message:string):never=>{throw new Error(message)}
function words(value:unknown,max:number,name:string){
  if(typeof value!=='string')return fail('Check '+name)
  const text=value.normalize('NFC').trim()
  // [[ro]] style markers choose a translation in the player.
  if(!text||text.length>max||unsafe.test(text)||text.includes('[['))
    return fail(name+' needs 1 to '+max+' plain characters')
  return text
}
function whole(value:unknown,min:number,max:number,name:string){
  if(typeof value!=='number'||!Number.isInteger(value)||value<min||value>max)return fail(name+' must be between '+min+' and '+max)
  return value
}
/** Accepts untrusted JSON. Returns a complete spec, or explains what to change. */
export function cleanSpec(value:unknown):KitSpec{
  if(!value||typeof value!=='object'||Array.isArray(value))return fail('Choose a game format')
  const o=value as Record<string,unknown>
  const id=kitIds.find(k=>k===o.kit)??fail('Choose a game format')
  const kit=kitOf(id)
  const role=(name:Role,label:string)=>{
    const choices=kit.roles[name]?.choices
    if(!choices)return ''
    return choices.find(c=>c===o[name])??fail('Choose a picture for '+label)
  }
  if(typeof o.look!=='string'||!Object.hasOwn(looks,o.look))return fail('Choose a look')
  if(o.accent!==''&&!hexColor(o.accent))return fail('Use a six digit hex colour')
  if(typeof o.same!=='boolean')return fail('Choose how rounds are dealt')
  let questions:Question[]=[]
  if(id==='quiz'){
    const list=o.questions
    if(!Array.isArray(list)||list.length<kitLimits.minQuestions||list.length>kitLimits.maxQuestions)
      return fail('Add '+kitLimits.minQuestions+' to '+kitLimits.maxQuestions+' questions')
    questions=list.map((item:unknown,n)=>{
      const at='Question '+(n+1)
      if(!item||typeof item!=='object')return fail('Check '+at)
      const {q,a,right}=item as Question
      if(!Array.isArray(a)||a.length<2||a.length>4)return fail(at+' needs 2 to 4 answers')
      const answers=a.map((v,k)=>words(v,kitLimits.answer,at+', answer '+(k+1)))
      if(new Set(answers.map(v=>v.toLowerCase())).size!==answers.length)return fail(at+' repeats an answer')
      return {q:words(q,kitLimits.question,at),a:answers,right:whole(right,0,a.length-1,at+', correct answer')}
    })
  }
  return {kit:id,title:words(o.title,kitLimits.title,'Title'),brand:words(o.brand,kitLimits.brand,'Name in the game'),
    look:o.look as LookId,accent:o.accent as string,
    level:levels.find(l=>l===o.level)??fail('Choose a difficulty'),
    seconds:whole(o.seconds,kitLimits.minSeconds,kitLimits.maxSeconds,'Round length'),
    goal:whole(o.goal,0,100000,'Winning score'),same:o.same,
    hero:role('hero','the player'),good:role('good','the good item'),bad:role('bad','the obstacle'),questions}
}

const marker='// @jotcade-kit '
export function buildKit(input:KitSpec):CreativeProject{
  const saved=cleanSpec(input)
  const kit=kitOf(saved.kit)
  // The program always contains a real number. The header keeps "automatic".
  const spec={...saved,goal:saved.goal||suggestedGoal(saved)}
  const {init,update,draw,helpers}=kit.build(spec)
  return {version:1,format:'2d',title:saved.title,objective:kit.objective,
    memory:`Made from the ${kit.name} game kit. ${spec.seconds} second rounds, ${spec.goal} points to win, ${spec.level} difficulty.\n`+
      (spec.same?'Every player gets the same round.':'Each round is dealt from the moment of the first input.'),
    scenes:[],scripts:[
      {id:'init',source:marker+JSON.stringify(saved)+'\n'+init},
      {id:'update',source:update},{id:'draw',source:draw},
      {id:'kit',source:sharedModule(kit)},
      ...(helpers?[{id:'rules',source:helpers}]:[]),
    ]}
}
/** Options of a project that is still exactly what its kit produced. */
export function readKit(project?:CreativeProject):KitSpec|undefined{
  const line=project?.scripts[0]?.source.split('\n',1)[0]
  if(!project||!line?.startsWith(marker)||line.length>12000)return
  try{
    const spec=cleanSpec(JSON.parse(line.slice(marker.length)))
    const same=buildKit(spec).scripts
    if(same.length===project.scripts.length&&same.every((f,k)=>f.id===project.scripts[k].id&&f.source===project.scripts[k].source))return spec
  }catch{/* A hand-edited header simply means the options are unavailable. */}
}
export const levelNames:Record<Level,string>={easy:'Easy',normal:'Normal',hard:'Hard'}
