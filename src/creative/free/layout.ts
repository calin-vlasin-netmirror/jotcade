import {modelKinds,spriteKinds,type Format} from './api'
import {maxModules} from './modules'
import {checkProject} from '../project'
import type {CreativeProject} from '../types'
import {createFree} from './game'
import {checkBinding,controlled,guessBinding,hudPositions,numericFields,propProgram,validateEvents,type Action,type Binding,type Motion} from './propEvents'

export type Placement={kind:string;x:number;y:number;z:number;size:number;angle:number;color:string;action?:Action;motion?:Motion}
type Layer={items:Placement[];binding?:Binding}
export const propLimit=32
export const layoutId='placed_props'
const marker='// Jotcade placement v1 '
const liveMarker='// Jotcade placement v2 '
const hook='\n// Jotcade placement layer\npaintPlacedProps()'
const initHook='\n// Jotcade placement events\ninitPlacedProps()'
const updateStart='// Jotcade placement events\nbeginPlacedProps()\n'
const updateEnd='\n// Jotcade placement events\nstepPlacedProps()'
export const palette=(format:Format)=>format==='3d'?modelKinds:spriteKinds
export const initialProp=(format:Format):Placement=>format==='3d'
  ?{kind:'tree',x:0,y:1,z:0,size:2,angle:0,color:'#5fd9b1'}
  :{kind:'gem',x:480,y:270,z:0,size:52,angle:0,color:'#fbbf57'}
export const constrain=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,Math.round(n*100)/100))
export function coordinates(f:Format,p:Placement){
  return f==='3d'?{x:480+p.x*30,y:270+p.z*30}:{x:p.x,y:p.y}
}
export function position(f:Format,p:Placement,x:number,y:number,snap:boolean):Placement{
  const grid=snap?30:1
  const px=constrain(Math.round(x/grid)*grid,0,960),py=constrain(Math.round(y/grid)*grid,0,540)
  return f==='3d'?{...p,x:constrain((px-480)/30,-16,16),z:constrain((py-270)/30,-9,9)}:{...p,x:px,y:py}
}
function inRange(n:unknown,min:number,max:number){
  return typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max
}
function validate(f:Format,items:Placement[]){
  const flat=f==='2d'
  if(!Array.isArray(items)||!items.length||items.length>propLimit||
    items.some(p=>!p||typeof p!=='object'||Object.keys(p).filter(k=>k!=='motion'&&k!=='action').sort().join(',')!=='angle,color,kind,size,x,y,z'||
      typeof p.color!=='string'||!/^#[a-f\d]{6}$/i.test(p.color)||!palette(f).includes(p.kind)||
      !inRange(p.angle,-180,180)||!inRange(p.size,flat?8:.1,flat?320:12)||
      !inRange(p.x,flat?0:-16,flat?960:16)||!inRange(p.y,flat?0:-10,flat?540:30)||
      !inRange(p.z,flat?0:-9,flat?0:9)))throw Error('Check placement kind, coordinates, color, size and rotation.')
}
function source(f:Format,{items,binding}:Layer){
  validate(f,items)
  validateEvents(f,items,binding)
  if(!!binding!==items.some(p=>p.action))throw Error('Check the interaction settings.')
  const heading=binding||items.some(p=>p.motion)?liveMarker+JSON.stringify({items,binding}):marker+JSON.stringify(items)
  return heading+'\n'+propProgram(f,items,binding)
}

// Only update a machine-owned helper that still matches its exact source.
// Every byte outside the generated hooks survives, including whitespace.
function unpack(p:CreativeProject){
  const f=p.format,file=p.scripts.find(s=>s.id===layoutId)
  if(!f||!p.scripts.some(s=>s.id==='draw'))throw Error('Choose a Creative 2D or 3D program.')
  const changed='The placement helper or its calls have been edited. Keep your code or restore the generated file and calls before placing more props.'
  try{
    let layer:Layer={items:[]}
    if(file){
      const header=file.source.split('\n',1)[0]
      layer=header.startsWith(marker)?{items:JSON.parse(header.slice(marker.length))}:JSON.parse(header.slice(liveMarker.length))
      if(source(f,layer)!==file.source)throw Error(changed)
    }
    const scripts=p.scripts.filter(s=>s.id!==layoutId).map(script=>{
      const prefix=layer.binding&&script.id==='update'?updateStart:''
      const suffix=file&&script.id==='draw'?hook:!layer.binding?'':script.id==='init'?initHook:script.id==='update'?updateEnd:''
      if(!script.source.startsWith(prefix)||!script.source.endsWith(suffix))throw Error(changed)
      const body=script.source.slice(prefix.length,script.source.length-suffix.length)
      if(controlled.test(body))throw Error(changed)
      return {...script,source:body}
    })
    return {layer,scripts}
  }catch{throw Error(changed)}
}
export function readLayer(p:CreativeProject){return unpack(p).layer}
export function readLayout(p:CreativeProject){return readLayer(p).items}

// A handoff contains only visual data. The receiving project chooses its own
// state bindings. Disallow files, executable source and arbitrary metadata.
export const layoutTextLimit=16000
export function layoutText(f:Format,items:Placement[],binding:Binding){
  validate(f,items)
  validateEvents(f,items,binding)
  return JSON.stringify({type:'jotcade-layout',version:1,format:f,items,mode:binding.mode,hud:binding.hud})
}
export function loadLayout(f:Format,raw:string,binding:Binding){
  if(!raw.trim()||raw.length>layoutTextLimit)throw Error('Paste a layout with up to 16,000 characters.')
  let value
  try{value=JSON.parse(raw)}
  catch{throw Error('Paste the entire layout from another Visual layout editor.')}
  if(!value||value.type!=='jotcade-layout'||value.version!==1||
    Object.keys(value).sort().join(',')!=='format,hud,items,mode,type,version'||
    typeof value.hud!=='string'||!Object.hasOwn(hudPositions,value.hud)||!(value.mode==='contact'||(value.mode==='tap'&&f==='2d')))
    throw Error('Use a valid Jotcade layout. Game scripts and extra fields are not accepted.')
  if(value.format!==f)throw Error('Choose a layout from a '+f.toUpperCase()+' project.')
  const items:Placement[]=value.items
  const next:Binding={...binding,mode:value.mode,hud:value.hud}
  validate(f,items)
  validateEvents(f,items,next)
  return {items,binding:next}
}

export function withLayout(p:CreativeProject,items:Placement[],settings?:Binding):CreativeProject{
  const {layer,scripts}=unpack(p)
  if(!items.length&&!layer.items.length)return p
  let binding:Binding|undefined
  if(items.length){
    if(scripts.length>=3+maxModules)throw Error('Free one module slot before adding a placement layer.')
    validate(p.format!,items)
    if(items.some(p=>p.action)){
      const fields=numericFields(createFree({...p,scripts}).snapshot())
      binding=settings??layer.binding??guessBinding(p.format!,fields)
      validateEvents(p.format!,items,binding)
      checkBinding(binding,fields,scripts[1].source)
      scripts[0].source+=initHook
      scripts[1].source=updateStart+scripts[1].source+updateEnd
    }
    scripts[2].source+=hook
    scripts.splice(layer.items.length?p.scripts.findIndex(s=>s.id===layoutId):scripts.length,0,
      {id:layoutId,source:source(p.format!,{items,binding})})
  }
  const next={...p,scripts}
  const [problem]=checkProject(next)
  if(problem)throw Error(problem)
  if(items.length){
    const commands=createFree(next).frame().commands
    if(commands.length<items.length||items.some((p,n)=>{
      const command=commands[commands.length-(binding&&binding.hud!=='off'?2:0)-items.length+n]
      return command?.op!==(next.format==='3d'?'model':'sprite')||command.args[0]!==p.kind||command.args[1]!==p.x
    }))throw Error('The draw script skips this layer at startup. Move its early return before adding props.')
  }
  return next
}
