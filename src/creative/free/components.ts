import {even} from './exact'
import type {Fields,Value} from './language'
import {dynamics,dynamicCall} from './dynamics'
import {native3D,physicsCall,drawBody} from './physics3d'
import {worldReads} from './world'
import {ecsCalls} from './ecs'
import {resourceCalls} from './resources'

// Physics works on the game's own serializable records. Each operation is
// charged to the invoking script, including native loops and grid searches.
export const physical=['body','moveBody','touching','drive','damageBody','nextCell','heightAt','overlap3D',
  'terrainHeight','nearbyChunks','navField','followField',...dynamics,...native3D]
export const mutators=['moveBody','drive','damageBody','stepBodies','suspension','stepBodies3D','impulse3D']
export const readonlyScene=['stage','stageTime','eventValue',...worldReads]
export const drawEffects=['burst','burst3D','meter','tutorial','cinematic','drawBody3D']
export const sceneCalls=[...readonlyScene,'emitEvent','enterScene','chunkState','music']
export const engineCalls=[...physical,...sceneCalls,...drawEffects,...ecsCalls,...resourceCalls]
// Original projects could declare e.g. a music or timeline helper. Let their
// own functions keep precedence, including in replays of earlier releases.
const newerCalls=new Set([...ecsCalls,...resourceCalls,...dynamics,...native3D,...worldReads,'enterScene','chunkState','music','cinematic','drawBody3D'])
export const reservedCalls=engineCalls.filter(name=>!newerCalls.has(name))
type Spend=(n:number)=>void
function fail(message:string):never{throw Error(message)}
function number(v:Value,fallback?:number):number {
  if(v===undefined&&fallback!==undefined)return fallback
  return typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1000000?(v===0?0:v):fail('Expected a finite physics value within ±1000000')
}
const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n))
function argsIn(name:string,len:number,min:number,max=min){
  if(len<min||len>max)fail('Check the arguments to '+name)
}
function rect(v:Value){
  if(!v||typeof v!=='object'||Array.isArray(v))fail('Use a body or a record with x, y, w and h')
  const r={x:number(v.x),y:number(v.y),w:number(v.w),h:number(v.h)}
  if(r.w<=0||r.h<=0)fail('Bodies need positive dimensions')
  return r
}
type Box=ReturnType<typeof rect>
function axis(p:Box,solids:Box[],axis:'x'|'y',delta:number){
  const other=axis==='x'?'y':'x',size=axis==='x'?'w':'h',cross=axis==='x'?'h':'w'
  let stop=delta,contact=false
  for(const b of solids){
    if(p[other]>=b[other]+b[cross]||p[other]+p[cross]<=b[other])continue
    // Sweep the leading edge against the full step, including thin surfaces.
    if(delta>0&&p[axis]+p[size]<=b[axis]+1e-8&&p[axis]+p[size]+stop>=b[axis]){
      stop=b[axis]-p[axis]-p[size];contact=true
    }
    if(delta<0&&p[axis]>=b[axis]+b[size]-1e-8&&p[axis]+stop<=b[axis]+b[size]){
      stop=b[axis]+b[size]-p[axis];contact=true
    }
  }
  p[axis]=number(p[axis]+stop)
  return contact
}
function navField(args:Value[],spend:Spend){
  const grid=args[0]
  if(!Array.isArray(grid)||!grid.length||grid.length>32||typeof grid[0]!=='string'||!grid[0].length||grid[0].length>32)
    fail('Navigation expects up to 32 rows of 32 cells')
  const width=grid[0].length,height=grid.length,n=height*width
  spend(n*4)
  if(grid.some(row=>typeof row!=='string'||row.length!==width))fail('Use a rectangular navigation grid')
  const rows=grid as string[]
  const gx=Math.floor(number(args[1])),gy=Math.floor(number(args[2]))
  const open=(x:number,y:number)=>x>=0&&y>=0&&x<width&&y<height&&rows[y][x]!=='#'
  // One BFS per goal. All actors may share this data until the map changes.
  const steps=new Array<number>(n).fill(-1),queue=new Int16Array(n)
  if(!open(gx,gy))return {width,height,steps}
  const end=gx+gy*width
  steps[end]=0;queue[0]=end
  let head=0,tail=1
  const add=(a:number,b:number,parent:number)=>{
    const k=a+b*width
    if(!open(a,b)||steps[k]!==-1)return
    steps[k]=steps[parent]+1;queue[tail++]=k
  }
  while(head<tail){
    const k=queue[head++],a=k%width,b=Math.floor(k/width)
    add(a+1,b,k);add(a,b+1,k);add(a-1,b,k);add(a,b-1,k)
  }
  return {width,height,steps}
}
function followField(field:Value,px:Value,py:Value){
  if(!field||typeof field!=='object'||Array.isArray(field))fail('Expected a navigation field')
  const width=number(field.width),height=number(field.height),steps=field.steps
  if(!Array.isArray(steps)||width*height!==steps.length||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>32||height>32)
    fail('Invalid navigation field')
  const x=Math.floor(number(px)),y=Math.floor(number(py)),none={x,y,found:false}
  if(x<0||x>=width||y<0||y>=height)return none
  const k=x+y*width,d=number(steps[k])
  if(d<0)return none
  if(!d)return {x,y,found:true}
  for(const [u,v] of [[x+1,y],[x,y+1],[x-1,y],[x,y-1]]){
    if(u>=0&&v>=0&&u<width&&v<height&&steps[v*width+u]===d-1)return {x:u,y:v,found:true}
  }
  return none
}

// Smooth lattice noise is a pure function of world coordinates and seed.
// Neighbouring chunks agree at seams regardless of their rendering order.
function terrain(x:number,z:number,seed:number){
  const ix=Math.floor(x),iz=Math.floor(z)
  const smooth=(a:number)=>a*a*(3-2*a)
  const u=smooth(x-ix),v=smooth(z-iz)
  function sample(i:number,j:number){
    let n=Math.imul(i,0x9e3779b1)^Math.imul(j,0x85ebca6b)^Math.imul(seed,0xc2b2ae35)
    n=Math.imul(n^(n>>>16),0x7feb352d)
    return ((n^(n>>>15))>>>0)/4294967296
  }
  return (sample(ix,iz)*(1-u)+sample(ix+1,iz)*u)*(1-v)+(sample(ix,iz+1)*(1-u)+sample(ix+1,iz+1)*u)*v
}

export function component(name:string,a:Value[],spend:Spend):Value{
  if(native3D.includes(name))return physicsCall(name,a,spend)
  if(dynamics.includes(name))return dynamicCall(name,a,spend)
  spend(16)
  switch(name){
    case 'body':{
      argsIn(name,a.length,4,6)
      const p=rect({x:a[0],y:a[1],w:a[2],h:a[3]})
      return {...p,vx:number(a[4],0),vy:number(a[5],0),solid:true,grounded:false,hitX:false,hitY:false,yaw:0,speed:0,hp:1}
    }
    case 'touching':{
      argsIn(name,a.length,2)
      const p=rect(a[0]),b=rect(a[1])
      return p.x<b.x+b.w&&p.x+p.w>b.x&&p.y<b.y+b.h&&p.y+p.h>b.y
    }
    case 'moveBody':{
      argsIn(name,a.length,2,4)
      const v=a[0] as Fields,p=rect(v),blocks=a[1]
      if(!Array.isArray(blocks)||blocks.length>128)fail('Use an array of at most 128 static bodies')
      spend(blocks.length*8)
      const walls:Box[]=[]
      for(const block of blocks)if(block!==v&&(!block||typeof block!=='object'||Array.isArray(block)||block.solid!==false))walls.push(rect(block))
      const vx=number(v.vx,0),vy=number(number(v.vy,0)+number(a[2],0)/30),bounce=clamp(number(a[3],0),0,1)
      const hitX=axis(p,walls,'x',vx/30),hitY=axis(p,walls,'y',vy/30)
      v.x=p.x;v.y=p.y;v.vx=hitX?number(-vx*bounce):vx;v.vy=hitY?number(-vy*bounce):vy
      v.hitX=hitX;v.hitY=hitY;v.grounded=hitY&&vy>0
      return hitX||hitY
    }
    case 'drive':{
      argsIn(name,a.length,3,6)
      const v=a[0] as Fields
      rect(v)
      const throttle=clamp(number(a[1]),-1,1),steer=clamp(number(a[2]),-1,1)
      const acceleration=Math.abs(number(a[3],260)),limit=Math.abs(number(a[4],370)),drag=clamp(number(a[5],0.9),0,30)
      const speed=clamp((number(v.speed,0)+acceleration*throttle/30)*(1-drag/30),-limit*.6,limit)
      const yaw=(number(v.yaw,0)+steer*Math.sign(speed)*.095*Math.min(1,Math.abs(speed)/Math.max(.01,limit*.2)))%(2*Math.PI)
      v.speed=number(speed);v.yaw=number(yaw);v.vx=number(even(Math.sin(yaw))*speed);v.vy=number(-even(Math.cos(yaw))*speed)
      return v.speed
    }
    case 'damageBody':{
      argsIn(name,a.length,2)
      const v=a[0] as Fields
      if(Array.isArray(v))fail('damageBody requires one object')
      const old=number(v.hp,1)
      v.hp=Math.max(0,old-Math.max(0,number(a[1])))
      if(v.hp===0)v.solid=false
      return old>0&&v.hp===0
    }
    case 'overlap3D':{
      argsIn(name,a.length,12)
      const v=a.map(x=>number(x))
      for(let i=0;i<3;i++)if(v[3+i]<=0||v[9+i]<=0||Math.abs(v[i]-v[i+6])*2>=v[3+i]+v[9+i])return false
      return true
    }
    case 'nextCell':argsIn(name,a.length,5);return followField(navField([a[0],a[3],a[4]],spend),a[1],a[2])
    case 'navField':argsIn(name,a.length,3);return navField(a,spend)
    case 'followField':argsIn(name,a.length,3);return followField(a[0],a[1],a[2])
    case 'terrainHeight':{
      argsIn(name,a.length,3,5)
      const scale=Math.max(.01,number(a[3],16)),x=number(a[0])/scale,z=number(a[1])/scale
      const seed=number(a[2]),amplitude=number(a[4],1)
      spend(24)
      return amplitude*(.75*terrain(x,z,seed)+.25*terrain(x*2,z*2,seed+1))
    }
    case 'nearbyChunks':{
      argsIn(name,a.length,3,4)
      const size=number(a[2]),r=number(a[3],1)
      if(size<1||!Number.isInteger(r)||r<0||r>4)fail('Use chunk size >=1 and radius 0–4')
      const col=Math.floor(number(a[0])/size),row=Math.floor(number(a[1])/size)
      const out:Fields[]=[]
      spend((2*r+1)**2*8)
      for(let j=row-r;j<=row+r;j++)for(let i=col-r;i<=col+r;i++)out.push({col:i,row:j,x:i*size,z:j*size})
      return out
    }
    case 'heightAt':{
      argsIn(name,a.length,3)
      const g=a[0]
      if(!Array.isArray(g)||!g.length||g.length>64||!Array.isArray(g[0])||!g[0].length||g[0].length>64)
        fail('heightAt requires a numeric terrain grid up to 64 by 64')
      const w=g[0].length
      const x=clamp(number(a[1]),0,w-1),y=clamp(number(a[2]),0,g.length-1),l=Math.floor(x),t=Math.floor(y)
      function blend(row:Value){
        if(!Array.isArray(row)||row.length!==w)fail('Use a rectangular terrain grid')
        return number(row[l])*(1-x+l)+number(row[Math.min(w-1,l+1)])*(x-l)
      }
      return blend(g[t])*(1-y+t)+blend(g[Math.min(g.length-1,t+1)])*(y-t)
    }
    default:return fail('Unknown engine component')
  }
}

// Stateless procedural effects are expanded into ordinary validated renderer
// commands. Frames are deterministic across save, replay and repeated drawing.
export function effect(name:string,a:Value[],three:boolean,stageSeconds:number,emit:(op:string,args:Value[])=>void){
  if(name==='drawBody3D')return drawBody(a,three,emit)
  switch(name){
    case 'burst':case 'burst3D':{
      const space=name==='burst3D'
      if(space&&!three)fail('Use burst in 2D')
      const i=space?3:2
      argsIn(name,a.length,i+2,i+4)
      const x=number(a[0]),y=number(a[1]),z=space?number(a[2]):0,age=number(a[i]),color=a[i+1]
      if(age<0||age>=1)return
      const radius=clamp(number(a[i+2],space?2:52),0,space?100:900)
      const count=Math.floor(clamp(number(a[i+3],12),1,24))
      for(let k=0;k<count;k++){
        const theta=k*2.39996323,d=radius*Math.sqrt(age)*(.6+.4*(k%5)/4)
        const px=x+d*Math.cos(theta),py=y+d*Math.sin(theta)+(space?1:-1)*radius*age*(1-age)
        const r=(1-age)*(space?.14:4)
        if(space)emit('sphere',[px,py,z+d*Math.cos(theta*2.1),r,color])
        else emit('circle',[px,py,r,color])
      }
      return
    }
    case 'meter':{
      argsIn(name,a.length,6)
      const x=number(a[0]),y=number(a[1]),w=clamp(number(a[2]),10,960),fraction=clamp(number(a[3])/Math.max(.001,number(a[4])),0,1)
      emit('rect',[x,y,w,14,'#141829',7])
      if(fraction>0)emit('rect',[x+2,y+2,(w-4)*fraction,10,a[5],5])
      return
    }
    case 'cinematic':{
      argsIn(name,a.length,3,4)
      const elapsed=number(a[0]),duration=number(a[1]),message=a[2],fade=clamp(number(a[3],.35),.01,10)
      if(typeof message!=='string')fail('Use cinematic(elapsed, duration, caption, fadeSeconds)')
      if(elapsed<0||elapsed>=duration)return
      const amount=clamp(Math.min(elapsed,duration-elapsed)/fade,0,1)
      emit('rect',[0,0,960,50*amount,'#060917'])
      emit('rect',[0,540-50*amount,960,50*amount,'#060917'])
      if(amount>.9)emit('text',[message,480,515,22,'#fffcf2','center'])
      return
    }
    case 'tutorial':{
      argsIn(name,a.length,1,2)
      if(typeof a[0]!=='string')fail('tutorial expects a text message')
      if(stageSeconds>=clamp(number(a[1],5),0,60))return
      const parts=a[0].split(/(\[\[(?:ro|es|fr|de)\]\])/)
      const label=parts.map(part=>part.slice(0,68)).join('')
      const size=Math.min(23,Math.round(775/Math.max(1,...parts.map(part=>Math.min(68,part.length)))))
      emit('rect',[62,462,836,54,'#12162b',14])
      emit('text',[label,480,490,size,'#f4f5ff','center'])
    }
  }
}
