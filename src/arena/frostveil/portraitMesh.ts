import {Color} from 'three'
import type {Hero} from '../types'
import {arm,body,head,wardrobe} from './modelHeroes'
import {Sculpture,sides,white,tint} from './modelGeometry'
import {wing} from './specialists'

// Reuse the actual costume for the picker and HUD. A small CPU depth buffer
// avoids creating WebGL contexts for the draft or relying on remote images.
export function portraitMesh(hero:Hero,size:number,large=false){
  const c=wardrobe(hero,tint(hero.color,white,.6))
  const g=new Sculpture()
  body(g,c)
  g.attach(-1)
  head(g,c)
  for(const s of sides){
    g.attach(-1,[s*(c.heavy?7.15:5.7),20.8,0])
    arm(g,c,s)
    if(c.form==='dragon'){
      g.attach(-1,[0,21,-2.6])
      wing(g,c,s)
    }
  }
  const geometry=g.finish(),{position,color,glaze}=geometry.attributes
  const faces=geometry.index!
  const points=new Float32Array(position.count*3)
  const depth=new Float32Array(size*size)
  const pixels=new Uint8ClampedArray(size*size*4)
  depth.fill(-Infinity)
  const yaw=large?.38:(c.pattern&1?.25:-.25)
  const cs=Math.cos(yaw),sn=Math.sin(yaw)
  const scale=size/(large?34:c.heavy||c.form==='dragon'?23:20)
  const focus=large?23.8:c.heavy?27:26.7
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i)-focus,z=position.getZ(i)
    const d=z*cs-x*sn
    points[3*i]=size*.5+scale*(x*cs+z*sn)
    points[3*i+1]=size*.5-scale*(y+d*.086)
    points[3*i+2]=d-y*.086
  }
  const tone=new Color(),rim=new Color(hero.color)
  for(let i=0;i<faces.count;i+=3){
    const a=faces.getX(i)*3,b=faces.getX(i+1)*3,d=faces.getX(i+2)*3
    const x=points[a],y=points[a+1],z=points[a+2]
    const bx=points[b]-x,by=points[b+1]-y,bz=points[b+2]-z
    const dx=points[d]-x,dy=points[d+1]-y,dz=points[d+2]-z
    const area=bx*dy-by*dx
    if(area>=-.001)continue
    const x0=Math.max(0,Math.floor(x+Math.min(bx,dx,0)))
    const x1=Math.min(size-1,Math.ceil(x+Math.max(bx,dx,0)))
    const y0=Math.max(0,Math.floor(y+Math.min(by,dy,0)))
    const y1=Math.min(size-1,Math.ceil(y+Math.max(by,dy,0)))
    if(x0>x1||y0>y1)continue
    // Model-space normals with warm overhead key, cool fill and a colored rim.
    const nx=by*dz-bz*dy,ny=bz*dx-bx*dz,nz=area/scale
    const m=1/Math.hypot(nx,ny,nz)
    const light=Math.max(0,(nx*.58+ny*.65-nz*.49)*m)
    const edge=Math.max(0,(-nx-.52*ny)*m)**3
    const metal=glaze.getX(a/3)
    const intensity=.32+1.16*light+.16*Math.max(0,-ny*m)+metal*light**12
    const tintScale=intensity/3
    tone.setRGB((color.getX(a/3)+color.getX(b/3)+color.getX(d/3))*tintScale,
      (color.getY(a/3)+color.getY(b/3)+color.getY(d/3))*tintScale,
      (color.getZ(a/3)+color.getZ(b/3)+color.getZ(d/3))*tintScale)
    tone.r+=edge*(rim.r*.52+.04)
    tone.g+=edge*(rim.g*.52+.06)
    tone.b+=edge*(rim.b*.52+.09)
    tone.convertLinearToSRGB()
    for(let py=y0;py<=y1;py++){
      for(let px=x0;px<=x1;px++){
        const u=((px-x+.5)*dy-(py-y+.5)*dx)/area
        const v=((py-y+.5)*bx-(px-x+.5)*by)/area
        if(u<0||v<0||u+v>1)continue
        const idx=py*size+px
        const value=z+bz*u+dz*v
        if(value<=depth[idx])continue
        depth[idx]=value
        pixels[4*idx]=tone.r*255
        pixels[4*idx+1]=tone.g*255
        pixels[4*idx+2]=tone.b*255
        pixels[4*idx+3]=255
      }
    }
  }
  geometry.dispose()
  return pixels
}
