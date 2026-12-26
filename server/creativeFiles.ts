import {mergeDesign} from '../src/creative/brief'
import type { CreativeProject, Entity, EntityKind, SceneFile } from '../src/creative/types'
import { checkProject } from '../src/creative/project'
import { modelRecipes } from '../src/creative/recipes'
import { identifier } from '../src/creative/vm'
import { PreviewError } from './openai'

const text={type:'string'}
const choice=(...values:string[])=>({type:'string',enum:values})
const list=(items:object,maxItems:number)=>({type:'array',items,maxItems})
const shape=(properties:Record<string,unknown>)=>({
  type:'object',properties,required:Object.keys(properties),additionalProperties:false,
})

// Constrain the wire format before spending a repair on a malformed property,
// invented entity kind or a coordinate with units. Keep runtime validation too.
const decimal='-?([0-9]+(\\.[0-9]+)?|\\.[0-9]+)'
const prop='(width|depth|height|y|hp|speed|radius|yaw)'
const kind='(crate|door|guard|item|switch|light|exit|npc|orb|pillar|platform|glass|hazard)'
const entityLine={type:'string',pattern:'^[A-Za-z][A-Za-z0-9_]* '+kind+' '+decimal+' '+decimal+
  ' #[0-9A-Fa-f]{6}( '+prop+'='+decimal+')*( \\| [^<>\\r\\n]+)?$'}
const spawnLine={type:'string',pattern:'^('+decimal+' '+decimal+' '+decimal+')?$'}

export const creativeSchema=shape({
  result:choice('project','rights','unsafe','unsupported'),title:text,objective:text,memory:text,
  removeScenes:list(text,8),removeScripts:list(text,16),
  scenes:list(shape({
    id:text,name:text,map:list(text,64),spawn:spawnLine,wall:text,floor:text,sky:text,
    texture:choice('metal','stone','grid','wood','brick','ice','keep'),
    entities:list(entityLine,100),removeEntities:list(text,100),
  }),8),
  scripts:list(shape({id:text,source:list(text,192)}),16),
})

type WireScene = Omit<SceneFile,'spawn'|'entities'|'texture'> & {
  spawn:string; texture:SceneFile['texture']|'keep'; entities:string[]; removeEntities:string[]
}
type WireProject = Omit<CreativeProject,'version'|'scenes'> & {
  scenes:WireScene[];removeScenes:string[];removeScripts:string[]
}

// The model spends tokens on authored objects and behavior rather than
// duplicating defaults. Edits address stable file and entity IDs.
const dimensions:Record<EntityKind,[number,number,number]>={
  crate:[.8,.8,.8],door:[1,.18,2.6],guard:[.5,.5,1.3],item:[.34,.26,.4],
  switch:[.4,.36,.76],light:[.28,.28,.28],exit:[.8,.5,1.5],npc:[.5,.5,1.3],orb:[.45,.45,.45],
  pillar:[.7,.7,3.2],platform:[1,1,.45],glass:[1,.08,2.5],hazard:[.9,.9,.08],
}
function defaults(kind:EntityKind){
  const [width,depth,height]=dimensions[kind]
  return {width,depth,height,y:kind==='light'?1.9:0,yaw:0,speed:kind==='guard'?1.35:0,hp:kind==='guard'?3:1,radius:.8}
}
type Option=keyof ReturnType<typeof defaults>

function pack(e:Entity){
  const common=defaults(e.kind)
  const args=(Object.keys(common) as Option[]).filter(k=>e[k]!==common[k]).map(k=>k+'='+e[k])
  return [e.id,e.kind,e.x,e.z,e.color,...args].join(' ')+(e.label?' | '+e.label:'')
}

// A numeric list helps the model place new props in a dense, pre-existing
// maze without guessing a coordinate from a long string of wall characters.
function floorHints(s:SceneFile){
  const width=s.map[0].length
  const cell=(x:number,z:number)=>Math.floor(z)*width+Math.floor(x)
  const taken=new Set(s.entities.map(e=>cell(e.x,e.z)))
  const visited=new Set([cell(s.spawn.x,s.spawn.z)])
  const available:string[]=[]
  for(const index of visited){
    const x=index%width+.5,z=Math.floor(index/width)+.5
    if(!taken.has(index)&&Math.hypot(x-s.spawn.x,z-s.spawn.z)>1.6)
      available.push(x+' '+z)
    if(available.length>=12)break
    for(const i of [index-1,index+1,index+width,index-width])
      if(s.map[Math.floor(i/width)]?.[i%width]==='.')visited.add(i)
  }
  return available
}

export function compactProject(current:CreativeProject){
  const {title,objective,memory,scripts}=current
  return {title,objective,memory,scripts,scenes:current.scenes.map(s=>({
    ...s,spawn:[s.spawn.x,s.spawn.z,s.spawn.yaw].join(' '),entities:s.entities.map(pack),
    emptyCellsFromSpawn:floorHints(s),
  }))}
}

function bad(reason:string):never {throw new PreviewError(422,reason,'rules')}

// Only generated decorations are optional. Never strip an existing asset,
// gameplay line, or a custom model requested by the creator. The candidate
// must still pass full validation, simulation and an independent review.
export function defaultProps(raw:Record<string,unknown>,intent:string,error:string){
  if(!/^\w+\.jot line \d+: (?:Unknown model entity|Use a box, ball|Model bounds|Use lower xyz|Use tint or )/.test(error))return
  if(/\b(?:model\w*|mesh\w*|sculpt\w*|custom|geometr\w*|shape\w*|prop\w*|form[ae]|obiect\w*|personaliz\w*)\b/i.test(intent))return
  if(!Array.isArray(raw.scripts))return
  const scripts=[]
  let changed=false
  for(const file of raw.scripts){
    if(!Array.isArray(file?.source)||!file.source.every((line:unknown)=>typeof line==='string'))return
    const source=file.source.join('\n').split('\n').filter((line:string)=>!/^\s*\/\/\s*@model\b/.test(line))
    if(source.join('\n')!==file.source.join('\n'))changed=true
    if(source.join('').trim())scripts.push({...file,source})
  }
  if(changed&&scripts.length)return {...raw,scripts}
}
// Models often use ASCII arrows when summarizing a quest. The display format
// reserves angle brackets. Normalize arrows in plain metadata only.
export function noteText(text:string){
  return text.trim().replace(/(?:-|=)>/g,'→').replace(/<(-|=)/g,'←')
}
function number(raw:string){
  if(!/^-?(?:\d{1,4}(?:\.\d+)?|\.\d+)$/.test(raw))bad('Invalid decimal '+raw+'. Use plain metres and degrees.')
  return Number(raw)
}
function parseEntity(line:string,existing:Map<string,Entity>):Entity {
  const split=line.indexOf('|')
  const [id,kind,x,z,color,...args]=(split<0?line:line.slice(0,split)).trim().split(/\s+/)
  if(!identifier(id)||!Object.hasOwn(dimensions,kind)||!color)
    bad('Invalid object "'+line.slice(0,120)+'". Expected id kind x z #RRGGBB | Label')
  const type=kind as EntityKind
  const old=existing.get(id)
  const options=defaults(type)
  // An edit to a guard's colour must not reset custom health or dimensions.
  if(old?.kind===type)for(const key of Object.keys(options) as Option[])options[key]=old[key]
  for(const arg of args){
    const [key,v,extra]=arg.split('=')
    if(extra!==undefined || !Object.hasOwn(options,key))bad('Unknown property '+arg+' on '+id+'. Put the label after |')
    options[key as Option]=number(v)
  }
  const label=split<0?old?.label??'':noteText(line.slice(split+1))
  if(!/^#[0-9a-fA-F]{6}$/.test(color))bad('Invalid object color on '+id+'. Use #RRGGBB.')
  if(label.length>60||/[<>\r\n]/.test(label))bad('Check label on '+id+'. Use up to 60 plain characters, no angle brackets.')
  return {id,kind:type,x:number(x),z:number(z),color,...options,label}
}

function checkArray(value:unknown,max:number):asserts value is string[]{
  if(!Array.isArray(value)||value.length>max||!value.every(x=>typeof x==='string'))bad('Invalid text list')
}
function patch<T extends {id:string}>(old:T[],updates:T[],removals:string[],max:number){
  checkArray(removals,max)
  const map=new Map(old.map(o=>[o.id,o]))
  const unique=new Set<string>()
  for(const id of removals)if(!map.delete(id))bad('Unknown removal '+id)
  for(const value of updates){
    if(!identifier(value?.id)||unique.has(value.id)||removals.includes(value.id))
      bad('Invalid, removed or duplicated id '+value?.id)
    unique.add(value.id)
    map.set(value.id,value)
  }
  return Array.from(map.values())
}

function mergeScene(s:WireScene,current?:SceneFile):SceneFile{
  if(!s||typeof s!=='object'||typeof s.spawn!=='string'||!identifier(s.id))bad('Invalid scene')
  checkArray(s.map,64)
  checkArray(s.entities,100)
  const previous=new Map(current?.entities.map(e=>[e.id,e]))
  const entities=patch(current?.entities??[],s.entities.map(e=>parseEntity(e,previous)),s.removeEntities,100)
  let spawn=current?.spawn
  if(s.spawn.trim()){
    const [x,z,yaw,extra]=s.spawn.trim().split(/\s+/)
    if(!yaw||extra)bad('Use spawn "x z yaw"')
    spawn={x:number(x),z:number(z),yaw:number(yaw)}
  }
  if(!spawn)bad('Missing spawn for '+s.id)
  const map=s.map.length?s.map.map(row=>row.trim()):current?.map??[]
  if(!current&&map.length){
    // A short border or a one-column error in a long sequence of dots can
    // safely be closed with solid tiles. Never retile a saved floor plan.
    const width=Math.max(...map.map(r=>r.length))
    if(width<=64 && map.every(row=>/^#[.#]+#$/.test(row)&&width-row.length<=2)){
      for(let i=0;i<map.length;i++)map[i]=map[i].padEnd(width,'#')
      const interior=(x:number,z:number)=>x>0&&z>0&&x<width-1&&z<map.length-1
      for(const e of entities){
        const x=Math.floor(e.x),z=Math.floor(e.z)
        if(!interior(x,z)||map[z][x]!== '#')continue
        // Doors/glass in a single-tile partition replace the wall. Only
        // carve between two existing floors, never through the outer hull.
        const north=map[z-1][x]==='.'&&map[z+1][x]==='.'
        const east=map[z][x-1]==='.'&&map[z][x+1]==='.'
        if((e.kind==='door'||e.kind==='glass') && (north||east)){
          map[z]=map[z].slice(0,x)+'.'+map[z].slice(x+1)
          if(east&&!north&&e.width>e.depth)[e.width,e.depth]=[e.depth,e.width]
        }else if(!['door','glass','crate','pillar','platform'].includes(e.kind)){
          const near=[[0,-1],[0,1],[1,0],[-1,0]].find(([a,b])=>map[z+b][x+a]==='.'&&
            !entities.some(o=>Math.floor(o.x)===x+a&&Math.floor(o.z)===z+b))
          if(near){e.x=x+near[0]+.5;e.z=z+near[1]+.5}
        }
      }
    }
  }
  return {
    id:s.id,name:s.name||current?.name||s.id,
    map,
    spawn,wall:s.wall||current?.wall||'#384D63',floor:s.floor||current?.floor||'#19253A',
    sky:s.sky||current?.sky||'#0A182D',texture:s.texture==='keep'?current?.texture??'metal':s.texture,entities,
  }
}

function gameplay(project:CreativeProject) {
  // File order matters to the VM. Titles, labels, comments and physical
  // reordering of JSON keys cannot implement a requested mechanic.
  return JSON.stringify({
    models:Array.from(modelRecipes(project)).sort(([a],[b])=>a.localeCompare(b)),
    scenes:project.scenes.map(({name:_,entities,...s})=>({...s,
      entities:entities.map(e=>pack({...e,label:''}))})),
    rules:project.scripts.flatMap(s=>s.source.split('\n')
      .map(l=>l.trim().replace(/;$/,'').replace(/\s+/g,' ').replace(/\s*;\s*/g,';'))
      .filter(l=>l&&!l.startsWith('//'))),
  },(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)?
    Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value)
}

export function applyCreative(raw:Record<string,unknown>,current?:CreativeProject,converting=false,request=''):CreativeProject {
  const result=raw.result
  if(result==='unsupported'||result==='rights'||result==='unsafe')
    throw new PreviewError(422,'Try an original first-person game idea.',result)
  if(result!=='project'||!Array.isArray(raw.scenes)||!Array.isArray(raw.scripts)||
    raw.scenes.length>8||raw.scripts.length>16||typeof raw.title!=='string'||
    typeof raw.objective!=='string'||typeof raw.memory!=='string')bad('Invalid project files')
  const wire=raw as unknown as WireProject
  const changes=wire.scenes.map(s=>mergeScene(s,current?.scenes.find(old=>old.id===s?.id)))
  // Structured output emits an array of lines. Existing stored source and
  // legacy repair responses are strings. Always compile the normalized text.
  const scripts=wire.scripts.map(f=>{
    if(typeof f?.id!=='string')bad('Invalid script id')
    const lines:unknown=f.source
    if(typeof lines!=='string')checkArray(lines,192)
    const source=(typeof lines==='string'?lines:lines.join('\n')).replace(/\\n/g,'\n')
      .replace(/(?:=>|→)/g,'->').replace(/\b(ammo|heal)\s+\+(\d+)/g,'$1 $2')
      .replace(/\bif +(\w+) *= *(?!=)(-?\w+)/g,'if $1 == $2')
      .replace(/\s*;\s*(?=on (?:start|jump|use|touch|enter|shoot|hurt|second|reload|kill|see)\b)/g,'\n')
    return {id:f.id.replace(/\.jot$/i,''),source}
  })
  const project:CreativeProject={
    version:1,title:wire.title.trim()||current?.title||'',objective:noteText(wire.objective)||current?.objective||'',
    memory:mergeDesign(current?.memory,noteText(wire.memory)),
    scenes:patch(current?.scenes??[],changes,wire.removeScenes,8),
    scripts:patch(current?.scripts??[],scripts,wire.removeScripts,16),
  }
  const environments=current?.environments?.filter(e=>project.scenes.some(s=>s.id===e.id))
  if(environments?.length)project.environments=environments
  const errors=checkProject(project)
  if(errors.length)bad(errors.slice(0,5).join('\n'))
  const words=request.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  if(current&&/\b(?:keep|preserve|maintain|pastreaza|nu (?:schimba|modifica)) (?:the |existing |current |exact |original |my |same |old )*(?:map|layout|harta|geometria|labirintul)\b/.test(words)){
    for(const s of current.scenes){
      const updated=project.scenes.find(f=>f.id===s.id)
      if(!updated||s.map.join('\n')!==updated.map.join('\n'))
        bad('The creator requested the same map. Keep scene '+s.id+' and supply [] for map.')
    }
  }
  if(current&&gameplay(current)===gameplay(project)){
    const textEdit=/\b(?:rename|name|label|title|objective|description|wording|copy|text|call|redenume\w*|nume\w*|etiche\w*|titlu\w*|obiectiv\w*|descrier\w*|text\w*)\b/.test(words)
    const labels=(p:CreativeProject)=>JSON.stringify([p.title,p.objective,
      p.scenes.map(s=>[s.name,...s.entities.map(e=>e.label)])])
    const importOnly=converting&&/\b(?:convert\w*|import\w*|migr\w*|trec\w*|switch)\b/.test(words)
    if(!importOnly&&!(textEdit&&labels(current)!==labels(project)))
      throw new PreviewError(422,'The patch left gameplay unchanged. Implement the request in scene data or Jot scripts.','no_change')
  }
  return project
}
