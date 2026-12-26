import {defaultScene,descendants,newNode,validStudioScene,type SceneNode,type StudioScene} from './scene'

export const studioProducts={prefab:'3D object',material:'3D material',scene:'3D scene'} as const
export type StudioProduct=keyof typeof studioProducts
export const isStudioProduct=(value:unknown):value is StudioProduct=>
  value==='prefab'||value==='material'||value==='scene'
export type StudioPack={kind:StudioProduct;scene:StudioScene}
export type OwnedPack={offer:string;kind:StudioProduct;title:string;name:string;version:number}

const surface=({color,metal,rough,glow,texture}:SceneNode)=>({color,metal,rough,glow,texture})
export const licensed=(node:SceneNode)=>!!(node.license||node.materialLicense)
export const canPaint=(node:SceneNode)=>!['group','light','snow','fire'].includes(node.kind)

// Produce only the relevant geometry or surface, never scripts or a whole game revision.
export function packFromScene(scene:StudioScene,kind:StudioProduct,id?:string):StudioPack|undefined{
  if(!validStudioScene(scene)||!scene.nodes.length)return
  if(kind==='scene')return {kind,scene}
  const root=scene.nodes.find(n=>n.id===id)
  if(!root||licensed(root))return
  if(kind==='material'){
    if(!canPaint(root))return
    const sample={...newNode('box','sample'),...surface(root),name:root.name}
    return {kind,scene:{...defaultScene(),nodes:[sample]}}
  }
  // Preserve local offsets and hierarchy even if a child precedes its parent.
  const ids=descendants(scene.nodes,root.id)
  const nodes=[{...root,parent:'',x:0,z:0},...scene.nodes.filter(n=>n!==root&&ids.has(n.id))]
  if(nodes.every(n=>n.kind==='group'))return
  return {kind,scene:{...defaultScene(),nodes}}
}

export function withLicense(pack:StudioPack,offer:string):StudioPack{
  const key=pack.kind==='material'?'materialLicense':'license'
  return {kind:pack.kind,scene:{...pack.scene,nodes:pack.scene.nodes.map(n=>({...n,[key]:offer}))}}
}

export function insertPack(scene:StudioScene,selected:string,pack:StudioPack,replace=false){
  const source=pack.scene
  if(!validStudioScene(source)||!source.nodes.length)throw Error('This pack is incompatible with the current editor.')
  if(pack.kind==='material'){
    const target=scene.nodes.find(n=>n.id===selected)
    if(!target||!canPaint(target))throw Error('Select a solid object before applying this material.')
    const sample=source.nodes[0]
    const updated={...target,...surface(sample),materialLicense:sample.materialLicense}
    const next={...scene,nodes:scene.nodes.map(n=>n===target?updated:n)}
    if(!validStudioScene(next))throw Error('Free some scene space before applying a material.')
    return {scene:next,focus:selected}
  }
  if(replace&&pack.kind==='scene')return {scene:{...source,quality:scene.quality},focus:source.nodes[0].id}
  const used=new Set(scene.nodes.map(n=>n.id))
  const ids=new Map<string,string>()
  let index=0
  for(const node of source.nodes){
    let id=node.id
    while(used.has(id))id='asset_'+(++index)
    used.add(id)
    ids.set(node.id,id)
  }
  const nodes=source.nodes.map(node=>({...node,id:ids.get(node.id)!,parent:node.parent?ids.get(node.parent)!:''}))
  const next={...scene,nodes:[...scene.nodes,...nodes]}
  if(!validStudioScene(next))throw Error('The combined scene exceeds the editor limits. Free some space or use a smaller pack.')
  return {scene:next,focus:nodes[0].id}
}
