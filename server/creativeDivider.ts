import {free,RADIUS} from '../src/creative/collision'
import {createCreative} from '../src/creative/physics'
import {checkProject} from '../src/creative/project'
import type {CreativeProject,SceneFile} from '../src/creative/types'

type Point={x:number;z:number}
type Candidate=Point&{axis:'x'|'z';distance:number}

function cuts(scene:SceneFile){
  const {map,spawn,entities}=scene
  const door=entities.find(e=>e.kind==='door')!,exit=entities.find(e=>e.kind==='exit')!
  const min={x:Infinity,z:Infinity},max={x:0,z:0}
  let area=0
  for(let z=0;z<map.length;z++)for(let x=0;x<map[z].length;x++)if(map[z][x]==='.'){
    min.x=Math.min(min.x,x);min.z=Math.min(min.z,z)
    max.x=Math.max(max.x,x);max.z=Math.max(max.z,z)
    area++
  }
  const result:Candidate[]=[]
  // Only a single empty rectangular floor, possibly padded by multiple wall
  // rows. An irregular layout may already have intentionally designed routes.
  if(!area||area!==(max.x-min.x+1)*(max.z-min.z+1))return result
  for(const axis of ['x','z'] as const){
    const other=axis==='x'?'z':'x'
    for(let cut=min[axis]+1;cut<max[axis];cut++){
      const c=cut+.5,start=spawn[axis]-c
      if(Math.abs(start)<.5+RADIUS||start*(exit[axis]-c)>=0)continue
      // Keep the entire strip clear of existing content, including the gap.
      // All pickups and switches stay on the spawn side of the locked door.
      if(entities.some(e=>e!==door&&(
        Math.abs(e[axis]-c)<.5+(axis==='x'?e.width:e.depth)/2||
        (e.kind!=='light'&&e.kind!=='exit'&&start*(e[axis]-c)<=0)
      )))continue
      for(let gap=min[other]+1;gap<max[other];gap++){
        const x=axis==='x'?c:gap+.5,z=axis==='z'?c:gap+.5
        const distance=Math.hypot(x-door.x,z-door.z)
        if(distance<=4)result.push({axis,x,z,distance})
      }
    }
  }
  return result.sort((a,b)=>a.distance-b.distance)
}

function validRoute(project:CreativeProject){
  const {map,entities,spawn}=project.scenes[0]
  const {state}=createCreative(project)
  const gate=state.entities.find(e=>e.kind==='door')!
  if(gate.open||!gate.visible)return false
  const width=map[0].length
  const cell=(p:Point)=>Math.floor(p.x)+width*Math.floor(p.z)
  // There are no other solids. The door fills a single aligned, wall-bounded
  // square, so a four-neighbour walk between cell centres tests both states.
  function flood(open:boolean){
    const seen=new Set([cell(spawn)])
    for(const k of seen)for(const n of [k-1,k+1,k-width,k+width]){
      if(!seen.has(n)&&free(map,[gate],n%width+.5,0,Math.floor(n/width)+.5,open?gate:undefined))seen.add(n)
    }
    return seen
  }
  const closed=flood(false),exit=entities.find(e=>e.kind==='exit')!
  return !closed.has(cell(exit))&&entities.every(e=>
    e.kind==='exit'||e.kind==='door'||e.kind==='light'||closed.has(cell(e)))&&flood(true).has(cell(exit))
}

// Called for a rejected NEW, single-room proposal only. Never alter the input
// or infer which of several doors, exits, scripts or scenes should be changed.
export function repairDivider(project:CreativeProject):CreativeProject|undefined{
  if(project.format||project.scenes.length!==1)return
  const {entities,map}=project.scenes[0]
  if(map.length*map[0].length>1200||entities.filter(e=>e.kind==='door').length!==1||
    entities.filter(e=>e.kind==='exit').length!==1||
    entities.some(e=>!['door','exit','item','orb','switch','light'].includes(e.kind)))return
  const gate=entities.find(e=>e.kind==='door')!
  const logic=project.scripts.map(file=>file.source.replace(/\/\/[^\n]*/g,'')).join('\n')
  if(/\b(?:goto|move|spawn|teleport)\b/.test(logic)||![...logic.matchAll(/\b(?:open|hide)\s+(\w+)/g)].some(m=>m[1]===gate.id))return
  const candidate=cuts(project.scenes[0])[0]
  if(!candidate)return
  const output=structuredClone(project)
  const scene=output.scenes[0]
  const {axis,x,z}=candidate
  const door=scene.entities.find(e=>e.kind==='door')!
  Object.assign(door,{x,z,y:0,width:axis==='x' ? .18 : 1,depth:axis==='x' ? 1 : .18,height:Math.max(door.height,2.6)})
  scene.map=map.map((row,j)=>[...row].map((tile,i)=>{
    if(tile!=='#'&&(axis==='x'?i===x-.5:j===z-.5)&&(i!==x-.5||j!==z-.5))return '#'
    return tile
  }).join(''))
  if(checkProject(output).length||!validRoute(output))return
  return output
}
