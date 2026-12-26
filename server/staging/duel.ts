import {EYE,intersection,solid,unobstructed,wallHit,type Body} from '../../src/creative/collision'
import {duelLayout,rival} from '../../src/creative/duo/duel'
import {DUEL_SECONDS,type DuoFrame,type DuoResult} from '../../src/creative/duo/protocol'
import {createCreative,degree,type CreativeSnapshot,type CreativeState} from '../../src/creative/physics'
import {HZ,type CreativeInput} from '../../src/creative/tape'
import type {CreativeProject} from '../../src/creative/types'
import type {DuoSnapshot} from './duoPlay'

const eye=(s:CreativeState)=>({x:s.x,y:s.y+EYE,z:s.z})
function target(s:CreativeState):Body{
  return {...rival,x:s.x,y:s.y,z:s.z,yaw:s.yaw/degree,visible:true,alert:true,seen:true,alertUntil:0,
    patrol:1,hitAt:s.hurtAt,shotAt:s.shotAt,hp:s.hp,open:false}
}
function hit(s:CreativeState,t:CreativeState,map:string[]){
  if(s.shotAt!==s.tick)return false
  const p=eye(s),dir={x:Math.sin(s.yaw)*Math.cos(s.pitch),y:Math.sin(s.pitch),z:-Math.cos(s.yaw)*Math.cos(s.pitch)}
  const distance=intersection(p,dir,target(t))
  return distance<96&&distance<wallHit(map,p,dir,96)&&!s.entities.some(e=>solid(e)&&intersection(p,dir,e)<=distance)
}

export function duelPlay(project:CreativeProject,unpack:(bits:number)=>CreativeInput,saved?:DuoSnapshot){
  if(project.format)throw Error('Select an FPS game for duels.')
  const {points,simulation}=duelLayout(project)
  const scene=simulation.scenes[0]
  const runs=points.map((spawn,i)=>createCreative({...simulation,scenes:[{...scene,spawn}]},'',saved?.rounds[i] as CreativeSnapshot|undefined))
  const states=runs.map(r=>r.state)
  const [p,q]=states
  let result:DuoResult|undefined=saved?.result
  function step(a:number,b:number){
    if(result!==undefined)return
    const previous=states.map(({x,z})=>({x,z}))
    runs[0].step(unpack(a));runs[1].step(unpack(b))
    if(Math.hypot(p.x-q.x,p.z-q.z)<.42&&Math.abs(p.y-q.y)<.82){
      states.forEach((s,i)=>Object.assign(s,previous[i]))
    }
    // Resolve shots after both players move, allowing simultaneous knockouts.
    const shots=[hit(p,q,scene.map),hit(q,p,scene.map)]
    shots.forEach((landed,i)=>{
      if(!landed)return
      states[i].score+=25
      states[1-i].hp-=25
      states[1-i].hurtAt=p.tick
    })
    if(!p.hp||!q.hp||p.tick>=DUEL_SECONDS*HZ)result=p.hp===q.hp?'draw':p.hp>q.hp?0:1
  }
  function render(seat:number):DuoFrame{
    const s=states[seat],t=target(states[1-seat]),entities=s.entities
    // Do not broadcast hidden rival coordinates behind solid cover.
    const visible=unobstructed(scene,entities,eye(s),t)||unobstructed(scene,entities,eye(s),{...t,height:t.height*1.6})
    return {type:'frame',frame:{...s,entities:[...entities,visible?t:{...t,x:0,y:0,z:0,yaw:0,visible:false}]},scores:states.map(x=>x.score),cue:'',result}
  }
  return {idle:0,paired:true,step,render,get tick(){return p.tick},get result(){return result},
    snapshot:():DuoSnapshot=>({rounds:runs.map(r=>r.snapshot()),result})}
}
