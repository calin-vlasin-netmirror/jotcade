import {Group,Mesh,type ShaderMaterial} from 'three'
import {paintedSurface} from '../../graphics/paintedSurface'
import {generatedModel,poseModel} from '../../game3d/generatedModel'
import type {ModelSpec,MotionState} from '../../modelSpec'
import type {LoadedArtwork} from '../../loadArtwork'
import type {ArenaSpec,Hero,Unit} from '../types'
import type {UnitVisual} from './models'
import {figureHero} from './figureHero'
import type {Recipe} from '../../figures/recipe'

// The revision owns the artwork. Never serialize model data or its private
// handles into commands, replays, online snapshots, or the director prompt.
// Round.replay reuses the source spec so it inherits the same appearance.
const library=new WeakMap<ArenaSpec,Map<string,ModelSpec|Recipe>>()
export function registerHeroModels(spec:ArenaSpec,loaded?:LoadedArtwork){
  if(!loaded||!spec.modelSlots)return
  const roster=new Map<string,ModelSpec|Recipe>()
  for(const slot of ['modelHero','modelEnemy','modelProp'] as const){
    const id=spec.modelSlots[slot]
    // A model made to order brings its own drawing, which is smoother than the plain parts.
    const asset=loaded.recipes?.[slot]??loaded[slot]
    if(id&&asset&&spec.heroes.includes(id))roster.set(id,asset)
  }
  library.set(spec,roster)
}

export function heroImport(unit:Unit,hero:Hero,spec:ArenaSpec,detailed=true):UnitVisual|undefined{
  const asset=library.get(spec)?.get(hero.id)
  if(!asset)return
  if('figure' in asset)return figureHero(unit,hero,asset,detailed)
  const root=new Group()
  root.name='Custom '+hero.name
  // A skinned import owns mutable pose buffers. Never share them between
  // players, even when both teams use copies of a single character.
  const model=generatedModel(asset)
  const height=Math.max(.55,model.userData.height)
  const scale=31*(hero.design?.scale??1)/height
  const original=new Set<ShaderMaterial>()
  const {material:surface,enable}=paintedSurface()
  enable(detailed)
  for(const child of model.children){
    if(!(child instanceof Mesh))continue
    child.castShadow=child.receiveShadow=true
    if(!child.geometry.attributes.surface){
      original.add(child.material)
      child.material=surface
    }
  }
  original.forEach(material=>material.dispose())
  root.add(model)
  let disposed=false,died=Infinity,expired=false,health=unit.hp,hurt=-Infinity,cast=-Infinity
  const cooldowns=unit.cooldowns.slice()
  const pose:UnitVisual['pose']=(t,walking,action,frame)=>{
    const u=frame?.unit??unit
    if(u.hp<health)hurt=t
    health=u.hp
    for(let i=0;i<u.cooldowns.length;i++){
      if((cooldowns[i]??0)<u.cooldowns[i])cast=t
      cooldowns[i]=u.cooldowns[i]
    }
    const fallen=health<=0||frame?.dead
    died=fallen?Math.min(t,died):Infinity
    const fall=Math.min(1,Math.max(0,t-died)/.62)
    const fade=Math.min(1,Math.max(0,t-died-.84)/.41)
    expired=fade===1
    const attacking=!fallen&&!u.stun&&(action>0||t-cast<.41||u.windup)
    const state:MotionState=attacking?(t-cast<.41&&asset.rig?.motions?.interact!==undefined?'interact':'attack'):
      walking&&!fallen&&!u.stun?'run':'idle'
    poseModel(model,t,state==='run'?1:0,undefined,state)
    model.scale.setScalar(scale*(1-.99*fade))
    model.rotation.z=fall*1.47
    model.rotation.x=(attacking?.14:0)-Math.max(0,1-(t-hurt)/.22)*.22
    model.position.y=4*fall
  }
  pose(0,false,0)
  return {root,pose,expired:()=>expired,dispose(){
    if(disposed)return
    disposed=true
    root.removeFromParent()
    for(const child of model.children)if(child instanceof Mesh)child.geometry.dispose()
    surface.dispose()
    root.clear()
  }}
}
