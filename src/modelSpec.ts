// This is the entire wire format for a 3D asset. Do not pass arbitrary provider
// objects, URL-bearing materials, geometry buffers or game scripts to Three.js.
export const modelShapes=['box','ball','cylinder','cone','crystal','ring','wedge','capsule'] as const
export const modelJoints=['body','head','leftArm','rightArm','leftLeg','rightLeg'] as const
export type ModelPiece={
  vertices?:number[]
  rotationKeys?:number[]
  surface?:number[] // metal, roughness, linear emissive RGB
  tex?:number[] // atlas tile followed by expanded pairs of UV0
  weights?:number[] // four packed joint / influence pairs per vertex
  rigidNode?:number // unskinned mesh follows this node and its parents
  shapes?:number[][] // relative morph targets in normalized model space
  shape:typeof modelShapes[number]; color:string; joint:typeof modelJoints[number]; glow:boolean
  x:number;y:number;z:number;w:number;h:number;d:number;rx:number;ry:number;rz:number
}
export type ModelTrack={node:number;path:'translation'|'rotation'|'scale'|'weights';times:number[];values:number[];step:boolean}
export const motionStates=['idle','run','jump','attack','interact'] as const
export type MotionState=typeof motionStates[number]
export type MotionBindings=Partial<Record<MotionState,number>>
export type ModelRig={
  center:number[] // original center and scale
  nodes:number[][] // earlier parent index or -1 followed by local TRS
  bones:number[][] // node index, inverse bind matrix
  faces:string[];rest:number[]
  clips:{name:string;tracks:ModelTrack[]}[]
  active:number
  motions?:MotionBindings
}
export const atlasSide=128
export type Atlas={base:string;mask:string;columns:number}
export type ModelSpec={version:1|2;parts:ModelPiece[];rig?:ModelRig;atlas?:Atlas}
export const importByteLimit=850000
export const modelPartLimit=40
export const modelByteLimit=16384

const bounded=(n:unknown,min:number,max:number)=>typeof n==='number' && Number.isFinite(n) && n>=min && n<=max
function isPiece(input:unknown):input is ModelPiece {
  if (!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).length!==13) return false
  const p=input as ModelPiece
  return modelShapes.includes(p.shape) && modelJoints.includes(p.joint) && typeof p.glow==='boolean' &&
    typeof p.color==='string' && /^#[0-9a-f]{6}$/i.test(p.color) &&
    bounded(p.x,-64,64) && bounded(p.y,0,128) && bounded(p.z,-64,64) &&
    [p.w,p.h,p.d].every(n=>bounded(n,0.25,128)) && [p.rx,p.ry,p.rz].every(n=>bounded(n,-360,360))
}

const numbers=(v:number[],length:number,limit=1e6)=>Array.isArray(v)&&v.length===length&&v.every(n=>bounded(n,-limit,limit))
const ref=(n:number,count:number)=>Number.isSafeInteger(n)&&n>=0&&n<count
const label=(name:string)=>typeof name==='string'&&name.length>0&&name.length<=40&&!/[\x00-\x1f]/.test(name)
function validRig(r:ModelRig){
  if(!r||typeof r!=='object'||Object.keys(r).length!==7+Number(r.motions!==undefined)||!numbers(r.center,4)||r.center[3]<1e-6)return false
  if(r.motions!==undefined&&(!Array.isArray(r.clips)||!r.motions||typeof r.motions!=='object'||Array.isArray(r.motions)||
    !Object.entries(r.motions).every(([state,i])=>motionStates.includes(state as MotionState)&&ref(i,r.clips.length))))return false
  if(!Array.isArray(r.nodes)||r.nodes.length>160||!r.nodes.every((v,i)=>numbers(v,11)&&
    (v[0]===-1||ref(v[0],i))&&v.slice(4,8).every(n=>bounded(n,-1,1))&&v.slice(8).every(n=>bounded(n,-1000,1000))))return false
  if(!Array.isArray(r.bones)||r.bones.length>80||!r.bones.every(v=>numbers(v,17)&&ref(v[0],r.nodes.length)&&
    v[4]===0&&v[8]===0&&v[12]===0&&v[16]===1))return false
  if(!Array.isArray(r.faces)||r.faces.length>8||!r.faces.every(label)||!numbers(r.rest,r.faces.length,2))return false
  let budget=0
  return Array.isArray(r.clips)&&r.clips.length<=6&&ref(r.active,r.clips.length||1)&&r.clips.every(c=>c&&
    Object.keys(c).length===2&&label(c.name)&&Array.isArray(c.tracks)&&c.tracks.length<=192&&c.tracks.every(t=>{
      if(!t||Object.keys(t).length!==5||!ref(t.node,r.nodes.length)||typeof t.step!=='boolean'||
        !['translation','rotation','scale','weights'].includes(t.path)||!Array.isArray(t.times)||!t.times.length||
        t.times.length>300||!t.times.every((n,i)=>bounded(n,0,600)&&(!i||n>t.times[i-1])))return false
      const size=t.path==='rotation'?4:t.path==='weights'?r.faces.length:3
      return size>0&&(budget+=size*t.times.length)<=60000&&numbers(t.values,t.times.length*size,
        t.path==='rotation'?1:t.path==='weights'?2:t.path==='scale'?1000:1e6)
    }))
}
export function isModelSpec(value:unknown):value is ModelSpec {
  if (!value || typeof value!=='object' || Array.isArray(value))return false
  const {version,parts,rig,atlas}=value as ModelSpec
  if(Object.keys(value).length!==2+Number(rig!==undefined)+Number(atlas!==undefined)||rig!==undefined&&(version!==2||!validRig(rig)))return false
  if(atlas!==undefined){
    const pixelMap=(s:string)=>typeof s==='string'&&s.length===Math.ceil(atlasSide*atlasSide*4/3)*4&&/^[A-Za-z0-9+/]+==$/.test(s)
    if(version!==2||!atlas||Object.keys(atlas).length!==3||![1,2].includes(atlas.columns)||!pixelMap(atlas.base)||!pixelMap(atlas.mask))return false
  }
  if(version===2){
    let size=0
    return Array.isArray(parts)&&parts.length>=1&&parts.length<=modelPartLimit&&parts.every(part=>{
      if(!part||typeof part!=='object')return false
      const {vertices,rotationKeys,surface,tex,weights,rigidNode,shapes,...base}=part
      if(!isPiece(base)||!Array.isArray(vertices)||!vertices.length||vertices.length%9||
         (size+=vertices.length)>54000||!vertices.every(n=>bounded(n,-64,64)))return false
      if(surface!==undefined&&(!numbers(surface,5,1)||surface.some(n=>n<0)))return false
      if(tex!==undefined&&(!surface||!atlas||!numbers(tex,vertices.length/3*2+1,1024)||!ref(tex[0],atlas.columns**2)))return false
      if(rigidNode!==undefined&&(!rig||!ref(rigidNode,rig.nodes.length)||weights!==undefined||rotationKeys!==undefined))return false
      if(weights!==undefined&&(!rig||!numbers(weights,vertices.length/3*4,20479)||
         !weights.every(n=>ref(n,rig.bones.length*256))))return false
      if(shapes!==undefined&&(!rig||!Array.isArray(shapes)||!shapes.length||shapes.length!==rig.faces.length||
         !shapes.every(d=>numbers(d,vertices.length,256))))return false
      if(rotationKeys!==undefined){
        if(!Array.isArray(rotationKeys)||rotationKeys.length<10||rotationKeys.length>600||rotationKeys.length%5)return false
        if(!rotationKeys.every((n,i)=>i%5?bounded(n,-1,1):bounded(n,0,600)&&(!i||n>rotationKeys[i-5])))return false
      }
      return vertices.some(v=>v!==vertices[0])
    })
  }
  return version===1 && Array.isArray(parts) && parts.length>=4 && parts.length<=modelPartLimit &&
    parts.every(isPiece) && parts.some(p=>p.joint==='body') &&
    new Set(parts.map(p=>[p.shape,p.x,p.y,p.z,p.w,p.h,p.d,p.rx,p.ry,p.rz].join(','))).size>=4
}
