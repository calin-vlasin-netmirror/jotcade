import {cinematic} from '../../graphics/cinematic'
import {graphicsLevel,observeGraphics,lowerGraphics} from '../../graphics/preferences'
import {
  CanvasTexture,Color,Float32BufferAttribute,LinearFilter,Mesh,MeshBasicMaterial,
  PCFSoftShadowMap,PlaneGeometry,SRGBColorSpace,WebGLRenderer
} from 'three'
import {height,width,type DrawCommand,type Format,type FreeFrame} from './api'
import {background,colorReader,drawFlat} from './drawing'
import {customSky,mountStudio} from '../../studio3d/render'
import {skyLight} from './sky'
import {panorama,panoramaCommand,panoramaLight} from './panorama'
import {makeScene} from './scene'
import {projectBursts,sceneOverlay} from './worldLabels'
import {stageFeel,type Feel} from './feel'
import {modelTargets,type ModelTargets} from '../modelTargets'
import {loadModels,readyModel} from '../../models3d/library'
import {usedModels} from './usedModels'
import type {CreativeProject} from '../types'
import {dresser,type Dresser} from './dressing'
import {dressingLayer} from './dressing/layer'
import type {LoadedArtwork} from '../../loadArtwork'
import {backdropMap} from '../../game3d/artwork'
import {spatialFor,type SpatialEnvironment} from '../../game3d/spatialEnvironment'
import {atmosphere} from './scenery'
import {getTile,worldSpec,type WorldSpec} from './worldTiles'
import {createWorldStream} from './worldStream'
import {terrainLayer} from './terrainLayer'
import {redrawForCapture} from '../../captureScene'
import {renderWidth} from '../../game3d/detail'
import {resolutionControl} from '../../game3d/resolution'
import {projectDirection,type ArtDirection} from '../../graphicsDirector'
import {directRig,scoreLight} from '../../graphics/directedLight'

const aspect=width/height
function dimensions(canvas:HTMLCanvasElement,max:number){
  const ratio=Math.min(2,window.devicePixelRatio||1)
  const w=Math.min(max,Math.max(1,Math.round(canvas.clientWidth*ratio)||width))
  return [w,Math.round(w/aspect)]
}
function metrics(canvas:HTMLCanvasElement,tick:number,calls:number,triangles=0){
  canvas.dataset.tick=String(tick)
  canvas.dataset.drawCalls=String(calls)
  canvas.dataset.triangles=String(triangles)
}
function sameLayer(a:DrawCommand[],b:DrawCommand[]){
  return a.length===b.length&&a.every(({op,args},i)=>
    op===b[i].op&&args.length===b[i].args.length&&args.every((v,j)=>v===b[i].args[j]))
}

function makeThree(canvas:HTMLCanvasElement,compact:boolean,poster:boolean){
  const device=new WebGLRenderer({canvas,antialias:poster||!compact,powerPreference:poster?'low-power':'high-performance'})
  device.shadowMap.enabled=true
  device.shadowMap.type=PCFSoftShadowMap
  const {world,camera,lights,update,setShadows,dispose}=makeScene(compact,poster)
  let vista:ReturnType<typeof panorama>|undefined,scene:ReturnType<typeof dressingLayer>|undefined
  const finish=cinematic(device,{compact,poster})
  const color=colorReader(),solid=colorReader(true)
  const overlay=document.createElement('canvas')
  overlay.width=width
  overlay.height=height
  const context=overlay.getContext('2d')!
  const texture=new CanvasTexture(overlay)
  texture.colorSpace=SRGBColorSpace
  texture.generateMipmaps=false
  texture.minFilter=LinearFilter
  const hud=new Mesh(new PlaneGeometry(2,2),new MeshBasicMaterial({
    map:texture,transparent:true,depthWrite:false,depthTest:false,fog:false,
  }))
  const sky=new Mesh(new PlaneGeometry(2,2),new MeshBasicMaterial({
    vertexColors:true,depthWrite:false,depthTest:false,fog:false,
  }))
  const light=skyLight(sky.material)
  const beforeTop=new Color().setRGB(-1,-1,-1),beforeBottom=new Color()
  const colors=new Float32BufferAttribute(new Float32Array(12),3)
  sky.geometry.setAttribute('color',colors)
  sky.renderOrder=-2
  hud.renderOrder=100
  sky.position.z=hud.position.z=-1
  camera.add(sky,hud)
  const render=directRig(lights,()=>{finish.render(world,camera,hud)})
  let lastLook:ArtDirection|undefined,lastFeedback=0
  if(!poster)redrawForCapture.set(canvas,()=>render(lastLook,lastFeedback))
  const top=new Color(),bottom=new Color(),skyGrade=new Color()
  let studio:ReturnType<typeof mountStudio>|undefined,current:CreativeProject['studio']
  let scenery:ReturnType<typeof atmosphere>|undefined
  let terrain:ReturnType<typeof terrainLayer>|undefined
  let stream:ReturnType<typeof createWorldStream>|undefined
  let posterKey=''
  function closeTerrain(){
    if(!terrain)return
    stream?.dispose();stream=undefined
    terrain.dispose();terrain=undefined
    posterKey=''
    sky.visible=true
    for(const key of ['streamTiles','streamVisible','streamNear','streamInstances','streamStats'])delete canvas.dataset[key]
  }
  function landscape(spec:WorldSpec,seconds:number,useOwnSky:boolean){
    const view=terrain??=terrainLayer(world,compact)
    const {x,z}=camera.position
    if(poster){
      // A gallery never opens tile requests, even for dozens of cards.
      const col=Math.floor(x/64),row=Math.floor(z/64)
      const key=[spec.seed,spec.amplitude,spec.biome,col,row].join('/')
      if(key!==posterKey){
        view.clear()
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)view.load(getTile(spec,col+i,row+j))
        posterKey=key
      }
    }else{
      stream??=createWorldStream(compact,view.load,view.remove)
      stream.update(spec,x,z)
    }
    sky.visible=!useOwnSky
    view.draw(spec,camera,top,bottom,seconds,useOwnSky)
    if(stream){
      const {active,visible,near,instances}=view.stats
      canvas.dataset.streamTiles=String(active)
      canvas.dataset.streamVisible=String(visible)
      canvas.dataset.streamNear=String(near)
      canvas.dataset.streamInstances=String(instances)
      canvas.dataset.streamStats=JSON.stringify({...stream.stats(),renderer:view.stats})
    }
  }
  let previous:DrawCommand[]=[]
  let labelWidth=0,stirred=false
  function resize(w:number,h:number){
    const cssWidth=poster?0:canvas.clientWidth
    if(cssWidth!==labelWidth){
      labelWidth=cssWidth
      previous=[]
    }
    if(canvas.width!==w||canvas.height!==h)device.setSize(w,h,false)
  }
  function draw(frame:FreeFrame,artwork?:LoadedArtwork,targets?:ModelTargets,env?:SpatialEnvironment,stage?:CreativeProject['studio'],look?:ArtDirection,feedback=0,feel?:Feel,dress?:Dresser,detail=graphicsLevel(compact)){
    if(current!==stage){
      studio?.dispose()
      current=stage
      studio=stage&&mountStudio(world,stage)
    }
    studio?.update(frame.tick/30)
    const override=customSky(stage)
    // The thumbnail renderer is shared. Reset GPU artwork on each change,
    // including when the next game uses only its original procedural art.
    if(scenery?.env!==env){
      vista?.hide()
      scenery?.dispose()
      scenery=env?atmosphere(world,compact,env):undefined
    }
    const image=env||override?undefined:artwork?.background
    const terrainArgs=frame.commands.find(c=>c.op==='streamWorld')?.args
    const kind=image||override||terrainArgs?undefined:panoramaCommand(frame.commands)
    // The spatial environment owns its lights, fog, weather and geometry.
    // A panorama can fill in the sky behind that geometry.
    if(!kind)vista?.hide()
    if(sky.material.map?.image!==image){
      sky.material.map?.dispose()
      sky.material.map=image?backdropMap(image,aspect):null
      sky.material.vertexColors=!sky.material.map
      sky.material.needsUpdate=true
    }
    if(override){
      top.set(override)
      bottom.copy(top).lerp(new Color('#ffecdb'),.34)
    }else if(scenery){
      top.setHex(scenery.palette.sky)
      bottom.setHex(scenery.palette.mist)
    }else if(kind){
      bottom.setHex(panoramaLight[kind].mist)
      top.copy(bottom)
    }else{
      const [a,b]=background(frame.commands,solid)
      top.setStyle(a)
      bottom.setStyle(b)
    }
    if(look&&!kind&&!image&&!override&&!terrainArgs&&!scenery){
      top.lerp(skyGrade.set(look.shadow),look.id==='neon'?.93:.42)
      bottom.lerp(skyGrade.set(look.light),look.id==='neon'?.75:.29)
    }
    if(!beforeTop.equals(top)||!beforeBottom.equals(bottom)){
      beforeTop.copy(top)
      beforeBottom.copy(bottom)
      colors.setXYZ(0,top.r,top.g,top.b).setXYZ(1,top.r,top.g,top.b)
      colors.setXYZ(2,bottom.r,bottom.g,bottom.b).setXYZ(3,bottom.r,bottom.g,bottom.b)
      colors.needsUpdate=true
    }
    light.update(!image&&!scenery&&!override&&!top.equals(bottom)&&graphicsLevel(compact)!=='Low',top,bottom,frame.tick/30)
    // The place around the game is furnished here. The game itself never learns of it.
    const set=env||stage||terrainArgs?undefined:dress?.frame(frame.commands,detail)
    update(set?.commands??frame.commands,solid,bottom,env?undefined:artwork?.texture,artwork,targets,frame.tick/30,scenery,
      look,!terrainArgs&&!stage&&!image,canvas.height)
    if(feel?.shake){
      const reach=.012*camera.position.length()*feel.shake
      camera.position.x+=Math.sin(frame.tick*2.9)*Math.min(.25,reach)
      camera.position.y+=Math.cos(frame.tick*3.7)*Math.min(.18,reach)
    }
    if(set||scene){
      scene??=dressingLayer(world)
      scene.show(set?.chunks??[],set?.paints,poster,set?.move)
    }
    scenery?.alignHorizon(camera,!!kind)
    const layer=sceneOverlay(camera,frame.commands)
    if(terrainArgs)landscape(worldSpec(terrainArgs[0],terrainArgs[1],terrainArgs[2]),frame.tick/30,!image&&!scenery&&!override)
    else{
      closeTerrain()
      sky.visible=!kind
      if(kind){
        vista??=panorama({camera,lights},compact||poster||graphicsLevel(compact)==='Low')
        vista.show(kind,layer,!scenery,frame.tick,look)
      }
    }
    const bursts=feel?projectBursts(camera,feel.bursts):[]
    const live=bursts.length||feel?.hurt?{poses:new Map(),bursts,shake:0,hurt:feel!.hurt}:undefined
    hud.visible=!!layer.length||!!live
    // Keep static HUDs resident. Avoid a 2 MiB texture upload per frame.
    if(hud.visible&&(live||stirred||!sameLayer(layer,previous))){
      stirred=!!live
      drawFlat(context,layer,color,true,undefined,frame.tick,labelWidth,undefined,0,live)
      texture.needsUpdate=true
      previous=layer.map(c=>({op:c.op,args:c.args.slice()}))
    }
    const halfHeight=Math.tan(camera.fov*Math.PI/360)
    sky.scale.set(halfHeight*aspect,halfHeight,1)
    hud.scale.copy(sky.scale)
    lastLook=look;lastFeedback=feedback
    render(look,feedback)
    return device.info.render
  }
  return {canvas,draw,resize,setShadows,dispose(){
    if(!poster)redrawForCapture.delete(canvas)
    closeTerrain()
    studio?.dispose()
    scenery?.dispose()
    texture.dispose()
    vista?.dispose()
    scene?.dispose()
    light.dispose()
    sky.material.map?.dispose()
    for(const plane of [sky,hud]){
      plane.geometry.dispose()
      plane.material.dispose()
    }
    dispose()
    finish.dispose()
    if(!poster)device.resetState()
    device.dispose()
    if(poster)device.forceContextLoss()
  }}
}

// All visible cards share a single transient WebGL context. The gallery keeps
// ordinary 2D canvases, so scrolling cannot evict the active game context.
let thumbnails:ReturnType<typeof makeThree>|undefined
let idle:ReturnType<typeof setTimeout>|undefined
function paintPoster(canvas:HTMLCanvasElement,frame:FreeFrame,artwork?:LoadedArtwork,targets?:ModelTargets,env?:SpatialEnvironment,stage?:CreativeProject['studio'],look?:ArtDirection,dress?:Dresser){
  const view=thumbnails??=makeThree(document.createElement('canvas'),true,true)
  clearTimeout(idle)
  idle=setTimeout(()=>{
    thumbnails?.dispose()
    thumbnails=undefined
  },900)
  const w=Math.max(1,Math.min(canvas.width,canvas.height*aspect))
  const size=Math.round(Math.min(960,w))
  view.resize(size,Math.max(1,Math.round(size/aspect)))
  const {calls,triangles}=view.draw(frame,artwork,targets,env,stage,look,0,undefined,dress,size>760?'High':'Medium')
  const context=canvas.getContext('2d')!
  context.clearRect(0,0,canvas.width,canvas.height)
  context.drawImage(view.canvas,(canvas.width-w)/2,(canvas.height-w/aspect)/2,w,w/aspect)
  metrics(canvas,frame.tick,calls,triangles)
}

const pictures=new WeakMap<HTMLCanvasElement,FreeFrame>()
export function freeRenderer(canvas:HTMLCanvasElement,format:Format,poster=false,artwork?:LoadedArtwork,project?:CreativeProject,look=projectDirection(project)){
  const calm=poster||matchMedia('(prefers-reduced-motion: reduce)').matches
  const light=scoreLight(!!look&&!calm)
  const feel=stageFeel(!calm)
  canvas.dataset.renderer=format==='2d'?'canvas':'three'
  if(format==='2d'){
    const context=canvas.getContext('2d')!,color=colorReader()
    let labelWidth=0
    function resize(){
      if(poster)return
      labelWidth=canvas.clientWidth
      const [w,h]=dimensions(canvas,1920)
      if(canvas.width!==w)canvas.width=w
      if(canvas.height!==h)canvas.height=h
    }
    resize()
    // Returns the sound for an event that the program left silent.
    return {resize,draw(frame:FreeFrame,cue='',source?:number[]){
      const life=poster?undefined:feel.next(frame,cue,source)
      metrics(canvas,frame.tick,drawFlat(context,frame.commands,color,false,artwork,frame.tick,labelWidth,look,light(frame.tick,frame.score),life))
      return life?.sound??''
    },dispose(){}}
  }
  const targets=project&&modelTargets(project)
  const models=usedModels(project)
  const env=spatialFor(project),dress=dresser(project)
  if(poster){
    return {resize(){},draw(frame:FreeFrame,_cue?:string,_source?:number[]){
      const paint=()=>paintPoster(canvas,frame,artwork,targets,env,project?.studio,look,dress)
      paint()
      // A still picture is drawn again once its library models have arrived,
      // unless the canvas shows something newer by then.
      pictures.set(canvas,frame)
      if(models.some(kind=>!readyModel(kind))||dress&&!dress.ready)void loadModels(models).then(()=>{
        if(pictures.get(canvas)===frame&&(models.length||!dress))paint()
        return dress?.load()
      }).then(()=>{if(dress&&pictures.get(canvas)===frame)paint()})
      return ''
    },dispose(){}}
  }
  void loadModels(models).then(()=>dress?.load())

  const compact=matchMedia('(pointer:coarse)').matches||innerWidth<760
  const view=makeThree(canvas,compact,false)
  const maxWidth=compact?960:1440
  const quality=resolutionControl(maxWidth,576,true,()=>lowerGraphics(compact))
  function applyQuality(){
    view.setShadows(quality.shadows)
    view.resize(quality.width,Math.max(1,Math.round(quality.width/aspect)))
  }
  function resize(){
    quality.resize(dimensions(canvas,renderWidth(canvas,compact,maxWidth,aspect))[0])
    applyQuality()
  }
  resize()
  const unsubscribe=observeGraphics(resize)
  return {resize,draw(frame:FreeFrame,cue='',source?:number[]){
    const life=feel.next(frame,cue,source)
    if(quality.sample(performance.now()))applyQuality()
    const {calls,triangles}=view.draw(frame,artwork,targets,env,project?.studio,look,light(frame.tick,frame.score),life,dress)
    metrics(canvas,frame.tick,calls,triangles)
    return life.sound
  },dispose(){unsubscribe();view.dispose()}}
}
