import {add,clamp,cross,dot,extent,mul,plus,sq,sub,unit,vec,type Body,type V} from './body'

export type Patch={n:V;depth:number;points:V[]}
const skin=.0002
const sign=(n:number)=>n<0?-1:1

function spheres(a:Body,b:Body,r:V):Patch|undefined{
  const d2=sq(r),size=a.radius+b.radius
  if(d2>(size+skin)**2)return
  const dist=Math.sqrt(d2)
  const n=dist>1e-9?mul(r,1/dist):vec(1)
  const depth=size-dist
  return {n,depth,points:[add(a.pos,n,a.radius-depth*.5)]}
}
function sphereBox(s:Body,b:Body):Patch|undefined{
  const d=sub(s.pos,b.pos),q={...b.pos}
  let inside=Infinity,exit=vec()
  for(let k=0;k<3;k++){
    const axis=b.axes[k],h=b.half[k],p=dot(d,axis)
    plus(q,axis,clamp(p,-h,h))
    const gap=h-Math.abs(p)
    if(gap<inside){inside=gap;exit=mul(axis,sign(p))}
  }
  if(inside>=0)return {n:mul(exit,-1),depth:s.radius+inside,points:[add(s.pos,exit,inside)]}
  const dir=sub(q,s.pos),d2=sq(dir)
  if(d2>(s.radius+skin)**2)return
  const dist=Math.sqrt(d2)
  return {n:dist>1e-9?mul(dir,1/dist):mul(exit,-1),depth:s.radius-dist,points:[q]}
}

// A contact face is clipped by the four side planes of the reference face.
// The resulting patch supports stacks without an artificial center force.
function clip(points:V[],origin:V,n:V,h:number){
  const out:V[]=[]
  let a=points[points.length-1],da=dot(sub(a,origin),n)-h
  for(const b of points){
    const db=dot(sub(b,origin),n)-h
    if((da>0)!==(db>0))out.push(add(a,sub(b,a),da/(da-db)))
    if(db<=0)out.push(b)
    a=b;da=db
  }
  return out
}
function face(ref:Body,inc:Body,axis:number,n:V){
  let k=0
  for(let i=1;i<3;i++)if(Math.abs(dot(n,inc.axes[i]))>Math.abs(dot(n,inc.axes[k])))k=i
  const j=(k+1)%3,l=(k+2)%3
  const mid=add(inc.pos,inc.axes[k],-sign(dot(n,inc.axes[k]))*inc.half[k])
  const u=mul(inc.axes[j],inc.half[j]),v=mul(inc.axes[l],inc.half[l])
  let points=[add(add(mid,u),v),add(sub(mid,u),v),sub(sub(mid,u),v),sub(add(mid,u),v)]
  for(let i=0;i<3;i++){
    if(i===axis)continue
    for(const dir of [1,-1]){
      points=clip(points,ref.pos,mul(ref.axes[i],dir),ref.half[i])
      if(!points.length)return []
    }
  }
  const out:V[]=[]
  for(const p of points){
    const depth=ref.half[axis]-dot(sub(p,ref.pos),n)
    if(depth>=-skin)out.push(add(p,n,depth*.5))
  }
  if(out.length<=4)return out
  return [0,1,2,3].map(i=>out[Math.floor(i*out.length/4)])
}
function edgeCenter(b:Body,n:V,axis:number){
  const p={...b.pos}
  for(let i=0;i<3;i++)if(i!==axis)plus(p,b.axes[i],b.half[i]*sign(dot(b.axes[i],n)))
  return p
}
function edges(a:Body,b:Body,n:V,i:number,j:number){
  const p=edgeCenter(a,n,i),q=edgeCenter(b,mul(n,-1),j),r=sub(q,p)
  const u=a.axes[i],v=b.axes[j],uv=dot(u,v)
  const s=clamp((dot(u,r)-uv*dot(v,r))/Math.max(1e-12,1-uv*uv),-a.half[i],a.half[i])
  const t=clamp(s*uv-dot(v,r),-b.half[j],b.half[j])
  return mul(add(add(p,u,s),add(q,v,t)),.5)
}
function boxes(a:Body,b:Body,r:V):Patch|undefined{
  let depth=Infinity,n=a.axes[0],best=0
  // Six face normals and nine edge cross products form the complete OBB SAT.
  for(let k=0;k<15;k++){
    let ax:V
    if(k<3)ax=a.axes[k]
    else if(k<6)ax=b.axes[k-3]
    else{
      const v=cross(a.axes[Math.floor((k-6)/3)],b.axes[k%3])
      if(sq(v)<1e-10)continue
      ax=unit(v)
    }
    const offset=dot(ax,r),overlap=extent(a,ax)+extent(b,ax)-Math.abs(offset)
    if(overlap < -skin)return
    if(overlap+(k>=6?.0001:0)<depth){best=k;depth=overlap;n=offset>=0?ax:mul(ax,-1)}
  }
  const points=best<3?face(a,b,best,n):best<6?face(b,a,best-3,mul(n,-1)):
    [edges(a,b,n,Math.floor((best-6)/3),best%3)]
  if(!points.length)points.push(mul(add(add(a.pos,n,extent(a,n)),add(b.pos,n,-extent(b,n))),.5))
  return {n,depth,points}
}
export function near(a:Body,b:Body){
  return Math.abs(a.pos.x-b.pos.x)<=a.reach.x+b.reach.x+skin&&
    Math.abs(a.pos.y-b.pos.y)<=a.reach.y+b.reach.y+skin&&Math.abs(a.pos.z-b.pos.z)<=a.reach.z+b.reach.z+skin
}
export function intersect(a:Body,b:Body):Patch|undefined{
  if(a.radius)return b.radius?spheres(a,b,sub(b.pos,a.pos)):sphereBox(a,b)
  if(b.radius){
    const c=sphereBox(b,a)
    return c?{...c,n:mul(c.n,-1)}:undefined
  }
  return boxes(a,b,sub(b.pos,a.pos))
}

// Rays starting inside return an immediate hit with a normal opposing travel.
// No body indices are exposed as executable references.
export function ray(b:Body,o:V,d:V,max:number){
  const rel=sub(o,b.pos)
  if(b.radius){
    const along=dot(rel,d),c=sq(rel)-b.radius*b.radius
    if(c<=0)return {t:0,n:mul(d,-1)}
    const disc=along*along-c
    if(disc<0||along>=0)return
    const t=-along-Math.sqrt(disc)
    if(t<=max)return {t,n:unit(add(rel,d,t))}
    return
  }
  let t=0,exit=max,n=mul(d,-1)
  for(let i=0;i<3;i++){
    const axis=b.axes[i],h=b.half[i],p=dot(rel,axis),v=dot(d,axis)
    if(Math.abs(v)<1e-10){if(Math.abs(p)>h)return;continue}
    const entry=(-sign(v)*h-p)/v
    if(entry>t){t=entry;n=mul(axis,-sign(v))}
    exit=Math.min(exit,(sign(v)*h-p)/v)
    if(t>exit)return
  }
  return {t,n}
}

// Exact swept sphere against a stationary sphere or rounded box. In box
// space, distance to the box is piecewise quadratic between face crossings.
// An expanded AABB alone would report false hits near edges and corners.
export function sweep(s:Body,b:Body,delta:V){
  const q=sub(s.pos,b.pos)
  const root=(aa:number,bb:number,cc:number,lo:number,hi:number)=>{
    const disc=bb*bb-aa*cc
    if(aa<1e-15||disc<0)return 1
    const t=(-bb-Math.sqrt(disc))/aa
    return t>=lo-1e-10&&t<=hi?Math.max(0,t):1
  }
  if(b.radius)return root(sq(delta),dot(q,delta),sq(q)-(s.radius+b.radius)**2,0,1)
  const p=b.axes.map(n=>dot(q,n)),v=b.axes.map(n=>dot(delta,n))
  const cuts=[0,1]
  for(let k=0;k<3;k++)if(Math.abs(v[k])>1e-12){
    for(const sign of [-1,1]){
      const t=(sign*b.half[k]-p[k])/v[k]
      if(t>0&&t<1)cuts.push(t)
    }
  }
  cuts.sort((a,b)=>a-b)
  for(let i=1;i<cuts.length;i++){
    const lo=cuts[i-1],hi=cuts[i],mid=(lo+hi)*.5
    let aa=0,bb=0,cc=-s.radius*s.radius
    for(let k=0;k<3;k++){
      const at=p[k]+mid*v[k]
      if(Math.abs(at)<=b.half[k])continue
      const offset=p[k]-sign(at)*b.half[k]
      aa+=v[k]*v[k];bb+=offset*v[k];cc+=offset*offset
    }
    const t=root(aa,bb,cc,lo,hi)
    if(t<1)return t
  }
  return 1
}
