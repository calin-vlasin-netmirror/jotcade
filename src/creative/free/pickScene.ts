import {Box3,Euler,Matrix4,PerspectiveCamera,Plane,Quaternion,Raycaster,Vector2,Vector3} from 'three'
import type {CreativeProject} from '../types'
import type {DrawCommand} from './api'
import {createFree,type FreeSnapshot,type Origin} from './game'
import {paintSlot,paletteHeader,paletteOf} from './palette'
import {bounded as n} from './drawing'
import {library} from '../../models3d/library'

export type Point={x:number;y:number}
export type Region=Point&{w:number;h:number}
type Spatial={box:Box3;matrix:Matrix4}
export type Selection={index:number}|{area:Region}|{group:number[]}
export type Pick={
  index:number;name:string;op:string;at:number[];bounds:Region;model?:Spatial;slot?:ReturnType<typeof paintSlot>
}
export type Opening=ReturnType<typeof pickScene>
const ndc=(p:Point)=>new Vector2(p.x/480-1,1-p.y/270)
const pixel=(pos:Vector3)=>({x:(pos.x+1)*480,y:(1-pos.y)*270})
const onscreen=({x,y,w,h}:Region)=>w>0&&h>0&&x+w>=0&&y+h>=0&&x<=960&&y<=540
const inRect=(point:Point,r:Region)=>point.x>=r.x&&point.x<=r.x+r.w&&point.y>=r.y&&point.y<=r.y+r.h
export const midpoint=(r:Region)=>({x:r.x+r.w/2,y:r.y+r.h/2})
export const round=(v:number)=>Math.round(v*100)/100
export function region(a:Point,b:Point):Region {
  return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}
}
export function cropped({x,y,w,h}:Region){
  const left=Math.max(0,x),top=Math.max(0,y)
  return {x:left,y:top,w:Math.max(0,Math.min(x+w,960)-left),h:Math.max(0,Math.min(y+h,540)-top)}
}

function cameraFor(draw:DrawCommand[]){
  const a=draw.findLast(c=>c.op==='camera')?.args??[0,9,13,0,0,0]
  const camera=new PerspectiveCamera(Math.max(10,n(a[6],135,55)),16/9,.035,2000)
  camera.position.set(n(a[0]),n(a[1]),n(a[2]))
  camera.lookAt(n(a[3]),n(a[4]),n(a[5]))
  camera.updateMatrixWorld(true)
  return camera
}

function flatBounds({op,args:a}:DrawCommand){
  const x=n(a[0]),y=n(a[1])
  if(op==='rect')return region({x,y},{x:x+n(a[2]),y:y+n(a[3])})
  if(op==='circle'){
    const r=Math.abs(n(a[2]))
    return {x:x-r,y:y-r,w:2*r,h:2*r}
  }
  if(op==='sprite'){
    const size=Math.abs(n(a[3],1920))
    return {x:y-size/2,y:n(a[2])-size/2,w:size,h:size}
  }
  if(op==='triangle'){
    const xs=[x,n(a[2]),n(a[4])],ys=[y,n(a[3]),n(a[5])]
    return region({x:Math.min(...xs),y:Math.min(...ys)},{x:Math.max(...xs),y:Math.max(...ys)})
  }
  if(op==='line'){
    const r=Math.max(4,n(a[5],960,2)/2)
    const b=region({x,y},{x:n(a[2]),y:n(a[3])})
    return {x:b.x-r,y:b.y-r,w:b.w+2*r,h:b.h+2*r}
  }
}
function flatHit(item:Pick,c:DrawCommand,p:Point){
  if(!inRect(p,item.bounds))return false
  const a=c.args
  if(c.op==='circle')return Math.hypot(p.x-n(a[0]),p.y-n(a[1]))<=item.bounds.w/2
  if(c.op==='line'){
    const x=n(a[0]),y=n(a[1]),dx=n(a[2])-x,dy=n(a[3])-y
    const t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.y-y)*dy)/(dx*dx+dy*dy||1)))
    return Math.hypot(p.x-x-dx*t,p.y-y-dy*t)<=Math.max(4,n(a[5],960,2)/2)
  }
  if(c.op==='triangle'){
    const edges=[0,2,4].map(k=>(n(a[(k+2)%6])-n(a[k]))*(p.y-n(a[k+1]))-(n(a[(k+3)%6])-n(a[k+1]))*(p.x-n(a[k])))
    return edges.every(e=>e<=0)||edges.every(e=>e>=0)
  }
  return true
}

// Authoring proxies use the same view, Y-X-Z orientation and command scale
// as scene.ts. A proxy identifies the whole character, never a rig submesh.
function spatial({op,args:a}:DrawCommand,camera:PerspectiveCamera){
  if(!['model','box','cylinder','cone','sphere'].includes(op))return
  const model=op==='model',cube=op==='box',size=n(a[model?4:3],10000)
  const known=model?library[String(a[0])]?.box:undefined
  const w=cube?size:known?size*known[0]:model?size*1.13:size*2
  const h=known?size*known[1]:model?size*1.3:op==='sphere'?w:n(a[4],10000),d=cube?n(a[5],10000):known?size*known[2]:w
  if(Math.min(w,h,d)<.00001)return
  const start=model?1:0,pos=new Vector3(n(a[start]),n(a[start+1])-(known?(1-known[1])*size/2:0),n(a[start+2]))
  const k=cube?7:6
  const rotation=new Euler(model?0:n(a[k+1]),n(a[k]),model?0:n(a[k+2]),'YXZ')
  const matrix=new Matrix4().compose(pos,new Quaternion().setFromEuler(rotation),new Vector3(1,1,1))
  const box=new Box3(new Vector3(-w/2,-h/2,-d/2),new Vector3(w/2,h/2,d/2))
  const points:Point[]=[]
  for(let i=0;i<8;i++){
    const q=new Vector3(i&1?w:-w,i&2?h:-h,i&4?d:-d).multiplyScalar(.5).applyMatrix4(matrix).project(camera)
    if(q.z>=-1&&q.z<=1)points.push(pixel(q))
  }
  if(!points.length)return
  const xs=points.map(v=>v.x),ys=points.map(v=>v.y)
  return {bounds:region({x:Math.min(...xs),y:Math.min(...ys)},{x:Math.max(...xs),y:Math.max(...ys)}),
    model:{box,matrix},at:pos.toArray()}
}

// The renderer measures the real glyphs. An estimate is enough to tap a label.
function labelBounds({args:a}:DrawCommand){
  const size=n(a[3],400,24),w=Math.max(size,String(a[0]).length*size*.56),align=a[5]??'left'
  return {x:n(a[1])-(align==='center'?w/2:align==='right'?w:0),y:n(a[2])-size*.9,w,h:size*1.15}
}

/** The parts of the opening frame, or of one moment of a round when its state is given. */
export function pickScene(project:CreativeProject,snapshot?:FreeSnapshot,labels=false){
  if(!project.format)throw Error('Choose a programmable 2D or 3D project.')
  const file=project.scripts.find(s=>s.id==='draw')
  if(!file)throw Error('The project needs a draw file.')
  const palette=paletteOf(file.source)
  if(file.source.startsWith(paletteHeader)&&!palette)throw Error('Check the palette in Project files before editing.')
  const origins:Origin[]=[]
  const frame=createFree(project,'',snapshot,false,false,labels?origins:undefined).frame()
  const raw=palette?createFree({...project,scripts:project.scripts.map(s=>s!==file?s:{...s,source:s.source.slice(s.source.indexOf('\n')+1)})},'',snapshot).frame():frame
  const camera=project.format==='3d'?cameraFor(frame.commands):undefined
  const items:Pick[]=[]
  for(const [index,c] of frame.commands.entries()){
    const slot=paintSlot(raw.commands[index]),name=slot?.name??(c.op==='sprite'||c.op==='model'?String(c.args[0]):c.op)
    const solid=camera&&spatial(c,camera)
    const bounds=solid?.bounds??flatBounds(c)??(labels&&c.op==='text'?labelBounds(c):undefined)
    if(!bounds||!onscreen(bounds))continue
    const center=midpoint(bounds)
    items.push({index,name,op:c.op,slot,bounds,at:solid?.at??[center.x,center.y],model:solid?.model})
  }
  return {project,frame,raw,items,camera,palette,snapshot,labels,origins}
}

export function hit(scene:Opening,p:Point){
  let nearest:number|undefined,best=Infinity
  const ray=new Raycaster()
  if(scene.camera)ray.setFromCamera(ndc(p),scene.camera)
  for(const item of scene.items.slice().reverse()){
    if(!item.model){
      if(flatHit(item,scene.frame.commands[item.index],p))return item.index
      continue
    }
    if(!inRect(p,item.bounds))continue
    const {matrix,box}=item.model
    const local=ray.ray.clone().applyMatrix4(matrix.clone().invert())
    const point=local.intersectBox(box,new Vector3())
    if(!point)continue
    const distance=point.applyMatrix4(matrix).distanceTo(ray.ray.origin)
    if(distance<best){nearest=item.index;best=distance}
  }
  return nearest
}

const ground=new Plane(new Vector3(0,1,0),0)
export function anchor(scene:Opening,p:Point){
  if(!scene.camera)return [round(p.x),round(p.y)]
  const ray=new Raycaster()
  ray.setFromCamera(ndc(p),scene.camera)
  const at=ray.ray.intersectPlane(ground,new Vector3())
  if(!at||at.distanceTo(ray.ray.origin)>1500)return
  return [round(at.x),0,round(at.z)]
}

export function around(all:Region[]){
  if(!all.length)return
  const x=Math.min(...all.map(r=>r.x)),y=Math.min(...all.map(r=>r.y))
  return {x,y,w:Math.max(...all.map(r=>r.x+r.w))-x,h:Math.max(...all.map(r=>r.y+r.h))-y}
}
export function members(scene:Opening,selection?:Selection){
  if(!selection)return []
  if('index' in selection)return scene.items.filter(p=>p.index===selection.index)
  if('group' in selection)return scene.items.filter(p=>selection.group.includes(p.index))
  return scene.items.filter(p=>inRect(midpoint(p.bounds),selection.area))
}
export function focus(scene:Opening,selection?:Selection){
  if(!selection)return
  if('area' in selection)return selection.area
  if('group' in selection)return around(members(scene,selection).map(p=>cropped(p.bounds)))
  const item=scene.items.find(p=>p.index===selection.index)
  return item&&cropped(item.bounds)
}
export function targetBrief(scene:Opening,selection:Selection|undefined,text:string){
  const info=focus(scene,selection)
  if(!info||!selection)return text.trim()
  const objects=members(scene,selection)
  const space=scene.camera?'world x,y,z':'screen x,y'
  const list=objects.slice(0,4).map(item=>{
    const itemSpace=item.model?space:'screen x,y'
    const color=paintSlot(scene.frame.commands[item.index])?.color
    return item.name+' ('+itemSpace+' '+item.at.map(round).join(', ')+(color?', '+color:'')+')'
  })
  const center=anchor(scene,midpoint(info))
  const region='area' in selection?'Region in 960×540 pixels ['+[info.x,info.y,info.w,info.h].map(round).join(', ')+'] (x,y,w,h). '+
    (center&&scene.camera?'Ground center at ['+center.join(', ')+']. ':''):''
  return text.trim()+'\n\nOpening frame selection. '+region+list.join(' · ')+
    (objects.length>4?' and '+(objects.length-4)+' more.':'')+' Keep unrelated objects and rules unchanged.'
}
