import {useEffect,useRef,useState} from 'react'
import {Expand,Focus,Move3D,Rotate3D,Scaling,Sun} from 'lucide-react'
import {
  AmbientLight,BoxGeometry,BoxHelper,Color,ConeGeometry,DirectionalLight,GridHelper,Group,
  InstancedMesh,LineSegments,Matrix4,Mesh,MeshStandardMaterial,PerspectiveCamera,Plane,Raycaster,
  PCFSoftShadowMap,PointLight,Scene,Vector2,Vector3,WebGLRenderer,type Material,type BufferGeometry
} from 'three'
import {TransformControls} from 'three/addons/controls/TransformControls.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {surfaceShader} from '../game3d/sculpt'
import {generatedModel} from '../game3d/generatedModel'
import {spatialFor} from '../game3d/spatialEnvironment'
import {spatialPalette} from '../game3d/spatialScenery'
import type {LoadedArtwork} from '../loadArtwork'
import type {CreativeProject,Entity,SceneFile} from './types'
import {prop} from './models'
import {modelTargets,type ModelTargets} from './modelTargets'
import {modelMesh} from './modelMesh'
import {modelRecipes} from './recipes'
import {moveToGrid,transformSubject,type Tool} from './sceneTransform'

type Props={
  project:CreativeProject;scene:SceneFile;focus:string;step:number;art?:LoadedArtwork
  placing:boolean;select:(id:string)=>void;update:(value:Partial<Entity>)=>void
  place:(pos:{x:number;z:number})=>void;report:(s:string)=>void
}

function workspace(canvas:HTMLCanvasElement,latest:{current:Props}){
  const renderer=new WebGLRenderer({canvas,antialias:true,alpha:true})
  const scene=new Scene(),camera=new PerspectiveCamera(42,1,.03,400)
  const world=new Group()
  const sun=new DirectionalLight(0xfffcdf,2.5)
  // One scene-sized shadow map. Orbiting reuses it until something moves.
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=PCFSoftShadowMap
  sun.castShadow=true
  sun.shadow.mapSize.setScalar(canvas.clientWidth<500?512:1024)
  sun.shadow.bias=-.00025
  sun.shadow.normalBias=.018
  sun.shadow.autoUpdate=false
  const rim=new DirectionalLight(0x73b0ff,1.4)
  rim.position.set(-8,5,-8)
  const ambient=new AmbientLight(0xced4ff,1.32)
  scene.add(world,ambient,sun,sun.target,rim)
  const transform=new TransformControls(camera,canvas)
  const orbit=new OrbitControls(camera,canvas)
  const helper=transform.getHelper()
  scene.add(helper)
  orbit.minDistance=1.5;orbit.maxDistance=200;orbit.maxPolarAngle=Math.PI*.475
  const items=new Map<string,Group>()
  const ray=new Raycaster(),cursor=new Vector2()
  const floor=new Plane(new Vector3(0,1,0),0)
  const selected=new BoxHelper(new Group(),0xd6ff55)
  selected.material.depthTest=false
  selected.renderOrder=990
  scene.add(selected)
  let frame=0
  function draw(){
    if(frame)return
    frame=requestAnimationFrame(()=>{
      frame=0
      const current=items.get(latest.current.focus)
      if(current){
        selected.setFromObject(current)
        if(navigator.webdriver){
          const v=current.getWorldPosition(new Vector3()).project(camera)
          canvas.dataset.point=[(v.x+1)*.5,(1-v.y)*.5].join(',')
        }
      }
      renderer.render(scene,camera)
      if(navigator.webdriver)canvas.dataset.triangles=String(renderer.info.render.triangles)
    })
  }
  function frameView(zoom:boolean){
    const {scene:s,focus}=latest.current
    const w=s.map[0].length,h=s.map.length
    const item=zoom&&items.get(focus)
    const size=item?Math.max(2,item.scale.length()*1.38):Math.max(w/camera.aspect,h)*1.1
    if(item)orbit.target.copy(item.position).add(new Vector3(0,item.scale.y*.44,0))
    else orbit.target.set(w*.5,0,h*.5)
    camera.position.set(.53,1.47,.96).multiplyScalar(size).add(orbit.target)
    orbit.update()
    draw()
  }
  function resize(){
    const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight)
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5))
    renderer.setSize(w,h,false)
    draw()
  }
  function clear(){
    transform.detach()
    items.clear()
    const geometry=new Set<BufferGeometry>(),materials=new Set<Material>()
    world.traverse(o=>{
      if(o instanceof InstancedMesh)o.dispose()
      if(o instanceof Mesh||o instanceof LineSegments){
        geometry.add(o.geometry)
        if(!o.geometry.attributes.surface){
          if(Array.isArray(o.material))o.material.forEach((m:Material)=>materials.add(m))
          else materials.add(o.material)
        }
      }
    })
    world.clear()
    geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose())
  }
  function build(){
    clear()
    const {scene:s,project,art}=latest.current
    const w=s.map[0].length,h=s.map.length
    const env=spatialFor(project,s.id)
    const palette=env&&spatialPalette(env)
    const dusk=env?.lighting==='sunset'
    const night=env?.lighting==='moonlight'||env?.lighting==='emergency'
    const reach=Math.ceil(Math.hypot(w,h)/2)+4
    sun.color.setHex(palette?.light??0xfffcdf)
    sun.intensity=night?1.6:env?.lighting==='overcast'?1:2.5
    rim.color.setHex(palette?.accent??0x73b0ff)
    rim.intensity=palette?.accent===undefined?1.4:.95
    ambient.intensity=night?.95:env?.lighting==='overcast'?2:1.32
    sun.target.position.set(w/2,0,h/2)
    sun.position.set(dusk?-1:.52,dusk?.58:1,.37).normalize().multiplyScalar(reach+24).add(sun.target.position)
    Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:.1,far:2*reach+48})
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.needsUpdate=true
    const floorColor=palette?.floor??s.floor
    const wallColor=palette?.wall??s.wall
    const box=new BoxGeometry(1,1,1)
    const base=new Mesh(box,new MeshStandardMaterial({color:floorColor,roughness:.82}))
    base.receiveShadow=true
    base.scale.set(w,.18,h)
    base.position.set(w*.5,-.09,h*.5)
    world.add(base)
    const grid=new GridHelper(Math.max(w,h),Math.max(w,h),0x8096b0,0x56617d)
    grid.scale.set(w/Math.max(w,h),1,h/Math.max(w,h))
    grid.position.set(w*.5,.002,h*.5);grid.material.opacity=.4;grid.material.transparent=true
    world.add(grid)
    const walls=new InstancedMesh(box,new MeshStandardMaterial({color:wallColor,roughness:.68}),w*h)
    const lip=new InstancedMesh(box,new MeshStandardMaterial({color:new Color(wallColor).lerp(new Color(0x98bdef),.25)}),w*h)
    const mat=new Matrix4()
    let i=0
    for(let z=0;z<h;z++)for(let x=0;x<w;x++)if(s.map[z][x]==='#'){
      walls.setMatrixAt(i,mat.makeScale(.999,.5,.999).setPosition(x+.5,.25,z+.5))
      lip.setMatrixAt(i,mat.makeScale(.98,.038,.98).setPosition(x+.5,.518,z+.5))
      i++
    }
    lip.count=walls.count=i
    walls.castShadow=walls.receiveShadow=lip.receiveShadow=true
    world.add(lip,walls)
    const spawn=new Group(),pointer=new Mesh(new ConeGeometry(.295,.72,4),new MeshStandardMaterial({color:0xcfff49,emissive:0x384805}))
    pointer.rotation.x=Math.PI/2;pointer.position.y=.19;spawn.add(pointer)
    spawn.position.set(s.spawn.x,0,s.spawn.z)
    spawn.rotation.y=Math.PI-s.spawn.yaw*Math.PI/180
    spawn.name='@spawn'
    items.set(spawn.name,spawn);world.add(spawn)
    const shader=surfaceShader(0x182840,false)
    const recipes=modelRecipes(project)
    const targets=modelTargets(project)
    const imported=new Map<keyof ModelTargets,Group>()
    let lights=0
    for(const e of s.entities){
      const object=new Group()
      const actor=e.kind==='guard'||e.kind==='npc'
      const side=['door','glass','exit'].includes(e.kind)&&e.depth>e.width
      object.position.set(e.x,e.y,e.z)
      object.scale.set(e.width,e.height,e.depth)
      if(actor)object.rotation.y=Math.PI-e.yaw*Math.PI/180
      object.name=e.id
      const slot=(Object.keys(targets) as (keyof ModelTargets)[]).find(k=>targets[k]===e.kind)
      const spec=slot&&art?.[slot]
      if(spec&&slot){
        if(!imported.has(slot))imported.set(slot,generatedModel(spec,shader))
        const custom=imported.get(slot)!.clone()
        const scale=Math.min(Math.max(e.width,e.height,e.depth),e.height/custom.userData.height)
        custom.scale.set(scale/e.width,scale/e.height,scale/e.depth)
        object.add(custom)
      }else{
        const recipe=recipes.get(e.id),tint=parseInt(e.color.slice(1),16)
        const shape=recipe?modelMesh(recipe,tint):prop(e.kind,tint)
        const model=shape.mesh(shader)
        if(side)model.rotation.y=Math.PI/2
        object.add(model)
      }
      if(e.kind==='light'&&lights++<4){
        const light=new PointLight(e.color,5,4.5)
        light.position.y=.52
        object.add(light)
      }
      if(!['light','hazard','glass'].includes(e.kind))object.traverse(part=>{
        if(part instanceof Mesh)part.castShadow=true
      })
      items.set(e.id,object);world.add(object)
    }
    draw()
  }
  function choose(mode:Tool){
    const {focus,scene:s,placing,step}=latest.current
    const object=items.get(focus)
    const e=s.entities.find(v=>v.id===focus)
    selected.visible=!!object&&!placing
    if(object&&!placing){
      const actor=!e||e.kind==='npc'||e.kind==='guard'
      transform.attach(object)
      transform.setMode(!e&&mode==='scale'?'translate':mode)
      transform.setRotationSnap(Math.PI/(actor?36:2))
      transform.setTranslationSnap(step===1?null:step)
      transform.setScaleSnap(.05)
      transform.setSize(canvas.clientWidth<500?.84:.94)
      transform.showX=transform.showZ=mode!=='rotate'
      transform.showY=mode==='rotate'||!!e
    }else transform.detach()
    draw()
  }
  function end(){
    const {focus,scene:s,update,report,step}=latest.current
    const object=items.get(focus)
    const e=s.entities.find(v=>v.id===focus)
    if(!object)return
    const direction=new Vector3(0,0,1).applyQuaternion(object.quaternion)
    const yaw=Math.atan2(direction.x,direction.z)
    const mode=transform.mode
    try{
      const change=transformSubject(s,e,step,mode,object.position,object.scale,yaw)
      update(change)
    }catch(err){report((err as Error).message)}
    // Restore the authored transform even after a rejected or zero-length drag.
    const v=e??s.spawn
    object.position.set(v.x,e?.y??0,v.z)
    object.scale.set(e?.width??1,e?.height??1,e?.depth??1)
    object.rotation.set(0,!e||e.kind==='guard'||e.kind==='npc'?Math.PI-v.yaw*Math.PI/180:0,0)
    draw()
  }
  transform.addEventListener('mouseUp',end)
  transform.addEventListener('objectChange',()=>{sun.shadow.needsUpdate=true})
  transform.addEventListener('change',draw)
  orbit.addEventListener('change',draw)
  transform.addEventListener('dragging-changed',e=>{orbit.enabled=!e.value})
  let start:{x:number;y:number;pointer:number}|undefined
  function down(e:PointerEvent){
    start=e.isPrimary&&!transform.dragging?{x:e.clientX,y:e.clientY,pointer:e.pointerId}:undefined
  }
  function up(e:PointerEvent){
    if(!start||start.pointer!==e.pointerId||Math.hypot(start.x-e.clientX,start.y-e.clientY)>4)return
    start=undefined
    const box=canvas.getBoundingClientRect()
    cursor.set((e.clientX-box.x)/box.width*2-1,1-(e.clientY-box.y)/box.height*2)
    ray.setFromCamera(cursor,camera)
    const {placing,place,select,step}=latest.current
    if(placing){
      const p=ray.ray.intersectPlane(floor,new Vector3())
      if(p)place({x:moveToGrid(p.x,step),z:moveToGrid(p.z,step)})
      return
    }
    const hits=ray.intersectObjects([...items.values()],true)
    let item=hits[0]?.object
    while(item&&item.parent!==world&&item.parent)item=item.parent
    if(item&&items.has(item.name))select(item.name)
  }
  canvas.addEventListener('pointerdown',down)
  canvas.addEventListener('pointerup',up)
  const observer=new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  frameView(false)
  return {choose,build,frameView,shadows(enabled:boolean){
    sun.castShadow=enabled
    sun.shadow.needsUpdate=true
    draw()
  },dispose(){
    observer.disconnect()
    canvas.removeEventListener('pointerdown',down)
    canvas.removeEventListener('pointerup',up)
    clear()
    selected.dispose()
    sun.shadow.dispose()
    orbit.dispose()
    transform.dispose()
    cancelAnimationFrame(frame)
    renderer.dispose();renderer.forceContextLoss()
  }}
}

export default function SpatialCanvas(props:Props){
  const latest=useRef(props)
  latest.current=props
  const canvas=useRef<HTMLCanvasElement>(null)
  const view=useRef<ReturnType<typeof workspace>|undefined>(undefined)
  const [tool,setTool]=useState<Tool>('translate')
  const [shadows,setShadows]=useState(true)
  const [failed,fail]=useState(false)
  useEffect(()=>{
    try{view.current=workspace(canvas.current!,latest)}catch{fail(true)}
    return ()=>{view.current?.dispose();view.current=undefined}
  },[])
  useEffect(()=>{view.current?.build()},[props.project,props.scene,props.art])
  useEffect(()=>{view.current?.frameView(false)},[props.scene.id])
  useEffect(()=>{view.current?.choose(tool)},[props.project,props.scene,props.art,props.focus,props.placing,props.step,tool])
  if(failed)return <p role="alert">WebGL 2 is unavailable. Switch back to Map to keep editing.</p>
  return <>
    <div className="fs-line fs-gizmos">
      {([['translate','Move',Move3D],['rotate','Rotate',Rotate3D],['scale','Scale',Scaling]] as const).map(([key,label,Icon])=>
        <button key={key} disabled={props.placing||key==='scale'&&props.focus==='@spawn'} aria-pressed={tool===key}
          onClick={()=>setTool(key)}><Icon/>{label}</button>)}
      <button aria-label="Frame selection" title="Frame selection" onClick={()=>view.current?.frameView(true)}><Focus/></button>
      <button aria-label="Frame entire scene" title="Frame entire scene" onClick={()=>view.current?.frameView(false)}><Expand/></button>
      <button aria-label="Preview shadows" title="Toggle editor shadows" aria-pressed={shadows}
        onClick={()=>{view.current?.shadows(!shadows);setShadows(!shadows)}}><Sun/></button>
    </div>
    <div className="fs-map fs-orbit">
      <canvas ref={canvas} data-testid="scene-3d" aria-label="3D scene with transform handles"/>
    </div>
  </>
}
