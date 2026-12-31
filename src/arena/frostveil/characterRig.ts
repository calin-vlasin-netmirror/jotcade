import {Bone, Group, Matrix4, Skeleton, SkinnedMesh, Sphere, Vector3, type BufferGeometry, type Material} from 'three'
import {getItem} from '../catalog'
import type {ArenaSpec, Unit} from '../types'
import {arm,body,boot,cape,forearm,hand,head,leg,type Wardrobe} from './modelHeroes'
import {Sculpture,shine,sides,type V} from './modelGeometry'
import {forgeGear} from './heroGear'
import {wing} from './specialists'
import {gauntlet,greaves,streamer,waist,wingtip,tail} from './heroDetails'

export function armSpan(c:Wardrobe){return c.heavy?7.15:5.7}
const chains=['L','R'] as const
type Chain=typeof chains[number]
export type Joint='hips'|'spine'|'head'|'mantle'|'hem'|'orbit'|'jaw'|'tailRoot'|'tailEnd'|
  `${'fingers'|'eye'|'pennant'}${Chain}`|
  `${'shoulder'|'elbow'|'grip'|'thigh'|'knee'|'foot'}${Chain}`

// Each joint's parent is specified in anatomical order. Coordinates in the
// costume use model space. Animation rotates relative to the parent.
function bonesOf(c:Wardrobe){
  const ids={} as Record<Joint,number>
  const bones={} as Record<Joint,Bone>
  const rest={} as Record<Joint,V>
  const list:Bone[]=[]
  function pivot(name:Joint,origin:V,parent?:Joint){
    const bone=new Bone()
    bone.name=name
    bone.position.set(...origin)
    if(parent){
      bone.position.sub(new Vector3(...rest[parent]))
      bones[parent].add(bone)
    }
    ids[name]=list.length
    bones[name]=bone
    rest[name]=origin
    list.push(bone)
  }
  pivot('hips',[0,12.5,0])
  pivot('spine',[0,15,0],'hips')
  pivot('head',[0,23,0],'spine')
  pivot('mantle',[0,21,-2.6],'spine')
  if(c.form==='dragon')pivot('hem',[0,21,-2.6],'spine')
  else pivot('hem',[0,15,-5.1],'mantle')
  // Non-casters use the same spare joint budget for the ponytail, braids
  // and beard. The socket follows the head, independent of the cape.
  if(c.caster)pivot('orbit',[0,23,0],'spine')
  else pivot('orbit',[0,29,-2],'head')
  for(const [i,side] of chains.entries()){
    const s=sides[i],reach=s*armSpan(c),leg=2.45*s
    pivot(`shoulder${side}`,[reach,20.8,0],'spine')
    pivot(`elbow${side}`,[reach+s*.71,16.15,.66],`shoulder${side}`)
    pivot(`grip${side}`,[reach+s,15.22,4.9],`elbow${side}`)
    pivot(`thigh${side}`,[leg,12.5,0],'hips')
    pivot(`knee${side}`,[leg,6.5,1],`thigh${side}`)
    pivot(`foot${side}`,[leg,2,0],`knee${side}`)
  }
  // Keep the first 18 indices stable for shared equipment. Only allocate
  // additional joints for parts visible on the close character skin.
  if(c.highMaterials&&!c.lowDetail){
    const dragon=c.form==='dragon'
    pivot('jaw',[0,25.7,dragon?3.7:2.9],'head')
    if(dragon){
      pivot('tailRoot',[0,12,-3],'hips')
      pivot('tailEnd',[0,6,-13],'tailRoot')
    }
    for(const [i,side] of chains.entries()){
      const s=sides[i]
      pivot(`fingers${side}`,[rest[`shoulder${side}`][0]+s*2.12,15.18,6.13],`grip${side}`)
      pivot(`eye${side}`,[s*(dragon?2.78:1.85),dragon?28.31:27.1,dragon?5:4.15],'head')
      if(dragon)pivot(`pennant${side}`,[s*12.5,29.8,-9.28],i?'hem':'mantle')
      else if(c.hero.design?.cape!==false)pivot(`pennant${side}`,[s*3.44,15,-5.78],'hem')
    }
  }
  return {list,ids,bones,rest}
}
export type Rig=ReturnType<typeof bonesOf>
/** The complete costume with its joints, for a picture that is drawn without a graphics card. */
export function figure(c:Wardrobe){
  const rig=bonesOf(c)
  return {rig,geometry:sculpt(c,rig)}
}

function sculpt(c:Wardrobe,{ids,rest}:Rig){
  const g=new Sculpture(c.lowDetail,c.highMaterials,c.highMaterials)
  const close=c.highMaterials&&!c.lowDetail
  g.attach(ids.hips,[0,0,0],ids.spine,y=>(y-13)/5)
  body(g,c)
  if(close)waist(g,c)
  g.attach(ids.head)
  head(g,c,c.lowDetail||c.caster&&!close?undefined:ids)
  if(c.form==='dragon'){
    g.attach(ids.mantle,rest.mantle);wing(g,c,-1)
    g.attach(ids.hem,rest.hem);wing(g,c,1)
    if(close){
      for(const [i,side] of chains.entries()){
        g.attach(ids[`pennant${side}`],rest.mantle)
        wingtip(g,c,sides[i])
      }
      g.attach(ids.tailRoot,[0,0,0],ids.tailEnd,y=>(10-y)/4)
      tail(g,c)
    }else{
      g.attach(ids.hips)
      g.shaft([0,12,-3],[0,6,-13],3.01,1.56,c.mail)
      g.tip([0,6,-13],[0,8,-20],1.58,c.accent)
    }
  }else if(c.hero.design?.cape!==false){
    g.attach(ids.mantle,rest.mantle,ids.hem,y=>(-y-2)/(c.build==='assassin'?6:11))
    cape(g,c)
    if(close)for(const [i,side] of chains.entries()){
      g.attach(ids.hem,rest.mantle,ids[`pennant${side}`],y=>(-y-6)/4)
      streamer(g,c,sides[i])
    }
  }
  for(const [i,side] of chains.entries()){
    const s=sides[i],shoulder=rest[`shoulder${side}`],hip=rest[`thigh${side}`]
    g.attach(ids[`shoulder${side}`],shoulder)
    arm(g,c,s)
    g.attach(ids[`elbow${side}`],shoulder)
    forearm(g,c,s)
    g.attach(ids[`grip${side}`],shoulder)
    hand(g,c,s)
    if(close){
      g.attach(ids[`fingers${side}`],shoulder)
      gauntlet(g,c,s)
    }
    g.attach(ids[`thigh${side}`],hip,ids[`knee${side}`],y=>(-y-5)/1.6)
    leg(g,c)
    if(close)greaves(g,c)
    g.attach(ids[`foot${side}`],hip)
    boot(g,c)
  }
  if(c.caster){
    g.attach(ids.orbit,rest.orbit)
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3,r=12.5
      const x=Math.cos(a)*r,z=Math.sin(a)*r
      const moon=c.form==='sorcerer'
      g.gem(x,Math.sin(a)*3,z,moon?1.48:.84,moon?3.1:1.48,moon?1.51:.84,shine(c.hero.color,1.93))
      g.gem(x,Math.sin(a)*3-4.4,z,.46,.88,.46,c.ice,4)
    }
  }
  return g.finish()
}

// One skinned draw for the entire hero and one optional draw for gear.
// Shared geometry is immutable. Skeleton, pose and accessories are local.
export function dressHero(parent:Group,c:Wardrobe,spec:ArenaSpec,material:Material,parts:Map<string,BufferGeometry>){
  const rig=bonesOf(c)
  parent.add(rig.bones.hips)
  parent.updateMatrixWorld(true)
  const skeleton=new Skeleton(rig.list)
  function skin(name:string,geometry:BufferGeometry){
    const mesh=new SkinnedMesh(geometry,material)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    // A fixed model-space bound covers the full swing, leap and fall.
    mesh.boundingSphere=new Sphere(new Vector3(0,17,0),45)
    // Never rebind from an animated frame when acquiring or selling items.
    mesh.bind(skeleton,new Matrix4())
    parent.add(mesh)
    return mesh
  }
  let base=parts.get('skin')
  if(!base){
    base=sculpt(c,rig)
    parts.set('skin',base)
  }
  skin(c.hero.name,base)
  let gear:SkinnedMesh|undefined
  let equipped:string[]=[]
  function release(){
    gear?.removeFromParent()
    gear?.geometry.dispose()
    gear=undefined
  }
  function equip(u:Unit){
    if(u.items.length===equipped.length&&u.items.every((id,i)=>id===equipped[i]))return
    equipped=[...u.items]
    release()
    const items=equipped.map(id=>getItem(spec,id)).filter(i=>i!==undefined)
    if(items.length)gear=skin('Equipment',forgeGear(c,rig,items))
  }
  return {bones:rig.bones,equip,dispose(){release();skeleton.dispose()}}
}
