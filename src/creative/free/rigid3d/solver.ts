import {cap,clamp,cross,dot,dt,inertia,limit,mul,number,plus,rotate,save,sq,sub,unit,vec,wake,type Body,type V} from './body'
import {intersect,near,sweep,type Patch} from './geometry'

type Spend=(n:number)=>void
type Row={n:V;la:V;lb:V;ia:V;ib:V;mass:number;j:number}
type Contact={a:Body;b:Body;normal:Row;side:Row;across:Row;friction:number;target:number}
type Pair={a:Body;b:Body;c:Patch}
export type Link={a:Body;b:Body;length:number;stiffness:number}

// Prepare each Jacobian once per substep. A velocity impulse acts along the
// contact normal and both tangent directions, including world-space inertia.
function row(a:Body,b:Body,ra:V,rb:V,n:V):Row{
  const la=cross(ra,n),lb=cross(rb,n),ia=inertia(a,la),ib=inertia(b,lb)
  return {n,la,lb,ia,ib,mass:1/(a.inv+b.inv+dot(la,ia)+dot(lb,ib)),j:0}
}
function speed(a:Body,b:Body,r:Row){
  return dot(b.v,r.n)-dot(a.v,r.n)+dot(b.spin,r.lb)-dot(a.spin,r.la)
}
function transfer(a:Body,b:Body,r:Row,newJ:number){
  const delta=newJ-r.j
  if(!delta)return
  r.j=newJ
  if(a.inv){plus(a.v,r.n,-delta*a.inv);plus(a.spin,r.ia,-delta)}
  if(b.inv){plus(b.v,r.n,delta*b.inv);plus(b.spin,r.ib,delta)}
}
function resolve({a,b,normal,side,across,friction,target}:Contact){
  transfer(a,b,normal,Math.max(0,normal.j+(target-speed(a,b,normal))*normal.mass))
  const x=side.j-speed(a,b,side)*side.mass,y=across.j-speed(a,b,across)*across.mass
  const len2=x*x+y*y,max=friction*normal.j
  const scale=len2>max*max?max/Math.sqrt(len2):1
  transfer(a,b,side,x*scale)
  transfer(a,b,across,y*scale)
}
function mark(b:Body,other:Body){
  const bit=1<<other.index
  if(!(b.hits&bit)){b.hits|=bit;b.contacts++}
}
function gather(a:Body,b:Body,c:Patch,pairs:Pair[],contacts:Contact[],spend:Spend){
  mark(a,b);mark(b,a)
  if(a.source.sensor||b.source.sensor)return
  const n=c.n
  if(n.y<-.55)a.ground=true
  if(n.y>.55)b.ground=true
  if((a.asleep||!a.inv&&!a.source.kinematic)&&(b.asleep||!b.inv&&!b.source.kinematic)&&c.depth<.012)return
  wake(a);wake(b)
  pairs.push({a,b,c})
  spend(20+34*c.points.length)
  const u=unit(cross(n,Math.abs(n.x)>.8?vec(0,1):vec(1))),v=cross(n,u)
  const bounce=Math.min(a.source.bounce,b.source.bounce),friction=Math.sqrt(a.source.friction*b.source.friction)
  for(const p of c.points){
    // A sphere's contact point stays on its surface. Using the penetration
    // depth as part of the lever arm creates artificial slip while rolling.
    const ra=a.radius?mul(n,a.radius):sub(p,a.pos)
    const rb=b.radius?mul(n,-b.radius):sub(p,b.pos)
    const normal=row(a,b,ra,rb,n),closing=-speed(a,b,normal)
    a.impact=Math.max(a.impact,closing);b.impact=Math.max(b.impact,closing)
    contacts.push({a,b,normal,side:row(a,b,ra,rb,u),across:row(a,b,ra,rb,v),friction,target:closing>.35?bounce*closing:0})
  }
}
function joint({a,b,length,stiffness}:Link){
  const r=sub(b.pos,a.pos),distance=Math.sqrt(sq(r))
  const n=distance<1e-9?vec(1):mul(r,1/distance)
  const error=distance-length
  const speed=dot(b.v,n)-dot(a.v,n)
  if(Math.abs(error)<.0001&&Math.abs(speed)<1e-4)return
  wake(a);wake(b)
  const scale=1/(a.inv+b.inv)
  const impulse=-(speed+clamp(.14*stiffness*error/dt,-40,40))*scale*stiffness
  plus(a.v,n,-impulse*a.inv);plus(b.v,n,impulse*b.inv)
  const offset=.18*stiffness*error*scale
  plus(a.pos,n,offset*a.inv);plus(b.pos,n,-offset*b.inv)
}
function integrate(b:Body,group:Body[],g:number,surface:number,flowX:number,flowZ:number,spend:Spend){
  if(!b.inv&&!b.source.kinematic)return
  const r=b.reach.y
  const f=clamp((surface-b.pos.y+r)/(2*r),0,1)
  b.wet=b.radius?f*f*(3-2*f):f
  if(b.wet)wake(b)
  if(b.asleep)return
  if(b.inv){
    b.v.y+=g*(1-b.source.buoyancy*b.wet)*dt
    const drag=b.wet*3.2*dt
    b.v.x+=(flowX-b.v.x)*drag;b.v.y-=b.v.y*drag;b.v.z+=(flowZ-b.v.z)*drag
    b.v=mul(b.v,1/(1+dt*b.source.drag))
    b.spin=mul(b.spin,1/(1+dt*(b.source.angularDrag+3*b.wet)))
  }
  cap(b)
  rotate(b)
  const delta=mul(b.v,dt)
  let t=1
  if(b.inv&&b.radius&&!b.source.sensor&&sq(delta)>.25*b.radius*b.radius){
    spend(group.length*2)
    for(const wall of group){
      if(wall.inv||wall.source.kinematic||wall.source.sensor)continue
      if(Math.abs(wall.pos.x-b.pos.x)>wall.reach.x+b.radius+Math.abs(delta.x)||
         Math.abs(wall.pos.y-b.pos.y)>wall.reach.y+b.radius+Math.abs(delta.y)||
         Math.abs(wall.pos.z-b.pos.z)>wall.reach.z+b.radius+Math.abs(delta.z))continue
      spend(60)
      t=Math.min(t,sweep(b,wall,delta))
    }
  }
  plus(b.pos,delta,t)
}

export function solve(group:Body[],gravity:number,links:Link[],water:number,flowX:number,flowZ:number,spend:Spend){
  const count=group.length
  spend(45*count+4*count*count+90*links.length)
  // Let supported stacks fall asleep together. Independent timers would
  // wake neighboring boxes on alternating ticks and keep a pile active.
  const parent=group.map(b=>b.index)
  function root(i:number){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
    return i
  }
  function join(a:Body,b:Body){
    if(a.inv&&b.inv)parent[root(b.index)]=root(a.index)
  }
  for(const link of links)join(link.a,link.b)
  for(let substep=0;substep<4;substep++){
    for(const b of group)integrate(b,group,gravity,water,flowX,flowZ,spend)
    const contacts:Contact[]=[],pairs:Pair[]=[]
    for(let i=0;i<count;i++){
      const a=group[i]
      for(let j=i+1;j<count;j++){
        const b=group[j]
        if((!a.inv&&!b.inv)||!near(a,b))continue
        spend(a.radius||b.radius?22:76)
        const patch=intersect(a,b)
        if(patch){
          if(!a.source.sensor&&!b.source.sensor)join(a,b)
          gather(a,b,patch,pairs,contacts,spend)
        }
      }
    }
    for(let j=0;j<6;j++){
      for(const link of links)joint(link)
      for(const c of contacts)resolve(c)
    }
    for(const {a,b,c} of pairs){
      const correction=Math.max(0,c.depth-.0001)*.72/(a.inv+b.inv)
      plus(a.pos,c.n,-correction*a.inv);plus(b.pos,c.n,correction*b.inv)
    }
    for(const b of group)if(b.inv){
      cap(b)
      if(b.asleep&&!b.ground&&gravity!==0)wake(b)
    }
  }
  const restTicks=parent.map(()=>24)
  for(const b of group){
    if(!b.inv)continue
    const rest=(b.ground||!gravity)&&!b.wet&&sq(b.v)<.0009&&sq(b.spin)<.0025
    const id=root(b.index)
    restTicks[id]=rest?Math.min(restTicks[id],b.idle+1):0
    number(b.pos.x);number(b.pos.y);number(b.pos.z)
  }
  for(const b of group){
    if(!b.inv)continue
    b.idle=restTicks[root(b.index)]
    b.asleep=b.idle>=24
    if(b.asleep){b.v=vec();b.spin=vec()}
  }
  for(const b of group)save(b)
  return group.reduce((sum,b)=>sum+b.contacts,0)/2
}

export function push(b:Body,force:V,point:V){
  if(!b.inv)return false
  const impulse=limit(force,1e5)
  plus(b.v,impulse,b.inv)
  plus(b.spin,inertia(b,cross(sub(point,b.pos),impulse)),1)
  cap(b)
  const d=b.source
  d.vx=b.v.x;d.vy=b.v.y;d.vz=b.v.z;d.wx=b.spin.x;d.wy=b.spin.y;d.wz=b.spin.z
  d.sleeping=false;d.idle=0
  return true
}
