import {even} from './exact'
import type {Value} from './language'

export const dynamics=['rigidBody','stepBodies','suspension','timeline']
type Rigid={x:number;y:number;w:number;h:number;vx:number;vy:number;angle:number;spin:number;mass:number;
  bounce:number;friction:number;wet:number;contacts:number}
type Vec={x:number;y:number}
const dt=1/30
const clamp=(v:number,m:number,M:number)=>Math.max(m,Math.min(v,M))
function num(v:Value,lo=-1e6,hi=1e6){
  if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)throw Error('Out of range dynamics parameter')
  return v
}
function record(v:Value):Rigid{
  if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Use rigidBody to create each body')
  num(v.w,.1,1e5);num(v.h,.1,1e5);num(v.mass,0,10000)
  num(v.bounce,0,1);num(v.friction,0,2)
  num(v.x);num(v.y);num(v.vx);num(v.vy);num(v.angle);num(v.spin)
  return v as Rigid
}
const dot=(a:Vec,b:Vec)=>a.x*b.x+a.y*b.y
const cross=(a:Vec,b:Vec)=>a.x*b.y-a.y*b.x
const add=(a:Vec,b:Vec,k=1)=>({x:a.x+b.x*k,y:a.y+b.y*k})
const perp=(v:Vec)=>({x:-v.y,y:v.x})
const basis=(a:Rigid)=>({x:even(Math.cos(a.angle)),y:even(Math.sin(a.angle))})
function proj(b:Rigid,u:Vec,n:Vec){return (b.w*Math.abs(dot(u,n))+b.h*Math.abs(cross(u,n)))*.5}
function mass(a:Rigid){return a.mass?1/Math.max(.01,a.mass):0}

function contact(a:Rigid,b:Rigid){
  if(!a.mass&&!b.mass)return
  const diff=add(b,a,-1)
  if(Math.max(Math.abs(diff.x),Math.abs(diff.y))*2>a.w+b.w+a.h+b.h)return
  const ua=basis(a),ub=basis(b)
  let depth=Infinity,n=ua
  // The separating axis with least penetration is the contact normal.
  for(const ax of [ua,perp(ua),ub,perp(ub)]){
    const offset=dot(diff,ax),p=proj(a,ua,ax)+proj(b,ub,ax)-Math.abs(offset)
    if(p<=0)return
    if(p<depth){depth=p;n=offset>=0?ax:{x:-ax.x,y:-ax.y}}
  }
  const t=perp(n),at=proj(a,ua,t),bt=proj(b,ub,t),rel=dot(diff,t)
  // Approximate the contact patch by the midpoint of its tangent interval.
  const ra=add(add({x:0,y:0},n,proj(a,ua,n)-depth*.5),t,(Math.max(-at,rel-bt)+Math.min(at,rel+bt))*.5)
  const rb=add(ra,diff,-1),ma=mass(a),mb=mass(b)
  const ia=12*ma/(a.w*a.w+a.h*a.h),ib=12*mb/(b.w*b.w+b.h*b.h)
  const push=Math.max(0,depth-.002)*.8/(ma+mb)
  a.x-=n.x*push*ma;a.y-=n.y*push*ma;b.x+=n.x*push*mb;b.y+=n.y*push*mb
  a.contacts++;b.contacts++
  function impulse(dir:Vec,elasticity:number,limit:number){
    const la=cross(ra,dir),lb=cross(rb,dir)
    const closing=(a.vx-b.vx)*dir.x+(a.vy-b.vy)*dir.y+a.spin*la-b.spin*lb
    const j=clamp(closing*(1+elasticity)/(ma+mb+la*la*ia+lb*lb*ib),limit<0?0:-limit,limit<0?Infinity:limit)
    a.vx-=j*dir.x*ma;a.vy-=j*dir.y*ma;a.spin-=j*la*ia
    b.vx+=j*dir.x*mb;b.vy+=j*dir.y*mb;b.spin+=j*lb*ib
    return j
  }
  const j=impulse(n,Math.min(a.bounce,b.bounce),-1)
  if(j)impulse(t,0,j*Math.sqrt(a.friction*b.friction))
}
function validate(b:Rigid){
  num(b.x);num(b.y);num(b.angle)
  b.vx=clamp(num(b.vx),-12000,12000)
  b.vy=clamp(num(b.vy),-12000,12000)
  b.spin=clamp(num(b.spin),-32,32)
}
export function dynamicCall(op:string,a:Value[],spend:(n:number)=>void):Value{
  if(op==='timeline'){
    const t=num(a[0]),keys=a[1]
    if(a.length!==2||!Array.isArray(keys)||!keys.length||keys.length>64)throw Error('timeline expects 1–64 [time,value] keys')
    spend(6*keys.length)
    let last=-Infinity,val=0,out=0
    for(const pair of keys){
      if(!Array.isArray(pair)||pair.length!==2||num(pair[0])<=last)throw Error('Use increasing timeline times')
      const t1=num(pair[0]),v1=num(pair[1])
      if(last===-Infinity||t>=t1)out=v1
      else if(t>=last){
        const f=(t-last)/(t1-last)
        out=val+(v1-val)*f*f*(3-2*f)
      }
      last=t1;val=v1
    }
    return out
  }
  if(op==='rigidBody'){
    if(a.length!==5)throw Error('Use rigidBody(x,y,w,h,mass)')
    return {x:num(a[0]),y:num(a[1]),w:num(a[2],.1,1e5),h:num(a[3],.1,1e5),mass:num(a[4],0,10000),
      vx:0,vy:0,angle:0,spin:0,bounce:.08,friction:.55,wet:0,contacts:0}
  }
  if(op==='suspension'){
    if(a.length!==5)throw Error('Use suspension(car,leftY,rightY,throttle,travel)')
    const b=record(a[0]),throttle=clamp(num(a[3]),-1,1),travel=num(a[4],.1,1000)
    if(!b.mass)throw Error('Give the vehicle positive mass')
    const axis=basis(b),left=num(a[1]),right=num(a[2])
    const slope=even(Math.atan2(right-left,.76*b.w))
    let touching=0
    for(const side of [-1,1]){
      const arm=side*.38*b.w*axis.x
      const contactY=b.y+side*.38*b.w*axis.y+.5*b.h*axis.x
      const compression=travel+contactY-(side<0?left:right)
      if(compression<=0)continue
      const vertical=b.vy+arm*b.spin
      const lift=clamp(115*compression+12*vertical,0,1e4)
      b.vy-=lift*dt;b.spin-=arm*lift*dt*12/(b.w*b.w+b.h*b.h)
      b.vx+=(throttle*385*even(Math.cos(slope))-b.vx*.61+lift*even(Math.sin(slope)))*dt
      touching++
    }
    validate(b)
    return touching
  }
  const list=a[0]
  if(!Array.isArray(list)||list.length>24||a.length<2||a.length>5)throw Error('Use stepBodies(up to 24 bodies, gravity, waterY?, current?, buoyancy?)')
  spend(64*list.length+37*list.length*list.length)
  if(new Set(list).size!==list.length)throw Error('Pass each body once')
  const group=list.map(record),g=num(a[1],-1e4,1e4),water=a.length>2?num(a[2]):Infinity
  const flow=a.length>3?num(a[3],-1e4,1e4):0,float=a.length>4?num(a[4],0,10):1.65
  for(const b of group){b.contacts=0;b.wet=0}
  const step=dt/2
  for(let j=0;j<2;j++){
    for(const b of group){
      if(!b.mass)continue
      const reach=proj(b,basis(b),{x:0,y:1})
      b.wet=clamp((b.y+reach-water)/(2*reach),0,1)
      b.vy+=g*(1-b.wet*float)*step
      if(b.wet){
        b.vx+=(flow-b.vx)*step*2*b.wet
        b.vy*=1-step*4*b.wet
        b.spin*=1-step*3*b.wet
      }
      validate(b)
      b.x+=b.vx*step;b.y+=b.vy*step;b.angle+=b.spin*step
    }
    for(let k=0;k<group.length;k++)for(let l=k+1;l<group.length;l++)contact(group[k],group[l])
  }
  for(const b of group)validate(b)
  return group.reduce((sum,b)=>sum+b.contacts,0)/2
}
