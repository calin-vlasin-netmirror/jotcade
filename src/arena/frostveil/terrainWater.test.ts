import {describe,expect,it,vi} from 'vitest'
import * as T from 'three'
import {createArena} from '../units'
import {breakBridges,bridgeTicks,crossings} from '../bridges'
import {frostSpec} from './spec'
import {channelMaterial} from './terrainWater'
import {terrainKit} from './terrainKit'
import {settlement} from './terrainSettlement'

describe('Battlefield materials',()=>{
  it('packs stable fissures and grain into one mipmapped texture only on detailed tiers',()=>{
    const map=new T.Texture(),state=createArena(frostSpec,123)
    const lite=channelMaterial(state,map,'Medium',123)
    const high=channelMaterial(state,map,'High',123)
    const ultra=channelMaterial(state,map,'Ultra',123)
    const data=(m:typeof high)=>m.uniforms.grainMap.value.image.data
    expect(data(lite).byteLength).toBe(128*128*4)
    expect(data(high).byteLength).toBe(256*256*4)
    expect(data(high).every((b,i)=>b===data(ultra)[i])).toBe(true)
    let fractureCount=0
    for(let i=3;i<data(high).length;i+=4)if(data(high)[i]<32)fractureCount++
    expect(fractureCount).toBeGreaterThan(1500)
    expect(fractureCount).toBeLessThan(256*256/3)
    expect(high.uniforms.grainMap.value.generateMipmaps).toBe(true)
    // The grain is shared, but only Ultra writes a mask for screen-space reflections.
    expect(high.mat.customProgramCacheKey()).not.toBe(ultra.mat.customProgramCacheKey())
    const fragment=(m:typeof high)=>{
      const shader={uniforms:{},fragmentShader:'#include <opaque_fragment>'}
      m.mat.onBeforeCompile(shader as Parameters<typeof m.mat.onBeforeCompile>[0],{} as T.WebGLRenderer)
      return shader.fragmentShader
    }
    expect(fragment(ultra)).toContain('gl_FragColor.a=1.+channel*(1.-gloss)')
    expect(fragment(high)).not.toContain('gl_FragColor.a=')
    expect(high.mat.customProgramCacheKey()).not.toBe(lite.mat.customProgramCacheKey())
    const dispose=vi.spyOn(high.uniforms.grainMap.value,'dispose')
    lite.dispose();high.dispose();ultra.dispose();map.dispose()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('updates the gap mask from each authored crossing during collapse and repair',()=>{
    const map=new T.Texture(),state=createArena(frostSpec,9)
    state.advanced={}
    const {animate,uniforms,dispose}=channelMaterial(state,map,'Ultra',9)
    const at=crossings(state.paths)
    expect(uniforms.bridgePos.value.toArray()).toEqual(at)
    for(let i=0;i<at.length;i++){
      breakBridges(state,{x:at[i],y:at[i]},6)
      state.tick+=10
      animate(1,state)
      expect(uniforms.fractures.value.toArray()).toEqual(at.map((_,j)=>Number(i===j)))
      state.tick+=bridgeTicks
      animate(2,state)
      expect(uniforms.fractures.value.length()).toBe(0)
    }
    dispose();map.dispose()
  })

  it('adds shoreline, bridge and masonry geometry with one extra batch and a fixed triangle budget',()=>{
    const state=createArena(frostSpec,1)
    const brush=new Proxy({},{get:(_target,key)=>key==='createRadialGradient'?()=>({addColorStop(){}}):()=>{}}) as CanvasRenderingContext2D
    function batches(detail:boolean){
      const root=new T.Group(),parts=terrainKit(root,'ice',frostSpec)
      for(const shape of ['chip','jewel','spire'] as const)parts.put(shape,'#ffffff',0,0,0,1,1,1)
      settlement(parts,frostSpec,brush,state.paths,detail)
      const kit=parts.build()
      kit.animate(0,0,state.terrain)
      let triangles=0
      for(const mesh of root.children)if(mesh instanceof T.InstancedMesh){
        const g=mesh.geometry
        triangles+=mesh.count*(g.index?.count??g.attributes.position.count)/3
      }
      kit.dispose()
      return {draws:root.children.length,triangles}
    }
    const base=batches(false),high=batches(true)
    expect(high.draws).toBe(base.draws+1)
    expect(high.triangles-base.triangles).toBeGreaterThan(1000)
    expect(high.triangles-base.triangles).toBeLessThan(14500)
  })
})
