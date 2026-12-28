import type {Vector3,PerspectiveCamera} from 'three'
import {height,width,type DrawCommand} from './api'
import {gameFont} from './hud'
import type {HUDBox,HUDLabel} from './hudRows'
import type {Burst} from './feel'

const overlays=new Set(['rect','circle','text','line','triangle','sprite'])
const maxMarkers=32

// Run after makeScene.update and before WebGLRenderer.render, which normally
// updates the camera matrices. The simulation and its recorded frame stay
// independent of the browser, display size and active renderer.
export function sceneOverlay(camera:PerspectiveCamera,commands:DrawCommand[]){
  const layer:DrawCommand[]=[]
  const anchors:{depth:number;command:DrawCommand}[]=[]
  let point:Vector3|undefined
  for(const command of commands){
    if(command.op!=='worldLabel'){
      if(overlays.has(command.op))layer.push(command)
      continue
    }
    if(!point){
      // Keep the shared 2D canvas and /try preview independent of Three.js.
      point=camera.position.clone()
      camera.updateWorldMatrix(true,false)
    }
    const [text,x,y,z,size,ink]=command.args as [string,number,number,number,number,string]
    if(!text.trim()||!(size>0))continue
    point.set(x,y,z).applyMatrix4(camera.matrixWorldInverse)
    const depth=-point.z
    if(!(depth>=camera.near&&depth<=camera.far))continue
    point.applyMatrix4(camera.projectionMatrix)
    if(!(Math.abs(point.x)<=1&&Math.abs(point.y)<=1))continue
    const px=Math.round((1+point.x)*width/2)
    const py=Math.round((1-point.y)*height/2)
    const letters=Array.from(text.slice(0,64))
    const caption=letters.length>24?letters.slice(0,23).join('')+'…':text
    anchors.push({depth,command:{op:'projectedLabel',args:[caption,px,py,size,ink]}})
  }
  if(!anchors.length)return layer
  // Near anchors pick their slots first. Cache identity includes projected
  // pixels and draw order, so a camera move refreshes even static labels.
  return anchors.sort((a,b)=>a.depth-b.depth).slice(0,maxMarkers).map(a=>a.command).concat(layer)
}

// A burst keeps the size of the thing that vanished, seen from the camera.
export function projectBursts(camera:PerspectiveCamera,bursts:Burst[]):Burst[]{
  if(!bursts.length)return bursts
  const point=camera.position.clone(),shown:Burst[]=[]
  camera.updateWorldMatrix(true,false)
  const lens=height/(2*Math.tan(camera.fov*Math.PI/360))
  for(const burst of bursts){
    point.set(burst.x,burst.y,burst.z??0).applyMatrix4(camera.matrixWorldInverse)
    const depth=-point.z
    if(!(depth>=camera.near&&depth<=camera.far))continue
    point.applyMatrix4(camera.projectionMatrix)
    if(Math.abs(point.x)>1||Math.abs(point.y)>1)continue
    shown.push({...burst,x:(1+point.x)*width/2,y:(1-point.y)*height/2,size:burst.size*lens/depth})
  }
  return shown
}

// Ordinary HUD text is laid out first. Markers can use one of five nearby
// rows or sit out a crowded frame. They never displace a screen-space label.
export function placeMarkers(ctx:CanvasRenderingContext2D,commands:DrawCommand[],labels:Map<DrawCommand,HUDLabel>,displayWidth:number){
  const occupied:HUDBox[]=[]
  for(const command of commands){
    if(command.op!=='text')continue
    const [text,x,y,font,,align]=command.args as [string,number,number,number,string,string?]
    const label=labels.get(command)
    const size=label?.size??Math.max(1,Math.min(192,font))
    ctx.font=gameFont(size)
    const span=Math.min(label?.limit??Infinity,ctx.measureText(String(text).slice(0,512)).width)
    const left=(label?.x??x)-span*(align==='left'?0:align==='right'?1:.5)
    occupied.push({left,right:left+span,center:label?.y??y,half:size*.6})
  }
  const minimum=displayWidth>0?Math.round(10*width/displayWidth):0
  for(const command of commands){
    if(command.op!=='projectedLabel')continue
    const [text,px,py,font]=command.args as [string,number,number,number,string]
    const size=Math.min(42,Math.max(12,font,Math.min(minimum,Math.round(font*1.5))))
    ctx.font=gameFont(size)
    const limit=Math.min(width/3,Math.ceil(ctx.measureText(text).width))
    const half=Math.ceil(size*.6)
    const x=Math.max(8+limit/2,Math.min(width-8-limit/2,px))
    const left=x-limit/2,right=x+limit/2
    const row=2*half+5
    for(const offset of [0,-row,row,-2*row,2*row]){
      const y=Math.max(5+half,Math.min(height-5-half,py+offset))
      if(occupied.some(b=>left<b.right+6&&right>b.left-6&&Math.abs(y-b.center)<half+b.half+4))continue
      labels.set(command,{x,y,size,limit,backed:false})
      occupied.push({left,right,center:y,half})
      break
    }
  }
}
