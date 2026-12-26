import * as THREE from 'three'
import {elevation} from './climate'
import type {ArenaSpec,ArenaState,Effect,Point} from '../types'
import {impactField} from './impact'

const capacity=512
const tau=Math.PI*2
const up=new THREE.Vector3(0,1,0)
const palettes:Partial<Record<Effect['kind'],[number,number]>>={
  frost:[0x227bff,0x5affff],meteor:[0xff4315,0xffce49],nova:[0xff566c,0xffdc7c],
  mend:[0x03ce83,0x91ffae],haste:[0x00bcd4,0xbbffdd],level:[0xff9017,0xffeb79],
  stun:[0x6743ff,0xffc546],poison:[0x5faa08,0xc8ff33],drain:[0xde0061,0xff7da6],
  blink:[0x7638ff,0xf08fff],dash:[0x1575da,0x42ffef],bolt:[0xf89b00,0xfff3ac],
}

// Colored, opaque facets keep the silhouette legible over snow. One batch
// for the entire field, even when multiple abilities resolve on the same tick.
export function spellFx(scene:THREE.Scene){
  const marks=impactField(scene)
  let spec:ArenaSpec
  const shape=new THREE.OctahedronGeometry(1)
  const pos=shape.getAttribute('position'),norm=shape.getAttribute('normal')
  const shades:number[]=[]
  for(let i=0;i<pos.count;i++){
    const light=.63+.33*pos.getY(i)+.38*norm.getX(i)+.19*norm.getZ(i)
    const shade=Math.max(.15,light)
    shades.push(shade,shade,shade)
  }
  shape.setAttribute('color',new THREE.Float32BufferAttribute(shades,3))
  const mat=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  const batch=new THREE.InstancedMesh(shape,mat,capacity)
  const paint=new THREE.Color(),piece=new THREE.Object3D(),axis=new THREE.Vector3()
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  batch.setColorAt(0,paint)
  const colors=batch.instanceColor!
  colors.setUsage(THREE.DynamicDrawUsage)
  batch.name='Frostveil spell shards'
  batch.frustumCulled=false
  batch.visible=false
  batch.count=0
  scene.add(batch)

  function shard(x:number,y:number,z:number,dx:number,dy:number,dz:number,width:number,color:number){
    if(batch.count>=capacity||width<.08)return
    axis.set(dx,dy,dz)
    const length=axis.length()
    if(length<.1)return
    piece.position.set(x+dx*.5,y+dy*.5+elevation(x,z,spec),z+dz*.5)
    piece.scale.set(width,length*.5,width)
    piece.quaternion.setFromUnitVectors(up,axis.multiplyScalar(1/length))
    piece.updateMatrix()
    batch.setMatrixAt(batch.count,piece.matrix)
    batch.setColorAt(batch.count++,paint.setHex(color))
  }

  function burst(e:Effect,t:number,palette:[number,number]){
    const [base,bright]=palette
    const radius=Math.max(14,Math.min(e.radius,96))
    const seed=e.x*.17+e.y*.23
    const pulse=Math.sin(Math.PI*Math.sqrt(t))
    const count=e.kind==='frost'?10:e.kind==='meteor'?13:16
    for(let i=0;i<count;i++){
      const a=seed+tau*i/count
      const c=Math.cos(a),s=Math.sin(a),v=(i*7%17)/17
      const color=i%3?base:bright
      if(e.kind==='frost'){
        const r=radius*(.41+v*.47)
        const x=e.x+r*c,z=e.y+r*s
        const growth=Math.sin(Math.PI*Math.pow(Math.max(0,(t-v*.13)/(1-v*.13)),.62))
        const h=(19+v*19)*growth
        shard(x,-1,z,c*h*.31,h,s*h*.31,6*growth,color)
        shard(x+4*s,0,z-4*c,s*h*.4,h*.69,-c*h*.4,3*growth,bright)
        shard(x+c*7,h+9*t,z+s*7,0,5,0,pulse*1.5,0xebffff)
      }else if(e.kind==='meteor'){
        // Stagger the descent and let the hot fragments ricochet outward.
        const age=t-.26*v, r=radius*(.16+.77*v)
        const x=e.x+r*c,z=e.y+r*s
        if(age<0)continue
        if(age<.36){
          const h=92*(1-age/.36)
          shard(x+h*.31,h,z-h*.18,7,24,-4,3.8,color)
          shard(x+h*.31,h-1,z-h*.18,2,7,-1,2.9,bright)
        }else{
          const f=(age-.36)/(.64-.26*v)
          const h=3+Math.sin(f*Math.PI)*(12+14*v)
          shard(x+c*21*f,h,z+s*21*f,c*7,7-14*f,s*7,(1-f)*4.4,base)
          shard(x-s*14*f,h*.59,z+c*14*f,-s*5,5-10*f,c*5,(1-f)*2.5,bright)
        }
      }else if(e.kind==='dash'||e.kind==='blink'||e.kind==='drain'){
        const f=e.kind==='drain'?1-t:t
        const p=f*.58+.42*v
        const x=e.from.x+(e.x-e.from.x)*p,z=e.from.y+(e.y-e.from.y)*p
        shard(x+c*9,13+s*8,z+s*6,c*4,7,s*4,2.7*pulse,color)
      }else if(e.kind==='nova'||e.kind==='bolt'){
        const r=radius*(.18+.71*t),h=5+Math.sin(t*Math.PI)*(9+v*18)
        shard(e.x+c*r,h,e.y+s*r,c*9,8-16*t,s*9,3*pulse,color)
      }else{
        const orbit=a+t*3.8
        const r=e.kind==='stun'?13:Math.min(42,radius)*(.42+.52*v)
        const h=e.kind==='stun'?37+s*2:3+t*(23+22*v)
        const x=e.x+r*Math.cos(orbit),z=e.y+r*Math.sin(orbit)
        shard(x,h,z,-Math.sin(orbit)*4,6+v*4,Math.cos(orbit)*4,pulse*2.1,color)
        if(e.kind==='mend'&&i%3===0)shard(x-4,h+4,z,8,0,0,pulse*1.44,bright)
      }
    }
  }

  return {
    shake:marks.shake,
    show(view:ArenaState,fraction:number,center:Point={x:500,y:500},range=1500,quiet=false){
      batch.count=0
      spec=view.spec
      marks.show(view,fraction,center,range,quiet)
      for(const e of view.effects){
        if(Math.abs(e.x-center.x)>range||Math.abs(e.y-center.y)>range)continue
        if(e.kind==='attack'||e.kind==='death'||e.combo){
          const death=e.kind==='death',heavy=death||e.combo
          const age=1-Math.min(1,(e.ttl-fraction)/(e.chop?4:heavy?6:3))
          const count=quiet?3:heavy?20:e.chop?10:6
          const seed=e.x*.72+e.y*.2
          for(let i=0;i<count;i++){
            const a=seed+tau*i/count,c=Math.cos(a),s=Math.sin(a)
            const speed=(.36+(i*7%11)*.077)*(heavy?37:19)
            const r=speed*age,h=5+age*(1-age)*(death?86:49)
            const color=e.chop?(i%2?0xa96b42:0xedbd83):e.combo==='Shatter'?0xbcf9ff:i%2?0xff9b2f:0xffefac
            shard(e.x+c*r,h,e.y+s*r,c*4,5-10*age,s*4,(heavy?1.71:.95)*(1-age),color)
          }
        }
        const palette=palettes[e.kind]
        if(!palette)continue
        const duration=e.kind==='level'?7:6
        const t=Math.min(1,Math.max(0,1-(e.ttl-fraction)/duration))
        burst(e,t,palette)
        if(batch.count>=(quiet?capacity/3:capacity-18))break
      }
      batch.visible=batch.count>0
      if(!batch.visible)return
      batch.instanceMatrix.clearUpdateRanges()
      batch.instanceMatrix.addUpdateRange(0,batch.count*16)
      batch.instanceMatrix.needsUpdate=true
      colors.clearUpdateRanges()
      colors.addUpdateRange(0,batch.count*3)
      colors.needsUpdate=true
    },
    dispose(){
      marks.dispose()
      scene.remove(batch)
      batch.dispose()
      shape.dispose()
      mat.dispose()
    },
  }
}
