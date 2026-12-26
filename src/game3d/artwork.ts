import { Mesh, RepeatWrapping, SRGBColorSpace, Texture, type Group, type ShaderMaterial } from 'three'
import type { ModelSpec } from '../modelSpec'
import { articulated } from './promptSkin'
import { generatedModel } from './generatedModel'

// One geometry per joint per scene. Clones share those buffers and the scene
// shader, but their transforms (including the walk cycle) stay independent.
export function modelCopies(spec:ModelSpec|undefined,material:ShaderMaterial){
  if(!spec)return
  // Keep a small cast independently posed. Larger crowds reuse a bounded
  // set of phases, so adding 80 guards does not allocate 80 texture atlases.
  if(spec.rig||articulated(spec)){
    const triangles=spec.parts.reduce((n,p)=>n+(p.vertices?p.vertices.length/9:144),0)
    const count=Math.min(8,Math.floor(24000/triangles))
    const templates:Group[]=[]
    let index=0
    return ()=>{
      if(templates.length<count){
        const root=generatedModel(spec,material)
        templates.push(root)
        return root
      }
      const base=templates[index++%count]
      for(const mesh of base.children)if(mesh instanceof Mesh)mesh.geometry.userData.sharedRig=true
      // Cloning from a moving actor must not inherit its current position.
      const copy=base.clone()
      copy.position.set(0,0,0)
      copy.rotation.set(0,0,0)
      copy.scale.setScalar(1)
      copy.visible=true
      return copy
    }
  }
  let template:Group|undefined
  return ()=>(template??=generatedModel(spec,material)).clone()
}

// Treat a generated landscape as a full-bleed backdrop, not an equirectangular
// skybox. Keep the central crop identical in the gallery and live player.
export function backdropMap(image:HTMLImageElement,aspect:number){
  const map=new Texture(image)
  const ratio=image.naturalWidth/image.naturalHeight
  map.repeat.set(Math.min(1,aspect/ratio),Math.min(1,ratio/aspect))
  map.offset.set((1-map.repeat.x)/2,(1-map.repeat.y)/2)
  map.colorSpace=SRGBColorSpace
  map.needsUpdate=true
  return map
}

export function surfaceMap(image:HTMLImageElement){
  const map=new Texture(image)
  map.wrapS=map.wrapT=RepeatWrapping
  map.anisotropy=4
  map.needsUpdate=true
  return map
}
