import type { Project } from './projects'
import {isFigureSlot, isModelSlot, isPortraitSlot, type ArtSlot, type Artwork} from './artwork'
import {motionStates,type MotionState} from './modelSpec'

// A private, reusable recipe. The immutable artwork IDs in a revision remain
// the only source of truth for previews, releases and rollbacks.
export type ArtPack={project:string;name:string;direction:string;artwork:Artwork;revision:number}
export const singleImages=['background','texture','enemy','pickup','platform','decoration','portrait'] as const
export type SingleImage=typeof singleImages[number]
export const isSingleImage=(slot:unknown):slot is SingleImage=>typeof slot==='string'&&singleImages.some(s=>s===slot)
export const lookExamples=[
  {name:'Lagoon',colors:['#113248','#21c5b6','#ffbb54'],light:'soft morning sun, rounded silhouettes'},
  {name:'Twilight',colors:['#29225d','#9f70ff','#ff957d'],light:'violet shadows, peach rim light, angular edges'},
  {name:'Foundry',colors:['#273348','#ca7551','#b8e9ef'],light:'oxidized copper, cool highlights, bold bevels'},
]
export const lookBrief=(look:typeof lookExamples[number])=>'Palette '+look.colors.join(', ')+'. '+look.light+'.'

const clean=(text:unknown,max:number)=>typeof text==='string'&&text.length<=max&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text)
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
export function validPack(value:unknown):value is ArtPack{
  if(!value||typeof value!=='object'||Object.keys(value).length!==5)return false
  const p=value as ArtPack
  return typeof p.project==='string'&&uuid.test(p.project)&&
    Number.isSafeInteger(p.revision)&&p.revision>=0&&clean(p.name,60)&&!!p.name.trim()&&clean(p.direction,240)&&
    !!p.artwork&&typeof p.artwork==='object'&&!Array.isArray(p.artwork)&&
    Object.entries(p.artwork).every(([key,id])=>(isModelSlot(key)||isFigureSlot(key)||key==='hero'||isPortraitSlot(key)||key!=='portrait'&&isSingleImage(key))&&
      typeof id==='string'&&uuid.test(id))
}

export function copyPack(chosen:Artwork,source:Artwork,options:ArtSlot[]):Artwork{
  const next={...chosen}
  for(const slot of options)if(source[slot])next[slot]=source[slot]
  return next
}

const separator='\nShared art direction: '
export function conceptOnly(prompt:string){
  return prompt.split(separator)[0]
}
export function directedPrompt(prompt:string,direction:string){
  return prompt.trim()+(direction.trim()?separator+direction.trim():'')
}

export function supportedActions(config:Project['config'],slot:ArtSlot):readonly MotionState[]{
  if(!('kind'in config)||config.kind!=='world'||config.creative?.format||slot==='modelProp')return []
  if(slot==='modelHero')return config.creative?['idle','run','interact']:motionStates
  if(slot==='modelEnemy')return config.creative||config.scene3d?.maze?['idle','run','attack']:['idle','run']
  return []
}
