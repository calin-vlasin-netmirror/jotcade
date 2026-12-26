import {DynamicDrawUsage,Frustum,InstancedMesh,Matrix4,Sphere,Vector3,type Scene,type ShaderMaterial} from 'three'
import {Sculpt,type Point} from '../../game3d/sculpt'
import type {WorldTile} from './worldTiles'
type Prop=WorldTile['props'][number]
type Species=Prop['kind']|'tuft'|'yucca'
const tau=Math.PI*2

function pine(far:boolean){
  const m=new Sculpt()
  if(far){
    m.cone(0,-.38,0,.2,.12,1.66,0x835947,4)
    m.cone(0,.61,0,1.28,0,2.76,0x217168,6)
    m.cone(0,1.92,0,.85,0,2.72,0x5eab73,5,.7)
    return m
  }
  m.cone(0,-.5,0,.21,.1,2.37,0x854c36,6)
  // Slightly offset crowns with double skirts read as firs from overhead.
  for(let layer=0;layer<4;layer++){
    const y=.63+layer*.79,r=1.36-layer*.249
    const start=layer*.87
    m.rings(0,y,0,8,[
      [.31,0,0,0x193e48],
      [0,r,r*.95,0x193f48,.36],
      [.29,r*.88,r*.88,[0x18545a,0x206660,0x318569,0x57a967][layer],.52],
      [1.64,0,0,[0x22736a,0x34946a,0x62b465,0x99d574][layer],1],
    ],start)
  }
  m.cone(.03,4.3,0,.18,0,.65,0xb2d978,5,1)
  return m
}

function palm(far:boolean){
  const m=new Sculpt()
  const pos=(a:number,r:number,y:number):Point=>[.45+Math.cos(a)*r,y,Math.sin(a)*r]
  if(far)m.beam([0,-.47,0],[.45,3.79,0],.24,.15,0x926345,4)
  else{
    m.rings(0,0,0,7,[[-.47,.325,.325,0x693c29],[.67,.236,.236,0x7d4b30,0,-.06,0],
      [2,.183,.183,0xa4743b,0,.05,0],[3.2,.154,.154,0xbd843d,0,.28,0],
      [3.93,.164,.164,0xe1a85d,0,.45,0]])
    for(let i=0;i<3;i++){
      const [x,y,z]=pos(i*tau/3,.25,3.73-.08*i)
      m.ball(x,y,z,.167,.2,.173,0xa96024,4)
    }
  }
  const n=far?7:11
  for(let i=0;i<n;i++){
    const a=i*2.4,h=i%2?4.52:4.21,r=(i%2?1.93:2.19)+.18*Math.cos(i*7)
    const base=pos(a,0,3.78),crest=pos(a,1,h),tip=pos(a,r,i%2?3.51:2.96)
    const tint=[0x42bf68,0x7bce42,0x339932,0x8bce4f][i%4]
    if(far){m.tri(base,pos(a+.55,1,h),tip,tint,1);m.tri(base,tip,pos(a-.55,1,h),tint,1);continue}
    const left=pos(a+.44,1.08,h-.17),right=pos(a-.44,1.08,h-.17)
    m.tri(base,left,crest,tint,.51);m.tri(base,crest,right,0x308c48,.51)
    m.tri(crest,left,tip,tint,1);m.tri(crest,tip,right,0x58aa2d,1)
    for(const side of [-1,1]){
      const mid=pos(a+side*.12,1.34,h-.19)
      m.tri(crest,mid,pos(a+side*.33,1.8,h-.61),0x79c740,.9)
    }
  }
  return m
}

function stone(far:boolean){
  const m=new Sculpt()
  m.rings(0,0,0,far?5:7,[
    [-.43,1.04,.81,0x403e53],
    [.175,.97,.86,0x686174,0,.02,0],
    [.88,.64,.52,0x9993a0,0,.11,.05],
    [1.08,0,0,0xc5c1bc,0,.32,-.02],
  ])
  if(!far){
    m.rings(.87,0,-.14,5,[[-.21,.56,.42,0x252332],[.33,.36,.38,0x676270],[.61,0,0,0xa69ea1]])
    m.cone(-.6,-.19,.54,.58,.25,.46,0x817983,5)
  }
  return m
}

function cactus(far:boolean){
  const m=new Sculpt(),quality=far?4:7
  m.cone(0,-.43,0,.32,.247,3.13,0x269a6d,quality)
  if(!far)m.ball(0,2.67,0,.249,.24,.248,0x7dc953,5)
  for(const s of [-1,1]){
    const y=s>0?1.45:.99
    m.beam([0,y,0],[s*.627,y+.035,.08],.18,.198,0x1f7c62,quality)
    m.cone(s*.627,y-.111,.08,.223,.173,.82,0x54ba76,quality)
    if(!far)m.ball(s*.627,y+.69,.08,.173,.17,.173,0x83cd44,5)
  }
  if(!far){
    m.ball(.07,2.95,0,.147,.127,.147,0xe24550,4)
    m.cone(.09,3.04,0,.118,0,.093,0xffd573,4)
    for(let i=0;i<5;i++){
      const a=i*tau/5
      m.beam([.311*Math.cos(a),.13,.311*Math.sin(a)],[.253*Math.cos(a),2.56,.253*Math.sin(a)],.027,.014,0x72c55e,3)
    }
  }
  return m
}

function tuft(dry:boolean){
  const m=new Sculpt()
  const colors=dry?[0x85ab6e,0x9bb753,0x677f4b]:[0x92ba45,0x669936,0xa6cb45]
  for(let i=0;i<9;i++){
    const a=i*2.4,s=Math.sin(a),c=Math.cos(a)
    const r=.34+.26*Math.cos(i*.77)
    m.tri([.09*c-.097*s,-.09,.09*s+.097*c],[.09*c+.097*s,.012,.09*s-.097*c],
      [r*c,.33+.19*(i%3),r*s],colors[i%3],.61)
  }
  if(!dry){
    m.cone(.19,.5,.19,.09,0,.109,0xffcc24,4,.76)
    m.cone(-.15,.389,-.18,.08,0,.112,0xffcfcb,4,.69)
  }
  return m
}

function flora(kind:Species,far:boolean){
  if(kind==='pine')return pine(far)
  if(kind==='palm')return palm(far)
  if(kind==='stone')return stone(far)
  if(kind==='cactus')return cactus(far)
  return tuft(kind==='yucca')
}

// One near/far instance pool per visible species shared by all loaded tiles.
// Only the occupied prefix of each matrix buffer is uploaded per frame.
export function terrainFlora(world:Scene,material:ShaderMaterial,compact:boolean){
  const capacity=36*(compact?9:25)
  const batches=new Map<string,InstancedMesh>()
  const matrix=new Matrix4(),sphere=new Sphere()
  let count=0
  function batch(kind:Species,far:boolean){
    const key=far?kind+'-far':kind
    let group=batches.get(key)
    if(group)return group
    const geometry=flora(kind,far).mesh(material).geometry
    const colors=geometry.getAttribute('paint')
    if(kind==='stone')for(let i=0;i<colors.count;i++)colors.setW(i,-1)
    group=new InstancedMesh(geometry,material,capacity)
    group.name='landscape-'+key
    group.instanceMatrix.setUsage(DynamicDrawUsage)
    group.count=0
    group.frustumCulled=false
    batches.set(key,group)
    world.add(group)
    return group
  }
  const maxDist=compact?63:131
  const size=new Vector3()
  function submit(kind:Species,x:number,y:number,z:number,scale:number,yaw:number,camera:Vector3,frustum:Frustum){
    const dx=camera.x-x,dz=camera.z-z,dy=camera.y-y
    const d2=dx*dx+dz*dz
    if(d2>maxDist*maxDist)return
    const small=kind==='tuft'||kind==='yucca'
    if(small&&d2+dy*dy>(compact?18:36)**2)return
    const radius=(small?1:kind==='stone'?1.56:3.26)*scale
    sphere.center.set(x,y+.6*radius,z)
    sphere.radius=radius
    if(!frustum.intersectsSphere(sphere))return
    const far=!small&&d2+dy*dy>(compact?33:57)**2
    const target=batch(kind,far)
    if(target.count>=capacity)return
    matrix.makeRotationY(yaw).scale(size.setScalar(scale)).setPosition(x,y,z)
    target.setMatrixAt(target.count++,matrix)
    count++
  }
  function flush(){
    for(const group of batches.values()){
      group.visible=group.count>0
      if(!group.visible)continue
      const attr=group.instanceMatrix
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,group.count*16)
      attr.needsUpdate=true
    }
    return count
  }
  return {
    begin(){count=0;for(const group of batches.values())group.count=0},
    submit,flush,
    dispose(){
      for(const group of batches.values()){
        world.remove(group)
        group.geometry.dispose()
        group.dispose()
      }
      batches.clear()
    },
  }
}
