import {free,solid} from '../src/creative/collision'
import {createCreative} from '../src/creative/physics'
import type {CreativeProject} from '../src/creative/types'

// Optional floor geometry for new two-room projects. All art, props, rules,
// interactions and goals still come from the build. A full map replaces it.
export const roomPlan={
  map:Array.from({length:11},(_,z)=>z===0||z===10?'###########':z===5?'#####.#####':'#.........#'),
  spawn:'5.5 9.5 0',
  door:'gate door 5.5 5.5 #5588CC width=1 depth=0.18 | Security door',
}
export function withRoomPlan(raw:Record<string,unknown>){
  if(raw.result!=='project'||!Array.isArray(raw.scenes)||raw.scenes.length!==1)return raw
  const s=raw.scenes[0]
  if(!s||!Array.isArray(s.map)||s.map.length||!Array.isArray(s.entities)||typeof s.spawn!=='string')return raw
  const hasDoor=s.entities.some((line:unknown)=>typeof line==='string'&&/^\S+\s+door\s+/.test(line.trim()))
  return {...raw,scenes:[{...s,map:roomPlan.map,spawn:s.spawn.trim()||roomPlan.spawn,
    entities:hasDoor?s.entities:[...s.entities,roomPlan.door]}]}
}

// Require an explicit spatial relationship in a single clause. An instruction
// to change a key, light or door color is not a request to rebuild the map.
export function needsPartition(intent:string){
  const text=intent.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[-–—]/g,' ')
  if(/\b(?:bypass|detour|shortcut|alternate|alternative|ocolire|ocolesti|scurtatura|optional|optionala)\b/.test(text))return false
  return text.split(/[.!?;\n]/).some(part=>{
    const s=part.replace(/[^\p{L}\d]+/gu,' ').trim()
    if(/\b(?:not|never|without|remove|avoid|nu|fara|elimina|sterge)\b/.test(s)||/\bno (?:door|gate|divider)\b/.test(s))return false
    if(!/\b(?:two|2|doua) (?:\w+ ){0,3}(?:rooms?|chambers?|camere|incaperi)\b/.test(s))return false
    if(!/\b(?:door|gate|usa|poarta)\b/.test(s))return false
    return /\b(?:separat(?:e|es|ed|ing|a|i)|divid(?:e|es|ed|ing)|despart\w*|between|intre|impartit\w*)\b/.test(s)
  })
}

export function layoutFailure(project:CreativeProject,intent:string,evidence?:string[]):string|undefined{
  if(project.format||project.scenes.length!==1||!needsPartition(intent))return
  const {map,spawn,entities}=project.scenes[0]
  const doors=entities.filter(e=>e.kind==='door')
  if(doors.length>1||entities.filter(e=>e.kind==='exit').length>1)return
  const fix='Build a continuous # divider between the two rooms. Leave one floor opening, span it with a door, and put the exit on the far side.'
  if(!doors.length)return 'The requested room divider has no door. '+fix
  // Use the runtime colliders (including crates/glass and their height). A
  // quarter-metre step cannot hop over even the thinnest expanded collider.
  const bodies=createCreative(project).state.entities.filter(solid)
  const door=bodies.find(e=>e.kind==='door')
  if(!door||bodies.length>12||map.length*map[0].length>1200)return
  const width=map[0].length*4,count=width*map.length*4
  const origin=Math.round(spawn.z*4)*width+Math.round(spawn.x*4)
  const cells=new Uint8Array(count)
  // 0 is solid, 1 is walkable, 2 is walkable only with the door removed.
  for(let z=4;z<map.length*4-3;z++)for(let x=4;x<width-3;x++){
    if(!free(map,bodies,x/4,0,z/4,door))continue
    cells[z*width+x]=free(map,bodies,x/4,0,z/4)?1:2
  }
  if(cells[origin]!==1)return
  const queue=new Int32Array(count)
  function reachable(open:boolean){
    const seen=new Uint8Array(count)
    seen[origin]=1
    queue[0]=origin
    let tail=1
    for(let i=0;i<tail;i++){
      const k=queue[i]
      for(const n of [k+1,k-1,k+width,k-width]){
        if(seen[n]||!cells[n]||(!open&&cells[n]===2))continue
        seen[n]=1
        queue[tail++]=n
      }
    }
    return seen
  }
  const closed=reachable(false),opened=reachable(true)
  let touchesDoor=false
  for(let i=0;i<count;i++){
    if(!opened[i]||closed[i])continue
    if(cells[i]===1){
      if(evidence){
        evidence.push('Opening '+door.id+' gives access to additional floor. The closed door separates walking regions.')
        for(const e of entities.filter(e=>['exit','item','switch'].includes(e.kind)).slice(0,8)){
          const n=Math.round(e.z*4)*width+Math.round(e.x*4)
          if(opened[n])evidence.push(e.id+' ('+e.kind+') reachable on foot '+(closed[n]?'with gate closed':'only after gate opens'))
        }
      }
      return
    }
    touchesDoor=true
  }
  if(touchesDoor)return 'The closed door separates no rooms. All walkable floor beyond the door footprint is already reachable while it is closed. '+fix
}
