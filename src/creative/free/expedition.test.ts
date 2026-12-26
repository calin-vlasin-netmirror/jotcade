import {Box3,Color,Matrix4,Vector3} from 'three'
import {expect,test} from 'vitest'
import {modelTargets} from '../modelTargets'
import {checkProject} from '../project'
import type {CreativeProject} from '../types'
import {assetKind,expeditionKinds,modelKinds,spriteKinds,type Format} from './api'
import {orbit,rally} from './examples'
import {createFree} from './game'
import {modelParts} from './models'
import {makeScene} from './scene'

function project(format:Format,kinds:readonly string[]=expeditionKinds):CreativeProject{
  const draw=kinds.map((kind,i)=>format==='2d'?
    `sprite('${kind}',s.x+${40+i*74},260,70,'#19ccff')`:
    `model('${kind}',s.x+${i-6},0,0,1,'#19ccff')`).join(';')
  return {...(format==='2d'?orbit:rally),scripts:[
    {id:'init',source:'s.x=0'},
    {id:'update',source:'if(i.right)s.x++;if(i.pressA)win()'},
    {id:'draw',source:draw},
  ]}
}

test.each(['2d','3d'] as const)('the Creative %s validator and VM accept all expedition assets',format=>{
  const kinds=format==='2d'?spriteKinds:modelKinds
  expect(new Set(kinds).size).toBe(kinds.length)
  const p=project(format)
  expect(checkProject(p)).toEqual([])
  expect(createFree(p).frame().commands.map(c=>c.args[0])).toEqual(expeditionKinds)
  const aliases=project(format,['SailBoat','spaceship','TOADSTOOL','seedling','flask','lamp','treasureChest'])
  expect(checkProject(aliases)).toEqual([])
  expect(createFree(aliases).frame().commands.map(c=>c.args[0])).toEqual(['boat','ship','mushroom','sprout','potion','lantern','chest'])
  expect(assetKind('ship')).toBe('ship')
  expect(assetKind('vehicle')).toBe('car')
  expect(checkProject(project(format,['unknown']))[0]).toContain('Allowed kinds')
})

test('3D animal models keep distinct silhouettes and artwork slots across aliases',()=>{
  const animals=project('3d',['hare','lup','bunny','wolves','iepure'])
  expect(checkProject(animals)).toEqual([])
  expect(createFree(animals).frame().commands.map(c=>c.args[0])).toEqual(['rabbit','wolf','rabbit','wolf','rabbit'])
  expect(modelTargets(animals)).toEqual({modelHero:'rabbit',modelEnemy:'wolf'})
  expect(modelTargets(project('3d',['hero','rabbit','wolf','enemy']))).toEqual({modelHero:'hero',modelEnemy:'enemy'})
})

test('adding expedition props keeps earlier artwork assignments stable across a project',()=>{
  const legacy=['spaceship','enemy','crate']
  const mixed=project('3d',[...expeditionKinds,...legacy])
  expect(modelTargets(mixed)).toEqual(modelTargets(project('3d',legacy)))
  expect(modelTargets(mixed)).toEqual({modelHero:'ship',modelEnemy:'enemy',modelProp:'crate'})
  expect(modelTargets(project('3d',['sailboat','lighthouse']))).toEqual({modelHero:'boat',modelProp:'lighthouse'})
  expect(modelTargets(project('3d',['scuba']))).toEqual({modelHero:'diver'})
  expect(modelTargets(project('2d'))).toEqual({})
})

test.each([true,false])('3D expedition props fit the unit frame with bounded instancing (compact %s)',compact=>{
  const scene=makeScene(compact)
  const mat=new Matrix4(),v=new Vector3(),tint=new Color(),horizon=new Color('#c3e5ff')
  const color=(value?:string|number)=>String(value)
  try{
    for(const kind of expeditionKinds){
      const parts=modelParts(kind)
      expect(parts,kind).not.toBe(modelParts('ball'))
      expect(parts.length,kind).toBeLessThanOrEqual(32)
      const bounds=new Box3()
      const colors=new Set<string>()
      let count=0
      scene.update([{op:'model',args:[kind,0,0,0,1,'#19ccff']}],color,horizon)
      for(const batch of Object.values(scene.batches)){
        const points=batch.geometry.getAttribute('position')
        for(let i=0;i<batch.count;i++){
          count++
          batch.getColorAt(i,tint)
          colors.add(tint.getHexString())
          batch.getMatrixAt(i,mat)
          for(let j=0;j<points.count;j++)bounds.expandByPoint(v.fromBufferAttribute(points,j).applyMatrix4(mat))
        }
      }
      expect(count,kind).toBe(parts.length)
      expect(colors.size,kind).toBeGreaterThanOrEqual(3)
      expect(colors,kind).toContain('19ccff')
      const extents=[...bounds.min.toArray(),...bounds.max.toArray()].map(Math.abs)
      expect(Math.max(...extents),kind).toBeLessThanOrEqual(.512)
      expect(Math.max(...bounds.getSize(v).toArray()),kind).toBeGreaterThan(.95)
      const floor=kind==='chest'?-.36:kind==='fish'?-.26:-.50
      expect(Math.abs(bounds.min.y-floor),kind).toBeLessThan(.015)
    }
  }finally{scene.dispose()}
})
