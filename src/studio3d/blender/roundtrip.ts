import {Color,Euler,Matrix4,Vector3} from 'three'
import {editMap,mapObjects} from '../../arena/mapEdit'
import {validArena} from '../../arena/spec'
import {natural} from '../../arena/visualEdits'
import type {ArenaSpec,Terrain} from '../../arena/types'
import {sceneIssue,type StudioScene} from '../scene'
import type {FieldRoot,FieldCapture,XYZ} from './field'
import type {BlendObject,BlendFile} from './readBlend'

export type MapReview={arena:ArenaSpec,scene:StudioScene,focus:string,changes:string[],notes:string[]}

// Bind the scene to the map it came from, including edits that are still only
// in undo history. A stamp is a stale-edit guard, never proof of ownership.
export async function fieldIdentity(arena:ArenaSpec,scene:StudioScene){
  const {art,theme,weather,timeOfDay,meshEdits,visualEdits,sculpt,removed,terrain}=arena
  const data=JSON.stringify([2,mapObjects(arena),theme,art,weather,timeOfDay,meshEdits,visualEdits,sculpt,removed,terrain,scene],
    (_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))
  return Array.from(new Uint8Array(bytes,0,16),(n,i)=>([4,6,8,10].includes(i)?'-':'')+n.toString(16).padStart(2,'0')).join('')
}
export function verifyStamp(file:BlendFile,identity:string){
  const stamps=file.objects.filter(o=>o.name.startsWith('JC@'))
  if(stamps.length!==1||stamps[0].name!=='JC@'+identity)
    throw Error('Different map or version. Open the draft you exported, or download a fresh copy. Keep the Map identity collection.')
}

const round=(v:number)=>Math.round(v*10000)/10000
const different=(a:number[],b:number[])=>a.some((v,i)=>Math.abs(v-b[i])>.00004)
const rgb=(color:number[])=>new Color().setRGB(color[0],color[1],color[2])
const hex=(color:Color)=>'#'+color.getHexString()
const feature=(kind:string):kind is Terrain['kind']=>['rock','tree','camp','shop'].includes(kind)
function transform(o:BlendObject,root:FieldRoot){
  const [x,y,z]=o.location
  const delta=[x-root.p[0],z-root.p[1],-y-root.p[2]].map(round) as XYZ
  const scale:XYZ=[round(o.scale[0]),round(o.scale[2]),round(o.scale[1])]
  const rotation=new Matrix4().makeRotationX(-Math.PI/2)
    .multiply(new Matrix4().makeRotationFromEuler(new Euler(...o.rotation,'ZYX')))
    .multiply(new Matrix4().makeRotationX(Math.PI/2))
  const e=new Euler().setFromRotationMatrix(rotation,'XYZ')
  const rot:XYZ=[round(e.x),round(e.y),round(e.z)]
  const r=root.r??natural.r
  const turned=different(rotation.elements,new Matrix4().makeRotationFromEuler(new Euler(...r)).elements)
  const color=hex(rgb(o.color))
  const styled=turned||different(scale,root.s??natural.s)||color!==(root.color??natural.color)||delta[1]!==0
  return {delta,scale,rot:turned?rot:r,turned,color,styled,moved:!!(delta[0]||delta[2])}
}
function floats(text:string){
  const raw=atob(text),data=new Uint8Array(raw.length)
  for(let i=0;i<data.length;i++)data[i]=raw.charCodeAt(i)
  return new Float32Array(data.buffer)
}

// Expand only the edited root, in the writer's original vertex order. Convert
// Blender Z-up to game Y-up and undo each part's local bind transform.
function sculpt(arena:ArenaSpec,root:FieldRoot,obj:BlendObject,field:FieldCapture){
  const vertices=obj.vertices!
  let start=0,count=0
  const ground=root.id==='ground'
  const key=(x:number,z:number)=>Math.round(x/5)+','+Math.round(z/5)
  const heights=new Map((arena.sculpt??[]).map(p=>[key(p[0],p[1]),p]))
  const fort={...arena.meshEdits?.[root.id]}
  for(const item of field.instances){
    if(item.root!==root.id)continue
    const mesh=field.meshes[item.mesh],positions=floats(mesh.pos),part=mesh.name
    if(!ground&&part!=='bastion'&&part!=='keystone')throw Error('Unsupported mesh part in '+root.name+'.')
    if(start+positions.length>vertices.length)throw Error('Keep the original vertex count on '+root.name+'.')
    const index=part as keyof typeof fort
    const edits=new Map((fort[index]??[]).map(p=>[p[0],p]))
    const inverse=new Matrix4().fromArray(item.m).invert(),v=new Vector3()
    for(let i=0;i<positions.length;i+=3){
      const j=start+i
      v.set(vertices[j],vertices[j+2],-vertices[j+1]).applyMatrix4(inverse)
      const dx=(v.x-positions[i])*20,dy=(v.y-positions[i+1])*20,dz=(v.z-positions[i+2])*20
      if(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz))<.001)continue
      if(ground){
        if(Math.abs(dx)>.001||Math.abs(dz)>.001)throw Error('Move Ground vertices vertically only (Blender Z).')
        const x=round(positions[i]*20+500),z=round(positions[i+2]*20+500),k=key(x,z)
        const h=round((heights.get(k)?.[2]??0)+dy)
        if(Math.abs(h)>24)throw Error('Keep the terrain within 1.2 m of its original height.')
        if(Math.abs(h)<.001)heights.delete(k)
        else heights.set(k,[x,z,h])
      }else{
        const n=i/3,p=edits.get(n)??[n,0,0,0]
        const d=[round(p[1]+dx),round(p[2]+dy),round(p[3]+dz)] as XYZ
        if(d.some(v=>Math.abs(v)>90))throw Error('Keep tower and core vertex edits within 4.5 m on each axis.')
        if(d.every(v=>Math.abs(v)<.001))edits.delete(n)
        else edits.set(n,[n,...d])
      }
      count++
    }
    if(!ground){
      if(edits.size)fort[index]=[...edits.values()]
      else delete fort[index]
    }
    start+=positions.length
  }
  if(start!==vertices.length)throw Error('Keep the original vertices on '+root.name+'.')
  if(ground){
    if(heights.size)arena.sculpt=[...heights.values()]
    else delete arena.sculpt
  }else{
    arena.meshEdits={...arena.meshEdits}
    if(Object.keys(fort).length)arena.meshEdits[root.id]=fort
    else delete arena.meshEdits[root.id]
    if(!Object.keys(arena.meshEdits).length)delete arena.meshEdits
  }
  return count
}

export function reviewMap(original:ArenaSpec,layer:StudioScene,field:FieldCapture,file:BlendFile):MapReview{
  let arena={...original},focus=''
  const scene={...layer,nodes:layer.nodes.slice()},changes:string[]=[],notes=new Set<string>()
  const tagged=new Map<string,BlendObject[]>()
  const ids=new Set(field.roots.map(r=>r.id))
  for(const obj of file.objects){
    if(!obj.id)continue
    if(!ids.has(obj.id))throw Error('Unrecognized map ID on '+obj.name+'. Keep the original custom properties.')
    const list=tagged.get(obj.id)??[]
    list.push(obj);tagged.set(obj.id,list)
  }
  if(!tagged.has('ground'))throw Error('Keep the original Ground mesh and map collections.')
  for(const root of field.roots){
    const {kind,id,name}=root,objects=tagged.get(id)??[]
    if(objects.length===0){
      if(!feature(kind)||id.startsWith('studio:'))throw Error('Restore '+name+' before importing. Only trees, rocks, shops and camps can be removed here.')
      arena=editMap(arena,{op:'remove',id})
      changes.push('Remove '+name)
      continue
    }
    if(objects.length>1){
      if(!feature(kind)||id.startsWith('studio:'))throw Error('Only duplicate trees, rocks, shops and camps. Check '+name+'.')
      objects.sort((a,b)=>Number(b.name===name)-Number(a.name===name))
    }
    for(const [i,o] of objects.entries()){
      if(o.kind!==kind)throw Error('Restore the original map properties of '+name+'.')
      if(o.parent!==(root.parent?tagged.get(root.parent)?.[0]?.name:null))throw Error('Keep the original parent of '+name+'.')
      if(o.unsupported.length)throw Error(name+' uses '+o.unsupported.join(', ')+'. Use XYZ rotation and direct edits.')
      if(o.topologyChanged)throw Error('Topology changed on '+name+'. Keep the original faces and vertex order.')
      if(o.materialColor&&hex(rgb(o.materialColor))!=='#ffffff')notes.add('Material changes stay in Blender. Use Object Color to tint an object.')
      if(o.meshChanged&&o.vertices){
        if(['ground','tower','core'].includes(kind)&&!id.startsWith('studio:')){
          const n=sculpt(arena,root,o,field)
          if(n){
            if(kind!=='ground')focus=id
            changes.push(name+' · '+n+(n===1?' edited vertex':' edited vertices'))
          }
        }else notes.add(name+' · only object transforms and tint can be imported.')
      }
      const {delta,rot,turned,color,scale,styled,moved}=transform(o,root)
      if(!moved&&!styled&&!i)continue
      if(kind==='ground')throw Error('Edit Ground vertices along Z in Edit Mode. Leave its object transform unchanged.')
      if(id.startsWith('studio:')){
        const at=scene.nodes.findIndex(n=>'studio:'+n.id===id)
        const n=scene.nodes[at]
        if(n.poses?.length)throw Error('Edit the keyframes of '+name+' in Studio first.')
        if(kind==='group'&&different(scale,natural.s))throw Error('Scale group members individually.')
        const [rx,ry,rz]=turned?rot.map(r=>round(r*180/Math.PI)):[n.rx,n.ry,n.rz]
        scene.nodes[at]={...n,x:round(n.x+delta[0]),y:round(n.y+delta[1]),z:round(n.z+delta[2]),rx,ry,rz,
          w:round(n.w*scale[0]),h:round(n.h*scale[1]),d:round(n.d*scale[2]),color:hex(new Color(n.color).multiply(rgb(o.color)))}
        changes.push('Update layer '+name)
        continue
      }
      let dest=id
      if(moved||i){
        const x=Math.round(o.location[0]*20+500),y=Math.round(-o.location[1]*20+500)
        try{
          arena=editMap(arena,i&&feature(kind)?{op:'add',kind,x,y}:{op:'move',id,x,y})
        }catch(e){throw Error(name+' · '+(e as Error).message)}
        if(feature(kind))dest=kind+'-'+x+'-'+y
        changes.push((i?'Add ':'Move ')+name+' to '+x+', '+y)
      }
      if(kind==='waypoint'){
        if(styled)notes.add('Lane bends only use their horizontal position.')
      }else if(styled||i){
        const height=round((original.visualEdits?.[id]?.height??0)+delta[1])
        if(Math.abs(height)>5||scale.some(x=>x<.1||x>4))throw Error(name+' · use a scale from 0.1 to 4 and a height offset within 5 m.')
        const style={r:rot,s:scale,height,color}
        const styles={...arena.visualEdits,[dest]:style}
        if(!different(rot,natural.r)&&!different(scale,natural.s)&&height===0&&color===natural.color)delete styles[dest]
        if(Object.keys(styles).length)arena.visualEdits=styles
        else delete arena.visualEdits
        changes.push('Restyle '+name)
      }
      focus=dest
    }
  }
  const present=new Set(mapObjects(arena).map(o=>o.id))
  for(const root of field.roots){
    if(feature(root.kind)&&!root.id.startsWith('studio:')&&!present.has(root.id)){
      const first=tagged.get(root.id)?.[0]
      if(first&&!transform(first,root).moved)throw Error('This layout would hide '+root.name+'. Leave space near the lanes and structures.')
    }
  }
  const problem=sceneIssue(scene)
  if(problem)throw Error(problem)
  if(!validArena(arena))throw Error('Invalid layout or too many edits. Keep up to 1,400 terrain and 1,400 structure vertices per map.')
  return {arena,scene,focus,changes,notes:[...notes]}
}
