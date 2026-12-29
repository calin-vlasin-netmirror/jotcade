import {Group,Mesh,type BufferGeometry} from 'three'
import type {ArenaSpec,Unit} from '../types'
import {getHero} from '../catalog'
import {towerStep} from '../world'
import {Sculpture,enamel} from './modelGeometry'
import {wardrobe} from './modelHeroes'
import {appearanceOf,isFrostHero} from './appearance'
import {dressHero} from './characterRig'
import {animateHero,type PoseFrame} from './heroMotion'
import {heroImport} from './heroImport'
import {bastion,footman,keystone,soldier,stonehorn} from './modelFort'
import {crownmaw,crown} from './crownmaw'

export type UnitVisual={
  root:Group
  facing?:Group
  waveMesh?:Mesh
  pose:(timeSeconds:number,walking:boolean,attacking:number,frame?:PoseFrame)=>void
  expired:()=>boolean
  dispose:()=>void
}

// Geometry and material ownership lives with the family, transformations with
// the individual. A wave of identical units never uploads duplicate buffers.
type Family={users:number;parts:Map<string,BufferGeometry>}
const families=new Map<string,Family>()
let material:ReturnType<typeof enamel>|undefined
let detailed:ReturnType<typeof enamel>|undefined
type Pose=UnitVisual['pose']

export function unitMapId(unit:Unit,spec:ArenaSpec){
  const step=unit.kind==='tower'?towerStep(spec,unit):0
  return unit.kind==='core'?'core-'+unit.team:unit.kind==='tower'?'tower-'+unit.team+'-'+unit.lane+(step?'-'+step:''):
    unit.kind==='neutral'&&!unit.boss?'camp-'+unit.home.x+'-'+unit.home.y:undefined
}

export function makeUnitVisual(unit:Unit,spec:ArenaSpec,lowDetail=false,highMaterials=true):UnitVisual{
  const team=unit.team===0?0x50e6dd:unit.team===1?0xff685c:0xfcc25a
  const hero=unit.kind==='hero'?getHero(spec,unit.hero):undefined
  const ranged=unit.range>50
  const siege=unit.kind==='creep'&&unit.radius>=10
  if(hero){
    const imported=heroImport(unit,hero,spec,highMaterials&&!lowDetail)
    if(imported)return imported
  }
  const fort=unit.kind==='tower'||unit.kind==='core'
  const id=unitMapId(unit,spec)
  const edits=id&&fort?spec.meshEdits?.[id]:undefined
  const style=id?spec.visualEdits?.[id]:undefined
  const local:BufferGeometry[]=[]
  // Neutral monsters use the rigid shader already loaded for the forts.
  // A plain, non-instanced enamel variant would compile on first sight of
  // a camp. Reserve that cheaper material for reduced LOD.
  const detailedSurface=highMaterials&&!lowDetail&&!!(hero||fort||unit.kind==='neutral'||unit.kind==='creep')
  const key=[unit.kind,detailedSurface,unit.boss,team,hero?.id,hero?.color,hero?.role,hero&&appearanceOf(hero),hero&&isFrostHero(hero),ranged,siege,
    hero&&JSON.stringify(hero.design),hero&&lowDetail,fort&&spec.theme,fort&&spec.art?.settlement,
    (hero||fort)&&spec.art?.palette,(hero||fort)&&spec.art?.style].join(':')
  const family=families.get(key)??{users:0,parts:new Map<string,BufferGeometry>()}
  if(!family.users)families.set(key,family)
  family.users++
  const root=new Group(),rig=new Group()
  root.name='Arena '+(hero?.name??unit.kind)+' '+unit.id
  // The Blender transform precedes the original yaw. Keep that yaw on a
  // separate joint so moving neutral units can still turn to face a target.
  let facing:Group|undefined
  if(style){
    const edit=new Group()
    edit.position.y=20*style.height
    edit.rotation.set(...style.r)
    edit.scale.set(...style.s)
    root.add(edit)
    facing=new Group()
    edit.add(facing)
  }
  const pivot=facing??root
  pivot.add(rig)
  const tinted=style&&style.color!=='#ffffff'?enamel(detailedSurface):undefined
  if(tinted&&style)tinted.color.set(style.color)
  const paint=tinted??(detailedSurface?(detailed??=enamel(true)):(material??=enamel()))
  function part(name:string,build:(g:Sculpture)=>void,x=0,y=0,z=0){
    let geo=family.parts.get(name)
    if(!geo){
      const g=new Sculpture(false,detailedSurface,detailedSurface&&unit.kind==='neutral')
      build(g)
      geo=g.finish()
      family.parts.set(name,geo)
    }
    const offsets=name==='bastion'||name==='keystone'?edits?.[name]:undefined
    if(offsets?.length){
      // Leave the cached family untouched. Neighbouring towers on the same
      // side share topology but may have different individual sculpt edits.
      geo=geo.clone()
      const p=geo.getAttribute('position')
      for(const [i,dx,dy,dz] of offsets)if(i>=0&&i<p.count){
        p.setXYZ(i,p.getX(i)+dx,p.getY(i)+dy,p.getZ(i)+dz)
      }
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
      local.push(geo)
    }
    const mesh=new Mesh(geo,paint)
    mesh.name=name
    mesh.castShadow=unit.kind!=='creep'||detailedSurface
    mesh.receiveShadow=true
    mesh.position.set(x,y,z)
    rig.add(mesh)
    return mesh
  }
  const phase=(unit.id*2.39996)%(Math.PI*2)
  let animate:Pose
  let expired=()=>false
  let release:(()=>void)|undefined
  let waveMesh:Mesh|undefined
  if(hero){
    const costume=wardrobe(hero,team,lowDetail,spec.art,detailedSurface)
    const model=dressHero(rig,costume,spec,paint,family.parts)
    rig.scale.setScalar(hero.design?.scale??1)
    const motion=animateHero(model.bones,costume,unit,phase,root)
    animate=(time,walking,action,frame)=>{
      model.equip(frame?.unit??unit)
      motion.pose(time,walking,action,frame)
    }
    expired=motion.expired
    release=model.dispose
  }else if(unit.kind==='core'||unit.kind==='tower'){
    const core=unit.kind==='core'
    part('bastion',g=>bastion(g,team,core,unit.team,spec))
    const jewel=part('keystone',g=>keystone(g,team,core,unit.team,spec))
    animate=(time,_walking,hit)=>{
      jewel.position.y=(core?52:45)+Math.sin(time*1.91+phase)*1.25+2*hit
      jewel.rotation.y=time*(core ? .73 : 1.04)+phase+hit*.69
      jewel.scale.setScalar(1+.17*hit)
    }
  }else if(unit.boss){
    part('Crownmaw',crownmaw)
    const aura=part('Shard crown',crown,0,42,7)
    animate=(time,_walk,_attack,frame)=>{
      const u=frame?.unit??unit
      const w=u.windup
      const t=w?Math.min(1,Math.max(0,((frame?.tick??w.start)-w.start)/(w.until-w.start))):0
      if(w)rig.rotation.y=Math.atan2(w.aim.x-u.x,w.aim.y-u.y)-root.rotation.y
      rig.rotation.x=-t*.24
      rig.scale.y=1+.021*Math.sin(time*2.4)+t*.11
      aura.position.y=45+Math.sin(time*1.7)*2+t*6
      aura.rotation.y=time*(u.hp<u.maxHp*.4?1.5:.55)
      aura.scale.setScalar(.88+t*.55)
    }
  }else{
    const beast=unit.kind==='neutral'
    const body=part(beast?'stonehorn':'footman',beast?stonehorn:g=>(detailedSurface?soldier:footman)(g,team,ranged,siege))
    if(unit.kind==='creep')waveMesh=body
    if(siege)rig.scale.setScalar(1.28)
    animate=(time,walking,hit)=>{
      const step=walking?Math.sin(time*13+phase):0
      rig.rotation.z=step*.095
      rig.rotation.x=(walking ? .064 : 0)+hit*(beast ? .29 : ranged ? -.13 : .25)
      rig.position.y=Math.abs(step)*1.09
      rig.position.z=(ranged?-1:2)*hit
    }
  }

  let disposed=false
  animate(0,false,0)
  return {root,facing,waveMesh,pose:animate,expired,dispose(){
    if(disposed)return
    disposed=true
    root.removeFromParent()
    release?.()
    tinted?.dispose()
    for(const geometry of local)geometry.dispose()
    rig.clear()
    root.clear()
    if(--family.users===0){
      for(const geo of family.parts.values())geo.dispose()
      families.delete(key)
      if(!families.size){material?.dispose();material=undefined;detailed?.dispose();detailed=undefined}
    }
  }}
}
