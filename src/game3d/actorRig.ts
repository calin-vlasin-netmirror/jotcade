import {Bone,Color,DirectionalLight,Group,HemisphereLight,Matrix4,Mesh,Skeleton,SkinnedMesh,Sphere,Vector3,
  type BufferGeometry,type ColorRepresentation,type Scene} from 'three'
import {enamel,sides} from '../arena/frostveil/modelGeometry'
import {bindPoints,costume,heldItem,type Costume} from './actorSculpt'

export type Motion={
  speed?:number; air?:boolean; dash?:boolean; attack?:number; interact?:boolean; hit?:number
  weapon?:'boomerang'|'blaster'; thrown?:boolean
}
const clamp=(n:number)=>Math.min(1,Math.max(0,n))

// The animation clock is supplied by the game. Poses can be replayed or
// scrubbed without retaining animation state from a previously drawn actor.
function animate(b:Bone[],shape:Costume,t:number,m:Motion){
  const speed=clamp(m.speed??0),shot=clamp(m.attack??0),hit=clamp(m.hit??0)
  const air=Number(!!m.air),dash=Number(!!m.dash),talk=Number(!!m.interact)
  const cycle=t*(shape==='boss'?8:12.8),run=speed*(1-air)
  const rise=Math.sin(3.5*t),swing=Math.sin(cycle),step=swing*run
  const robot=shape==='guard'||shape==='robot',drone=shape==='drone'
  const recoil=shot*.27,lean=.23*speed+.34*dash-.22*hit
  b[0].position.y=12+rise*.14+Math.abs(step)*.56-hit*.82
  b[0].rotation.set(0,.18*step,.055*step)
  b[1].rotation.set(drone?-.035*rise:lean-recoil,-.32*step-.13*shot,-.091*step+.13*hit)
  b[2].rotation.set(-lean*.53+.06*talk*Math.sin(7*t),.09*step,0)
  b[3].rotation.set(-.04*rise-.13*hit,.12*Math.sin(1.95*t),-.055*talk)
  b[4].rotation.x=.14+.47*speed+.44*air+.36*dash+.08*Math.cos(4.4*t)
  b[5].rotation.set(.13+.29*Math.sin(7*t-.7)*(.3+speed),.2*step,.06*rise)
  b[6].rotation.set(.095*rise+.12*step,-.25*step,.09*Math.cos(5*t))
  for(const [i,s] of sides.entries()){
    const arm=7+6*i
    const lift=run*Math.max(0,-s*Math.cos(cycle))
    const leg=-step*s*.67+(s<0?-1.03:.5)*air
    const bend=.075+lift*.88+(s<0?.95:.6)*air
    const aim=s<0&&!!m.weapon
    const greet=s>0?talk:0
    const reach=aim?(robot?.69:.33)+.57*shot:s<0?.95*shot:0
    const shoulder=step*s*(aim?.11:.51)-reach-.12*air+.14*hit
    const elbow=-.14-lift*.33-.93*greet-.44*reach
    b[arm].rotation.set(drone?.13*rise+recoil:shoulder,0,s*(drone?.18*Math.sin(t*7):.08+air*.59+1.62*greet))
    b[arm+1].rotation.x=drone?.47*Math.cos(t*4+s):elbow
    b[arm+2].rotation.x=aim?-shoulder-elbow-lean-.22+recoil:.11*rise
    b[arm+3].rotation.x=leg
    b[arm+4].rotation.x=bend
    b[arm+5].rotation.x=-leg-bend+.33*lift
  }
}

function createActor(geometry:BufferGeometry){
  const parent=new Group()
  const bones:Bone[]=[]
  for(const [name,index,origin] of bindPoints){
    const joint=new Bone()
    joint.name=name
    joint.position.set(...origin)
    if(index>=0)joint.position.sub(new Vector3(...bindPoints[index][2]))
    ;(bones[index]??parent).add(joint)
    bones.push(joint)
  }
  parent.updateMatrixWorld(true)
  const skeleton=new Skeleton(bones)
  const material=enamel(true),dye=new Color()
  const compile=material.onBeforeCompile,cacheKey=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>cacheKey+'-actor'
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer)
    shader.uniforms.costumeTint={value:dye}
    shader.vertexShader='uniform vec3 costumeTint;\n'+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      if (color.r==color.g && color.g==color.b) vColor.rgb *= costumeTint;
    `)
  }
  const mesh=new SkinnedMesh(geometry,material)
  mesh.castShadow=mesh.receiveShadow=true
  mesh.boundingSphere=new Sphere(new Vector3(0,16,0),29)
  mesh.bind(skeleton,new Matrix4())
  parent.add(mesh)
  let gear:Mesh|undefined
  return {parent,pose(shape:Costume,body:BufferGeometry,tint:ColorRepresentation,t:number,m:Motion,tool?:BufferGeometry){
    parent.visible=true
    parent.name='Character / '+shape
    parent.rotation.set(0,0,0)
    mesh.geometry=body
    dye.set(tint)
    animate(bones,shape,t,m)
    if(tool){
      if(!gear){
        gear=new Mesh(tool,material)
        gear.castShadow=true
        bones[9].add(gear)
      }
      gear.geometry=tool
    }
    if(gear)gear.visible=!!tool&&!m.thrown
  },dispose(){
    parent.removeFromParent()
    skeleton.dispose()
    material.dispose()
  }}
}

// Only near actors get individual skeletons. Beyond the cap, scene
// renderers retain their existing low-poly or instanced representations.
// The same slot can draw a different role on the next frame.
export function actorPool(scene:Scene,lit=false){
  const slots:ReturnType<typeof createActor>[]=[]
  const bodies=new Map<Costume,BufferGeometry>(),tools=new Map<string,BufferGeometry>()
  let used=0
  const lights=new Group()
  function draw(shape:Costume,tint:ColorRepresentation,t:number,m:Motion){
    if(used>=8)return
    if(!lit&&!lights.parent){
      const sun=new DirectionalLight(0xfff3d7,2.51),rim=new DirectionalLight(0xa7ccff,1.84)
      sun.position.set(-4,7,4)
      rim.position.set(3,3,-4)
      lights.add(sun,rim,new HemisphereLight(0xf1f4ff,0x9b97dc,1.97))
      scene.add(lights)
    }
    let body=bodies.get(shape)
    if(!body){body=costume(shape);bodies.set(shape,body)}
    let actor=slots[used++]
    if(!actor){
      actor=createActor(body)
      slots.push(actor)
      scene.add(actor.parent)
    }
    const tool=m.weapon
    if(tool&&!tools.has(tool))tools.set(tool,heldItem(tool==='boomerang'))
    actor.pose(shape,body,tint,t,m,tool&&tools.get(tool))
    return actor.parent
  }
  return {draw,begin(){
    for(let i=0;i<used;i++)slots[i].parent.visible=false
    used=0
  },dispose(){
    lights.removeFromParent()
    for(const actor of slots)actor.dispose()
    for(const g of bodies.values())g.dispose()
    for(const g of tools.values())g.dispose()
    slots.length=used=0
    tools.clear();bodies.clear()
  }}
}
