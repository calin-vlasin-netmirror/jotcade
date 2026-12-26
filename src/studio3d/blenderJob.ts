import {validStudioScene, type StudioScene} from './scene'

export type BlenderJob={
  version:1
  selected:string // '' exports every visible root. Otherwise export the selected subtree in local space.
  quality:'mobile'|'studio'
  animate:boolean
  scene:StudioScene
}
export const blenderJobBytes=28*1024
export const blenderMeshBytes=4*1024*1024
export function validBlenderJob(value:unknown):value is BlenderJob {
  const job=value as BlenderJob
  if(!job || typeof job!=='object'||Array.isArray(job)||Object.keys(job).length!==5||
     job.version!==1||typeof job.animate!=='boolean'||!['mobile','studio'].includes(job.quality)||
     typeof job.selected!=='string'||!validStudioScene(job.scene))return false
  if(job.selected&&!job.scene.nodes.some(n=>n.id===job.selected))return false
  return exportedNodes(job).some(node=>!['light','group'].includes(node.kind)) &&
    new TextEncoder().encode(JSON.stringify(value)).length<=blenderJobBytes
}

export function exportedNodes({scene,selected}:BlenderJob) {
  const nodes=new Map(scene.nodes.map(n=>[n.id,n]))
  return scene.nodes.filter(n=>{
    let item:typeof n|undefined=n
    while(item){
      if(item.hidden)return false
      if(item.id===selected)return true
      item=nodes.get(item.parent)
    }
    return !selected
  })
}
