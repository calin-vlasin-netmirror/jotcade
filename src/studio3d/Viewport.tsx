import {useEffect,useRef,useState} from 'react'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {TransformControls} from 'three/addons/controls/TransformControls.js'
import {mountStudio} from './render'
import {mountGuide} from './guide'
import {mapPoint} from './mapGuide'
import {editMap} from '../arena/mapEdit'
import {sculpt,type StudioScene,type SceneNode} from './scene'
import type {WorldSpec} from '../game2d/rules'

export type Tool='translate'|'rotate'|'scale'|'raise'|'lower'
type Props={world:WorldSpec,scene:StudioScene,selected:string,tool:Tool,focus:number,snap:boolean,grid:boolean,guide:boolean,
  mapSelection?:string,selectMap?:(id:string)=>void,moveMap?:(id:string,x:number,y:number)=>void,
  running:boolean,disabled:boolean,select:(id:string)=>void,commit:(change:Partial<SceneNode>)=>void}
const degrees=(r:number)=>Math.round(T.MathUtils.radToDeg(r)*10)/10
const rounded=(n:number)=>Math.round(n*1000)/1000
function init(canvas:HTMLCanvasElement,caption:HTMLSpanElement,latest:{current:Props}){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<=760?1.25:1.75))
  renderer.outputColorSpace=T.SRGBColorSpace
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.04,6000)
  const grid=new T.GridHelper(80,80,0xb4c4fb,0x8093bd)
  grid.material.transparent=true;grid.material.opacity=.27
  const base=new T.Group()
  scene.add(grid,base)
  let destroyGuide=mountGuide(base,latest.current.world)
  const orbit=new OrbitControls(camera,canvas)
  const gizmo=new TransformControls(camera,canvas)
  gizmo.setSize(.83)
  scene.add(gizmo.getHelper())
  const box=new T.BoxHelper(new T.Object3D(),0xd0ff6c)
  box.material.depthTest=false
  box.renderOrder=850
  scene.add(box)
  const ray=new T.Raycaster(),pointer=new T.Vector2()
  let layer:ReturnType<typeof mountStudio>|undefined,previous:Props|undefined
  let frame=0,started=0,downX=0,downY=0,manipulated=false,dirty=true
  let selected:T.Object3D|undefined
  let drag:{pointer:number,id:string,dx:number,dy:number,x:number,y:number,moved:boolean}|undefined
  let fitMap=!!latest.current.world.arena
  if(fitMap)orbit.maxPolarAngle=Math.PI*.47
  orbit.minDistance=.5;orbit.maxDistance=3000
  const mark=()=>{dirty=true}
  const resize=new ResizeObserver(()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    renderer.setSize(w,h,false)
    if(fitMap)frameItem(true)
    mark()
  })
  resize.observe(canvas)
  const frameItem=(overview=false)=>{
    const world=latest.current.world
    const maze=world.scene3d?.maze
    const spawn=world.creative?.scenes[0]?.spawn
    const center=maze?maze.size/2:0
    const target=new T.Vector3(spawn?.x??center,1,spawn?.z??center)
    let distance=world.creative?.format==='3d'?18:14
    fitMap=!!world.arena&&(!selected||overview)
    if(fitMap){
      // Fit the full playfield with clearance for the top and bottom tools.
      target.set(0,0,0)
      distance=11+26/Math.tan(camera.fov*Math.PI/360)*Math.max(1.04/camera.aspect,.94/Math.max(.58,1-154/canvas.clientHeight))
    }else if(selected){
      const bounds=new T.Box3().setFromObject(selected)
      selected.getWorldPosition(target)
      if(!bounds.isEmpty()){
        bounds.getCenter(target)
        distance=T.MathUtils.clamp(bounds.getSize(new T.Vector3()).length()*1.5/Math.min(1,camera.aspect),5,800)
      }
    }
    if(fitMap)camera.position.set(0,.93,.37)
    else camera.position.set(.54,.52,.8)
    camera.position.normalize().multiplyScalar(distance).add(target)
    orbit.target.copy(target);orbit.update();mark()
  }
  const endDrag=()=>{
    if(drag){
      if(canvas.hasPointerCapture(drag.pointer))canvas.releasePointerCapture(drag.pointer)
      drag=undefined
      destroyGuide.map?.reset()
      destroyGuide.map?.edit(true,latest.current.mapSelection??'')
      mark()
    }
    caption.hidden=true
    canvas.style.cursor=''
  }
  function sync(){
    const p=latest.current
    if(previous&&p.world.arena!==previous.world.arena){
      endDrag()
      destroyGuide()
      destroyGuide=mountGuide(base,p.world)
    }
    if(p.scene!==previous?.scene||p.running!==previous.running){
      gizmo.detach()
      layer?.dispose()
      layer=mountStudio(scene,p.scene,true)
      started=performance.now()
    }
    const editing=p.mapSelection!==undefined
    if(p.disabled||p.running||!editing)endDrag()
    if(!drag)destroyGuide.map?.edit(editing&&!p.running,p.mapSelection??'')
    selected=editing?destroyGuide.map?.markers.get(p.mapSelection!)?.mesh:layer?.objects.get(p.selected)
    const brush=p.tool==='raise'||p.tool==='lower'
    base.visible=editing||p.guide
    grid.material.opacity=editing?.14:.27
    grid.visible=p.grid&&!p.running
    box.visible=!editing&&!!selected&&!p.running&&!!selected.visible
    if(box.visible&&selected&&!p.disabled&&!brush&&p.tool!=='raise'&&p.tool!=='lower'){
      gizmo.setMode(p.tool);gizmo.attach(selected)
      gizmo.setTranslationSnap(p.snap?.25:null)
      gizmo.setScaleSnap(p.snap?.1:null)
      gizmo.setRotationSnap(p.snap?Math.PI/12:null)
    }else gizmo.detach()
    if(!previous||p.focus!==previous.focus)frameItem(!previous&&!!p.world.arena)
    else if(editing&&previous.mapSelection===undefined)frameItem(true)
    previous=p;mark()
  }
  function aim(e:PointerEvent){
    const rect=canvas.getBoundingClientRect()
    const x=e.clientX-rect.left,y=e.clientY-rect.top
    pointer.set(x/rect.width*2-1,1-y/rect.height*2)
    ray.setFromCamera(pointer,camera)
    return {x,y,width:rect.width,height:rect.height}
  }
  function label(rect:ReturnType<typeof aim>,text:string,valid=true){
    caption.style.color=valid?'#ffffff':'#ffb5ac'
    caption.textContent=text
    caption.hidden=false
    caption.style.left=T.MathUtils.clamp(rect.x+12,4,rect.width-caption.offsetWidth-4)+'px'
    caption.style.top=Math.max(3,rect.y-24-caption.offsetHeight)+'px'
  }
  function mapHit(e:PointerEvent){
    const rect=aim(e),{x,y,width,height}=rect
    const hit=destroyGuide.map?.pick(camera,x,y,width,height,e.pointerType==='touch')
    if(hit)label(rect,hit.object.label)
    else caption.hidden=true
    canvas.style.cursor=hit?'grab':''
    return hit?.object
  }
  const down=(e:PointerEvent)=>{
    if(!e.isPrimary){endDrag();return}
    downX=e.clientX;downY=e.clientY;manipulated=false
    const p=latest.current
    if(p.mapSelection===undefined||p.disabled||p.running||e.button!==0)return
    const hit=mapHit(e),start=mapPoint(ray.ray)
    if(!hit||!start)return
    const {id,x,y}=hit
    e.stopImmediatePropagation()
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor='grabbing'
    drag={pointer:e.pointerId,id,x,y,dx:x-start.x,dy:y-start.y,moved:false}
    destroyGuide.map?.edit(true,id)
    mark()
  }
  const move=(e:PointerEvent)=>{
    const p=latest.current
    if(p.mapSelection===undefined||p.disabled||p.running)return
    if(!drag){
      if(!e.buttons&&e.pointerType==='mouse')mapHit(e)
      return
    }
    if(e.pointerId!==drag.pointer)return
    e.stopImmediatePropagation()
    if(!drag.moved&&Math.hypot(e.clientX-downX,e.clientY-downY)<4)return
    const rect=aim(e)
    const point=mapPoint(ray.ray)
    if(!point)return
    const step=p.snap?5:1
    const x=Math.round((point.x+drag.dx)/step)*step,y=Math.round((point.y+drag.dy)/step)*step
    if(x===drag.x&&y===drag.y)return
    drag.x=x
    drag.y=y
    drag.moved=true
    let valid=true
    try{
      if(p.world.arena)editMap(p.world.arena,{op:'move',id:drag.id,x,y})
      label(rect,`${x} · ${y}`)
    }catch(error){
      valid=false
      label(rect,error instanceof Error?error.message:'Choose another position.',false)
    }
    destroyGuide.map?.move(drag.id,x,y,valid)
    mark()
  }
  const up=(e:PointerEvent)=>{
    const p=latest.current
    if(drag&&drag.pointer===e.pointerId){
      e.stopImmediatePropagation()
      move(e)
      const {id,x,y,moved}=drag
      const start=destroyGuide.map?.markers.get(id)?.object
      endDrag()
      if(!p.disabled&&!p.running){
        if(moved&&(x!==start?.x||y!==start?.y))p.moveMap?.(id,x,y)
        else p.selectMap?.(id)
      }
      return
    }
    if(e.button!==0||p.disabled||p.running||manipulated||!layer||Math.hypot(e.clientX-downX,e.clientY-downY)>5)return
    if(p.mapSelection!==undefined){if(e.isPrimary)p.selectMap?.('');return}
    aim(e)
    const hits=ray.intersectObjects([...layer.objects.values()].filter(o=>!o.parent?.userData.studioId),true)
    for(const hit of hits){
      let item:T.Object3D|null=hit.object,owner:T.Object3D|undefined,visible=true
      while(item){
        if(!item.visible)visible=false
        if(!owner&&item.userData.studioId)owner=item
        item=item.parent
      }
      if(!owner||!visible)continue
      const id=owner.userData.studioId
      // A brush edits the selected surface even beneath another object.
      if((p.tool==='raise'||p.tool==='lower')&&id!==p.selected)continue
      const n=p.scene.nodes.find(n=>n.id===id)
      if(n&&n.kind==='terrain'&&id===p.selected&&(p.tool==='raise'||p.tool==='lower')){
        const point=owner.worldToLocal(hit.point.clone())
        const cell=Math.round((point.z/n.d+.5)*8)*9+Math.round((point.x/n.w+.5)*8)
        p.commit({heights:sculpt(n,cell,p.tool==='raise'?.18:-.18,1.8).heights})
      }else p.select(id)
      return
    }
    if(p.tool!=='raise'&&p.tool!=='lower')p.select('')
  }
  const leave=()=>{if(!drag)caption.hidden=true}
  canvas.addEventListener('pointerdown',down,true)
  canvas.addEventListener('pointermove',move,true)
  canvas.addEventListener('pointercancel',endDrag)
  canvas.addEventListener('lostpointercapture',endDrag)
  canvas.addEventListener('pointerleave',leave)
  canvas.addEventListener('pointerup',up)
  orbit.addEventListener('start',()=>{fitMap=false;caption.hidden=true})
  orbit.addEventListener('change',mark)
  gizmo.addEventListener('change',mark)
  gizmo.addEventListener('dragging-changed',event=>{
    orbit.enabled=!event.value
    if(event.value)manipulated=true
  })
  gizmo.addEventListener('mouseUp',()=>{
    const p=latest.current,n=p.scene.nodes.find(n=>n.id===p.selected),o=selected
    if(!n||!o||p.disabled)return
    const pos=o.position,rot=o.rotation,scale=o.scale
    const dims=(a:number)=>T.MathUtils.clamp(rounded(Math.abs(a)),.05,256)
    const changes=p.tool==='rotate'?{rx:degrees(rot.x),ry:degrees(rot.y),rz:degrees(rot.z)}:
      p.tool==='scale'?{w:dims(n.w*scale.x),h:dims(n.h*scale.y),d:dims(n.d*scale.z)}:
      {x:rounded(pos.x),y:rounded(pos.y),z:rounded(pos.z)}
    o.position.set(n.x,n.y,n.z)
    o.rotation.set(n.rx*Math.PI/180,n.ry*Math.PI/180,n.rz*Math.PI/180)
    scale.set(1,1,1)
    p.commit(changes)
  })
  function draw(now:number){
    if(latest.current.running)layer?.update((now-started)/1000)
    if(dirty||latest.current.running){
      dirty=false
      if(box.visible&&selected)box.setFromObject(selected)
      renderer.render(scene,camera)
    }
    frame=requestAnimationFrame(draw)
  }
  sync()
  frame=requestAnimationFrame(draw)
  return {sync,dispose(){
    cancelAnimationFrame(frame);resize.disconnect()
    endDrag()
    canvas.removeEventListener('pointerdown',down,true);canvas.removeEventListener('pointerup',up)
    canvas.removeEventListener('pointermove',move,true);canvas.removeEventListener('pointerleave',leave)
    canvas.removeEventListener('pointercancel',endDrag);canvas.removeEventListener('lostpointercapture',endDrag)
    gizmo.detach();gizmo.dispose();orbit.dispose();grid.dispose();box.dispose()
    destroyGuide();layer?.dispose();renderer.dispose()
  }}
}

export default function Viewport(props:Props){
  const canvas=useRef<HTMLCanvasElement>(null),latest=useRef(props),view=useRef<ReturnType<typeof init>|undefined>(undefined)
  const caption=useRef<HTMLSpanElement>(null)
  const [error,setError]=useState(false)
  latest.current=props
  useEffect(()=>{
    try{view.current=init(canvas.current!,caption.current!,latest)}catch{setError(true)}
    return ()=>{view.current?.dispose();view.current=undefined}
  },[])
  useEffect(()=>{view.current?.sync()},[props.scene,props.selected,props.tool,props.focus,props.grid,props.guide,props.running,props.snap,props.disabled,props.mapSelection,props.world.arena])
  if(error)return <p className="j3-gpu" role="alert">The 3D view needs WebGL 2. You can still edit properties, export the scene and preview changes.</p>
  return <><canvas ref={canvas} aria-label="3D workspace" data-testid="studio-viewport"/>
    <span ref={caption} hidden style={{position:'absolute',pointerEvents:'none',padding:'5px 10px',maxWidth:'min(260px,90%)',background:'#101724ed',border:'1px solid #677794',borderRadius:8,fontSize:13,color:'white'}}/>
  </>
}
