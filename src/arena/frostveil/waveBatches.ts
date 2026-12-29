import {DynamicDrawUsage,Frustum,InstancedMesh,Matrix4,type BufferGeometry,type Camera,type Mesh,type Scene} from 'three'

type Wave={mesh:InstancedMesh;members:Mesh[]}

// Rigid footmen of one kind and side share an instanced draw. Keep each
// actor's pose and interpolation independent, then upload its world matrix.
// Ownership of the geometry and shared enamel stays with makeUnitVisual.
export function waveBatches(scene:Scene){
  const waves=new Map<BufferGeometry,Wave>()
  const frustum=new Frustum(),projection=new Matrix4()
  function release(wave:Wave){
    wave.mesh.removeFromParent()
    wave.mesh.dispose()
  }
  function create(body:Mesh,count:number){
    const mesh=new InstancedMesh(body.geometry,body.material,Math.max(8,2**Math.ceil(Math.log2(count))))
    mesh.name='Arena footmen'
    mesh.receiveShadow=body.receiveShadow
    mesh.castShadow=body.castShadow
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    scene.add(mesh)
    return mesh
  }
  return {
    begin(camera:Camera){
      camera.updateMatrixWorld()
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      for(const wave of waves.values())wave.members.length=0
    },
    add(body:Mesh){
      let wave=waves.get(body.geometry)
      if(!wave){
        wave={mesh:create(body,1),members:[]}
        waves.set(body.geometry,wave)
      }
      wave.members.push(body)
    },
    flush(){
      for(const [geometry,wave] of waves){
        const {members}=wave
        if(!members.length){release(wave);waves.delete(geometry);continue}
        if(members.length>wave.mesh.instanceMatrix.count){
          release(wave)
          wave.mesh=create(members[0],members.length)
        }
        const {mesh}=wave
        let n=0
        for(const body of members){
          body.updateWorldMatrix(true,false)
          if(frustum.intersectsObject(body))mesh.setMatrixAt(n++,body.matrixWorld)
        }
        mesh.visible=n>0
        mesh.count=n
        if(n){
          const attr=mesh.instanceMatrix
          attr.clearUpdateRanges()
          attr.addUpdateRange(0,n*attr.itemSize)
          attr.needsUpdate=true
        }
      }
    },
    dispose(){for(const wave of waves.values())release(wave);waves.clear()}
  }
}
