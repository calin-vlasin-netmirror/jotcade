import * as T from 'three'
import {tau,terrainRandom} from './terrainGround'

// Close foliage for High and Ultra. Every plant is one instance of one opaque
// geometry: no alpha cards, no extra textures and no additional draw per leaf.
// Crowns carry the normals of the whole canopy, so hundreds of small leaves
// read as one soft, sunlit volume instead of glittering facets.
type V=T.Vector3
const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
const up=v(0,1,0)

// Plants are authored with a height of `tall` radii and normalised to one unit
// at the end. Normals take the inverse scale, which the instance then restores.
function plant(tall:number){
  const position:number[]=[],normal:number[]=[],color:number[]=[]
  function point(p:V,n:V,c:T.Color){
    position.push(p.x,p.y/tall,p.z)
    const ny=n.y*tall,m=1/Math.hypot(n.x,ny,n.z)
    normal.push(n.x*m,ny*m,n.z*m)
    color.push(c.r,c.g,c.b)
  }
  const side=v(0,0,0),edge=v(0,0,0)
  // Wind each face towards the direction it is lit from.
  function face(a:V,b:V,c:V,na:V,nb:V,nc:V,ca:T.Color,cb=ca,cc=ca){
    const front=side.subVectors(b,a).cross(edge.subVectors(c,a)).dot(na)>=0
    point(a,na,ca)
    if(front){point(b,nb,cb);point(c,nc,cc)}
    else{point(c,nc,cc);point(b,nb,cb)}
  }
  function finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(position,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
    g.setAttribute('color',new T.Float32BufferAttribute(color,3))
    return g
  }
  return {face,finish}
}
const ramp=(inks:number[])=>{
  const stops=inks.map(i=>new T.Color(i))
  return (t:number)=>{
    const at=Math.min(.9999,Math.max(0,t))*(stops.length-1),i=Math.floor(at)
    return stops[i].clone().lerp(stops[i+1],at-i)
  }
}
const leaf=ramp([0x10291b,0x1f4a26,0x37702f,0x6d9a38,0xb5c65a])
const bark=ramp([0x2b1e1a,0x57402f,0x8b6b4b])

type Lobe={at:V;r:number;h:number}
function limb(p:ReturnType<typeof plant>,a:V,b:V,start:number,end:number,sides:number){
  const d=b.clone().sub(a).normalize()
  const s=(Math.abs(d.y)>.9?v(1,0,0):v(0,1,0)).cross(d).normalize(),t=d.clone().cross(s)
  for(let i=0;i<sides;i++){
    const n=[i,i+1].map(k=>s.clone().multiplyScalar(Math.cos(k*tau/sides)).addScaledVector(t,Math.sin(k*tau/sides)))
    const low=n.map(q=>a.clone().addScaledVector(q,start)),high=n.map(q=>b.clone().addScaledVector(q,end))
    const dim=bark(.12+.3*(i%2)),lit=bark(.42+.4*(i%2))
    p.face(low[0],high[0],low[1],n[0],n[0],n[1],dim,lit,dim)
    p.face(low[1],high[0],high[1],n[1],n[0],n[1],dim,lit,lit)
  }
}
function crown(p:ReturnType<typeof plant>,lobes:Lobe[],rand:()=>number,leaves:number,size:number,core:number){
  const low=Math.min(...lobes.map(l=>l.at.y-l.h)),high=Math.max(...lobes.map(l=>l.at.y+l.h))
  const middle=v(0,low+(high-low)*.34,0)
  const inside=(q:V,own:Lobe)=>lobes.some(l=>l!==own&&((q.x-l.at.x)**2+(q.z-l.at.z)**2)/(l.r*l.r)+(q.y-l.at.y)**2/(l.h*l.h)<.8)
  const soft=(q:V,n:V)=>n.clone().multiplyScalar(.62).add(q.clone().sub(middle).normalize().multiplyScalar(.55)).addScaledVector(up,.16).normalize()
  const ball=new T.IcosahedronGeometry(1,core).getAttribute('position')
  for(const l of lobes){
    const tone=.86+.2*rand()
    for(let i=0;i<ball.count;i+=3){
      const q=[0,1,2].map(j=>{
        const n=v(ball.getX(i+j),ball.getY(i+j),ball.getZ(i+j))
        const lump=.86+.055*Math.sin(n.x*7+l.at.x*9)*Math.cos(n.z*8+l.at.y*5)
        const at=v(l.at.x+n.x*l.r*lump,l.at.y+n.y*l.h*lump,l.at.z+n.z*l.r*lump)
        return {at,n:soft(at,n),c:leaf(((at.y-low)/(high-low)*.42+.16*Math.max(0,n.y))*tone)}
      })
      if(q.every(k=>inside(k.at,l)))continue
      p.face(q[0].at,q[1].at,q[2].at,q[0].n,q[1].n,q[2].n,q[0].c,q[1].c,q[2].c)
    }
    // Fibonacci sites keep the coverage even without a visible grid.
    const count=Math.round(leaves*l.r*l.r*4)
    for(let i=0;i<count;i++){
      const y=1-2*(i+.5)/count,a=i*2.39996+l.at.x*5
      if(y<-.62)continue
      const flat=Math.sqrt(1-y*y),n=v(Math.cos(a)*flat,y,Math.sin(a)*flat)
      const out=.93+.17*rand()
      const at=v(l.at.x+n.x*l.r*out,l.at.y+n.y*l.h*out,l.at.z+n.z*l.r*out)
      if(inside(at,l))continue
      const dir=v(rand()-.5,-.42-rand()*.5,rand()-.5).addScaledVector(n,.28+rand()*.62).normalize()
      const across=dir.clone().cross(n).normalize()
      const long=size*(.74+rand()*.6),wide=long*(.3+rand()*.12)
      const base=at.clone().addScaledVector(dir,-long*.42),tip=at.clone().addScaledVector(dir,long*.62)
      const a1=at.clone().addScaledVector(across,wide),a2=at.clone().addScaledVector(across,-wide)
      const lit=soft(at,n)
      const t=((at.y-low)/(high-low)*.5+.3*Math.max(0,n.y)+.26*(out-.93)/.17+.17*(rand()-.5))*tone
      const dim=leaf(t*.72),mid=leaf(t),bright=leaf(t+.16)
      p.face(base,a1,tip,lit,lit,lit,dim,mid,bright)
      p.face(base,tip,a2,lit,lit,lit,dim,bright,mid)
    }
  }
}

/**
 * Broadleaf tree with a branching trunk and a crown of overlapping leaf masses.
 * `grand` is the old growth on the map border. It is drawn far larger, so it
 * carries more and finer leaves and hides its trunk behind the canopy.
 */
export function leafyTree(seed:number,grand:boolean){
  const rand=terrainRandom(seed),p=plant(3)
  const lean=v((rand()-.5)*.24,0,(rand()-.5)*.24)
  const fork=v(lean.x*.5,.92,lean.z*.5)
  limb(p,v(0,-.2,0),v(lean.x*.2,.34,lean.z*.2),.25,.15,grand?5:8)
  limb(p,v(lean.x*.2,.34,lean.z*.2),fork,.15,.12,grand?5:8)
  if(!grand)for(let i=0;i<5;i++){
    const a=i*tau/5+rand()
    limb(p,v(Math.cos(a)*.08,.2,Math.sin(a)*.08),v(Math.cos(a)*.42,-.1,Math.sin(a)*.42),.085,.02,4)
  }
  const lobes:Lobe[]=[{at:v(lean.x,2.3,lean.z),r:.6,h:.6}]
  const ring=grand?7:6
  for(let i=0;i<ring;i++){
    const a=i*tau/ring+rand()*.5,out=.43+rand()*.13
    const l={at:v(lean.x*.7+Math.cos(a)*out,1.62+rand()*.42,lean.z*.7+Math.sin(a)*out),r:.4+rand()*.12,h:.4+rand()*.1}
    lobes.push(l)
    limb(p,fork,l.at,.075,.03,4)
  }
  for(let i=0;i<5;i++){
    const a=i*tau/5+.6+rand()*.5
    lobes.push({at:v(Math.cos(a)*.66,1.18+rand()*.22,Math.sin(a)*.66),r:.29+rand()*.09,h:.26+rand()*.07})
  }
  crown(p,lobes,rand,grand?128:112,grand?.18:.2,1)
  return p.finish()
}

/** Low shrub, also used as ivy over broken masonry. */
export function shrub(seed:number){
  const rand=terrainRandom(seed),p=plant(1)
  const lobes:Lobe[]=[{at:v(0,.5,0),r:.62,h:.5}]
  for(let i=0;i<4;i++){
    const a=i*tau/4+rand()
    lobes.push({at:v(Math.cos(a)*.52,.3+rand()*.12,Math.sin(a)*.52),r:.4+rand()*.1,h:.34+rand()*.08})
  }
  crown(p,lobes,rand,46,.34,0)
  return p.finish()
}

/** Tapering, curved grass blades. The base stays dark to seat the tuft in the soil. */
export function tuft(seed:number,blades=11){
  const rand=terrainRandom(seed),p=plant(1)
  const root=new T.Color(0x3a4a34),tip=new T.Color(0xffffff)
  for(let i=0;i<blades;i++){
    const a=i*tau/blades+rand()*.8,out=.12+rand()*.3
    const d=v(Math.cos(a),0,Math.sin(a)),s=v(-d.z,0,d.x)
    const h=.6+rand()*.42,bend=.42+rand()*.55,w=.085+rand()*.05
    const foot=d.clone().multiplyScalar(out*.5),knee=d.clone().multiplyScalar(out+bend*.3).setY(h*.62)
    const top=d.clone().multiplyScalar(out+bend).setY(h)
    const n=v(d.x*-.3,1,d.z*-.3).normalize(),half=root.clone().lerp(tip,.55)
    const l=foot.clone().addScaledVector(s,w),r=foot.clone().addScaledVector(s,-w)
    const kl=knee.clone().addScaledVector(s,w*.8),kr=knee.clone().addScaledVector(s,-w*.8)
    p.face(l,kl,r,n,n,n,root,half,root)
    p.face(r,kl,kr,n,n,n,root,half,half)
    p.face(kl,top,kr,n,n,n,half,tip,half)
  }
  return p.finish()
}

/** Arching fern rosette with paired leaflets on every frond. */
export function fern(seed:number){
  const rand=terrainRandom(seed),p=plant(1)
  const root=new T.Color(0x394b32),tip=new T.Color(0xffffff)
  const fronds=8
  for(let i=0;i<fronds;i++){
    const a=i*tau/fronds+rand()*.4,reach=.8+rand()*.3,high=.5+rand()*.28
    const d=v(Math.cos(a),0,Math.sin(a)),s=v(-d.z,0,d.x)
    const spine=(t:number)=>d.clone().multiplyScalar(reach*t).setY(high*Math.sin(Math.min(1,t*1.12)*Math.PI*.78))
    for(let j=0;j<5;j++){
      const t=.14+j*.17,at=spine(t),next=spine(t+.17)
      const w=.24*Math.sin((t+.14)*Math.PI*.82)
      const c=root.clone().lerp(tip,.25+t*.75),n=v(d.x*.2,1,d.z*.2).normalize()
      for(const k of [-1,1]){
        const far=at.clone().lerp(next,.95).addScaledVector(s,k*w)
        far.y-=w*.24
        p.face(at,far,next,n,n,n,c.clone().multiplyScalar(k>0?1:.8),c,c)
      }
    }
  }
  return p.finish()
}

/** A few open flowers over short leaves. Petals take the instance colour. */
export function bloom(seed:number){
  const rand=terrainRandom(seed),p=plant(1)
  const stem=new T.Color(0x2c4a26),petal=new T.Color(0xffffff),eye=new T.Color(0x9a6a18)
  for(let i=0;i<4;i++){
    const a=i*tau/4+rand(),r=.15+rand()*.6,h=.45+rand()*.5
    const at=v(Math.cos(a)*r,h,Math.sin(a)*r),foot=at.clone().multiplyScalar(.6).setY(0)
    const s=v(-Math.sin(a)*.04,0,Math.cos(a)*.04)
    p.face(foot.clone().add(s),at,foot.clone().sub(s),up,up,up,stem)
    const size=.2+rand()*.09
    for(let j=0;j<5;j++){
      const b=j*tau/5+a
      const l=at.clone().add(v(Math.cos(b-.5)*size*.66,.05,Math.sin(b-.5)*size*.66))
      const m=at.clone().add(v(Math.cos(b)*size,.02,Math.sin(b)*size))
      const n=at.clone().add(v(Math.cos(b+.5)*size*.66,.05,Math.sin(b+.5)*size*.66))
      p.face(at,l,m,up,up,up,eye,petal,petal)
      p.face(at,m,n,up,up,up,eye,petal,petal)
    }
  }
  return p.finish()
}
