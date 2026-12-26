import type {Entity, SceneFile} from './types'
import {isFloor,roundTo} from './sceneTools'
export type Tool='translate'|'rotate'|'scale'
export const moveToGrid=(v:number,step:number)=>roundTo(step===1?Math.floor(v)+.5:Math.round(v/step)*step)
const fit=(v:number,low:number,high:number)=>Math.max(low,Math.min(high,roundTo(v)))
export function transformSubject(scene:SceneFile,actor:Entity|undefined,step:number,mode:Tool,
  pos:{x:number;y:number;z:number},scale:{x:number;y:number;z:number},yaw:number):Partial<Entity>{
  if(mode==='translate'){
    const p=actor??scene.spawn
    const offset={x:Math.abs(p.x-pos.x)<1e-5?p.x:moveToGrid(pos.x,step),z:Math.abs(p.z-pos.z)<1e-5?p.z:moveToGrid(pos.z,step)}
    if(!isFloor(scene,offset))throw Error('Move the selection onto a clear floor tile.')
    return actor?{...offset,y:fit(pos.y,0,12)}:offset
  }
  if(mode==='scale')return actor?{width:fit(scale.x,.05,16),height:fit(scale.y,.05,16),depth:fit(scale.z,.05,16)}:{}
  if(!actor||actor.kind==='guard'||actor.kind==='npc')return {yaw:(Math.round(180-yaw*180/Math.PI)+360)%360}
  const swap=Math.abs(Math.round(yaw/(Math.PI/2)))%2
  return swap?{width:actor.depth,depth:actor.width}:{}
}
