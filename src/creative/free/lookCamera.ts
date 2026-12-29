import type {AnyNode as Node} from 'acorn'
import {Euler,Vector3} from 'three'
import type {CreativeProject} from '../types'
import type {DrawCommand} from './api'
import {controlGuide,pointer} from './controlGuide'
import {createFree} from './game'

type Token={start:number;end:number;minus?:number;value:number}
type Call=Extract<Node,{type:'CallExpression'}>
export type ViewChange={orbit:number;elevation:number;zoom:number}
export const originalView:ViewChange={orbit:0,elevation:0,zoom:100}
export type CameraView={
  coordinates:Token[];target:Vector3;distance:number;fov:number;heading:number;pitch:number
  low:number;high:number;corners:Vector3[]
}
const rad=Math.PI/180

// Retain comments, whitespace and grouping around literals. A unary minus
// gets its own token so changing the sign need not replace an expression.
function numeric(node:Node):Token|undefined{
  const minus=node.type==='UnaryExpression'&&node.operator==='-'?node.start:undefined
  const num=minus!==undefined&&node.type==='UnaryExpression'?node.argument:node
  if(num.type!=='Literal'||typeof num.value!=='number'||!Number.isFinite(num.value)||Math.abs(num.value)>100000)return
  return {start:num.start,end:num.end,minus,value:minus===undefined?num.value:-num.value}
}

// Bounds at tick zero only. Include material blocks and rotated geometry.
// Use conservative envelopes for built-in models. HUD and sky are in screen
// space. Imported scenery or streamed terrain cannot be fitted this way.
function openingBounds(commands:DrawCommand[],target:Vector3){
  const corners:Vector3[]=[]
  for(const {op,args} of commands){
    if(op==='streamWorld')return []
    if(!['box','model','cone','cylinder','sphere'].includes(op))continue
    const model=op==='model'
    const [x,y,z,size,h,d]=args.slice(model?1:0).map(Number)
    const width=op==='box'?size:size*2
    const height=model||op==='sphere'?width:h
    const depth=op==='box'?d:width
    if(Math.min(width,height,depth)<=0)continue
    // The square envelope of a model covers it at any yaw.
    const at=op==='box'?7:6,turn=(k:number)=>model?0:Number(args[at+k]??0)
    const rotation=new Euler(turn(1),turn(0),turn(2),'YXZ')
    const center=new Vector3(x,y,z).sub(target)
    for(let n=0;n<8;n++){
      const point=new Vector3(n&1?width:-width,n&2?height:-height,n&4?depth:-depth)
      corners.push(point.multiplyScalar(.5).applyEuler(rotation).add(center))
    }
  }
  return corners
}

export function inspectCamera(project:CreativeProject,call:Call,opening?:DrawCommand[]):{camera?:CameraView;cameraNote?:string}{
  if(project.format!=='3d'||call.arguments.length<6||call.arguments.length>7)return {}
  const coordinates=call.arguments.map(numeric)
  if(!coordinates.every((v):v is Token=>!!v))return {}
  const values=coordinates.map(p=>p.value)
  const [x,y,z,tx,ty,tz,fov=55]=values
  const target=new Vector3(tx,ty,tz)
  const offset=new Vector3(x,y,z).sub(target)
  const distance=offset.length()
  if(distance<.1||distance>1500||fov<10||fov>135)return {}
  if(controlGuide(project).mask&pointer)return {cameraNote:'Camera locked to keep the original input mapping.'}
  let frame=opening
  if(!frame){
    try{frame=createFree(project).frame().commands}catch{return {}}
  }
  const cameras=frame.filter(c=>c.op==='camera')
  if(cameras.length!==1||cameras[0].args.length!==values.length||values.some((v,i)=>cameras[0].args[i]!==v))return {}
  const pitch=Math.atan2(offset.y,Math.hypot(offset.x,offset.z))/rad
  return {camera:{coordinates,target,distance,fov,pitch,heading:Math.atan2(offset.x,offset.z),
    low:Math.min(0,Math.ceil(-89.9-pitch)),high:Math.max(0,Math.floor(89.9-pitch)),
    corners:project.studio?[]:openingBounds(frame,target)}}
}

function direction(camera:CameraView,view:ViewChange){
  const angle=camera.heading+view.orbit*rad,pitch=(camera.pitch+view.elevation)*rad
  return new Vector3(Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),Math.cos(angle)*Math.cos(pitch))
}

// Keep the authored target. Solve for the nearest camera distance that
// includes every opening corner inside the game's 16:9 perspective frustum.
export function fitOpening(camera:CameraView,view:ViewChange){
  if(!camera.corners.length)return
  const back=direction(camera,view)
  const right=new Vector3(back.z,0,-back.x).normalize()
  const up=new Vector3().crossVectors(back,right)
  const vertical=.9*Math.tan(camera.fov*rad/2)
  let distance=.06,furthest=0
  for(const point of camera.corners){
    const depth=point.dot(back)
    const margin=Math.max(.06,Math.abs(point.dot(up))/vertical,Math.abs(point.dot(right))*9/(16*vertical))
    distance=Math.max(distance,depth+margin)
    furthest=Math.min(furthest,depth)
  }
  const zoom=Math.min(200,Math.floor(camera.distance*100/distance))
  if(zoom>=25&&camera.distance*100/zoom-furthest<1999)return zoom
}

export function cameraEdits(camera:CameraView,view:ViewChange){
  const {orbit,elevation,zoom}=view
  if(![orbit,elevation,zoom].every(Number.isInteger)||Math.abs(orbit)>180||
    elevation<camera.low||elevation>camera.high||zoom<25||zoom>200)throw Error('Choose a valid camera setting.')
  if(!orbit&&!elevation&&zoom===100)return []
  const position=direction(camera,view).multiplyScalar(camera.distance*100/zoom).add(camera.target)
  const edits:{start:number;end:number;text:string}[]=[]
  if(position.distanceTo(camera.target)>=1999)throw Error('Move the camera closer to the scene.')
  position.toArray().forEach((v,i)=>{
    if(Math.abs(v)>100000)throw Error('Move the camera closer to the scene.')
    const {start,end,value,minus}=camera.coordinates[i]
    if(Math.abs(value-v)<1e-9)return
    if(minus!==undefined)edits.push({start:minus,end:minus+1,text:''})
    edits.push({start,end,text:String(Number(v.toFixed(8)))})
  })
  return edits
}
