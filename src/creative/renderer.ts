import {cinematic} from '../graphics/cinematic'
import {observeGraphics} from '../graphics/preferences'
import {detailed,paletteOutput,renderWidth} from '../game3d/detail'
import {
  BackSide, Color, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry,
  Scene, ShaderMaterial,SphereGeometry,Vector3,WebGLRenderer,
  type BufferGeometry,
} from 'three'
import {customSky,mountStudio} from '../studio3d/render'
import { surfaceShader, rgb } from '../game3d/sculpt'
import {redrawForCapture} from '../captureScene'
import {resolutionControl} from '../game3d/resolution'
import { modelCopies } from '../game3d/artwork'
import { poseModel } from '../game3d/generatedModel'
import {actorPool} from '../game3d/actorRig'
import { magic } from '../game3d/magic'
import { clamp, EYE, WALL_HEIGHT } from './collision'
import {spatialFor,type SpatialEnvironment} from '../game3d/spatialEnvironment'
import {spatialDetails,spatialPalette,spatialWeather} from '../game3d/spatialScenery'
import { createCreative, degree, type CreativeState } from './physics'
import type { CreativeProject, SceneFile } from './types'
import type { LoadedArtwork } from '../loadArtwork'
import { blaster, firearm, muzzleZ, prop } from './models'
import { modelRecipes } from './recipes'
import { modelMesh } from './modelMesh'
import { modelTargets, type ModelTargets } from './modelTargets'
import { hex, terrain } from './terrain'
import { effectsOf } from './sceneTools'

const mix=(x:number,y:number,t:number)=>x+(y-x)*t
const turn=(x:number,y:number,t:number)=>x+Math.atan2(Math.sin(y-x),Math.cos(y-x))*t

function horizon(sky:string){
  return new Mesh(new SphereGeometry(85,24,16),new ShaderMaterial({
    uniforms:{sky:{value:rgb(hex(sky))}},side:BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 direction;
      uniform vec3 sky;
      void main(){
        vec3 d=normalize(direction);
        float daylight=smoothstep(.08,.58,dot(sky,vec3(.23,.67,.1)));
        vec3 mist=sky+mix(vec3(.035,.165,.27),vec3(.42,.35,.26),daylight);
        vec3 tint=mix(mist,sky,smoothstep(.0,.83,d.y));
        float halo=length(d-normalize(vec3(.42,.5,-1.)));
        vec3 sun=mix(vec3(.69,.81,1.),vec3(1.,.94,.74),daylight);
        tint+=sun*(.69*exp(-halo*8.)+.68*(1.-smoothstep(.087,.093,halo)));
        vec2 p=d.xz*170.;
        float spark=fract(sin(dot(floor(p),vec2(19.1,83.7)))*2289.);
        tint+=(1.-daylight)*smoothstep(.17,.61,d.y)*step(.968,spark)*(1.-smoothstep(.02,.27,length(fract(p)-.5)));
        gl_FragColor=vec4(tint,1.);
        ${paletteOutput}
      }`,
  }))
}

// Anchor dressing to solid map edges only. Sample long walls evenly to keep
// disconnected floor plans and large mazes within the same decoration budget.
function wallDetails(file:SceneFile,env:SpatialEnvironment,compact:boolean,seed:number){
  const details=spatialDetails(env,compact,seed)
  const walls:[number,number,number][]=[]
  const {map}=file
  for(let z=1;z<map.length-1;z++)for(let x=1;x<map[z].length-1;x++){
    if(map[z][x]!=='.')continue
    for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
      if(map[z+dz][x+dx]==='#')
        walls.push([x+.5+dx*.5,z+.5+dz*.5,Math.atan2(-dx,-dz)])
    }
  }
  const count=Math.min(compact?150:260,walls.length)
  for(let i=0;i<count;i++){
    const [x,z,angle]=walls[Math.floor(i*walls.length/count)]
    details.wall(x,0,z,angle,1,WALL_HEIGHT)
  }
  return details.finish()
}

function stage(file:SceneFile,camera:PerspectiveCamera,recipes:ReturnType<typeof modelRecipes>,targets:ModelTargets,
  compact:boolean,poster:boolean,effects:ReturnType<typeof effectsOf>,artwork?:LoadedArtwork,env?:SpatialEnvironment,studioSky?:string){
  const scene=new Scene()
  const palette=env && spatialPalette(env)
  const seed=[...file.id].reduce((s,c)=>Math.imul(s,31)+c.charCodeAt(0),731)
  const wall=env && wallDetails(file,env,compact,seed)
  const weather=env && spatialWeather(env,compact,seed,WALL_HEIGHT*.66)
  if(wall)scene.add(wall)
  if(weather)scene.add(weather.mesh)
  const css=(n:number)=>'#'+n.toString(16).padStart(6,'0')
  const style=env && palette ? {...file,sky:css(palette.sky),texture:env.material,
    wall:css(palette.wall),floor:css(palette.floor)} : file
  const hull=terrain(style,env?undefined:artwork?.texture,env)
  const paint=surfaceShader(palette?.mist??hex(file.sky),false)
  const glass=paint.clone()
  // The shared shader paints opaque props. Keep windows transparent on
  // every surface shader revision so players can see the room beyond.
  glass.transparent=true;glass.depthWrite=false
  glass.fragmentShader=`
      varying vec3 tint,toEye;
      varying vec4 surface;
      uniform float detail;
      void main(){
        vec3 v=normalize(toEye);
        vec3 n=normalize(surface.xyz);
        float grazing=pow(1.-min(1.,abs(dot(v,n))),4.);
        float streak=smoothstep(.78,1.,reflect(-v,n).y);
        vec3 reflection=vec3(.45,.66,.84)*(.45*grazing+.25*streak);
        gl_FragColor=vec4(tint+reflection*detail,.28+.22*grazing*detail);
        ${paletteOutput}
      }`
  const sparks=magic()
  const gun=blaster().mesh(paint)
  const weapons=new Map([['blaster',gun.geometry]])
  const backdrop=style.texture==='metal'?undefined:horizon(studioSky??style.sky)
  if(backdrop)scene.add(backdrop)
  const shade=new InstancedMesh(new PlaneGeometry(1,1).rotateX(-Math.PI/2),new ShaderMaterial({
    depthWrite:false,transparent:true,
    vertexShader:`varying vec2 p;
      void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      void main(){gl_FragColor=vec4(.02,.034,.072,.5*(1.-smoothstep(.1,.5,length(p))));
        ${paletteOutput}
      }`,
  }),Math.max(1,file.entities.length))
  shade.frustumCulled=false
  const contact=new Matrix4()
  scene.add(shade)
  const barrel=new Vector3()
  camera.add(gun)
  scene.background=new Color(style.sky)
  scene.add(hull.mesh,camera,sparks.mesh)
  const cache=new Map<string,BufferGeometry>()
  const inView=new Set<string>()
  const generated=new Map(Object.entries(targets).map(([slot,kind])=>
    [kind,modelCopies(artwork?.[slot as keyof ModelTargets],paint)]))
  const shared=new Set<BufferGeometry>()
  const models=file.entities.map(e=>{
    const custom=generated.get(e.kind)?.()
    if(custom){
      custom.traverse(part=>{if(part instanceof Mesh)shared.add(part.geometry)})
      scene.add(custom)
      return custom
    }
    const item=new Mesh(undefined,e.kind==='glass'?glass:paint)
    item.geometry.dispose()
    item.visible=false
    scene.add(item)
    return item
  })
  const lights=[Infinity,Infinity,Infinity,Infinity]
  const cast=actorPool(scene)
  let stride=0
  function draw(s:CreativeState,previous:CreativeState|undefined,alpha:number){
    const p=previous && previous.scene===s.scene && s.entered===previous.entered &&
      Math.hypot(s.x-previous.x,s.z-previous.z)<1 ? previous : s
    const tick=mix(p.tick,s.tick,alpha),t=tick/30
    const x=mix(p.x,s.x,alpha),z=mix(p.z,s.z,alpha),y=mix(p.y,s.y,alpha)
    const weapon=s.weapon??'blaster'
    if(s.weapon&&!weapons.has(weapon))weapons.set(weapon,firearm(s.weapon).mesh(paint).geometry)
    gun.geometry=weapons.get(weapon)!
    const recoil=clamp(1-(tick-s.shotAt)/(weapon==='automatic'?2.6:4),0,1),reload=Math.sin(Math.PI*s.reload/25)
    stride=mix(stride,Math.abs(s.x-p.x)+Math.abs(s.z-p.z)>.001?1:0,.2)
    const bob=Math.sin(t*13)*stride
    camera.position.set(x,y+EYE+.006*bob,z)
    backdrop?.position.copy(camera.position)
    camera.rotation.set(mix(p.pitch,s.pitch,alpha),-turn(p.yaw,s.yaw,alpha),0,'YXZ')
    weather?.update(t,camera)
    gun.position.set(.045+.0019*Math.sin(t*6.5)*stride,-.033+.0019*bob-.026*reload,-.037+.006*recoil)
    gun.rotation.set(.125*recoil-.47*reload,.165,.42*reload)
    gun.scale.setScalar(.112)
    const detail=Number(detailed(compact,poster))
    cast.begin()
    glass.uniforms.detail.value=paint.uniforms.detail.value=hull.mesh.material.uniforms.detail.value=detail
    paint.uniforms.time.value=t
    hull.mesh.material.uniforms.pulse.value=recoil*.61
    hull.mesh.material.uniforms.seconds.value=t
    if(env?.lighting==='emergency'){
      hull.mesh.material.uniforms.threat.value=s.entities.some(e=>e.visible&&e.kind==='guard'&&e.alert)?1:0
    }
    if(recoil>.33){
      gun.localToWorld(barrel.set(0,0,muzzleZ[weapon]))
      sparks.glow(barrel.x,barrel.y,barrel.z,0xffb542,.17,2)
    }
    lights.fill(Infinity)
    inView.clear()
    shade.count=0
    hull.tints.forEach(c=>c.setScalar(0))
    for(let i=0;i<s.entities.length;i++){
      const e=s.entities[i],old=p.entities[i]??e,obj=models[i]
      obj.visible=e.visible&&!e.open
      if(!obj.visible){
        if(e.hitAt+9>tick)sparks.glow(e.x,e.y+.4,e.z,0xffae39,1.4*(1-(tick-e.hitAt)/10),2)
        if(e.hitAt+21>tick&&!e.hp&&(e.kind==='crate'||e.kind==='glass')){
          const age=Math.max(0,(tick-e.hitAt)/30)
          for(let j=0;j<(compact?6:11);j++){
            const angle=2.4*j+i,reach=age*(.7+j%3*.32)
            const height=e.y+e.height*.55+age*(.65+j%4*.43)-4.91*age*age
            if(height>.02)sparks.glow(e.x+Math.sin(angle)*reach,height,e.z+Math.cos(angle)*reach,
              e.kind==='glass'?0x86f8ff:0xffbd6d,.18-age*.13,1.35-age)
          }
        }
        continue
      }
      const tint=hex(e.color)
      const hit=e.hitAt+3>tick
      const gx=mix(old.x,e.x,alpha),gz=mix(old.z,e.z,alpha)
      const d2=(gx-x)**2+(gz-z)**2
      if(e.y<.3&&e.kind!=='light'&&e.kind!=='hazard'){
        contact.makeScale(e.width*1.66+.13,1,e.depth*1.66+.13).setPosition(gx,.002,gz)
        shade.setMatrixAt(shade.count++,contact)
      }
      const swivel=e.kind==='guard'||e.kind==='npc'
      const item=e.kind==='item'||e.kind==='orb'
      const long=(e.kind==='door'||e.kind==='glass'||e.kind==='exit')&&e.depth>e.width
      const lift=item?.132+.036*Math.sin(t*3+i):swivel?.011*Math.sin(t*9+i):0
      const size=item||swivel?Math.min(1,Math.sqrt(d2)*2.5):1
      if(obj instanceof Mesh){
        const parts=recipes.get(e.id)
        const key=(parts?'custom/'+e.id:e.kind)+':'+(hit?'hit':e.color)
        inView.add(key)
        let geometry=cache.get(key)
        if(!geometry){
          const color=hit?0xfff1c0:tint
          geometry=(parts?modelMesh(parts,color):prop(e.kind,color)).mesh(paint).geometry
          cache.set(key,geometry)
        }
        obj.geometry=geometry
        obj.scale.set(long?e.depth:e.width,e.height,long?e.width:e.depth).multiplyScalar(size)
      }else{
        const fit=Math.min(Math.max(e.width,e.height,e.depth),e.height/obj.userData.height)
        obj.scale.setScalar(size*fit)
        poseModel(obj,t+i*.37,swivel?Math.hypot(e.x-old.x,e.z-old.z)*18:0,undefined,
          e.kind==='guard'&&e.shotAt>0&&e.shotAt+6>tick?'attack':e.kind==='npc'&&s.focus===e.id?'interact':undefined)
        if(hit)sparks.glow(gx,e.y+e.height*.55,gz,0xfff1c0,1.3,1.8)
      }
      obj.position.set(gx,e.y+lift,gz)
      obj.rotation.y=long?Math.PI/2:swivel?Math.PI-turn(old.yaw*degree,e.yaw*degree,alpha):
        item||e.kind==='switch'?Math.atan2(x-gx,z-gz):0
      if(detail&&swivel&&d2<225&&obj instanceof Mesh&&!recipes.has(e.id)){
        const guard=e.kind==='guard'
        const rig=cast.draw(guard?'guard':'scout',hit?0xfff1c0:tint,t+i*.37,{
          speed:Math.hypot(e.x-old.x,e.z-old.z)*18,hit:Number(hit),
          attack:Number(guard&&e.shotAt>0&&e.shotAt+6>tick),interact:!guard&&s.focus===e.id,
          weapon:guard?'blaster':undefined,
        })
        if(rig){
          obj.visible=false
          rig.position.set(gx,e.y,gz)
          rig.rotation.y=obj.rotation.y
          rig.scale.set(e.width/16,e.height/32,e.depth/16).multiplyScalar(size)
        }
      }
      if(e.kind==='guard'){
        const light=e.alert?0xff212d:tint
        sparks.glow(gx,e.y+e.height*.87,gz,light,.57,e.alert?1.45:.61)
        if(e.shotAt+3>tick&&e.shotAt>0)sparks.glow(gx,e.y+.48*e.height,gz,0xff812e,1,1.7)
      }
      if(item||e.kind==='light'||e.kind==='door'||e.kind==='switch'||e.kind==='exit'||e.kind==='hazard'){
        const center=e.y+lift+e.height*.52
        const power=e.kind==='light'?(effects.pulse.has(e.id)?1.05+.79*Math.sin(t*3.1+i):1.3):.53
        if(effects.embers.has(e.id))for(let j=0;j<(compact?4:8);j++){
          const rise=(t*.52+j*.277)%1,angle=j*2.4+t+i
          sparks.glow(gx+Math.sin(angle)*.24,center-.58+rise*1.16,gz+.21*Math.cos(angle),
            tint,.12,Math.sin(Math.PI*rise)*1.31)
        }
        if(e.kind!=='door')sparks.glow(gx,center,gz,tint,.86+.065*Math.sin(t*3),power)
        if(item)sparks.glow(gx,e.y+.02,gz,tint,.64,.58)
        const far=lights.indexOf(Math.max(...lights))
        if(d2<lights[far]){
          lights[far]=d2
          hull.sources[far].set(gx,center,gz)
          hull.tints[far].copy(rgb(tint)).multiplyScalar(power)
        }
      }
    }
    // Scripted colour changes cannot grow the set of retained geometries.
    // Shared meshes stay cached while any visible entity still uses one.
    for(const [key,g] of cache)if(!inView.has(key)){
      cache.delete(key)
      g.dispose()
    }
    shade.instanceMatrix.needsUpdate=true
    sparks.finish(t)
    return scene
  }
  return {draw,dispose(){
    cast.dispose()
    camera.remove(gun)
    if(wall){
      wall.geometry.dispose()
      if(Array.isArray(wall.material))wall.material.forEach(m=>m.dispose())
      else wall.material.dispose()
    }
    weather?.dispose()
    backdrop?.material.dispose();backdrop?.geometry.dispose()
    shade.dispose();shade.geometry.dispose();shade.material.dispose()
    for(const g of [hull.mesh.geometry,sparks.mesh.geometry,...weapons.values(),...cache.values(),...shared])g.dispose()
    for(const m of [hull.mesh.material,sparks.mesh.material,paint,glass,hull.atlas,hull.grid])m.dispose()
  }}
}

export function creativeRenderer(canvas:HTMLCanvasElement,project:CreativeProject,poster=false,artwork?:LoadedArtwork){
  const mobile=matchMedia('(pointer:coarse)').matches||innerWidth<760
  const device=poster?posterDevice(canvas):new WebGLRenderer({canvas,antialias:!mobile,powerPreference:'high-performance'})
  const finish=cinematic(device,{compact:mobile,poster})
  const recipes=modelRecipes(project)
  const effects=effectsOf(project)
  const targets=modelTargets(project)
  const camera=new PerspectiveCamera(70,5/3,.008,128)
  let drawn:Scene|undefined,studio:ReturnType<typeof mountStudio>|undefined
  if(!poster)redrawForCapture.set(canvas,()=>{if(drawn)finish.render(drawn,camera)})
  let level:ReturnType<typeof stage>|undefined,id=''
  const initialWidth=poster?clamp(canvas.width,360,1440):mobile?840:1280
  const quality=poster?undefined:resolutionControl(initialWidth,mobile?480:640)
  function resize(){

    const ratio=poster?canvas.width/canvas.height:canvas.clientWidth/Math.max(1,canvas.clientHeight)
    camera.aspect=clamp(ratio||5/3,.66,3)
    camera.updateProjectionMatrix()
    quality?.resize(renderWidth(canvas,mobile,initialWidth,camera.aspect))
    const width=quality?.width??initialWidth
    device.setSize(width,Math.round(width/camera.aspect),false)
  }
  resize()
  const unsubscribe=!poster&&observeGraphics(resize)
  canvas.dataset.renderer='three'
  function draw(s:CreativeState,prev?:CreativeState,alpha=1){
    if(!level||id!==s.scene){
      studio?.dispose();studio=undefined
      level?.dispose()
      level=stage(project.scenes.find(l=>l.id===s.scene)!,camera,recipes,targets,mobile,poster,effects,artwork,spatialFor(project,s.scene),customSky(project.studio))
      id=s.scene
    }
    if(quality?.sample(performance.now()))resize()
    drawn=level.draw(s,prev,alpha)
    if(project.studio){
      studio??=mountStudio(drawn,project.studio)
      studio.update((s.tick+(prev&&prev.scene===s.scene&&s.tick>0?alpha-1:0))/30)
    }
    finish.render(drawn,camera)
    if(navigator.webdriver||import.meta.env.MODE==='qa'){
      canvas.dataset.scene=s.scene
      canvas.dataset.tick=String(s.tick)
      canvas.dataset.cameraX=String(s.x)
      canvas.dataset.cameraZ=String(s.z)
      canvas.dataset.drawCalls=String(device.info.render.calls)
      canvas.dataset.triangles=String(device.info.render.triangles)
    }
  }
  return {draw,resize,dispose(){
    if(!poster)redrawForCapture.delete(canvas)
    studio?.dispose()
    level?.dispose()
    if(unsubscribe)unsubscribe()
    finish.dispose()
    if(poster)device.renderLists.dispose()
    else {device.resetState();device.dispose()}
  }}
}

// Gallery cards paint synchronously into 2D canvases. Reuse a single short-
// lived context for a batch so a long page cannot evict the active player.
let thumbnails:WebGLRenderer|undefined
let idle:ReturnType<typeof setTimeout>|undefined
function posterDevice(canvas:HTMLCanvasElement){
  thumbnails??=new WebGLRenderer({canvas,antialias:true,powerPreference:'low-power'})
  clearTimeout(idle)
  idle=setTimeout(()=>{
    thumbnails?.dispose()
    thumbnails?.forceContextLoss()
    thumbnails=undefined
  },700)
  return thumbnails
}
export function renderPoster(canvas:HTMLCanvasElement,project:CreativeProject,artwork?:LoadedArtwork){
  const temp=thumbnails?.domElement??document.createElement('canvas')
  const width=canvas.clientWidth&&canvas.clientWidth<360?Math.min(canvas.width,480):canvas.width
  const height=Math.round(width*canvas.height/canvas.width)
  if(temp.width!==width)temp.width=width
  if(temp.height!==height)temp.height=height
  const view=creativeRenderer(temp,project,true,artwork)
  try{
    view.draw(createCreative(project).state)
    canvas.getContext('2d')!.drawImage(temp,0,0,canvas.width,canvas.height)
  }finally{view.dispose()}
}
