import {describe,expect,it} from 'vitest'
import {Group,InstancedMesh} from 'three'
import {frostSpec} from './spec'
import {terrainKit} from './terrainKit'
import {bastion,keystone} from './modelFort'
import {Sculpture} from './modelGeometry'
import type {ArenaSpec} from '../types'

const themes=['ice','forest','desert','volcanic','neon'] as const
function foliage(theme:ArenaSpec['theme'],detail:boolean){
  const scene=new Group()
  const kit=terrainKit(scene,theme,{...frostSpec,theme},undefined,detail)
  for(const shape of ['pine','forest'] as const)kit.put(shape,'#fff',100,0,20,14,46,14)
  const built=kit.build()
  try{
    built.animate(.4,1,[])
    const layers=scene.children.filter(o=>o instanceof InstancedMesh)
    expect(layers).toHaveLength(2)
    expect(layers[0].material).toBe(layers[1].material)
    expect(layers[0].customDepthMaterial).toBeDefined()
    return layers.map(mesh=>{
      const {position,normal,color}=mesh.geometry.attributes
      expect(mesh.count).toBe(1)
      expect(position.count).toBe(color.count)
      expect(position.array.every(Number.isFinite)).toBe(true)
      expect(normal.array.every(Number.isFinite)).toBe(true)
      mesh.geometry.computeBoundingBox()
      expect(mesh.geometry.boundingBox!.max.y).toBeGreaterThan(.9)
      return position.count/3
    })
  }finally{built.dispose()}
}

describe('Detailed battlefield models',()=>{
  it.each(themes)('adds close detail within a fixed tree budget and keeps the compact tier light on %s',theme=>{
    const [compact,horizon]=foliage(theme,false)
    const [near,far]=foliage(theme,true)
    expect(near).toBeGreaterThan(compact)
    // Broadleaf crowns and snow firs are modelled leaf by leaf on both rings.
    // Measured at 60 fps on an integrated Radeon with the whole border in view.
    const leafy=theme==='forest'
    expect(near).toBeLessThan(leafy?2100:600)
    if(leafy||theme==='ice')expect(far).toBeLessThan(leafy?2100:600)
    else expect(far).toBe(horizon)
    expect(compact).toBeLessThan(400)
    expect(horizon).toBeLessThan(200)
  })
  it('keeps the ornaments inside the shared, editable fort parts across generated styles',()=>{
    for(const theme of themes)for(const side of [0,1])for(const core of [true,false]){
      const spec={...frostSpec,theme}
      for(const build of [bastion,keystone]){
        const sculpture=new Sculpture(false,true)
        build(sculpture,0xaaddff,core,side,spec)
        const mesh=sculpture.finish()
        try{
          const {position,inlay}=mesh.attributes
          expect(inlay.count).toBe(position.count)
          expect(position.array.every(Number.isFinite)).toBe(true)
          expect(mesh.index!.array.every(i=>i<position.count)).toBe(true)
          expect(mesh.index!.count/3).toBeLessThan(build===bastion?5000:1100)
          expect(mesh.groups).toHaveLength(0)
        }finally{mesh.dispose()}
      }
    }
  })
})
