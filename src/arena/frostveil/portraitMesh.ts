import {Color,Group,Matrix4,Vector3} from 'three'
import type {Hero,Portrait,Unit} from '../types'
import {wardrobe,type Wardrobe} from './modelHeroes'
import {white,tint} from './modelGeometry'
import {figure} from './characterRig'
import {animateHero} from './heroMotion'
import {stand} from './heroStance'

// Edge functions over the pixels of one projected triangle, front faces only.
// `visit` receives the pixel index and the weights of the second and third corner.
function triangle(p:Float32Array,a:number,b:number,c:number,size:number,visit:(pixel:number,u:number,v:number)=>void){
  const x=p[a],y=p[a+1],bx=p[b]-x,by=p[b+1]-y,cx=p[c]-x,cy=p[c+1]-y
  const area=bx*cy-by*cx
  if(area>=-.0005)return
  const x0=Math.max(0,Math.floor(x+Math.min(bx,cx,0))),x1=Math.min(size-1,Math.ceil(x+Math.max(bx,cx,0)))
  const y0=Math.max(0,Math.floor(y+Math.min(by,cy,0))),y1=Math.min(size-1,Math.ceil(y+Math.max(by,cy,0)))
  for(let py=y0;py<=y1;py++)for(let px=x0;px<=x1;px++){
    const u=((px-x+.5)*cy-(py-y+.5)*cx)/area,v=((py-y+.5)*bx-(px-x+.5)*by)/area
    if(u>=0&&v>=0&&u+v<=1)visit(py*size+px,u,v)
  }
}
const step=(a:number,b:number,x:number)=>{
  const t=Math.min(1,Math.max(0,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

type Light={key:[number,number,number];warm:[number,number,number];cool:[number,number,number];rim:number}
const lights:Record<NonNullable<Portrait['light']>,Light>={
  studio:{key:[-.5,.62,.6],warm:[1.06,.99,.9],cool:[.78,.9,1.12],rim:1},
  sunset:{key:[-.8,.3,.52],warm:[1.42,.9,.56],cool:[.66,.54,.86],rim:1.2},
  moon:{key:[.58,.72,.38],warm:[.68,.9,1.32],cool:[.42,.56,.98],rim:1.35},
  magic:{key:[.24,-.42,.87],warm:[1.2,.8,1.32],cool:[.5,.6,1.1],rim:1.7},
}
// How many units of the hero fit in the picture. The usual picture is a little wider than a face.
const crops={face:{small:15.5,wide:23},usual:{small:19,wide:46},bust:{small:28,wide:34},full:{small:47,wide:50}} as const

// The costume in the stance of the hero screen. The joints are applied here,
// vertex by vertex, as the graphics card does it for a hero in the battle.
function posed(c:Wardrobe,way?:number){
  const {rig,geometry}=figure(c),root=new Group(),{position,normal,skinIndex,skinWeight}=geometry.attributes
  root.add(rig.bones.hips)
  root.updateMatrixWorld(true)
  const joints=rig.list.map(bone=>({bone,rest:bone.matrixWorld.clone().invert()}))
  const motion=animateHero(rig.bones,c,{hp:1,cooldowns:[]} as unknown as Unit,0,root)
  // Cloth and hair settle over a few steps.
  for(let t=0;t<=1.2;t+=.1)motion.pose(t,false,0)
  stand(rig.bones,c,0,way)
  root.updateMatrixWorld(true)
  const moves=joints.map(({bone,rest})=>new Matrix4().multiplyMatrices(bone.matrixWorld,rest).elements)
  const p=position.array as Float32Array,n=normal.array as Float32Array,joint=skinIndex.array,share=skinWeight.array
  for(let i=0;i<position.count;i++){
    const x=p[3*i],y=p[3*i+1],z=p[3*i+2],nx=n[3*i],ny=n[3*i+1],nz=n[3*i+2]
    let px=0,py=0,pz=0,mx=0,my=0,mz=0
    for(let k=4*i;k<4*i+4;k++){
      const w=share[k]/255
      if(!w)continue
      const m=moves[joint[k]]
      px+=w*(m[0]*x+m[4]*y+m[8]*z+m[12]);py+=w*(m[1]*x+m[5]*y+m[9]*z+m[13]);pz+=w*(m[2]*x+m[6]*y+m[10]*z+m[14])
      mx+=w*(m[0]*nx+m[4]*ny+m[8]*nz);my+=w*(m[1]*nx+m[5]*ny+m[9]*nz);mz+=w*(m[2]*nx+m[6]*ny+m[10]*nz)
    }
    const length=1/Math.max(1e-6,Math.hypot(mx,my,mz))
    p[3*i]=px;p[3*i+1]=py;p[3*i+2]=pz
    n[3*i]=mx*length;n[3*i+1]=my*length;n[3*i+2]=mz*length
  }
  return {geometry,face:new Vector3(0,4,1).applyMatrix4(rig.bones.head.matrixWorld)}
}

// Reuse the actual costume for the picker and HUD. A small CPU renderer avoids
// creating WebGL contexts for the draft or relying on remote images. It lights
// each pixel with a shadowed key, a cool fill and a rim in the hero's colour.
export function portraitMesh(hero:Hero,size:number,large=false,way?:number){
  const c=wardrobe(hero,tint(hero.color,white,.6))
  const {framing='usual',angle,light='studio'}=hero.portrait??{},look=lights[light]
  const {geometry,face}=posed(c,way),{position,normal,color,glaze,inlay}=geometry.attributes
  const faces=geometry.index!,count=position.count
  // Drawn at twice the size and averaged, which removes the stairs along
  // blades, hair and shoulders.
  const fine=2,side=size*fine
  const yaw=angle!==undefined?angle*Math.PI/180:large?.38:(c.pattern&1?.25:-.25)
  const cs=Math.cos(yaw),sn=Math.sin(yaw)
  const span=crops[framing][large?'wide':'small']*(c.heavy||c.form==='dragon'?1.14:1),scale=side/span
  // The face keeps its place in every framing, in the upper part of a wide one.
  const middle=face.x*cs+face.z*sn,whole=framing==='full'||framing==='usual'&&large
  const focus=whole?span*.43:face.y+(framing==='bust'?-.17*span:framing==='face'?.6:-.06*span)
  const view=new Float32Array(count*3),shade=new Float32Array(count*3),points=new Float32Array(count*3),lamp=new Float32Array(count*3)
  // Key light from the upper left. `kx,ky,kz` points towards it in view space.
  const [kx,ky,kz]=look.key.map(v=>v/Math.hypot(...look.key))
  const across=1/Math.hypot(kz,kx),rx=kz*across,rz=-kx*across
  const ux=ky*rz,uy=kz*rx-kx*rz,uz=-ky*rx
  const map=512,reach=map/62
  for(let i=0;i<count;i++){
    const x=position.getX(i),y=position.getY(i)-focus,z=position.getZ(i),d=z*cs-x*sn
    const vx=x*cs+z*sn,vy=y+d*.086,vz=d-y*.086
    view.set([vx,vy,vz],3*i)
    points.set([side*.5+scale*(vx-(whole?0:middle)),side*.5-scale*vy,vz],3*i)
    const nd=normal.getZ(i)*cs-normal.getX(i)*sn
    shade.set([normal.getX(i)*cs+normal.getZ(i)*sn,normal.getY(i)+nd*.086,nd-normal.getY(i)*.086],3*i)
    lamp.set([map*.5+reach*(vx*rx+vz*rz),map*.56-reach*(vx*ux+vy*uy+vz*uz),vx*kx+vy*ky+vz*kz],3*i)
  }
  const shadow=new Float32Array(map*map).fill(-Infinity)
  for(let i=0;i<faces.count;i+=3){
    const a=faces.getX(i)*3,b=faces.getX(i+1)*3,d=faces.getX(i+2)*3,z=lamp[a+2]
    triangle(lamp,a,b,d,map,(at,u,v)=>{
      const value=z+(lamp[b+2]-z)*u+(lamp[d+2]-z)*v
      if(value>shadow[at])shadow[at]=value
    })
  }
  // First find the nearest surface of every pixel, then light it once.
  const depth=new Float32Array(side*side).fill(-Infinity),owner=new Int32Array(side*side).fill(-1)
  const weight=new Float32Array(side*side*2)
  for(let i=0;i<faces.count;i+=3){
    const a=faces.getX(i)*3,b=faces.getX(i+1)*3,d=faces.getX(i+2)*3,z=points[a+2]
    triangle(points,a,b,d,side,(at,u,v)=>{
      const value=z+(points[b+2]-z)*u+(points[d+2]-z)*v
      if(value<=depth[at])return
      depth[at]=value;owner[at]=i;weight[2*at]=u;weight[2*at+1]=v
    })
  }
  const rim=new Color(hero.color),tone=new Color(),total=new Float32Array(size*size*4)
  // Plain numbers and typed arrays from here on. This runs for every pixel of
  // every portrait, and a phone would pause for each small array.
  // Finish and shade are stored as bytes.
  const corner=faces.array,paint=color.array,shine=glaze.array,shape=inlay?.array
  const taps=[-.9,-.4,.4,-.9,.9,.4,-.4,.9].map(v=>v*1.6),edge=[rim.r,rim.g,rim.b]
  const hm=1/Math.hypot(kx,ky,kz+1)
  for(let at=0;at<owner.length;at++){
    const i=owner[at]
    if(i<0)continue
    const a=corner[i],b=corner[i+1],d=corner[i+2],u=weight[2*at],v=weight[2*at+1],w=1-u-v
    const a3=3*a,b3=3*b,d3=3*d
    const e1x=view[b3]-view[a3],e1y=view[b3+1]-view[a3+1],e1z=view[b3+2]-view[a3+2]
    const e2x=view[d3]-view[a3],e2y=view[d3+1]-view[a3+1],e2z=view[d3+2]-view[a3+2]
    const fx=e1y*e2z-e1z*e2y,fy=e1z*e2x-e1x*e2z,fz=e1x*e2y-e1y*e2x
    const fm=1/Math.max(1e-9,Math.sqrt(fx*fx+fy*fy+fz*fz))
    let nx=shade[a3]*w+shade[b3]*u+shade[d3]*v,ny=shade[a3+1]*w+shade[b3+1]*u+shade[d3+1]*v,nz=shade[a3+2]*w+shade[b3+2]*u+shade[d3+2]*v
    let m=1/Math.max(1e-6,Math.sqrt(nx*nx+ny*ny+nz*nz))
    // Curved bodies use the averaged normal. Caps, blades and gems keep their edge.
    const along=(nx*fx+ny*fy+nz*fz)*m*fm
    const metal=shine[2*a]/255,rough=shine[2*a+1]/255,hard=1-step(.62,.93,along)*(rough<.2?.25:1-.25*metal)
    nx=nx*m*(1-hard)+fx*fm*hard;ny=ny*m*(1-hard)+fy*fm*hard;nz=nz*m*(1-hard)+fz*fm*hard
    m=1/Math.max(1e-6,Math.sqrt(nx*nx+ny*ny+nz*nz))
    nx*=m;ny*=m;nz*=m
    const open=shape?(shape[4*a+3]*w+shape[4*b+3]*u+shape[4*d+3]*v)/255:1
    // Four taps soften the contour of the cast shadow.
    const lx=lamp[a3]*w+lamp[b3]*u+lamp[d3]*v,ly=lamp[a3+1]*w+lamp[b3+1]*u+lamp[d3+1]*v
    const lz=lamp[a3+2]*w+lamp[b3+2]*u+lamp[d3+2]*v
    let lit=0
    for(let t=0;t<8;t+=2){
      const sx=Math.min(map-1,Math.max(0,Math.round(lx+taps[t]))),sy=Math.min(map-1,Math.max(0,Math.round(ly+taps[t+1])))
      if(shadow[sy*map+sx]<lz+.34)lit+=.25
    }
    const lambert=nx*kx+ny*ky+nz*kz
    const wrap=rough>.6&&rough<.65?.28:.08
    const key=Math.max(0,(lambert+wrap)/(1+wrap))*lit*1.5
    const fill=.17+.12*ny+.11*Math.max(0,nx*.7+nz*.5)
    const back=Math.max(0,nx*.72+ny*.28-nz*.42)**2*1.5+Math.max(0,1-nz)**4*.22
    const gloss=Math.max(0,(nx*kx+ny*ky+nz*(kz+1))*hm)**(6+150*(1-rough)**2)*lit*(1-rough*.82)
    const bounce=2*nz*ny,sky=step(-.2,.65,bounce)*.55+(1-step(.02,.2,Math.abs(bounce-.16)))*.5
    const red=paint[a3]*w+paint[b3]*u+paint[d3]*v,green=paint[a3+1]*w+paint[b3+1]*u+paint[d3+1]*v,blue=paint[a3+2]*w+paint[b3+2]*u+paint[d3+2]*v
    const glow=Math.max(0,Math.max(red,green,blue)-1.02)
    const pixel=4*(Math.floor(Math.floor(at/side)/fine)*size+Math.floor(at%side/fine))
    for(let k=0;k<3;k++){
      const albedo=k===0?red:k===1?green:blue,warm=look.warm[k],cool=look.cool[k]
      const base=albedo*(1-.42*metal)
      let x=base*(key*warm+fill*cool)*(.42+.58*open)
      x+=(metal*(.28+albedo*.95)*sky*cool*.6+gloss*(.16+1.5*metal*(.35+albedo)+(rough<.2?.9:0)))*(.35+.65*open)
      x+=back*look.rim*(edge[k]*.62+.07)*open+albedo*glow*.55
      // Filmic shoulder keeps bright armour from clipping to white.
      total[pixel+k]+=x*(2.51*x+.03)/(x*(2.43*x+.59)+.14)
    }
    total[pixel+3]++
  }
  const pixels=new Uint8ClampedArray(size*size*4)
  for(let i=0;i<total.length;i+=4){
    const hits=total[i+3]
    if(!hits)continue
    tone.setRGB(total[i]/hits,total[i+1]/hits,total[i+2]/hits).convertLinearToSRGB()
    pixels[i]=tone.r*255;pixels[i+1]=tone.g*255;pixels[i+2]=tone.b*255
    pixels[i+3]=255*hits/(fine*fine)
  }
  geometry.dispose()
  return pixels
}
