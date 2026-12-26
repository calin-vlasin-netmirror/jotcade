import type {Value} from './language'
import {add,body,createData,maxBodies,number,readData,sq,triple,unit,vec,type Body} from './rigid3d/body'
import {intersect,ray} from './rigid3d/geometry'
import {push,solve,type Link} from './rigid3d/solver'

export const native3D=['boxBody3D','sphereBody3D','stepBodies3D','impulse3D','raycast3D','contact3D','touches3D','distanceLink3D','localPoint3D']
type Spend=(n:number)=>void
function index(value:Value,count=maxBodies){
  const n=number(value,0,count-1)
  if(!Number.isInteger(n))throw Error('Use a whole 3D body index')
  return n
}
function readGroup(v:Value,spend:Spend){
  if(!Array.isArray(v)||v.length>maxBodies)throw Error('Use an array of at most 24 rigid bodies')
  spend(24*v.length)
  if(new Set(v).size!==v.length)throw Error('Pass each 3D body once')
  return v.map(body)
}
function constraint(a:Value,b:Value,length:Value,k:Value,count=maxBodies){
  const start=index(a,count),end=index(b,count)
  if(start===end)throw Error('Link two distinct 3D bodies')
  return {a:start,b:end,length:number(length,0,1e5),stiffness:k===undefined?1:number(k,.01,1)}
}
function readLinks(group:Body[],value:Value):Link[]{
  if(value==null)return []
  if(!Array.isArray(value)||value.length>16)throw Error('Use an array of up to 16 distance links')
  return value.map(v=>{
    if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Use distanceLink3D for each link')
    const link=constraint(v.a,v.b,v.length,v.stiffness,group.length)
    const a=group[link.a],b=group[link.b]
    if(!a.inv&&!b.inv)throw Error('One linked body must be dynamic')
    return {...link,a,b}
  })
}
export function physicsCall(op:string,a:Value[],spend:Spend):Value{
  spend(32)
  switch(op){
    case 'boxBody3D':case 'sphereBody3D':return createData(op==='sphereBody3D',a)
    case 'stepBodies3D':{
      if(a.length<2||a.length>6)throw Error('Use stepBodies3D(bodies, gravity, links?, waterY?, currentX?, currentZ?)')
      const g=readGroup(a[0],spend)
      return solve(g,number(a[1],-500,500),readLinks(g,a[2]),a.length>3?number(a[3]):-Infinity,
        a.length>4?number(a[4],-300,300):0,a.length>5?number(a[5],-300,300):0,spend)
    }
    case 'impulse3D':{
      if(a.length!==4&&a.length!==7)throw Error('Use impulse3D(body, x, y, z) with optional world point x, y, z')
      const b=body(a[0],0)
      return push(b,triple(a,1),a.length===7?triple(a,4):b.pos)
    }
    case 'distanceLink3D':{
      if(a.length!==3&&a.length!==4)throw Error('Use distanceLink3D(indexA, indexB, length, optionalStiffness)')
      return constraint(a[0],a[1],a[2],a[3])
    }
    case 'localPoint3D':{
      if(a.length!==4)throw Error('Use localPoint3D(body, localX, localY, localZ)')
      const b=body(a[0],0),offset=triple(a,1)
      return add(add(add(b.pos,b.axes[0],offset.x),b.axes[1],offset.y),b.axes[2],offset.z)
    }
    case 'touches3D':{
      if(a.length!==2)throw Error('Use touches3D(body, otherIndex)')
      const d=readData(a[0])
      return !!(number(d.hits,0,2**maxBodies-1)&(1<<index(a[1])))
    }
    case 'contact3D':{
      if(a.length!==2)throw Error('Use contact3D(firstBody, secondBody)')
      spend(112)
      const c=intersect(body(a[0],0),body(a[1],1))
      const n=c?.n??vec(),p=c?.points[0]??vec()
      return {hit:!!c,depth:Math.max(0,c?.depth??0),nx:n.x,ny:n.y,nz:n.z,x:p.x,y:p.y,z:p.z}
    }
    case 'raycast3D':{
      if(a.length!==8&&a.length!==9)throw Error('Use raycast3D(bodies, ox, oy, oz, dx, dy, dz, maxDistance, optionalIgnoreIndex)')
      const group=readGroup(a[0],spend),origin=triple(a,1),direction=triple(a,4)
      spend(group.length*20)
      if(sq(direction)<1e-16)throw Error('Give the ray a direction')
      const d=unit(direction),ignore=a.length===9?index(a[8],group.length):-1
      let distance=number(a[7],0,1e6),id=-1,n=vec()
      for(const b of group){
        if(b.index===ignore)continue
        const contact=ray(b,origin,d,distance)
        if(contact&&(id<0||contact.t<distance)){id=b.index;distance=contact.t;n=contact.n}
      }
      return {...add(origin,d,distance),hit:id!==-1,index:id,distance,nx:n.x,ny:n.y,nz:n.z}
    }
  }
  throw Error('Unknown 3D physics call')
}
export function drawBody(a:Value[],three:boolean,emit:(name:string,args:Value[])=>void){
  if(!three||a.length!==2)throw Error('Use drawBody3D(body, color) in a 3D game')
  const b=readData(a[0])
  if(b.shape==='sphere')emit('sphere',[b.x,b.y,b.z,b.radius,a[1]])
  else emit('box',[b.x,b.y,b.z,b.w,b.h,b.d,a[1],b.yaw,b.pitch,b.roll])
}
