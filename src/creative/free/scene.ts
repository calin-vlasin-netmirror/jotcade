import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DodecahedronGeometry,
  DynamicDrawUsage, Fog, HemisphereLight, InstancedMesh, MeshLambertMaterial, Object3D,
  PerspectiveCamera, Scene, SphereGeometry, SRGBColorSpace, Vector3
} from 'three'
import {graphicsLevel} from '../../graphics/preferences'
import {aimSun,finishMaterials} from './finish'
import {surfaceMap} from '../../game3d/artwork'
import {actorPool} from '../../game3d/actorRig'
import type {LoadedArtwork} from '../../loadArtwork'
import type {ModelTargets} from '../modelTargets'
import {modelBatches} from './modelBatches'
import {libraryActors} from './libraryActors'
import {isLibraryKind,libraryGroups} from '../../models3d/names'
import {materialLayer} from './surfaces'
import type {ArtDirection} from '../../graphicsDirector'
import {contactLayer} from './contacts'
import type {DrawCommand,SceneCommand} from './api'
import {bounded as n,type ColorReader} from './drawing'
import {modelParts,type Shape} from './models'
import type {atmosphere} from './scenery'

type Batch=Shape|'surface'

// Keep markings, props and all model parts untextured. Only broad planes
// drawn with box() are candidates for generated architectural materials.
function broadFace(args:DrawCommand['args']){
  const x=n(args[3])>=1.5,y=n(args[4])>=1.5,z=n(args[5])>=1.5
  return x&&y||x&&z||y&&z
}

// A library model that has not arrived yet is stood in for by a simple shape.
const standIns:Record<string,string>={people:'hero',monsters:'enemy',animals:'wolf',buildings:'tower',vehicles:'car',nature:'rock',things:'crate',space:'crate',terrain:'crate'}
export const standIn=new Map(Object.entries(libraryGroups).flatMap(([group,kinds])=>kinds.map(kind=>[kind,standIns[group]??'crate'] as const)))

// One batch per geometry, including compound models. Grow only the instance
// buffers required by this game, bounded by the per-frame command budget.
export function makeScene(compact:boolean,poster=false){
  const world=new Scene()
  const camera=new PerspectiveCamera(55,16/9,.035,2000)
  const generated=modelBatches(world,camera)
  const bodies=libraryActors(world,camera)
  const finishes=materialLayer(world)
  const contacts=contactLayer(world,camera)
  const rigPool=actorPool(world,true)
  const priorActors:{kind:string;time:number;x:number;y:number;z:number;speed:number;air:boolean}[]=[]
  const target=new Vector3()
  const fog=new Fog(0xffffff,30,200)
  world.fog=fog
  const ambient=new HemisphereLight(0xfffaf1,0xb7c3fa,1.94)
  world.add(camera,ambient)
  const key=new DirectionalLight(0xfff0d9,2.04)
  const rim=new DirectionalLight(0xbbe7ff,.9)
  rim.position.set(4,3,-6)
  key.castShadow=true
  const shadow=key.shadow
  shadow.normalBias=.018
  shadow.bias=-.0003
  shadow.mapSize.setScalar(compact?512:1024)
  world.add(key,key.target,rim)

  const finish=finishMaterials()
  let cast=true
  const material=new MeshLambertMaterial()
  // A soft, cool foot gradient makes even untextured props legible on Low.
  // Work in the instance's vertical extent so rotated primitives keep the
  // light on their upper face. No extra draw or normal-texture sampling.
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      #if defined(USE_INSTANCING_COLOR) && defined(USE_INSTANCING)
        vec3 upAxis=vec3(instanceMatrix[0].y,instanceMatrix[1].y,instanceMatrix[2].y);
        float v=dot(position,upAxis)/max(.00001,dot(abs(upAxis),vec3(1.)));
        vColor.rgb*=mix(vec3(.65,.69,.85),vec3(1.),smoothstep(-.5,.48,v));
      #endif
    `)
  }
  const cladding=new MeshLambertMaterial()
  // Scale each face's UVs in local metres without splitting the instanced
  // batch by dimensions. A long road and a small wall use the same tile size.
  cladding.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      #if defined(USE_MAP) && defined(USE_INSTANCING)
        vec3 size3=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vec2 span=abs(normal.x)>.5?size3.zy:(abs(normal.y)>.5?size3.xz:size3.xy);
        vMapUv*=span*.32;
      #endif
    `)
  }
  type Scenery=ReturnType<typeof atmosphere>
  let previous:Scenery|undefined
  function setSurface(image?:HTMLImageElement,scenery?:Scenery){
    if(previous===scenery && (scenery || cladding.map?.image===image))return
    instances.length=0
    if(!previous)cladding.map?.dispose()
    previous=scenery
    cladding.map=scenery?scenery.surface:image?surfaceMap(image):null
    if(!scenery && cladding.map)cladding.map.colorSpace=SRGBColorSpace
    cladding.needsUpdate=true
    const palette=scenery?.palette
    const bright=!scenery||scenery.env.lighting==='day'
    ambient.color.setHex(palette?.mist??0xfffaf1).lerp(light,palette ? .45 : 0)
    ambient.groundColor.setHex(palette?.wall??0xb7c3fa)
    ambient.intensity=bright?1.94:1.52
    key.color.setHex(palette?.light??0xfff0d9)
    key.intensity=bright?2.04:1.88
    rim.color.setHex(palette?.accent??0xbbe7ff)
    rim.intensity=palette?1.45:.9
  }
  const simpleSphere=new SphereGeometry(.5,8,5)
  const shapes={
    box:new BoxGeometry(),
    surface:new BoxGeometry(),
    sphere:compact?new SphereGeometry(.5,10,8):new SphereGeometry(.5,14,10),
    cylinder:new CylinderGeometry(.5,.5,1,12),
    cone:new ConeGeometry(.5,1,12).toNonIndexed(),
    facet:new CylinderGeometry(.24,.5,1,10).toNonIndexed(),
    stone:new DodecahedronGeometry(.5),
  }
  shapes.facet.computeVertexNormals()
  shapes.cone.computeVertexNormals()
  const batches={} as Record<Batch,InstancedMesh>
  const kinds=Object.keys(shapes) as Batch[]
  const needed={} as Record<Batch,number>
  // Worker frames are fresh arrays. Reuse GPU data only if the entire
  // prefix has the same batch layout and the pose, tint and size match.
  // Geometry growth, scenery replacement and model swaps invalidate reuse.
  const instances:{key:string;args:DrawCommand['args']}[]=[]
  const start={} as Record<Batch,number>,end={} as Record<Batch,number>
  let cursor=0,stable=true,reader:ColorReader|undefined
  function reused(key:string,args:DrawCommand['args']){
    const slot=instances[cursor++]
    if(!slot||slot.key!==key){
      stable=false
      instances[cursor-1]={key,args:args.slice()}
      return false
    }
    const stored=slot.args
    let equal=stable&&stored.length===args.length
    for(let i=0;i<args.length;i++){
      if(stored[i]!==args[i]){
        equal=false
        stored[i]=args[i]
      }
    }
    stored.length=args.length
    return equal
  }
  function reserve(shape:Batch,count:number){
    start[shape]=Infinity;end[shape]=0
    const previous=batches[shape]
    if(!previous&&shape==='surface'&&!count)return
    if(previous){
      previous.count=0
      if(previous.instanceMatrix.count>=count)return
      world.remove(previous)
      previous.dispose()
    }
    instances.length=0
    const capacity=Math.max(32,2**Math.ceil(Math.log2(Math.max(1,count))))
    const batch=new InstancedMesh(shapes[shape],shape==='surface'?cladding:material,capacity)
    batch.count=0
    batch.setColorAt(0,new Color())
    batch.instanceMatrix.setUsage(DynamicDrawUsage)
    batch.instanceColor!.setUsage(DynamicDrawUsage)
    batch.castShadow=batch.receiveShadow=true
    // With a moving set of instances last frame's bounding sphere isn't valid.
    batch.frustumCulled=false
    batches[shape]=batch
    world.add(batch)
  }
  const parent=new Object3D(),local=new Object3D(),paint=new Color(),tint=new Color()
  const light=new Color(0xffffff),surfaceColor=new Color()
  function put(shape:Batch,object:Object3D,color:Color){
    const batch=batches[shape]
    if(start[shape]===Infinity)start[shape]=batch.count
    end[shape]=batch.count+1
    batch.setMatrixAt(batch.count,object.matrix)
    batch.setColorAt(batch.count++,color)
  }
  function update(commands:SceneCommand[],color:ColorReader,horizon:Color,texture?:HTMLImageElement,
    art?:LoadedArtwork,targets?:ModelTargets,seconds=0,scenery?:Scenery,look?:ArtDirection,allowHaze=false,lines=720){
    setSurface(texture,scenery)
    cursor=0;stable=reader===color
    reader=color
    const level=poster?'Medium':graphicsLevel(compact)
    const premium=cast&&(level==='High'||level==='Ultra')
    const resolution=level==='Ultra'?2048:compact?512:1024
    if(shadow.mapSize.x!==resolution){
      shadow.map?.dispose()
      shadow.map=null
      shadow.mapSize.setScalar(resolution)
    }
    key.castShadow=cast&&level!=='Low'
    if(premium){
      finish.horizon.value.copy(horizon)
      if(finish.surface.map!==cladding.map){
        finish.surface.map=cladding.map
        finish.surface.needsUpdate=true
      }
    }
    const parts=(name:string)=>scenery && name==='tree'?scenery.trees:modelParts(standIn.get(name)??name)
    const cam=commands.findLast(c=>c.op==='camera')?.args??[0,9,13,0,0,0]
    camera.position.set(n(cam[0]),n(cam[1]),n(cam[2]))
    target.set(n(cam[3]),n(cam[4]),n(cam[5]))
    camera.lookAt(target)
    camera.fov=Math.max(10,n(cam[6],135,55))
    camera.updateProjectionMatrix()
    generated.start(art,targets,seconds,level==='High'||level==='Ultra')
    bodies.start(seconds,level,lines,art?.figures)
    rigPool.begin()
    let actors=0
    contacts.update(commands,poster||level==='Low'?24:level==='Medium'?48:96,key.castShadow)
    const distance=camera.position.distanceTo(target)
    scenery?.update(camera,seconds,distance)
    const span=Math.min(100,Math.max(10,distance*camera.getEffectiveFOV()/40))
    aimSun(key,target,span)
    const sc=shadow.camera
    sc.left=sc.bottom=-span
    sc.right=sc.top=span
    sc.far=span*5
    sc.updateProjectionMatrix()
    fog.near=Math.max(25,distance*2)
    fog.far=Math.max(170,distance*9)
    fog.color.copy(horizon)
    if(scenery){
      const {env}=scenery
      const amount=env.mist+(env.weather==='fog'?env.intensity:env.weather==='sand'?.6*env.intensity:0)
      fog.near=Math.max(7,distance*1.25)
      fog.far=Math.max(100,distance*7)/(1+amount*.45)
    }else if(allowHaze&&look?.id==='neon'&&distance>=6){
      // Isometric and chase cameras get a violet bounce at the far edge.
      // Keep authored weather, long vistas and close cameras legible.
      fog.near=distance*.35
      fog.far=Math.max(48,distance*3.6)
      fog.color.set(look.shadow)
    }
    for(const kind of kinds)needed[kind]=0
    // Keep crowd commands fully instanced. A lone player stays detailed
    // even in a scene with hundreds of enemies or scenery instances.
    const crowd={hero:0,robot:0,enemy:0}
    finishes.update(commands,color,horizon,seconds,key.position,look)
    for(const {op,args,material:finishKind} of commands){
      if(finishKind)continue
      if(op==='model'){
        if(generated.models.has(String(args[0]))||bodies.ready(String(args[0])))continue
        const role=args[0]
        if(role==='hero'||role==='enemy'||role==='robot')crowd[role]++
        for(const part of parts(String(args[0])))needed[part.shape]++
      }else if(op==='box'&&cladding.map&&broadFace(args))needed.surface++
      else if(op==='box'||op==='sphere'||op==='cone'||op==='cylinder')needed[op]++
    }
    for(const kind of kinds)reserve(kind,needed[kind])
    // Dense particle and crowd scenes use cheaper spheres, preserving all
    // positions, tints and silhouettes without issuing extra draw calls.
    batches.sphere.geometry=needed.sphere>300?simpleSphere:shapes.sphere
    for(const {op,args:a,material:finishKind} of commands){
      if(finishKind)continue
      if(op==='model'){
        const size=n(a[4],10000)
        if(size<=0)continue
        if((isLibraryKind(String(a[0]))||art?.figures?.has(String(a[0])))&&bodies.ready(String(a[0]))){
          bodies.put(a,color(a[5]))
          continue
        }
        parent.position.set(n(a[1]),n(a[2]),n(a[3]))
        parent.scale.setScalar(size)
        parent.rotation.set(0,n(a[6]),0)
        const replacement=generated.models.get(String(a[0]))
        if(replacement){
          replacement.put(parent)
          continue
        }
        const kind=String(a[0])
        if(premium&&actors<8&&(kind==='hero'||kind==='enemy'||kind==='robot')&&crowd[kind]<=32
          &&camera.position.distanceToSquared(parent.position)<size*size*625){
          // Draw commands have no simulation id. Matching consecutive
          // positions by slot only affects the gait, never game state.
          const {x,y,z}=parent.position
          const old=priorActors[actors]
          const dt=old&&kind===old.kind?seconds-old.time:-1
          const gap=dt>=0&&dt<.2?Math.hypot(x-old.x,z-old.z)/size:Infinity
          const follow=gap<1&&Math.abs(y-old.y)<size
          const speed=follow?(dt>0?Math.min(1,gap/(dt*2)):old.speed):0
          const air=follow&&(dt>0?Math.abs(y-old.y)>size*dt*1.25:old.air)
          paint.setStyle(color(a[5]))
          const rig=rigPool.draw(kind==='hero'?'scout':kind==='enemy'?'beast':'robot',paint,
            seconds+actors*.41,{speed,air})
          if(rig){
            priorActors[actors++]={kind,time:seconds,x,y,z,speed,air}
            rig.position.set(x,y-size*.5,z)
            rig.rotation.y=parent.rotation.y+Math.PI
            rig.scale.setScalar(size/32)
            continue
          }
        }
        const geometry=parts(kind)
        if(reused('model:'+kind,a)){
          for(const part of geometry)batches[part.shape].count++
          continue
        }
        paint.setStyle(color(a[5]))
        parent.updateMatrix()
        for(const part of geometry){
          const c=part.paint
          if(typeof c==='number')tint.setHex(c)
          else {
            tint.copy(paint)
            if(c==='shade')tint.multiplyScalar(.58)
            if(c==='light')tint.lerp(light,.19)
          }
          local.position.set(part.x,part.y,part.z)
          local.scale.set(part.w,part.h,part.d)
          local.rotation.set(part.pitch,part.yaw,part.roll,'YXZ')
          local.updateMatrix()
          local.matrix.premultiply(parent.matrix)
          put(part.shape,local,tint)
        }
      }else if(op==='box'||op==='sphere'||op==='cone'||op==='cylinder'){
        const ci=op==='box'?6:op==='sphere'?4:5
        const width=op==='box'?n(a[3],10000):n(a[3],5000)*2
        const height=op==='sphere'?width:n(a[4],10000)
        const depth=op==='box'?n(a[5],10000):width
        if(Math.min(width,height,depth)<.00001)continue
        const target=op==='box'&&cladding.map&&broadFace(a)?'surface':op
        if(reused(target,a)){
          batches[target].count++
          continue
        }
        local.position.set(n(a[0]),n(a[1]),n(a[2]))
        local.scale.set(width,height,depth)
        local.rotation.set(n(a[ci+2]),n(a[ci+1]),n(a[ci+3]),'YXZ')
        local.updateMatrix()
        paint.setStyle(color(a[ci]))
        if(target==='surface'&&scenery){
          const {palette}=scenery
          const base=height<width && height<depth ? palette.floor : palette.wall
          put('surface',local,paint.lerp(surfaceColor.setHex(base),.66).lerp(light,.07))
        }
        else if(target==='surface')put('surface',local,paint.lerp(light,.54))
        else put(op,local,paint)
      }
    }
    instances.length=cursor
    priorActors.length=actors
    generated.finish()
    bodies.finish()
    for(const kind of kinds){
      const batch=batches[kind]
      if(!batch)continue
      batch.material=premium?(kind==='box'?finish.box:kind==='surface'?finish.surface:finish.round):
        kind==='surface'?cladding:material
      batch.visible=batch.count!==0
      if(!batch.visible||!end[kind])continue
      for(const attr of [batch.instanceMatrix,batch.instanceColor!]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(start[kind]*attr.itemSize,(end[kind]-start[kind])*attr.itemSize)
        attr.needsUpdate=true
      }
    }
  }
  return {camera,world,lights:{ambient,key,rim},update,batches,setShadows(on:boolean){cast=on;key.castShadow=on},dispose(){
    rigPool.dispose()
    generated.dispose()
    bodies.dispose()
    contacts.dispose()
    finishes.dispose()
    shadow.dispose()
    finish.dispose()
    material.dispose()
    if(!previous)cladding.map?.dispose()
    cladding.dispose()
    simpleSphere.dispose()
    for(const geometry of Object.values(shapes))geometry.dispose()
    for(const batch of Object.values(batches))batch.dispose()
  }}
}
