import {Color,MeshLambertMaterial} from 'three'
import {expect,test} from 'vitest'
import {makeScene} from './scene'
import {atmosphere,vegetation,relief} from './scenery'
import {spatialChoices,type SpatialEnvironment} from '../../game3d/spatialEnvironment'
import {spatialPalette} from '../../game3d/spatialScenery'
import type {DrawCommand} from './api'

const env:SpatialEnvironment={theme:'ice',material:'ice',lighting:'moonlight',weather:'snow',density:3,
  intensity:2,mist:2,vegetation:'crystals',decor:['rocks','lights','crystals','ruins'],accent:'#3cf8fc'}

test('changing scenery keeps controls and scripts untouched and releases the previous gallery scene',()=>{
  const view=makeScene(true)
  const cmds:DrawCommand[]=[
    {op:'camera',args:[3,5,6,0,0,0]},
    {op:'box',args:[0,0,0,14,.3,50,'#547368']},
    {op:'model',args:['tree',0,1,0,2,'#339966']},
    {op:'model',args:['hero',0,1,2,1.7,'#da1f15']},
  ]
  const pristine=structuredClone(cmds)
  const horizon=new Color('#eefafa')
  const draw=(scenery?:ReturnType<typeof atmosphere>)=>view.update(cmds,String,horizon,undefined,undefined,undefined,8,scenery)
  try{
    draw()
    const initial=view.world.children.length
    const before=view.batches.cone.count
    const sky=atmosphere(view.world,true,env)
    draw(sky)
    expect(view.camera.position.toArray()).toEqual([3,5,6])
    expect(view.batches.surface.count).toBe(1)
    const material=view.batches.surface.material as MeshLambertMaterial
    expect(material.map).toBe(sky.surface)
    expect(view.batches.facet.count).toBeGreaterThanOrEqual(3)
    let released=0
    sky.surface.addEventListener('dispose',()=>released++)
    sky.dispose()
    draw()
    expect(material.map).toBeNull()
    expect(released).toBe(1)
    expect(view.batches.cone.count).toBe(before)
    expect(view.world.children.length).toBe(initial+1) // allocated surface batch retained for reuse
    expect(view.batches.surface.visible).toBe(false)
    expect(cmds).toEqual(pristine)
  }finally{view.dispose()}
})

test('trees are bounded and material atlases are deterministic in every Creative 3D palette',()=>{
  const palette=spatialPalette(env)
  for(const type of spatialChoices.vegetation){
    const pieces=vegetation({...env,vegetation:type},palette)
    expect(pieces.length).toBeGreaterThan(0)
    expect(pieces.length).toBeLessThanOrEqual(8)
    for(const p of pieces){
      expect([p.w,p.h,p.d].every(size=>size>0 && size<=1)).toBe(true)
      expect([p.x,p.y,p.z].every(n=>Math.abs(n)<=.5)).toBe(true)
    }
  }
  for(const material of spatialChoices.material){
    const a=relief(material),b=relief(material)
    try{
      expect(a.image.data!.length).toBe(128*128*4)
      expect(a.image.data!.every((v,i)=>v===b.image.data![i])).toBe(true)
    }finally{a.dispose();b.dispose()}
  }
})
