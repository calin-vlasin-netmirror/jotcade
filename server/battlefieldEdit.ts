import {defaultArena,validArena} from '../src/arena/spec'
import {mapObjects} from '../src/arena/mapEdit'
import type {ArenaSpec} from '../src/arena/types'
import {applyLayout,readMoves,type Layout} from '../src/studio3d/battlefield'
import {structuredBody} from './openai'

export type MapRequest={layout:Layout,selected:string}
export function mapRequest(data:unknown):data is MapRequest{
  const req=data as MapRequest
  return !!req&&typeof req.selected==='string'&&req.selected.length<=100&&Object.keys(req).length===2&&
    !!req.layout&&Array.isArray(req.layout.terrain)&&Object.keys(req.layout).every(k=>['mapEdits','terrain','removed'].includes(k))
}
export function mapContext(base:ArenaSpec,req:MapRequest){
  if(!mapRequest(req))throw Error('Invalid map data.')
  // Routes and towers place the objects. No other match rule is sent.
  const {towersPerLane}=base.rules??{}
  const arena={...defaultArena(),lanes:base.lanes,...(base.art?{art:base.art}:{}),...(base.roads?{roads:base.roads}:{}),
    ...(towersPerLane?{rules:{towersPerLane}}:{}),...req.layout}
  if(!validArena(arena)||req.selected&&!mapObjects(arena).some(n=>n.id===req.selected))throw Error('Invalid map selection.')
  return {arena,selected:req.selected}
}
export function prepareMap(data:unknown,prompt:string){
  const input=data as ReturnType<typeof mapContext>
  if(!validArena(input?.arena)||typeof input.selected!=='string'||prompt.length>1200)throw Error('Invalid map request.')
  const objects=mapObjects(input.arena)
  const body=structuredBody({name:'jotcade_battlefield_v1',maxOutput:650,
    instructions:'Edit a MOBA battlefield. Understand Romanian and English. Output only requested map changes. Copy exact IDs. Pronouns refer to the selected ID. Do not invent edits. Coordinates are integer game units 24 to 976. East/right increases x. South/down increases y. One metre = 20 units. When absolute coordinates are provided use them exactly. For add use id empty. Only add or remove trees, rocks, camps and shops. For move or remove use kind tree as placeholder, and for remove use x=y=500. Keep 65 units between features, keep terrain off lanes by 31 units, 70 away from cores. Towers guard their own lanes. An inner tower stands between the outer tower and its core. Blue stays y>x and red y<x. Never provide scripts or URLs. If the request is unsupported return no changes.',
    input:JSON.stringify({request:prompt,selected:input.selected,objects}),
    schema:{type:'object',additionalProperties:false,required:['changes'],properties:{
      changes:{type:'array',maxItems:6,items:{type:'object',additionalProperties:false,required:['op','id','kind','x','y'],
        properties:{op:{type:'string',enum:['move','add','remove']},id:{type:'string',enum:['',...objects.map(o=>o.id)]},
          kind:{type:'string',enum:['tree','rock','camp','shop']},x:{type:'integer'},y:{type:'integer'}}}}
    }}})
  return {kind:'battlefield' as const,input,body}
}
export function checkMapPatch(arena:ArenaSpec,patch:unknown){
  const changes=readMoves(patch,mapObjects(arena))
  const next=applyLayout(arena,changes)
  if(!validArena(next.arena))throw Error('Invalid map result.')
  return {changes}
}
