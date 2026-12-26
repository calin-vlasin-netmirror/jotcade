import {Bone,DynamicDrawUsage,Vector3,type BufferGeometry,type Mesh} from 'three'
import type {ModelSpec,MotionState} from '../modelSpec'

// The prompt format identifies shoulders and hips. Infer the second joint
// on elongated limb pieces only. Preserve rigid props and all authored clips.
export const articulated=(model:ModelSpec)=>!model.rig&&!model.parts.some(p=>p.vertices||p.rotationKeys)
  &&model.parts.some(p=>p.joint==='body')&&model.parts.some(p=>p.joint.endsWith('Arm')||p.joint.endsWith('Leg'))

type Skin={owner:Mesh;normals:Float32Array;actor:(t:number,speed:number,action:MotionState)=>void}
const skins=new WeakMap<BufferGeometry,Skin>()
export function bindLimb(owner:Mesh){
  const arm=owner.name.endsWith('Arm')
  if(!arm&&!owner.name.endsWith('Leg'))return
  const g=owner.geometry as BufferGeometry
  const box=g.boundingBox!
  const size=box.getSize(new Vector3())
  if(size.y<.065||size.y<1.06*Math.max(size.x,size.z))return
  const hinge=new Bone(),pivot=box.getCenter(new Vector3())
  hinge.name=owner.name.slice(0,-3)+(arm?'Elbow':'Knee')
  const position=g.getAttribute('position'),normal=g.getAttribute('normal')
  const bind=g.getAttribute('bindPoint')
  const normals=Float32Array.from(normal.array)
  const weights=new Float32Array(position.count)
  for(let i=0;i<position.count;i++){
    const amount=Math.max(0,Math.min(1,.5+(pivot.y-bind.getY(i))/(size.y*.28)))
    weights[i]=amount*amount*(3-2*amount)
  }
  if('setUsage' in position)position.setUsage(DynamicDrawUsage)
  if('setUsage' in normal)normal.setUsage(DynamicDrawUsage)
  g.boundingSphere!.radius+=size.y*.52
  const side=owner.name.startsWith('left')?1:-1
  const point=new Vector3()
  let previous=0
  function actor(t:number,speed:number,action:MotionState){
    const gait=Math.max(0,Math.cos(t*12)*side)*speed
    const angle=arm?-(action==='attack'?.8+.32*Math.cos(17*t):action==='interact'?.84:
      action==='jump'?.47:.18*speed+.41*gait):(action==='jump'?.91-side*.29:.74*gait)
    if(angle===previous)return
    previous=angle
    hinge.rotation.x=angle
    hinge.updateMatrix()
    const cos=hinge.matrix.elements[5],sin=hinge.matrix.elements[6]
    for(let i=0;i<position.count;i++){
      const w=weights[i]
      if(!w)continue
      const y=bind.getY(i)-pivot.y,z=bind.getZ(i)-pivot.z
      const a=1+w*(cos-1),b=w*sin
      position.setXYZ(i,bind.getX(i),pivot.y+y*a-z*b,pivot.z+y*b+z*a)
      const ny=normals[3*i+1],nz=normals[3*i+2]
      point.set(normals[i*3],ny*a-nz*b,ny*b+nz*a).normalize()
      normal.setXYZ(i,point.x,point.y,point.z)
    }
    position.needsUpdate=normal.needsUpdate=true
  }
  skins.set(g,{owner,actor,normals})
}

export function poseLimb(mesh:Mesh,t:number,speed:number,action:MotionState){
  let skin=skins.get(mesh.geometry)
  if(!skin)return
  // Direct Group.clone() retains the source buffers. Give a new actor its
  // own rest data on the first pose, except for intentional crowd batches.
  if(skin.owner!==mesh&&!mesh.geometry.userData.sharedRig){
    mesh.geometry=mesh.geometry.clone()
    mesh.geometry.attributes.position.array.set(mesh.geometry.attributes.bindPoint.array)
    mesh.geometry.attributes.normal.array.set(skin.normals)
    mesh.geometry.computeBoundingSphere()
    bindLimb(mesh)
    skin=skins.get(mesh.geometry)
  }
  skin?.actor(t,speed,action)
}
