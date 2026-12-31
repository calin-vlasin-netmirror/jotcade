import * as T from 'three'
import type {LoadedArtwork} from '../../loadArtwork'
import {drawing,type Drawing} from '../../graphics/drawing'
import {createFilm} from '../../graphics/film'
import type {ArenaSpec,Hero,Point,Unit} from '../types'
import {arenaHeroes} from '../catalog'
import {arenaBases,towards} from '../world'
import {biomes} from './biomes'
import {elevation,type Quality} from './climate'
import {registerHeroModels} from './heroImport'
import {lighting} from './lighting'
import {makeUnitVisual} from './models'
import {Round} from './round'
import {draftFrost,preferredLane} from './spec'
import {makeTerrain} from './terrain'
import {tau,terrainRandom} from './terrainGround'
import {terrainKit} from './terrainKit'

/** `heroes` is the cover with the game's own heroes. `map` is the whole battlefield. */
export type Shot='heroes'|'map'
export type PosterJob={spec:ArenaSpec;shot:Shot;width:number;height:number;level:Quality;title?:string
  models?:Pick<LoadedArtwork,'modelHero'|'modelEnemy'|'modelProp'|'recipes'>}
const seed=11
const rest=()=>new Promise<void>(done=>setTimeout(done))

// Five different roles when the game has them, and any hero with a model of
// its own before the others. The first one stands in the middle.
export function castOf(spec:ArenaSpec):Hero[]{
  const own=new Set(Object.values(spec.modelSlots??{})),made=new Set(spec.customHeroes?.map(h=>h.id))
  const all=arenaHeroes(spec).filter(h=>spec.heroes.includes(h.id))
  // Games that share the built-in roster each start at another hero, so their covers differ.
  const mark=[...JSON.stringify([spec.theme,spec.art,spec.lanes,spec.teamSize])].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,7)
  const stock=all.filter(h=>!own.has(h.id)&&!made.has(h.id)),from=mark%Math.max(1,stock.length)
  const sorted=[...all.filter(h=>own.has(h.id)),...all.filter(h=>made.has(h.id)&&!own.has(h.id)),...stock.slice(from),...stock.slice(0,from)]
  const cast:Hero[]=[]
  for(const h of sorted)if(cast.length<5&&!cast.some(o=>o.role===h.role))cast.push(h)
  for(const h of sorted)if(cast.length<5&&!cast.includes(h))cast.push(h)
  return cast
}

const hex=(c:T.Color)=>'#'+c.getHexString()
// A sky that is brightest behind the heads and falls off to the corners.
function backdrop(dark:T.Color,bright:T.Color){
  const c=drawing(512,288),b=c.getContext('2d')!
  b.fillStyle=hex(dark.clone().multiplyScalar(.8))
  b.fillRect(0,0,512,288)
  const g=b.createRadialGradient(256,120,0,256,120,300)
  g.addColorStop(0,hex(bright));g.addColorStop(.45,hex(dark.clone().lerp(bright,.4)));g.addColorStop(1,hex(dark)+'00')
  b.fillStyle=g
  b.fillRect(0,0,512,288)
  const sky=new T.CanvasTexture(c)
  sky.colorSpace=T.SRGBColorSpace
  return sky
}
// Two small copies, each the average of a ring of shifted ones.
function soften(source:Drawing,width:number,height:number){
  for(const [step,reach] of [[2,width*.0016],[4,width*.0011]]){
    const c=drawing(Math.round(width/step),Math.round(height/step)),b=c.getContext('2d')!
    b.imageSmoothingQuality='high'
    for(let i=0;i<13;i++){
      const r=i?reach*(i%2?1:2):0,a=i*tau/6
      b.globalAlpha=1/(i+1)
      b.drawImage(source,Math.cos(a)*r,Math.sin(a)*r,c.width,c.height)
    }
    source=c
  }
  return source
}
// Gold letters with a dark edge. A long name gets smaller letters.
function lettering(b:CanvasRenderingContext2D,title:string,width:number,height:number){
  let size=height*.13
  const font=()=>b.font='900 '+Math.round(size)+'px Georgia, "Times New Roman", serif'
  font()
  const wide=b.measureText(title).width
  if(wide>width*.86){size*=width*.86/wide;font()}
  b.textAlign='center';b.textBaseline='alphabetic';b.lineJoin='round'
  const x=width/2,y=height*.925
  b.shadowColor='#000b';b.shadowBlur=size*.3;b.shadowOffsetY=size*.08
  b.strokeStyle='#3b1f0a';b.lineWidth=size*.11
  b.strokeText(title,x,y)
  b.shadowColor='transparent'
  const gold=b.createLinearGradient(0,y-size*.8,0,y+size*.15)
  gold.addColorStop(0,'#fff6d6');gold.addColorStop(.45,'#ffd980');gold.addColorStop(.55,'#e9a63c');gold.addColorStop(1,'#ffe3a0')
  b.fillStyle=gold
  b.fillText(title,x,y)
}

/** One finished picture of the arena, drawn from the same terrain, towers and heroes as a match.
 * Throws when the device has no graphics hardware for it. */
export async function arenaPoster({spec,shot,width,height,level,title,models}:PosterJob):Promise<Drawing>{
  const hour=spec.timeOfDay
  const settings:ArenaSpec={...spec,fog:false,weather:'clear',timeOfDay:!hour||hour==='dynamic'||hour==='night'?'day':hour}
  registerHeroModels(settings,models)
  const cast=castOf(settings)
  const game=new Round(cast[0].id,preferredLane(settings,cast[0].role),seed,settings)
  if(shot==='map'){
    // Far enough into a match for waves and heroes to be out on the lanes.
    game.pushLane()
    for(let i=0;i<360&&!game.paused;i++)game.advance()
  }
  const canvas=drawing(width,height)
  const engine=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance',failIfMajorPerformanceCaveat:true})
  // Some browsers hand out a software renderer all the same. It would keep the processor busy for a long time.
  const gl=engine.getContext(),names=gl.getExtension('WEBGL_debug_renderer_info')
  if(/swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(names?names.UNMASKED_RENDERER_WEBGL:gl.RENDERER)))){
    engine.dispose();engine.forceContextLoss()
    throw Error('No graphics hardware')
  }
  engine.setPixelRatio(1)
  engine.setSize(width,height,false)
  const scene=new T.Scene()
  const drop:(()=>void)[]=[()=>engine.dispose()]
  const ground=(x:number,z:number)=>elevation(x,z,settings)
  // `strike` holds a hero in the middle of an attack, `intro` in a greeting.
  function place(unit:Unit,at:Point,yaw:number,size=1,strike=0,intro=0){
    const actor=makeUnitVisual(unit,settings,false,true)
    actor.root.position.set(at.x,ground(at.x,at.y),at.y)
    ;(actor.facing??actor.root).rotation.y=yaw
    actor.root.scale.multiplyScalar(size)
    const aim={x:at.x+Math.sin(yaw)*60,y:at.y+Math.cos(yaw)*60}
    if(strike)unit.windup={kind:'attack',aim,target:-1,start:0,until:100,power:1}
    // Cloth and hair settle over a few steps.
    for(let t=0;t<=1.2;t+=.1)actor.pose(t,false,0,{unit,tick:strike*100,ground,intro})
    scene.add(actor.root)
    drop.push(()=>actor.dispose())
    return actor.root
  }
  function map(){
    const lights=lighting(engine,scene,level)
    drop.push(()=>lights.dispose())
    // Lower than in a match, so that towers and trees stand up.
    const pitch=1.15,ratio=1/Math.sqrt(1+pitch*pitch)
    const wide=Math.max(1150,700*width/height),deep=wide*height/width
    const camera=new T.OrthographicCamera(-wide/2,wide/2,deep/2,-deep/2,1,1800)
    const centre={x:500,y:476}
    camera.position.set(centre.x,790*ratio,centre.y+790*pitch*ratio)
    camera.lookAt(centre.x,0,centre.y)
    camera.updateProjectionMatrix()
    lights.render(game.state,camera,centre,0,seed,1,false,.32)
  }
  function heroes(){
    const biome=biomes[settings.theme]
    const [home,enemy]=arenaBases(settings)
    const at=towards(home,enemy,118)
    // The team stands in front of its own base and looks towards the river.
    const along=Math.atan2(at.x-home.x,at.y-home.y)
    const ahead=new T.Vector3(Math.sin(along),0,Math.cos(along)),side=new T.Vector3(ahead.z,0,-ahead.x)
    const floor=ground(at.x,at.y)
    const spot=(x:number,y:number,z:number)=>new T.Vector3(at.x+side.x*x+ahead.x*z,floor+y,at.y+side.z*x+ahead.z*z)
    const camera=new T.PerspectiveCamera(28,width/height,4,1500)
    camera.position.copy(spot(0,20,150))
    camera.lookAt(spot(0,36,0))
    // Shields and hammers stand on the right, where the shield does not hide the face.
    const order=[...cast]
    const guard=order.findIndex((h,i)=>i>0&&h.role==='warden')
    if(guard>0&&guard!==2)[order[2],order[guard]]=[order[guard],order[2]]
    const spots=[[-1,30,.1,1.42,0,1],[-30,10,.3,1.3,0,.6],[30,8,-.3,1.27,0,0],[-60,-12,.42,1.3,0,.35],[64,-8,-.5,1.32,0,.5]]
    const actors=order.map((hero,i)=>{
      const [x,z,turn,size,strike,intro]=spots[i],p=spot(x,0,z)
      // An own model cheers with both arms up, which would cover its neighbors. It stands instead.
      const own=Object.values(settings.modelSlots??{}).includes(hero.id)
      return place(draftFrost(hero.id,0,52,settings).units[0],{x:p.x,y:p.z},along+turn,size,strike,own?0:intro)
    })
    // The wood closes in behind the base, and motes drift through the light.
    const grove=new T.Group()
    scene.add(grove)
    const kit=terrainKit(grove,settings.theme,settings,undefined,level==='High'||level==='Ultra')
    const rand=terrainRandom(4177)
    function far(x:number,z:number,h:number,r:number,dim:number){
      const p=spot(x,0,z),ink=new T.Color(biome.trees[Math.floor(rand()*3)]).multiplyScalar(dim)
      kit.put(rand()<.4&&settings.theme==='forest'?'fir':'forest',hex(ink),p.x,-6,p.z,r,h,r,rand()*tau)
    }
    for(let i=0;i<26;i++)far(-230+i*18.4+rand()*12,-205-rand()*40,105+rand()*45-Math.max(0,40-Math.abs(i-12.5)*7),30+rand()*14,.5)
    for(let i=0;i<12;i++)far((i%2?1:-1)*(104+rand()*62),-70-rand()*90,92+rand()*40,26+rand()*12,.3)
    for(let i=0;i<70;i++){
      const p=spot(rand()*260-130,2+rand()*70,60-rand()*190)
      kit.glow(p.x,p.y-ground(p.x,p.z),p.z,.5+rand()*1.3,i%3?'#ffe6a8':biome.spray)
    }
    const halo=spot(0,0,-104)
    kit.glow(halo.x,58,halo.z,82,'#1f6f6c')
    kit.glow(halo.x,60,halo.z,30,'#6f9c90')
    const trees=kit.build(true)
    drop.push(()=>trees.dispose())
    trees.animate(.6,.4,game.state.terrain)
    // Warm key from the front, two coloured rims from behind.
    const accent=new T.Color(settings.art?.palette??biome.crystals[1])
    const lamp=(color:T.ColorRepresentation,power:number,x:number,y:number,z:number)=>{
      const light=new T.DirectionalLight(color,power)
      light.position.copy(spot(x,y,z));light.target.position.copy(spot(0,22,0))
      scene.add(light,light.target)
      return light
    }
    const key=lamp(new T.Color(biome.sun[1]).lerp(new T.Color('#ffd9a0'),.5),4.6,-70,105,140)
    key.castShadow=true
    key.shadow.mapSize.setScalar(2048)
    Object.assign(key.shadow.camera,{left:-150,right:150,bottom:-110,top:110,near:1,far:520})
    key.shadow.normalBias=.35;key.shadow.bias=-.0004
    drop.push(()=>key.shadow.dispose())
    lamp(new T.Color(biome.crystals[1]).lerp(accent,.5),5.4,110,70,-120)
    lamp('#7fd8ff',4.4,-120,50,-110)
    const glow=new T.PointLight('#50e6dd',9000,190,1.6)
    glow.position.copy(spot(0,62,-92))
    scene.add(glow,new T.HemisphereLight(biome.sky[1],biome.soil[1],.8))
    engine.shadowMap.enabled=true
    engine.shadowMap.type=T.PCFSoftShadowMap
    const dark=new T.Color(biome.haze[0]),bright=new T.Color(biome.haze[1]),sky=backdrop(dark,bright)
    drop.push(()=>sky.dispose())
    scene.fog=new T.Fog(dark.clone().lerp(bright,.22),210,560)
    scene.background=sky
    // Everything behind the heroes is out of focus. It is drawn once without
    // them and small, and that picture stands behind the sharp foreground.
    for(const root of actors)root.visible=false
    engine.render(scene,camera)
    const behind=new T.CanvasTexture(soften(canvas,width,height))
    behind.colorSpace=T.SRGBColorSpace
    drop.push(()=>behind.dispose())
    for(const root of actors)root.visible=true
    grove.visible=false
    scene.background=behind
    camera.far=222
    camera.updateProjectionMatrix()
    const film=createFilm(engine,{arena:false,ultra:false})
    drop.push(()=>film.dispose())
    film.uniforms.grade.value.set(1.12,1.1,0,.3)
    film.render(scene,camera)
  }
  try{
    await rest()
    const land=makeTerrain(scene,game.state,level,seed)
    drop.push(()=>land.dispose())
    land.viewport(500,500,1400,1400)
    land.animate(.6,.4,game.state.terrain)
    await rest()
    for(const u of game.state.units){
      const fort=u.kind==='tower'||u.kind==='core'
      if(u.hp&&(fort||shot==='map'))place(u,u,u.team?-Math.PI/4:Math.PI*.75)
    }
    await rest()
    if(shot==='map')map()
    else heroes()
    const picture=drawing(width,height),b=picture.getContext('2d') as CanvasRenderingContext2D
    b.drawImage(canvas,0,0)
    if(shot==='heroes'){
      // Close the frame: dark towards the feet and the corners.
      const down=b.createLinearGradient(0,height*.55,0,height)
      down.addColorStop(0,'#050a1200');down.addColorStop(1,'#050a12b0')
      b.fillStyle=down;b.fillRect(0,0,width,height)
      const edge=b.createRadialGradient(width/2,height*.45,height*.45,width/2,height*.45,width*.62)
      edge.addColorStop(0,'#050a1200');edge.addColorStop(1,'#050a1299')
      b.fillStyle=edge;b.fillRect(0,0,width,height)
    }
    if(title)lettering(b,title,width,height)
    return picture
  }finally{
    for(const end of drop.reverse())end()
    scene.clear()
    engine.forceContextLoss()
  }
}
