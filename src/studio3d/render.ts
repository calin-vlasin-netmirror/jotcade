import * as T from 'three'
import type {SceneNode,StudioScene} from './scene'
import {poseAt} from './scene'
import {createPhysics} from './physics'
import type {ModelSpec, ModelPiece} from '../modelSpec'
import {generatedModel,poseModel} from '../game3d/generatedModel'

const rad=Math.PI/180
export const customSky=(s?:StudioScene)=>s&&s.sky.toLowerCase()!=='#243451'?s.sky:undefined

// All patterns tile, live on the GPU and use the same deterministic texels in
// editor, game and exported files. They never require a URL or a DOM canvas.
function pattern(type:SceneNode['texture'],compact:boolean){
  const side=compact?32:64
  const data=new Uint8Array(side*side*4)
  let seed=65743
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const u=i/side,v=j/side,n=noise(),r=j*side+i
    let light=.85+n*.15
    if(type==='stone'){
      const y=v*5,x=u*3+(Math.floor(y)%2)*.5
      light=(x%1<.044||y%1<.08?.51:.82)+n*.18
    }else if(type==='grass'){
      light=.68+.25*n+.06*Math.sin((i+2*j)*.55)
    }else if(type==='wood'){
      const grain=2*Math.PI*(v*11+.26*Math.sin(2*Math.PI*u))
      light=(v*4%1<.044?.51:.83)+.12*Math.cos(grain)+.05*n
    }else if(type==='metal'){
      light=(u<.027||v<.027?.55:.88)+.08*Math.cos(6.28*v*9)+.04*n
    }else if(type==='ice'){
      light=Math.abs(Math.sin(6.28*(v+u*.5)+Math.sin(u*19)))<.11?1:.78+n*.12
    }
    const value=Math.round(255*light)
    data.set([value,value,value,255],r*4)
  }
  const map=new T.DataTexture(data,side,side)
  map.name='Studio '+type
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipMapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

function ground(n:SceneNode){
  // The first row is north (-Z), and the face diagonals match the height map.
  const geo=new T.PlaneGeometry(n.w,n.d,8,8).rotateX(-Math.PI/2)
  const position=geo.attributes.position
  for(let i=0;i<81;i++)position.setY(i,(n.heights?.[i]??0)*n.h)
  position.needsUpdate=true
  geo.computeVertexNormals()
  return geo
}

function particles(n:SceneNode,compact:boolean){
  const fire=n.kind==='fire'
  const count=fire?compact?22:55:compact?62:155
  const geometry=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
  const colors=new T.BufferAttribute(new Float32Array(count*3),3)
  geometry.setAttribute('position',position)
  geometry.setAttribute('color',colors)
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,n.h/2,0),Math.hypot(n.w,n.h,n.d))
  const material=new T.PointsMaterial({
    size:fire?.12*n.w:Math.max(.04,n.h/85),transparent:true,opacity:.91,
    depthWrite:false,vertexColors:true,blending:fire?T.AdditiveBlending:T.NormalBlending,
  })
  const points=new T.Points(geometry,material)
  const color=new T.Color(n.color)
  const seeds=Array.from({length:count},(_,i)=>({
    phase:i*.618%1,angle:i*2.4,radius:.1+.39*(i*.791%1),
    pace:fire?.7+i*.43%1:.12+i*.161%.13,
  }))
  function animate(seconds:number){
    const t=seconds*n.speed
    for(let i=0;i<count;i++){
      const {phase,angle,radius,pace}=seeds[i]
      const progress=(t*pace+phase)%1
      const a=angle+(fire?2*progress:.08*Math.sin(t+phase*8))
      const spread=fire?radius*(1-progress):radius
      position.setXYZ(i,n.w*spread*Math.sin(a),n.h*(fire?progress:1-progress),n.d*spread*Math.cos(a))
      const value=fire?(1-progress)*1.55:.65+phase*.35
      colors.setXYZ(i,color.r*value,color.g*value+(fire?value**4*.1:0),color.b*value)
    }
    position.needsUpdate=true
    colors.needsUpdate=true
  }
  animate(0)
  return {points,animate}
}

// All armour pieces sharing a joint are fused by generatedModel. The
// six resulting mesh pivots also survive the GLB export as named nodes.
function pilot(color:string,compact:boolean):ModelSpec{
  const parts:ModelPiece[]=[]
  const suit='#26283e',trim='#f6dda4',visor='#10192d',light='#95ffff'
  function piece(joint:ModelPiece['joint'],shape:ModelPiece['shape'],color:string,
    x:number,y:number,z:number,w:number,h:number,d:number,rz=0){
    parts.push({joint,shape,color,x,y,z,w,h,d,rx:0,ry:0,rz,glow:color===light})
  }
  piece('body','capsule',suit,0,49,0,28,37,17)
  piece('body','ball',color,0,56,1,34,25,22)
  piece('body','box',suit,0,43,0,30,5,20)
  piece('body','box',trim,0,43,10,8,6,3)
  piece('body','box',suit,0,54,-11,23,25,10)
  piece('body','crystal',light,0,56,12,8,10,3)
  piece('head','ball',color,0,82,-1,42,36,33)
  piece('head','ball',visor,0,81,6,39,27,27)
  piece('head','cylinder',trim,0,68,0,30,4,24)
  for(const side of [-1,1]){
    const arm=side>0?'rightArm':'leftArm',leg=side>0?'rightLeg':'leftLeg'
    const x=side*20,k=side*8
    piece('head','capsule',light,k,82,18,4,9,3)
    piece('head','ball',suit,x,82,-1,8,16,16)
    piece(arm,'capsule',suit,x,51,0,11,30,12)
    piece(arm,'ball',color,x,61,0,17,15,18)
    piece(arm,'cylinder',trim,x,48,0,12,4,12)
    piece(arm,'ball',suit,x,36,1,13,13,15)
    piece(leg,'capsule',suit,k,23,0,13,37,14)
    piece(leg,'box',suit,k,5,3,15,10,23)
    if(!compact){
      piece('head','cone',color,x+side,94,-3,8,15,6,side*-18)
      piece('head','ball',trim,x,82,-1,10,10,10)
      piece('body','capsule',trim,k,60,10,15,3,3,side*18)
      piece(arm,'cylinder',color,x,44,0,13,6,14)
      piece(leg,'ball',color,k,17,5,14,13,10)
      piece(leg,'box',trim,k,7,12,11,4,5)
    }
  }
  return {version:1,parts}
}

// A scene owns only the resources below its anchor. Native lights, sky,
// particle systems and shaders remain owned by the original renderer.
export function mountStudio(parent:T.Object3D,scene:StudioScene,editor=false,
  battlefield?:{metres:number,ground:(x:number,z:number)=>number}){
  const compact=scene.quality==='mobile'||(scene.quality==='auto'&&typeof matchMedia==='function'&&
    (matchMedia('(pointer:coarse)').matches||matchMedia('(max-width:760px)').matches))
  const anchor=new T.Group()
  anchor.name='Studio scene'
  parent.add(anchor)
  const objects=new Map<string,T.Object3D>()
  const geometries=new Map<string,T.BufferGeometry>()
  const paints=new Map<string,T.MeshStandardMaterial>()
  const textures=new Map<string,T.DataTexture>()
  const animate:Array<(t:number)=>void>=[]
  const batches:T.InstancedMesh[]=[]
  const physics=scene.nodes.some(n=>n.body==='dynamic')?createPhysics(scene):undefined
  const sceneRoot=parent instanceof T.Scene?parent:undefined
  const sky=customSky(scene)
  const oldBackground=sceneRoot?.background,oldFog=sceneRoot?.fog
  if(sceneRoot){
    if(sky||editor)sceneRoot.background=new T.Color(scene.sky)
    if(scene.fog)sceneRoot.fog=new T.FogExp2(scene.sky,.095*scene.fog)
  }
  const ambient=parent.children.find(o=>o instanceof T.HemisphereLight)
  const sun=parent.children.find(o=>o instanceof T.DirectionalLight)
  const oldAmbient=ambient?.intensity,oldSun=sun?.intensity
  const arena=!!battlefield
  if(ambient)ambient.intensity*=scene.ambient
  else if(!arena)anchor.add(new T.HemisphereLight(0xfffbf1,0xa4baff,scene.ambient*1.6))
  if(sun)sun.intensity*=scene.sun/1.6
  else if(!arena){
    const key=new T.DirectionalLight(0xffead1,scene.sun*1.3)
    key.position.set(-6,9,5)
    anchor.add(key,key.target)
  }

  function paint(n:SceneNode,tint=n.color,glow=n.glow){
    const matKey=[tint,n.texture,n.metal,n.rough,glow,n.kind==='water'].join('/')
    let material=paints.get(matKey)
    if(!material){
      let map
      if(n.texture!=='plain'){
        map=textures.get(n.texture)??pattern(n.texture,compact)
        textures.set(n.texture,map)
      }
      material=new T.MeshStandardMaterial({
        color:tint,metalness:n.metal,roughness:n.rough,emissive:tint,emissiveIntensity:glow,
        ...(map?{map}:{}),...(n.kind==='water'?{transparent:true,opacity:.69,depthWrite:false}:{}),
      })
      paints.set(matKey,material)
    }
    return material
  }
  type Form='box'|'sphere'|'cylinder'|'cone'|'stone'
  function geometry(kind:Form){
    const saved=geometries.get(kind)
    if(saved)return saved
    const g=kind==='box'?new T.BoxGeometry():
      kind==='sphere'?new T.SphereGeometry(.5,compact?10:24,compact?7:16):
      kind==='cylinder'?new T.CylinderGeometry(.5,.5,1,compact?9:20):
      kind==='cone'?new T.ConeGeometry(.5,1,compact?7:12):new T.DodecahedronGeometry(.5,0)
    geometries.set(kind,g)
    return g
  }

  let pointLights=0
  const regular=new Map<string,T.Mesh[]>()
  for(const n of scene.nodes){
    const root=new T.Group(),visual=new T.Group()
    objects.set(n.id,root)
    root.userData.studioId=n.id
    root.name=n.name
    root.position.set(n.x,n.y+(!n.parent&&battlefield?battlefield.ground(n.x,n.z):0),n.z)
    root.rotation.set(n.rx*rad,n.ry*rad,n.rz*rad)
    root.visible=!n.hidden
    root.add(visual)
    const mesh=(shape:Form,x:number,y:number,z:number,w:number,h:number,d:number,tint=n.color,glow=n.glow,host:T.Group=visual)=>{
      const o=new T.Mesh(geometry(shape),paint(n,tint,glow))
      o.position.set(x,y,z)
      o.scale.set(w,h,d)
      o.castShadow=o.receiveShadow=n.kind!=='water'&&n.kind!=='light'
      host.add(o)
      return o
    }
    const {kind,w,h,d}=n
    switch(kind){
      case 'group':break
      case 'terrain':{
        const tile=new T.Mesh(ground(n),paint(n))
        tile.receiveShadow=true
        visual.add(tile)
        break
      }
      case 'tree':
        mesh('cylinder',0,.22*h,0,.17*w,.44*h,.17*d,'#77462d')
        mesh('cone',0,.47*h,0,w,.53*h,d)
        mesh('cone',0,.74*h,0,w*.72,.52*h,d)
        if(!compact)mesh('cone',0,.59*h,0,w*.89,.52*h,d)
        break
      case 'tower':
        mesh('cylinder',0,.42*h,0,.83*w,.84*h,.83*d)
        mesh('cylinder',0,.08*h,0,w,.16*h,d)
        mesh('cylinder',0,.84*h,0,w,.12*h,d)
        for(let i=0;i<(compact?4:8);i++){
          const angle=i*Math.PI/(compact?2:4)
          mesh('box',.39*w*Math.sin(angle),.95*h,.39*d*Math.cos(angle),w*.19,h*.1,d*.19).rotation.y=angle
        }
        mesh('box',0,.5*h,d*.413,w*.14,h*.19,d*.024,'#ffcb70',1.5)
        break
      case 'hero':
      case 'model':{
        const parts=kind==='hero'?pilot(n.color,compact):n.model
        if(!parts){
          mesh('stone',0,h*.5,0,w,h,d)
          break
        }
        const model=generatedModel(parts)
        const size=new T.Box3().setFromObject(model).getSize(new T.Vector3())
        model.scale.set(w/Math.max(.001,size.x),h/Math.max(.001,size.y),d/Math.max(.001,size.z))
        // Replace the game palette shader with a lit, exportable vertex material.
        const standard=paint(n,'#ffffff').clone()
        standard.emissive.set(n.color)
        standard.vertexColors=true
        const original=new Set<T.Material>()
        for(const part of model.children)if(part instanceof T.Mesh){
          original.add(part.material)
          // Cylindrical UVs keep user-applied surface finishes consistent on
          // procedural meshes which otherwise only define vertex colours.
          if(standard.map){
            const pos=part.geometry.attributes.position
            const uv=new T.BufferAttribute(new Float32Array(pos.count*2),2)
            for(let i=0;i<pos.count;i++)uv.setXY(i,.5+Math.atan2(pos.getX(i),pos.getZ(i))/(2*Math.PI),pos.getY(i))
            part.geometry.setAttribute('uv',uv)
          }
          part.material=standard
          part.castShadow=part.receiveShadow=true
        }
        for(const shader of original)shader.dispose()
        visual.add(model)
        if(n.motion==='wave'||n.motion==='walk'||n.motion==='patrol')
          animate.push(t=>{
            poseModel(model,t*n.speed,n.motion==='wave'?0:1,undefined,n.motion==='wave'?'interact':'run')
            if(n.motion==='wave'){
              const arm=model.getObjectByName('rightArm')
              if(arm)arm.rotation.set(-.28,0,2.65+.42*Math.sin(t*n.speed*7))
            }
          })
        break
      }
      case 'road':
        mesh('box',0,h*.5,0,w,h,d)
        for(const side of [-1,1])mesh('box',w*.45*side,h+.002,0,w*.035,.006,d,'#ffe9a9')
        break
      case 'rock':mesh('stone',0,h*.5,0,w,h,d);break
      case 'light':
      case 'fire':
      case 'snow':{
        if(kind==='light')mesh('sphere',0,h*.5,0,w,h,d)
        else {
          const fx=particles(n,compact)
          animate.push(fx.animate)
          visual.add(fx.points)
        }
        if(kind!=='snow'&&n.glow>0&&!n.hidden&&pointLights<(compact?2:5)){
          const metres=battlefield?.metres??1
          const light=new T.PointLight(n.color,6*n.glow*metres**2,metres*Math.max(3,n.range*4))
          light.position.y=h*.5
          visual.add(light)
          pointLights++
          if(kind==='fire')animate.push(t=>{light.intensity=n.glow*metres**2*(5+.8*Math.sin(t*11))})
        }
        break
      }
      case 'water':
        mesh('box',0,h*.5,0,w,h,d)
        for(let i=0;i<(compact?3:7);i++){
          const ripple=mesh('box',0,h+.005,(i*.618%1-.48)*d,w*(.08+.1*(i*.378%1)),.005,d*.008,'#acfbff',.48)
          animate.push(t=>{ripple.position.x=w*.29*Math.sin(t*n.speed+i*1.23)})
        }
        break
      default:mesh(kind,0,h*.5,0,w,h,d)
    }

    if(n.motion!=='still')animate.push(time=>{
      const phase=n.speed*time
      if(n.motion==='path'){
        const [x,y,z,rx,ry,rz]=poseAt(n,time)
        root.position.set(x,y+(!n.parent&&battlefield?battlefield.ground(x,z):0),z)
        root.rotation.set(rx*rad,ry*rad,rz*rad)
      }
      if(n.motion==='spin')root.rotation.y=n.ry*rad+phase
      if(n.motion==='float')root.position.y+=Math.sin(phase)*n.range
      if(n.motion==='patrol')root.position.x+=Math.sin(phase)*n.range
      if(n.motion==='pulse')visual.scale.setScalar(1+.1*Math.sin(phase))
      if(n.motion==='wave'&&kind!=='hero'&&kind!=='model')visual.rotation.z=.24*Math.sin(phase)
      if(n.motion==='walk'&&kind!=='hero'&&kind!=='model')visual.position.y=.06*h*Math.abs(Math.sin(phase*7))
    })
    // Dynamic rigs retain articulated poses up close. Past their readable
    // distance use one low-poly mesh, with hysteresis at the changeover.
    // In an orthographic arena use its native zoom-independent silhouettes.
    const useLod=!editor&&!arena&&(kind==='hero'||kind==='model'&&n.model!==undefined)
    if(useLod){
      const lod=new T.LOD()
      lod.addLevel(visual,0)
      const shape=new T.Mesh(geometry('stone'),paint(n))
      shape.position.y=.5*h
      shape.scale.set(w,h,d)
      lod.addLevel(shape,Math.max(10,Math.max(w,h,d)*(compact?12:28)),.13)
      root.add(lod)
    }
    // The live player batches duplicate static primitives. Keep all editable
    // meshes addressable separately for picking and GLB export.
    if(!editor&&!useLod&&!n.hidden&&!n.parent&&n.body!=='dynamic'&&n.motion==='still'&&kind!=='water'){
      visual.traverse(o=>{
        if(!(o instanceof T.Mesh)||o.material.transparent)return
        const key=o.geometry.uuid+o.material.uuid
        const bucket=regular.get(key)??[]
        bucket.push(o)
        regular.set(key,bucket)
      })
    }
  }
  for(const node of scene.nodes)(objects.get(node.parent)??anchor).add(objects.get(node.id)!)
  if(regular.size){
    anchor.updateWorldMatrix(true,true)
    const inverse=anchor.matrixWorld.clone().invert()
    const m=new T.Matrix4()
    for(const meshes of regular.values())if(meshes.length>=3){
      const first=meshes[0]
      const batch=new T.InstancedMesh(first.geometry,first.material,meshes.length)
      batch.castShadow=first.castShadow
      batch.receiveShadow=first.receiveShadow
      meshes.forEach((o,i)=>{
        batch.setMatrixAt(i,m.multiplyMatrices(inverse,o.matrixWorld))
        o.removeFromParent()
      })
      batch.computeBoundingSphere()
      anchor.add(batch)
      batches.push(batch)
    }
  }

  function update(time:number){
    const positions=physics?.(time)
    for(const n of scene.nodes){
      const p=positions?.get(n.id)??n
      if(p!==n||n.motion==='float'||n.motion==='patrol')objects.get(n.id)!.position.set(p.x,p.y,p.z)
    }
    for(const f of animate)f(time)
    if(battlefield)for(const n of scene.nodes){
      if(n.parent||!(n.body==='dynamic'&&!n.hidden||n.motion==='float'||n.motion==='patrol'))continue
      const p=objects.get(n.id)!.position
      p.y+=battlefield.ground(p.x,p.z)
    }
  }

  function dispose(){
    anchor.removeFromParent()
    if(sceneRoot){
      sceneRoot.background=oldBackground??null
      sceneRoot.fog=oldFog??null
    }
    if(ambient)ambient.intensity=oldAmbient!
    if(sun)sun.intensity=oldSun!
    const geometry=new Set<T.BufferGeometry>(geometries.values())
    const materials=new Set<T.Material>(paints.values())
    anchor.traverse(o=>{
      if(o instanceof T.Mesh||o instanceof T.Points){
        geometry.add(o.geometry)
        materials.add(o.material)
      }
    })
    for(const batch of batches)batch.dispose()
    for(const g of geometry)g.dispose()
    for(const m of materials)m.dispose()
    for(const t of textures.values())t.dispose()
    objects.clear()
  }
  return {objects,update,dispose}
}
