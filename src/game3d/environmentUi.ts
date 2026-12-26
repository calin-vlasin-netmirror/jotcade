import {worldName, type StageSpec} from '../game2d/stages'
import type {StageEnvironment} from './environment'
import type {WorldSpec} from '../game2d/rules'
import {spatialFor, type SpatialEnvironment} from './spatialEnvironment'

export const resetEnvironment='Reset environment to default.'
export const environmentPrefix=(scope:string)=>'Environment ['+scope+']: '

export type EnvironmentOption={
  scope:string
  label:string
  stages:{environment?:StageEnvironment|SpatialEnvironment}[]
}

export function spatialScopes(spec?:WorldSpec):EnvironmentOption[] {
  if(spec?.scene3d?.maze) return [{scope:'Maze',label:'Entire maze',stages:[{environment:spec.atmosphere}]}]
  const project=spec?.creative
  if(!project || project.format==='2d')return []
  if(project.format==='3d')return [{scope:'3D world',label:'Entire 3D world',stages:[{environment:spatialFor(project)}]}]
  const stages=project.scenes.map(({id})=>({environment:spatialFor(project,id)}))
  return [
    {scope:'All maps',label:'All maps',stages},
    ...project.scenes.map(({name},i)=>({scope:'Map '+(i+1),label:'Map '+(i+1)+' · '+name,stages:[stages[i]]})),
  ]
}

export function environmentScopes(stages:StageSpec[]) {
  const worlds=[...new Set(stages.map(s=>s.world).filter((w):w is number=>!!w))]
  return [
    {scope:'All stages',label:'All stages',stages},
    ...worlds.map(world=>({scope:'World '+world,label:'World '+world+' · '+worldName(world),
      stages:stages.filter(s=>s.world===world)})),
    ...stages.map((stage,i)=>({scope:'Stage '+(i+1),label:'Stage '+(i+1)+' · '+stage.name,stages:[stage]})),
  ]
}

// Reopen a failed request with its target intact. A message pasted from chat
// should also default to the named stage or world when the scope is unambiguous.
export function environmentIdea(prompt:string,scopes:EnvironmentOption[],stage:number){
  for(const {scope} of scopes) {
    const prefix=environmentPrefix(scope)
    if(prompt.startsWith(prefix)) return {scope,text:prompt.slice(prefix.length)}
  }
  const normalized=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  if(scopes.length===1) return {scope:scopes[0].scope,text:prompt}
  if(scopes[0]?.scope==='All maps'){
    const matches=[...normalized.matchAll(/\b(?:map|scene|harta|scena|nivel(?:ul)?|level)\s*#?(\d+)\b/g)]
    const all=matches.length>1 || /\b(?:all (?:maps|scenes|levels)|toate (?:hartile|scenele|nivelurile))\b/.test(normalized)
    const target=matches.length===1 ? 'Map '+matches[0][1] : 'Map '+(stage+1)
    return {scope:all || !scopes.some(s=>s.scope===target)?'All maps':target,text:prompt}
  }
  const targets=[...normalized.matchAll(/\b(stage|level|world|lumea?|nivel(?:ul)?|stagiu(?:l)?|etapa)\s*#?(\d+)\b/g)]
  const named=targets.length===1 ? (/^(?:world|lume)/.test(targets[0][1])?'World ':'Stage ')+targets[0][2]
    : /\b(all (?:worlds|levels|stages)|toate (?:nivelurile|stagiile|lumile))\b/.test(normalized)?'All stages':''
  return {scope:scopes.some(s=>s.scope===named)?named:'Stage '+(stage+1),text:prompt}
}

export function environmentSummary(e?:StageEnvironment|SpatialEnvironment) {
  if(!e)return 'Game default'
  const density=['no','sparse','scattered','dense'][e.density]
  const weather=e.weather==='clear'?'clear skies':['','light','moderate','heavy'][e.intensity]+' '+e.weather
  const vegetation=e.vegetation==='none' || !e.density ? 'no vegetation' : density+' '+e.vegetation
  const mist=['','light mist','mist','thick mist'][e.mist]
  const theme='theme' in e?e.theme:e.biome
  const surfaces='material' in e ? [e.material] : [e.surface+' platforms',e.landmark!=='none' && e.landmark]
  return [theme[0].toUpperCase()+theme.slice(1),e.lighting,weather,mist,vegetation,
    e.decor.join(', '),...surfaces,e.accent].filter(Boolean).join(' · ')
}

export function spatialChanges(before:WorldSpec,after:WorldSpec){
  if(before.scene3d?.maze && after.scene3d?.maze){
    const from=environmentSummary(before.atmosphere),to=environmentSummary(after.atmosphere)
    return from===to?[]:[{first:0,label:'Maze environment',from,to}]
  }
  const old=before.creative,next=after.creative
  if(!old || !next || old.format!==next.format || next.format==='2d')return []
  const maps=next.format==='3d'?[{id:'world',name:'3D world'}]:next.scenes
  return maps.flatMap(({id,name},first)=>{
    const from=environmentSummary(spatialFor(old,id)),to=environmentSummary(spatialFor(next,id))
    const label=(next.format==='3d'?'3D world':'Map '+(first+1)+' · '+name)+' environment'
    return from===to?[]:[{first,label,from,to}]
  })
}

// This reordered view is only used by the isolated Studio play session.
// Map-specific art and scripts are keyed by stable scene IDs. Never save
// this view or replace the creator's actual starting scene.
export function previewMap(spec:WorldSpec,index:number){
  const project=spec.creative
  if(!project || project.format || index===0 || !project.scenes[index])return spec
  const scenes=[project.scenes[index],...project.scenes.filter((_,i)=>i!==index)]
  return {...spec,creative:{...project,scenes}}
}

export function environmentChanges(before:StageSpec[],after:StageSpec[]) {
  const changes:{first:number;last:number;from:string;to:string}[]=[]
  after.forEach((stage,index)=>{
    const from=environmentSummary(before[index]?.environment),to=environmentSummary(stage.environment)
    if(from===to)return
    const previous=changes.at(-1)
    if(previous && previous.last===index-1 && previous.from===from && previous.to===to) previous.last=index
    else changes.push({first:index,last:index,from,to})
  })
  return changes.map(({first,last,from,to})=>({
    first,last,from,to,label:(first===last?'Stage '+(first+1):'Stages '+(first+1)+'–'+(last+1))+' environment',
  }))
}
