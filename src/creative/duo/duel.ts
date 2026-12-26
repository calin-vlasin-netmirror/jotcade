import type {CreativeProject,Entity,SceneFile} from '../types'
import {free,type Body} from '../collision'

export const rival:Entity={id:'duel_rival',kind:'guard',x:0,z:0,y:0,width:.48,depth:.48,height:.86,
  color:'#ff525d',label:'Rival',yaw:0,speed:0,hp:100,radius:0}

// A duel is played in a fixed projection of the opening room. Scripted
// objectives, AI, hazards and gates never grant one player an advantage.
function spawns(scene:SceneFile){
  const map=scene.map,w=map[0].length
  const bodies=scene.entities.map(e=>({...e,open:false,visible:true} as Body))
  const clear=(x:number,z:number)=>free(map,bodies,x,0,z)
  const start=scene.spawn
  if(!clear(start.x,start.z))return
  const first=Math.floor(start.x)+w*Math.floor(start.z)
  const queue=[first],visited=new Set(queue)
  let second={x:start.x,z:start.z}
  for(let i=0;i<queue.length;i++){
    const k=queue[i],x=k%w+.5,z=Math.floor(k/w)+.5
    if(!clear(x,z))continue
    second={x,z}
    for(const next of [k+1,k-1,k+w,k-w]){
      if(visited.has(next))continue
      visited.add(next)
      const nx=next%w+.5,nz=Math.floor(next/w)+.5
      if(Math.abs(nx-x)>1||!clear(nx,nz)||!clear((nx+x)/2,(nz+z)/2))continue
      queue.push(next)
    }
  }
  if(Math.hypot(second.x-start.x,second.z-start.z)<3)return
  const yaw=Math.atan2(second.x-start.x,start.z-second.z)*180/Math.PI
  return [{...start,yaw},{...second,yaw:yaw+180}]
}

export function duelLayout(project:CreativeProject){
  const src=project.scenes[0]
  const scene={...src,entities:src.entities.filter(e=>['pillar','crate','platform','light'].includes(e.kind))}
  let points=spawns(scene)
  if(!points){
    scene.entities=[]
    scene.spawn={x:1.5,z:3.5,yaw:90}
    scene.map=['###########','#.........#','#..#...#..#','#.........#','#..#...#..#','#.........#','###########']
    points=[scene.spawn,{x:9.5,z:3.5,yaw:-90}]
  }
  // Creative's compiler requires a terminal rule. Only the authoritative
  // duel can decide an outcome before this unreachable solo safety stop.
  const simulation={...project,scenes:[{...scene,spawn:points[0]}],scripts:[{id:'duel',source:'on second if seconds >= 600 -> win'}]}
  const visual={...simulation,scenes:[{...scene,entities:[...scene.entities,rival]}]}
  return {simulation,visual,points}
}
