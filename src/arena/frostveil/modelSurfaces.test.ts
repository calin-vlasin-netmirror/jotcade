import {describe,it,expect,vi} from 'vitest'
import {Mesh,MeshStandardMaterial,ShaderLib,Texture} from 'three'
import {enamel} from './modelGeometry'
import {makeUnitVisual,type UnitVisual} from './models'
import {draftFrost,frostSpec} from './spec'

function pieces(visual:UnitVisual){
  const pieces:Mesh[]=[]
  visual.root.traverse(mesh=>{if(mesh instanceof Mesh)pieces.push(mesh)})
  return pieces
}

function program(material:MeshStandardMaterial){
  const shader={...ShaderLib.standard,uniforms:{}} as Parameters<MeshStandardMaterial['onBeforeCompile']>[0]
  material.onBeforeCompile(shader,{} as Parameters<MeshStandardMaterial['onBeforeCompile']>[1])
  return shader
}

describe('Actor material quality',()=>{
  it('shares the finish texture across shaders and releases it once, including repeated disposal',()=>{
    const high=enamel(true),also=enamel(true),low=enamel()
    const programA=program(high),programB=program(also)
    const swatch=programA.uniforms.wearMap.value as Texture
    expect(swatch).toBeInstanceOf(Texture)
    expect(programB.uniforms.wearMap.value).toBe(swatch)
    expect(swatch.generateMipmaps).toBe(true)
    expect(program(low).uniforms.wearMap).toBeUndefined()
    expect(program(low).vertexShader).not.toContain('inlay')
    const released=vi.fn()
    swatch.addEventListener('dispose',released)
    also.dispose();also.dispose()
    expect(released).not.toHaveBeenCalled()
    low.dispose();high.dispose()
    expect(released).toHaveBeenCalledTimes(1)
  })

  it('packs per-piece UVs and contact only on close detail, preserving shared geometry and map topology',()=>{
    const {units}=draftFrost(frostSpec.heroes[0],1,7)
    for(const unit of [units[0],units.find(o=>o.kind==='tower')!,units.find(o=>o.kind==='core')!]){
      if(unit.kind==='hero')unit.items.push('armor-1','damage-1')
      const lite=makeUnitVisual(unit,frostSpec,false,false)
      const detailed=makeUnitVisual(unit,frostSpec)
      const twin=makeUnitVisual(unit,frostSpec)
      try{
        const compact=pieces(lite),full=pieces(detailed)
        expect(full.length).toBe(2)
        expect(compact.length).toBe(full.length)
        expect(full[0].geometry).toBe(pieces(twin)[0].geometry)
        for(const [i,mesh] of full.entries()){
          const simple=compact[i].geometry,{position,inlay}=mesh.geometry.attributes
          expect(simple.attributes.inlay).toBeUndefined()
          if(unit.kind==='hero'&&!i){
            expect(position.count).toBeGreaterThan(simple.attributes.position.count*1.4)
            expect(mesh.geometry.index!.count).toBeLessThan(19000*3)
          }else if(unit.kind==='hero'){
            // Forged gear is rounded on close detail like its wearer.
            expect(position.count).toBeGreaterThan(simple.attributes.position.count)
            expect(mesh.geometry.index!.count).toBeLessThan(4000*3)
          }else{
            // The map editor relies on stable vertex IDs for structures.
            expect(simple.attributes.position.array).toEqual(position.array)
            expect(simple.index!.array).toEqual(mesh.geometry.index!.array)
          }
          expect(inlay.itemSize).toBe(4)
          expect(inlay.count).toBe(position.count)
          expect(inlay.normalized).toBe(true)
          expect(inlay.array).toBeInstanceOf(Uint8Array)
          if(!i)expect(inlay.array.some((v,k)=>k%4===3&&v<240)).toBe(true)
          expect(mesh.material).not.toBe(compact[i].material)
        }
      }finally{
        twin.dispose();detailed.dispose();lite.dispose()
      }
    }
  })
})
