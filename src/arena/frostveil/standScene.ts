import * as T from 'three'
import type {LoadedArtwork} from '../../loadArtwork'
import {drawing} from '../../graphics/drawing'
import {drawsInSoftware} from '../../graphics/hardware'
import type {ArenaSpec,Hero,Portrait} from '../types'
import {biomes} from './biomes'
import type {Rig} from './characterRig'
import {registerHeroModels} from './heroImport'
import {stand} from './heroStance'
import {wardrobe} from './modelHeroes'
import {makeUnitVisual,type UnitVisual} from './models'
import {draftFrost} from './spec'

/** Where the hero stands on the canvas, in its own pixels. */
export type Spot={left:number;right:number;top:number;bottom:number}
type Look={key:string;cool:string;fill:number}
const looks:Record<NonNullable<Portrait['light']>,Look>={
  studio:{key:'#ffe4bd',cool:'#7fcfff',fill:1},
  sunset:{key:'#ffb46a',cool:'#a57bff',fill:.85},
  moon:{key:'#a9cdff',cool:'#5f86ff',fill:.8},
  magic:{key:'#ffb8f4',cool:'#7a6bff',fill:.9},
}
const ease=(x:number)=>1-(1-Math.min(1,x))**3

// A round spot of light that fades to nothing.
function haze(){
  const c=drawing(128,128),b=c.getContext('2d')!,g=b.createRadialGradient(64,64,0,64,64,64)
  for(const [at,strength] of [[0,'ff'],[.25,'b0'],[.55,'42'],[1,'00']] as const)g.addColorStop(at,'#ffffff'+strength)
  b.fillStyle=g
  b.fillRect(0,0,128,128)
  return new T.CanvasTexture(c)
}

/** The chosen hero on a stone in front of the player, drawn at the full
 * sharpness of the screen. The scene stays while heroes come and go.
 * Throws when the device has no graphics hardware for it. */
export function heroStand(canvas:HTMLCanvasElement,spec:ArenaSpec,ways:Map<string,number>,skins?:LoadedArtwork){
  const engine=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'})
  function close(){engine.dispose();engine.forceContextLoss()}
  if(drawsInSoftware(engine)){close();throw Error('No graphics hardware')}
  engine.shadowMap.enabled=true
  engine.shadowMap.type=T.PCFSoftShadowMap
  engine.toneMapping=T.NeutralToneMapping
  const settings={...spec}
  registerHeroModels(settings,skins)
  const biome=biomes[spec.theme],scene=new T.Scene(),camera=new T.PerspectiveCamera(24,1,10,500)
  const drop:(()=>void)[]=[close]
  // Metal needs something to reflect: a bright window, a cool wall and a dark floor.
  const room=new T.Scene(),panels:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>[]=[]
  function panel(color:string,power:number,x:number,y:number,z:number,w:number,h:number){
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(power),side:T.DoubleSide}))
    mesh.position.set(x,y,z);mesh.lookAt(0,0,0)
    panels.push(mesh);room.add(mesh)
  }
  panel('#fff0d2',9,-7,7,8,7,6)
  panel(biome.sky[0],2.6,9,3,2,5,9)
  panel(biome.crystals[2],5,4,5,-9,9,3)
  panel(biome.crystals[1],3.4,-9,2,-6,4,7)
  panel(biome.soil[0],.7,0,-6,0,20,20)
  panel(biome.haze[1],.55,0,12,0,24,24)
  const maker=new T.PMREMGenerator(engine),mirror=maker.fromScene(room,.05)
  for(const mesh of panels){mesh.geometry.dispose();mesh.material.dispose()}
  maker.dispose()
  drop.push(()=>mirror.dispose())
  scene.environment=mirror.texture
  scene.environmentIntensity=.62
  function lamp(power:number,x:number,y:number,z:number){
    const light=new T.DirectionalLight('#ffffff',power)
    light.position.set(x,y,z);light.target.position.set(0,18,0)
    scene.add(light,light.target)
    return light
  }
  // A warm key from the front, two rims from behind and a soft light beside
  // the player, which keeps every face readable.
  const key=lamp(3.5,-40,54,56),cool=lamp(6.5,-52,30,-46),warm=lamp(7,54,34,-40),near=lamp(1.05,14,26,90)
  near.color.set('#ffe9d6')
  key.castShadow=true
  key.shadow.mapSize.setScalar(matchMedia('(pointer:coarse)').matches?1024:2048)
  Object.assign(key.shadow.camera,{left:-36,right:36,bottom:-32,top:42,near:1,far:180})
  key.shadow.normalBias=.09;key.shadow.bias=-.0003;key.shadow.radius=3
  drop.push(()=>key.shadow.dispose())
  scene.add(new T.HemisphereLight(biome.sky[1],biome.soil[1],.4))
  // The stone, with a ring in the hero's color and light that rises from it.
  const glow=haze(),accent=new T.Color()
  drop.push(()=>glow.dispose())
  function piece<M extends T.Material>(geometry:T.BufferGeometry,material:M,y:number,parent:T.Object3D=scene){
    const mesh=new T.Mesh(geometry,material)
    mesh.position.y=y
    parent.add(mesh)
    drop.push(()=>{geometry.dispose();material.dispose()})
    return mesh
  }
  const rock=new T.Color(biome.rock[0]),plinth=new T.Group()
  scene.add(plinth)
  for(const [top,bottom,height,y,light] of [[15.4,16.1,1.2,-.6,1.05],[15.6,15.6,.5,-1.45,.42],[16.8,18.9,2.5,-2.95,.72]] as const){
    const stone=piece(new T.CylinderGeometry(top,bottom,height,14),new T.MeshStandardMaterial({color:rock.clone().multiplyScalar(light),roughness:.86,flatShading:true}),y,plinth)
    stone.receiveShadow=true
  }
  const beam=()=>new T.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,blending:T.AdditiveBlending})
  const rings=[[13.8,14.2],[12.2,12.33]].map(([a,b])=>{
    const ring=piece(new T.RingGeometry(a,b,72),beam(),.03,plinth)
    ring.rotation.x=-Math.PI/2
    return ring
  })
  const pool=piece(new T.PlaneGeometry(46,46),beam(),.05,plinth)
  pool.rotation.x=-Math.PI/2
  const halo=piece(new T.PlaneGeometry(92,92),beam(),24)
  halo.position.z=-26
  for(const mesh of [pool,halo])mesh.material.map=glow
  pool.material.opacity=.34;halo.material.opacity=.3
  const turn=new T.Group(),box=new T.Box3()
  scene.add(turn)
  let actor:UnitVisual|undefined,bones:Rig['bones']|undefined,costume=wardrobe({id:'',color:'#ffffff',role:'mage'} as Hero,0)
  let yaw=0,front=0,age=0,way=0
  let width=1,height=1,spot:Spot={left:0,right:1,top:0,bottom:1}
  function pose(time:number){
    actor!.pose(1.2+time,false,0)
    if(bones)stand(bones,costume,time,way)
  }
  // The whole figure, its weapon and the front of the stone fit into the spot.
  function fit(){
    const view=Math.tan(camera.fov*Math.PI/360)*2,pitch=.075
    const wide=Math.max(20,Math.abs(box.min.x),Math.abs(box.max.x))*2,tall=Math.max(30,box.max.y)+5
    const distance=Math.max(tall/(view*(spot.bottom-spot.top)/height),wide/(view*(spot.right-spot.left)/height))+7
    camera.aspect=width/height
    camera.position.set(0,tall/2-4+distance*Math.sin(pitch),distance*Math.cos(pitch))
    camera.lookAt(0,tall/2-4,0)
    camera.setViewOffset(width,height,width/2-(spot.left+spot.right)/2,height/2-(spot.top+spot.bottom)/2,width,height)
    camera.updateProjectionMatrix()
  }
  function show(hero:Hero){
    actor?.dispose()
    actor=makeUnitVisual(draftFrost(hero.id,0,52,settings).units[0],settings)
    // Big heroes stay a little bigger, but every one fits the same place.
    actor.root.scale.multiplyScalar((hero.design?.scale??1)**-.5)
    turn.add(actor.root)
    costume=wardrobe(hero,0,false,settings.art,true)
    way=ways.get(hero.id)??0
    bones=undefined
    // A model of its own brings its own way of standing.
    if(actor.root.getObjectByName('mantle')){
      bones={} as Rig['bones']
      actor.root.traverse(o=>{if((o as T.Bone).isBone)bones![o.name as keyof Rig['bones']]=o as T.Bone})
    }
    const look=looks[hero.portrait?.light??'studio']
    accent.set(hero.design?.accent??hero.color)
    key.color.set(look.key);cool.color.set(look.cool);near.intensity=1.05*look.fill
    warm.color.copy(accent).lerp(new T.Color('#ffffff'),.3)
    for(const mesh of [...rings,pool,halo])mesh.material.color.copy(accent)
    front=.3+(hero.portrait?.angle??0)*Math.PI/180
    yaw=0;age=0
    for(let t=-1.2;t<0;t+=.1)actor.pose(1.2+t,false,0)
    pose(0)
    turn.rotation.y=front
    turn.updateMatrixWorld(true)
    turn.traverse(o=>{if(o instanceof T.SkinnedMesh)o.computeBoundingBox()})
    box.setFromObject(turn)
    fit()
  }
  function size(w:number,h:number,ratio:number,place:Spot){
    width=w;height=h;spot=place
    engine.setPixelRatio(ratio)
    engine.setSize(w,h,false)
    if(actor)fit()
  }
  /** `still` keeps the hero in place for a player who asked for less motion. */
  function frame(dt:number,still=false){
    if(!actor)return
    age+=dt
    const arrive=still?1:ease(age/.55)
    turn.rotation.y=front+yaw-(1-arrive)*1.1
    pose(still?0:age)
    const pulse=still?0:Math.sin(age*1.9)
    rings[0].material.opacity=(.85+.15*pulse)*arrive
    rings[1].material.opacity=(.4+.1*pulse)*arrive
    engine.render(scene,camera)
  }
  return {show,size,frame,spin(by:number){yaw+=by},dispose(){
    actor?.dispose()
    for(const end of drop.reverse())end()
    scene.clear()
  }}
}
