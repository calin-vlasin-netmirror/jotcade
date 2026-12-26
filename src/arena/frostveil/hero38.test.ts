import {describe,it,expect,vi} from 'vitest'
import {Group,Mesh,SkinnedMesh,Vector3} from 'three'
import {type HeroDesign,armorStyles,weapons} from '../types'
import {validArena} from '../spec'
import {arenaWorld} from '../project'
import {frostSpec,draftFrost} from './spec'
import {isFrostHero} from './appearance'
import {heroImport,registerHeroModels} from './heroImport'
import {deathPhysics} from './heroRagdoll'
import type {Rig} from './characterRig'
import {makeUnitVisual} from './models'
import {artSlots,retainedArtwork} from '../../artwork'
import {type ModelSpec,isModelSpec} from '../../modelSpec'
import {validArtwork} from '../../../server/staging/artwork'

const id='brynja'
const actor=()=>draftFrost(id,0,91).units[0]
const base=frostSpec.customHeroes!.find(h=>h.id===id)!
const look:HeroDesign={weapon:'sword',armor:'plate',accent:'#f78b1c',scale:1.15,cape:true}
const outfit=(changes:Partial<HeroDesign>={})=>({...frostSpec,heroes:[id],customHeroes:[{...base,design:{...look,...changes}}]})
function first(root:Group){
  let found:SkinnedMesh|undefined
  root.traverse(m=>{if(m instanceof SkinnedMesh)found??=m})
  return found!
}

describe('38B art direction and 38C pose pipeline',()=>{
  it('bounds physical death work and reaches the same joint pose at 30 and 120 FPS',()=>{
    const settle=(fps:number)=>{
      const unit=actor(),player=makeUnitVisual(unit,outfit())
      const skin=first(player.root)
      const bones=Object.fromEntries(skin.skeleton.bones.map(node=>[node.name,node])) as Rig['bones']
      unit.hp=0
      for(let i=0;i<=fps;i++)player.pose(i/fps,false,0,{unit})
      const pose=[bones.elbowR,bones.shoulderL,bones.kneeL,bones.thighR,bones.head]
        .flatMap(bone=>bone.quaternion.toArray())
      expect(pose.every(Number.isFinite)).toBe(true)
      const puppet=deathPhysics(bones,0)
      puppet.apply(1e6)
      expect(puppet.steps).toBeLessThan(75)
      player.pose(2,false,0,{unit})
      expect(player.expired()).toBe(true)
      unit.hp=unit.maxHp
      player.pose(8,false,0,{unit})
      expect(bones.kneeL.rotation.y).toBe(0)
      expect(bones.kneeR.rotation.z).toBe(0)
      expect(player.expired()).toBe(false)
      player.dispose()
      return pose
    }
    const slow=settle(30),fast=settle(120)
    slow.forEach((value,i)=>expect(value).toBeCloseTo(fast[i],5))
  })
  it('lets cloth lag behind a turn, settle and remain bounded after a pause',()=>{
    const player=makeUnitVisual(actor(),outfit())
    const hem=first(player.root).skeleton.getBoneByName('hem')!
    const braids=first(player.root).skeleton.getBoneByName('orbit')!
    expect(braids.parent?.name).toBe('head')
    player.pose(.1,false,0)
    player.root.rotation.y+=2.9
    player.pose(.12,false,0)
    const start=hem.rotation.y
    const before=braids.rotation.y
    for(let i=1;i<=12;i++)player.pose(.12+i/60,false,0)
    expect(Math.abs(hem.rotation.y-start)).toBeGreaterThan(.02)
    expect(Math.abs(braids.rotation.y-before)).toBeGreaterThan(.025)
    player.pose(2000,false,0)
    expect(Math.abs(hem.rotation.y)).toBeLessThan(1)
    player.dispose()
  })
  it('branches the rig, weapon and surface caches by outfit and supports cheaper distant actors',()=>{
    const collection=weapons.map((weapon,i)=>makeUnitVisual(actor(),outfit({weapon,armor:armorStyles[i%5]})))
    const detailed=first(collection[0].root)
    const proxy=makeUnitVisual(actor(),outfit(),true)
    const low=first(proxy.root)
    expect(isFrostHero(outfit().customHeroes[0])).toBe(false)
    expect(new Set(collection.map(a=>first(a.root).geometry)).size).toBe(6)
    expect(low.geometry.index!.count).toBeLessThan(detailed.geometry.index!.count*.86)
    expect(low.material).not.toBe(detailed.material)
    expect(detailed.parent?.scale.y).toBeCloseTo(1.15)
    expect(validArena(outfit())).toBe(true)
    expect(validArena(outfit({scale:8}))).toBe(false)
    expect(validArena(outfit({accent:'url()'}))).toBe(false)
    const plain=makeUnitVisual(actor(),outfit({cape:false}))
    expect(first(plain.root).geometry.index!.count).toBeLessThan(detailed.geometry.index!.count)
    plain.dispose()
    proxy.dispose()
    collection.forEach(a=>a.dispose())
  })
  it('places the stance ankle on a rise under its foot, without changing gameplay or rig proportions',()=>{
    const unit=actor()
    const before=structuredClone(unit)
    const model=makeUnitVisual(unit,outfit())
    const skin=first(model.root)
    const ankle=skin.skeleton.getBoneByName('footR')!
    const knee=skin.skeleton.getBoneByName('kneeR')!
    const point=()=>ankle.getWorldPosition(new Vector3())
    model.pose(1,false,0,{ground:()=>0})
    const level=point(),length=level.distanceTo(knee.getWorldPosition(new Vector3()))
    model.pose(1,false,0,{ground:x=>x>0?1:0})
    expect(point().y-level.y).toBeCloseTo(1,1)
    expect(point().distanceTo(knee.getWorldPosition(new Vector3()))).toBeCloseTo(length,5)
    expect(unit).toEqual(before)
    model.dispose()
  })
  it('keeps model assignments within the current revision and falls back without the matching artwork',()=>{
    const spec={...outfit(),modelSlots:{modelHero:id}}
    const config=arenaWorld(spec)
    const artwork={modelHero:'c957ca67-7a98-42b5-94ab-89f1513dec96'}
    expect(validArena(spec)).toBe(true)
    expect(validArena({...spec,modelSlots:{modelHero:id,modelEnemy:id}})).toBe(false)
    expect(validArtwork(artwork,config)).toBe(true)
    expect(artSlots(config)).toContain('modelHero')
    expect(retainedArtwork(config,artwork)).toEqual(artwork)
    expect(retainedArtwork(arenaWorld(outfit()),artwork)).toEqual({})
    const imported:ModelSpec={version:1,parts:(['body','head','leftArm','rightArm'] as const).map((joint,i)=>({
      shape:'box',color:'#ff7090',glow:false,joint,x:i<2?0:i===2?-11:11,y:i===1?38:18,z:0,w:10,h:16,d:9,rx:0,ry:0,rz:0
    }))}
    expect(isModelSpec(imported)).toBe(true)
    const before=JSON.stringify(spec)
    registerHeroModels(spec,{modelHero:imported})
    const unit=actor()
    expect(heroImport(unit,base,structuredClone(spec))).toBeUndefined()
    const player=makeUnitVisual(unit,spec)
    expect(JSON.stringify(spec)).toBe(before)
    expect(player.root.name).toBe('Custom '+base.name)
    const joint=player.root.getObjectByName('leftArm') as Mesh
    const dispose=vi.fn()
    joint.geometry.addEventListener('dispose',dispose)
    player.pose(1,true,0)
    expect(joint.rotation.x).not.toBe(0)
    unit.hp=0
    player.pose(1.4,false,0)
    player.pose(2.68,false,0)
    expect(player.expired()).toBe(true)
    player.dispose()
    player.dispose()
    expect(dispose).toHaveBeenCalledTimes(1)
  })
})
