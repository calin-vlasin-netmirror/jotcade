import {
  DynamicDrawUsage, Frustum, InstancedMesh, Matrix4, Mesh, Sphere,
  type Object3D, type PerspectiveCamera, type Scene,
} from 'three'
import { generatedModel, disposeModel, poseModel } from '../../game3d/generatedModel'
import type { LoadedArtwork } from '../../loadArtwork'
import type { ModelSpec } from '../../modelSpec'
import type { ModelTargets } from '../modelTargets'
import { paintedSurface } from '../../graphics/paintedSurface'
import { maxDrawCommands } from './api'

const slots=['modelHero','modelEnemy','modelProp'] as const

// Batch each articulated part across all calls of the same kind. Geometry,
// poses and lighting are shared, transforms follow each script command.
export function modelBatches(world:Scene,camera:PerspectiveCamera){
  const {material,enable}=paintedSurface()
  const frustum=new Frustum(),matrix=new Matrix4(),bounds=new Sphere()
  function build(kind:string,spec:ModelSpec){
    const root=generatedModel(spec)
    const animated=!!spec.rig||kind==='hero'||kind==='robot'||kind==='enemy'
    // The car's scripted origin is just above its axles. Other models are
    // centered on the supplied point, including floating pickups.
    const origin=kind==='car'?.196:root.userData.height*.5
    const parts=root.children.map(joint=>{
      if(!(joint instanceof Mesh))throw Error('Expected a model mesh')
      const batch=new InstancedMesh(joint.geometry,joint.geometry.attributes.surface?joint.material:material,maxDrawCommands)
      batch.instanceMatrix.setUsage(DynamicDrawUsage)
      batch.castShadow=batch.receiveShadow=true
      batch.frustumCulled=false
      world.add(batch)
      return {joint,batch}
    })
    return {
      start(t:number){
        if(animated)poseModel(root,t,kind==='enemy'?.35:0)
        for(const {joint,batch} of parts){
          joint.updateMatrix()
          batch.count=0
        }
      },
      put(parent:Object3D){
        const size=parent.scale.y
        parent.position.y-=origin*size
        bounds.center.copy(parent.position)
        bounds.center.y+=root.userData.height*.5*size
        bounds.radius=size
        if(!frustum.intersectsSphere(bounds))return
        // Free models face -Z, while generated characters face +Z.
        parent.rotation.y+=Math.PI
        parent.updateMatrix()
        for(const {joint,batch} of parts){
          matrix.multiplyMatrices(parent.matrix,joint.matrix)
          batch.setMatrixAt(batch.count++,matrix)
        }
      },
      finish(){
        for(const {batch} of parts){
          batch.visible=batch.count>0
          if(!batch.visible)continue
          const attr=batch.instanceMatrix
          attr.clearUpdateRanges()
          attr.addUpdateRange(0,batch.count*attr.itemSize)
          attr.needsUpdate=true
        }
      },
      dispose(){
        for(const {batch} of parts){world.remove(batch);batch.dispose()}
        disposeModel(root)
      },
    }
  }
  const models=new Map<string,ReturnType<typeof build>>()
  let lastArt:LoadedArtwork|undefined,lastTargets:ModelTargets|undefined
  function clear(){
    for(const model of models.values())model.dispose()
    models.clear()
  }
  function start(art?:LoadedArtwork,targets?:ModelTargets,t=0,detailed=false){
    enable(detailed)
    // Gallery covers reuse a single scene. Drop all previous GPU buffers
    // when the active project changes, even if this card has no models.
    if(art!==lastArt||targets!==lastTargets){
      clear()
      lastArt=art;lastTargets=targets
      for(const slot of slots){
        const spec=art?.[slot],kind=targets?.[slot]
        if(spec&&kind)models.set(kind,build(kind,spec))
      }
    }
    if(!models.size)return
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const model of models.values())model.start(t)
  }
  return {models,start,finish(){for(const model of models.values())model.finish()},dispose(){
    clear()
    material.dispose()
  }}
}
