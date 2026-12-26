import * as T from 'three'
import {createArena} from '../arena/units'
import type {ArenaSpec} from '../arena/types'
import {mapObjects,type MapObject} from '../arena/mapEdit'
import {relief} from '../arena/frostveil/climate'
import {biomes} from '../arena/frostveil/biomes'
import {frostGround,shadow,sigils} from '../arena/frostveil/terrainGround'
import {bastion,keystone,stonehorn} from '../arena/frostveil/modelFort'
import {Sculpture,gold,ink,shine} from '../arena/frostveil/modelGeometry'

type Marker={object:MapObject,mesh:T.Mesh,radius:number,height:number}
const unit=(x:number)=>(x-500)/20

// Picking follows a screen-space capsule around each miniature. Dragging then
// tracks the ground plane, preserving the grab offset even on a tall tower.
export function mapPoint(ray:T.Ray){
  const hit=ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3())
  if(hit)return {x:hit.x*20+500,y:hit.z*20+500}
}

function miniature(item:MapObject,spec:ArenaSpec){
  const g=new Sculpture()
  const b=biomes[spec.theme]
  const {kind,id}=item
  let jewelStart=0
  if(kind==='core'||kind==='tower'){
    const team=Number(id.split('-')[1]),core=kind==='core'
    bastion(g,sigils[team],core,team,spec)
    jewelStart=g.vertexCount
    g.attach(-1,[0,core?52:45,0])
    keystone(g,sigils[team],core,team,spec)
  }else if(kind==='tree'){
    for(const side of [-1,1,0]){
      const x=side*10,z=side?5:-3,r=side?8:13
      g.ring(x,5,z,r*.18,10,0x61404f,5)
      for(let j=0;j<3;j++){
        const y=3+j*r*.65,w=r*(1-j*.19)
        g.tip([x,y,z],[x,y+r*1.48,z],w,b.plants[2-j],8)
        g.tip([x,y+r*.23,z],[x,y+r*1.54,z],w*.88,b.trees[2-j],8)
      }
    }
  }else if(kind==='rock'){
    g.stone(0,7,0,15,11,14,b.rock[0])
    g.stone(-2,14,0,12,6,11,b.rock[1])
    for(let i=-1;i<=1;i++)g.tip([5,7,6],[5+10*i,i?22:31,9],4.5,shine(b.crystals[1+i]))
  }else if(kind==='camp'){
    stonehorn(g)
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5
      g.stone(22*Math.cos(a),1,22*Math.sin(a),3,2.5,3,i%2?gold:b.rock[1])
    }
  }else if(kind==='shop'){
    g.ring(0,4,0,18,8,0x7b4752,4)
    g.ring(0,8,0,19,2,gold,4)
    for(const x of [-11,11])g.ring(x,13,0,1.7,17,ink,6)
    for(let i=-3;i<=3;i++)g.shaft([i*4,20,-12],[i*4,15,12],3,3,i%2?gold:0xc33855,4)
    g.ring(0,28,0,8,2,gold,12)
    g.gem(0,28,0,5,8,5,shine(gold))
  }else{
    // Lane bends use a turquoise diamond distinct from resource nodes.
    g.ring(0,1,0,18,2,ink,4)
    g.ring(0,2.5,0,15,1,0x75ffdf,4)
    g.ring(0,3.5,0,10,1,ink,4)
    g.gem(0,6,0,6,5,6,shine(0xadffef),4)
  }
  const geo=g.finish(),edits=spec.meshEdits?.[id]
  if(edits){
    const p=geo.getAttribute('position')
    for(const part of ['bastion','keystone'] as const){
      for(const [i,x,y,z] of edits[part]??[]){
        const at=part==='bastion'?i:i+jewelStart
        if(at<(part==='bastion'?jewelStart:p.count))p.setXYZ(at,p.getX(at)+x,p.getY(at)+y,p.getZ(at)+z)
      }
    }
    geo.computeVertexNormals()
  }
  return geo.scale(.05,.05,.05)
}

export function mountMapGuide(parent:T.Object3D,spec:ArenaSpec){
  const state=createArena(spec,1)
  // Keep the schematic map's zero plane but show the imported relief and
  // anchor its markers with the same interpolation as the live field.
  const offset=(x:number,y:number)=>spec.sculpt?relief(x,y,spec.sculpt)/20:0
  const at=(id:string,x:number,y:number)=>offset(x,y)+(spec.visualEdits?.[id]?.height??0)
  const root=new T.Group()
  root.name='Arena battlefield'
  const pieces=new Map<string,T.BufferGeometry>()
  const markers=new Map<string,Marker>()
  const paints=new Map<string,T.MeshStandardMaterial>()
  // Reuse the same artwork, positions and lane widths as the game. A 12-unit
  // gutter on all sides is already included in the baked 1024-unit texture.
  const paint=typeof document==='undefined'?undefined:frostGround(state)
  const material=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,fog:false})
  const handle=new T.MeshBasicMaterial({vertexColors:true,fog:false})
  for(const item of mapObjects(spec)){
    const key=spec.meshEdits?.[item.id]?item.id:item.kind==='core'||item.kind==='tower'?item.id.split('-').slice(0,2).join('-'):item.kind
    const geometry=pieces.get(key)??miniature(item,spec)
    if(!pieces.has(key)){geometry.computeBoundingBox();pieces.set(key,geometry)}
    const style=spec.visualEdits?.[item.id]
    if(style&&!paints.has(style.color))paints.set(style.color,new T.MeshStandardMaterial({vertexColors:true,flatShading:true,fog:false,color:style.color}))
    const mesh=new T.Mesh(geometry,item.kind==='waypoint'?handle:style?paints.get(style.color)!:material)
    if(style){mesh.rotation.set(...style.r);mesh.scale.set(...style.s)}
    mesh.name=item.label
    mesh.userData.mapId=item.id
    mesh.position.set(unit(item.x),at(item.id,item.x,item.y),unit(item.y))
    if(item.kind==='waypoint'){mesh.rotation.y=Math.PI/4;mesh.visible=false}
    root.add(mesh)
    const bounds=geometry.boundingBox!
    const radius=Math.max(bounds.max.x,-bounds.min.x,bounds.max.z,-bounds.min.z)*Math.max(mesh.scale.x,mesh.scale.z)
    markers.set(item.id,{object:item,mesh,radius,height:bounds.max.y*mesh.scale.y})
    if(paint&&mesh.visible)shadow(paint.brush,item.x,item.y,radius*20,bounds.max.y*13)
  }
  const texture=paint?new T.CanvasTexture(paint.canvas):null
  if(texture){texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4}
  const segmentsPerSide=spec.sculpt?192:1
  const bed=new T.PlaneGeometry(51.2,51.2,segmentsPerSide,segmentsPerSide)
  if(spec.sculpt){
    const p=bed.getAttribute('position')
    for(let i=0;i<p.count;i++)p.setZ(i,offset(p.getX(i)*20+500,500-p.getY(i)*20))
    bed.computeVertexNormals()
  }
  const palette={map:texture,fog:false,color:texture?0xffffff:0x314767}
  const ground=new T.Mesh(bed,spec.sculpt?new T.MeshStandardMaterial(palette):new T.MeshBasicMaterial(palette))
  ground.name='Battlefield ground'
  ground.rotation.x=-Math.PI/2
  ground.position.y=-.018
  const ring=new T.Mesh(new T.RingGeometry(.88,1,48),new T.MeshBasicMaterial({
    color:0xccff53,side:T.DoubleSide,depthWrite:false,fog:false
  }))
  ring.rotation.x=-Math.PI/2
  ring.visible=false
  const segments=new T.LineSegments(new T.BufferGeometry(),
    new T.LineDashedMaterial({color:0xccff53,dashSize:.52,gapSize:.32,fog:false,depthTest:false,transparent:true}))
  // A bend has two connections. A core can have up to three.
  const ends=new T.BufferAttribute(new Float32Array(18),3)
  const distances=new T.BufferAttribute(new Float32Array(6),1)
  segments.geometry.setAttribute('position',ends).setAttribute('lineDistance',distances)
  segments.frustumCulled=false
  segments.renderOrder=800
  segments.visible=false
  root.add(ground,ring,segments)
  // Map mode uses projected marker picks. In Objects mode the battlefield
  // must never intercept raycasts intended for user-created layers.
  root.traverse(object=>{object.raycast=()=>{}})
  parent.add(root)
  let active:Marker|undefined
  function highlight(id:string){
    active=markers.get(id)
    ring.material.color.setHex(0xccff53)
    ring.visible=!!active
    if(!active)return
    const {mesh,radius}=active
    ring.position.copy(mesh.position).y=Math.max(0,mesh.position.y)+.12
    ring.scale.setScalar(radius+.48)
  }
  function reset(){
    if(active){
      const {x,y}=active.object
      active.mesh.position.set(unit(x),at(active.object.id,x,y),unit(y))
    }
    segments.visible=false
  }
  return {
    markers,
    edit(enabled:boolean,selection:string){
      for(const {object,mesh} of markers.values())if(object.kind==='waypoint')mesh.visible=enabled
      highlight(enabled?selection:'')
    },
    pick(camera:T.PerspectiveCamera,x:number,y:number,width:number,height:number,touch:boolean){
      let best=Infinity,match:Marker|undefined
      const pos=new T.Vector3()
      const point=(v:T.Vector3)=>{
        const p=pos.copy(v).project(camera)
        return {x:(p.x+1)*width/2,y:(1-p.y)*height/2,z:p.z}
      }
      for(const marker of markers.values()){
        const {mesh,radius,height:h}=marker
        if(!mesh.visible)continue
        const a=point(mesh.position)
        if(a.z>1||a.z< -1)continue
        const b=point(pos.copy(mesh.position).setY(mesh.position.y+h*.88))
        const dx=b.x-a.x,dy=b.y-a.y
        const t=T.MathUtils.clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1)
        const d=Math.hypot(x-a.x-t*dx,y-a.y-t*dy)
        const pixels=height*.5*camera.projectionMatrix.elements[5]*radius/Math.max(.01,-pos.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse).z)
        if(d<=Math.max(touch?17:8,pixels)&&d<best){best=d;match=marker}
      }
      return match
    },
    move(id:string,x:number,y:number,valid=true){
      const marker=markers.get(id)
      if(!marker)return
      marker.mesh.position.set(unit(x),at(id,x,y),unit(y))
      highlight(id)
      if(!valid)ring.material.color.setHex(0xff655f)
      segments.material.color.copy(ring.material.color)
      const {object}=marker
      if(object.kind!=='core'&&object.kind!=='waypoint')return
      let n=0
      for(const path of state.paths){
        const i=path.findIndex(p=>p.x===object.x&&p.y===object.y)
        if(i<0)continue
        for(const end of [path[i-1],path[i+1]])if(end){
          ends.setXYZ(n,unit(x),.1,unit(y))
          ends.setXYZ(n+1,unit(end.x),.1,unit(end.y))
          distances.setX(n,0)
          distances.setX(n+1,Math.hypot(x-end.x,y-end.y)/20)
          n+=2
        }
        if(object.kind==='waypoint')break
      }
      ends.needsUpdate=distances.needsUpdate=true
      segments.geometry.setDrawRange(0,n)
      segments.visible=true
    },
    reset,
    dispose(){
      root.removeFromParent()
      texture?.dispose();for(const paint of paints.values())paint.dispose()
      for(const mesh of [segments,ground,ring]){mesh.geometry.dispose();mesh.material.dispose()}
      for(const geometry of pieces.values())geometry.dispose()
      material.dispose();handle.dispose()
    }
  }
}
