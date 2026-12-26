import type {Value} from '../language'

// Coordinates and YXZ Euler order match Free's renderer. Everything crossing
// the interpreter boundary is a flat, portable record. Only a tick's solver
// keeps a basis matrix, inverse inertia and intermediate velocity vectors.
export type V={x:number;y:number;z:number}
export const vec=(x=0,y=0,z=0):V=>({x,y,z})
export const add=(a:V,b:V,f=1)=>vec(a.x+b.x*f,a.y+b.y*f,a.z+b.z*f)
export const sub=(a:V,b:V)=>add(a,b,-1)
export const mul=(a:V,f:number)=>vec(a.x*f,a.y*f,a.z*f)
export const dot=(a:V,b:V)=>a.x*b.x+a.y*b.y+a.z*b.z
export const cross=(a:V,b:V)=>vec(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x)
export const sq=(a:V)=>dot(a,a)
export const unit=(a:V)=>mul(a,1/Math.sqrt(sq(a)))
export const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x))
export function plus(a:V,b:V,k:number){a.x+=b.x*k;a.y+=b.y*k;a.z+=b.z*k}
export function limit(v:V,n:number){
  const l=sq(v)
  if(!Number.isFinite(l))throw Error('Unstable 3D simulation. Reduce forces and masses.')
  return l>n*n?mul(v,n/Math.sqrt(l)):v
}

export function number(v:Value,min=-1e6,max=1e6):number{
  if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)
    throw Error('Use a finite 3D physics value from '+min+' to '+max)
  return v===0?0:v
}
export function triple(a:Value[],i:number){
  return vec(number(a[i]),number(a[i+1]),number(a[i+2]))
}

export type Data={
  shape:'box'|'sphere';mass:number;x:number;y:number;z:number;w:number;h:number;d:number;radius:number
  vx:number;vy:number;vz:number;wx:number;wy:number;wz:number;yaw:number;pitch:number;roll:number
  friction:number;bounce:number;drag:number;angularDrag:number;buoyancy:number
  kinematic:boolean;sensor:boolean;grounded:boolean;sleeping:boolean;idle:number;contacts:number;hits:number;impact:number;wet:number
}
export function createData(sphere:boolean,a:Value[]):Data{
  if(a.length!==(sphere?5:7))throw Error('Use sphereBody3D(x,y,z,radius,mass) or boxBody3D(x,y,z,w,h,d,mass)')
  const dim=number(a[3],.025,500)
  const d:Data={...triple(a,0),shape:sphere?'sphere':'box',radius:sphere?dim:0,
    w:sphere?2*dim:dim,h:sphere?2*dim:number(a[4],.025,500),d:sphere?2*dim:number(a[5],.025,500),mass:number(a[sphere?4:6],0,10000),
    vx:0,vy:0,vz:0,wx:0,wy:0,wz:0,yaw:0,pitch:0,roll:0,friction:.5,bounce:.1,drag:0,angularDrag:.04,buoyancy:1.6,
    sensor:false,kinematic:false,grounded:false,sleeping:false,idle:0,contacts:0,hits:0,impact:0,wet:0}
  return d
}
export function readData(v:Value):Data{
  if(!v||typeof v!=='object'||Array.isArray(v)||v.shape!=='box'&&v.shape!=='sphere')
    throw Error('Create each rigid body with sphereBody3D or boxBody3D.')
  if(v.shape==='box'){number(v.w,.025,500);number(v.h,.025,500);number(v.d,.025,500)}
  else number(v.radius,.025,500)
  number(v.mass,0,10000);number(v.x);number(v.y);number(v.z)
  number(v.vx);number(v.vy);number(v.vz);number(v.wx);number(v.wy);number(v.wz)
  number(v.yaw);number(v.pitch);number(v.roll);number(v.friction,0,2);number(v.bounce,0,1)
  number(v.drag,0,30);number(v.angularDrag,0,30);number(v.buoyancy,0,10);number(v.idle,0,60)
  if(typeof v.kinematic!=='boolean'||typeof v.sensor!=='boolean'||typeof v.sleeping!=='boolean'||v.mass&&v.kinematic)
    throw Error('Set Boolean flags on 3D bodies. Kinematic movers require mass 0.')
  return v as Data
}
export type Body={
  source:Data;index:number;pos:V;v:V;spin:V;radius:number;axes:V[];half:number[];reach:V;inv:number;ii:number[]
  asleep:boolean;rotated:boolean;idle:number;ground:boolean;contacts:number;hits:number;wet:number;impact:number
}
export const dt=1/120
export const maxBodies=24
function basis(d:Data){
  const x=d.pitch,y=d.yaw,z=d.roll
  const cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z)
  return [vec(cy*cz+sy*sx*sz,cx*sz,-sy*cz+cy*sx*sz),
    vec(-cy*sz+sy*sx*cz,cx*cz,sy*sz+cy*sx*cz),vec(sy*cx,-sx,cy*cx)]
}
export function extent(b:Body,n:V){
  return b.radius||Math.abs(dot(n,b.axes[0]))*b.half[0]+Math.abs(dot(n,b.axes[1]))*b.half[1]+Math.abs(dot(n,b.axes[2]))*b.half[2]
}
function reach(axes:V[],h:number[],r:number){
  if(r)return vec(r,r,r)
  const [u,v,w]=axes
  return vec(Math.abs(u.x)*h[0]+Math.abs(v.x)*h[1]+Math.abs(w.x)*h[2],
    Math.abs(u.y)*h[0]+Math.abs(v.y)*h[1]+Math.abs(w.y)*h[2],
    Math.abs(u.z)*h[0]+Math.abs(v.z)*h[1]+Math.abs(w.z)*h[2])
}
export function body(v:Value,index:number):Body{
  const d=readData(v),inv=d.mass?1/Math.max(.01,d.mass):0,r=d.shape==='sphere'?d.radius:0
  const axes=basis(d),h=r?[r,r,r]:[d.w/2,d.h/2,d.d/2]
  const ii=[0,1,2].map(j=>r?2.5*inv/(r*r):3*inv/(h[(j+1)%3]**2+h[(j+2)%3]**2))
  const vel=inv||d.kinematic?limit(vec(d.vx,d.vy,d.vz),300):vec()
  const spin=inv||d.kinematic?limit(vec(d.wx,d.wy,d.wz),80):vec()
  const asleep=!!inv&&d.sleeping&&sq(vel)+sq(spin)===0
  return {source:d,index,pos:vec(d.x,d.y,d.z),v:vel,spin,radius:r,axes,half:h,reach:reach(axes,h,r),ii,inv,
    asleep,rotated:false,idle:asleep?24:d.sleeping?0:d.idle,contacts:0,hits:0,ground:false,impact:0,wet:0}
}
export function rotate(b:Body){
  const speed=Math.sqrt(sq(b.spin))
  if(speed<1e-9)return
  const k=mul(b.spin,1/speed),s=Math.sin(speed*dt),c=Math.cos(speed*dt)
  // Rodrigues in world coordinates. Convert once to the renderer's angles
  // at the end of the tick instead of integrating Euler rates near the poles.
  b.axes=b.axes.map(n=>add(add(mul(n,c),cross(k,n),s),k,dot(n,k)*(1-c)))
  b.reach=reach(b.axes,b.half,b.radius)
  b.rotated=true
}
export function save(b:Body){
  const d=b.source
  if(b.rotated){
    const [u,v,w]=b.axes
    d.pitch=Math.asin(clamp(-w.y,-1,1))
    if(Math.abs(w.y)<.999999999){
      d.yaw=Math.atan2(w.x,w.z);d.roll=Math.atan2(u.y,v.y)
    }else{d.yaw=Math.atan2(-u.z,u.x);d.roll=0}
  }
  d.x=number(b.pos.x);d.y=number(b.pos.y);d.z=number(b.pos.z)
  d.vx=number(b.v.x);d.vy=number(b.v.y);d.vz=number(b.v.z)
  d.wx=number(b.spin.x);d.wy=number(b.spin.y);d.wz=number(b.spin.z)
  d.grounded=b.ground;d.contacts=b.contacts;d.hits=b.hits;d.wet=b.wet;d.impact=number(b.impact)
  d.idle=b.idle;d.sleeping=b.asleep
}
export function inertia(b:Body,n:V){
  if(!b.inv)return vec()
  if(b.radius)return mul(n,b.ii[0])
  const a=b.axes
  const out=mul(a[0],dot(a[0],n)*b.ii[0])
  plus(out,a[1],dot(a[1],n)*b.ii[1]);plus(out,a[2],dot(a[2],n)*b.ii[2])
  return out
}
export function wake(b:Body){
  if(b.asleep){b.asleep=false;b.idle=0}
}
export function cap(b:Body){
  b.v=limit(b.v,300);b.spin=limit(b.spin,80)
}
