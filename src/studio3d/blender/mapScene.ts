import {mapObjects} from '../../arena/mapEdit'
import {arenaMap,laneNames} from '../../arena/world'
import type {ArenaSpec} from '../../arena/types'
import {newNode,sceneBytes,size,type SceneNode,type StudioScene} from '../scene'

// Turn the authored map into editable meshes without sending game code, heroes,
// match state or account data to a renderer. Coordinates match the viewport.
export function mapExports(spec:ArenaSpec,scene:StudioScene):StudioScene[]{
  const nodes:SceneNode[]=[]
  const unit=(v:number)=>+(v/20-25).toFixed(3)
  const ground={forest:'#446453',desert:'#b99466',ice:'#82a4c5',volcanic:'#684549',neon:'#303357'}[spec.theme]
  nodes.push({...newNode('box','arena'),name:'Ground',color:ground,w:50,d:50,h:.45,y:-.45})
  nodes.push({...newNode('water','river'),name:'River',color:'#42a5d9',w:3.1,h:.06,d:70,ry:45,glow:.12})
  const names=laneNames(spec)
  for(const [i,path] of arenaMap(spec).paths.entries())for(let j=1;j<path.length;j++){
    const a=path[j-1],b=path[j],dx=b.x-a.x,dz=b.y-a.y
    nodes.push({...newNode('box','lane_'+i+'_'+j),name:names[i]+' lane '+j,color:'#d3c7a8',texture:'stone',
      w:2.35,h:.1,d:+(Math.hypot(dx,dz)/20+.08).toFixed(3),ry:+(Math.atan2(dx,dz)*180/Math.PI).toFixed(3),
      x:unit((a.x+b.x)/2),z:unit((a.y+b.y)/2)})
  }
  for(const {kind,id,label,x,y} of mapObjects(spec)){
    if(kind==='waypoint')continue
    const tint=id.split('-')[1]==='0'?'#4ed7ee':'#f27192'
    const props={
      tree:['tree',1.7,3.5,spec.theme==='ice'?'#43838b':'#346b50'],
      rock:['rock',1.5,1.14,'#757886'],
      tower:['tower',1.8,3.8,tint],
      core:['tower',3.2,5.2,tint],
      camp:['fire',1.7,1.25,'#ff7f33'],
      shop:['cylinder',1.65,1.6,'#ffd278'],
    } as const
    const [shape,w,h,color]=props[kind]
    nodes.push({...newNode(shape,id.replaceAll('-','_')),name:label,x:unit(x),z:unit(y),w,d:w,h,color})
  }
  // Dense arenas can exceed one kit's 64-node/24 KiB limit. Split in world
  // space, preserving each object's name and position for Blender's Append.
  const pages:StudioScene[]=[{...scene,nodes:[]}]
  for(const node of nodes){
    const page=pages[pages.length-1]
    if(page.nodes.length===64||size(page)+size(node)+1>sceneBytes)pages.push({...scene,nodes:[node]})
    else page.nodes.push(node)
  }
  return pages
}
