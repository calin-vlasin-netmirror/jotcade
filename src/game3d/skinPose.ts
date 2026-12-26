import { BufferGeometry, DynamicDrawUsage, Matrix4, Quaternion, Vector3 } from 'three'
import type { ModelRig, ModelPiece, MotionState } from '../modelSpec'

export type RigPreview={clip:number;face:number;amount:number}
type Runner=(time:number,preview?:RigPreview,state?:MotionState)=>void
const poses=new WeakMap<BufferGeometry,Runner>()
export const rigPose=(g:BufferGeometry)=>poses.get(g)

// The same CPU palette also feeds software previews and instanced Free 3D
// batches. Every frame starts from the rest mesh, never the previous pose.
export function bindRig(g:BufferGeometry,rig:ModelRig,parts:ModelPiece[],height:number){
  const position=g.getAttribute('position')
  if('setUsage' in position)position.setUsage(DynamicDrawUsage)
  const extent=rig.center[3],mid=new Vector3().fromArray(rig.center)
  const origin=new Vector3(0,height/2,0)
  const rest=new Float32Array(position.array)
  const nodes=rig.nodes.map(row=>({parent:row[0],m:new Matrix4(),p:new Vector3(),r:new Quaternion(),s:new Vector3()}))
  const bones=rig.bones.map(row=>({node:row[0],matrix:new Matrix4(),inverse:new Matrix4().fromArray(row,1)}))
  const lengths=rig.clips.map(clip=>Math.max(...clip.tracks.map(t=>t.times.at(-1)!),0))
  const q=new Quaternion(),v=new Vector3(),input=new Vector3(),out=new Vector3()
  const faces=rig.rest.slice()
  const inv=1/extent
  function resetNodes(){
    for(let i=0;i<nodes.length;i++){
      const a=nodes[i],b=rig.nodes[i]
      a.p.fromArray(b,1);a.r.fromArray(b,4).normalize();a.s.fromArray(b,8)
    }
  }
  function updateNodes(){
    for(const a of nodes){
      a.m.compose(a.p,a.r,a.s)
      if(a.parent>=0)a.m.premultiply(nodes[a.parent].m)
      if(a.m.elements.some(n=>!Number.isFinite(n)||Math.abs(n)>1e12))a.m.identity()
    }
  }
  resetNodes()
  updateNodes()
  // The importer bakes the default world transform into every vertex.
  // Undo it once in the matrix palette, then follow the animated hierarchy.
  const rigid=parts.map(part=>{
    if(part.rigidNode===undefined)return
    const node=nodes[part.rigidNode]
    const inverse=node.m.clone().invert()
    if(!inverse.elements.every(Number.isFinite)||inverse.elements[15]===0)return
    return {node,inverse,matrix:new Matrix4()}
  })
  let previous=-1,frame:unknown
  let currentClip=-1,started=0
  let bound:MotionState|undefined
  const run:Runner=(time,preview,state)=>{
    const mapped=state&&rig.motions?.[state]
    const clipIndex=preview?.clip??mapped??rig.active
    const action=preview||mapped===undefined?undefined:state
    if(!preview&&previous===time&&currentClip===clipIndex&&bound===action)return
    if(g.userData.sharedRig&&typeof document!=='undefined'&&!preview){
      const tick=document.timeline?.currentTime
      if(tick!=null&&frame===tick)return
      frame=tick
    }
    // A new action starts at its first key, regardless of the global game clock.
    // Unmapped loops retain their old behaviour and manual preview scrubs absolute time.
    if(currentClip!==clipIndex||bound!==action||previous>time)started=action?time:0
    currentClip=clipIndex
    bound=action
    previous=preview?-1:time
    const clip=rig.clips[clipIndex]
    const t=(preview?time:time-started)%(lengths[clipIndex]||1)
    resetNodes()
    for(let k=0;k<faces.length;k++)faces[k]=rig.rest[k]
    if(clip)for(const track of clip.tracks){
      const {times,values,path}=track
      let hi=0
      while(hi<times.length-1&&times[hi]<t)hi++
      const lo=hi&&t<times[hi]?hi-1:hi
      const mix=lo===hi||track.step?0:(t-times[lo])/(times[hi]-times[lo])
      const a=nodes[track.node]
      if(path==='rotation')a.r.fromArray(values,lo*4).normalize().slerp(q.fromArray(values,hi*4).normalize(),mix)
      else if(path==='weights')for(let i=0;i<faces.length;i++){
        const start=values[lo*faces.length+i]
        faces[i]=start+(values[hi*faces.length+i]-start)*mix
      }
      else (path==='scale'?a.s:a.p).fromArray(values,lo*3).lerp(v.fromArray(values,hi*3),mix)
    }
    if(preview&&preview.face>=0&&preview.face<faces.length)faces[preview.face]=preview.amount
    updateNodes()
    for(const b of bones)b.matrix.multiplyMatrices(nodes[b.node].m,b.inverse)
    let index=0
    for(const [partIndex,part] of parts.entries()){
      const attachment=rigid[partIndex]
      const delta=attachment?.matrix.multiplyMatrices(attachment.node.m,attachment.inverse)
      const weights=part.weights
      for(let i=0;i<part.vertices!.length;i+=3){
        input.fromArray(rest,index*3)
        if(part.shapes)for(let f=0;f<faces.length;f++)if(faces[f])input.addScaledVector(v.fromArray(part.shapes[f],i),faces[f]/100)
        if(delta){
          input.sub(origin).multiplyScalar(extent).add(mid).applyMatrix4(delta)
          input.sub(mid).multiplyScalar(inv).add(origin).clampScalar(-12,12)
        }else if(weights){
          input.sub(origin).multiplyScalar(extent).add(mid)
          out.setScalar(0)
          let total=0
          for(let j=i/3*4,k=0;k<4;k++,j++){
            const pair=weights[j],w=pair%256
            if(!w)continue
            out.addScaledVector(v.copy(input).applyMatrix4(bones[pair>>8].matrix),w)
            total+=w
          }
          if(total)input.copy(out).multiplyScalar(1/total)
          input.sub(mid).multiplyScalar(inv).add(origin).clampScalar(-12,12)
        }
        position.setXYZ(index++,input.x,input.y,input.z)
      }
    }
    position.needsUpdate=true
    g.computeVertexNormals()
  }
  poses.set(g,run)
  run(0)
}
