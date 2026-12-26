import {describe,expect,it} from 'vitest'
import type {Mesh} from 'three'
import {isModelSpec} from '../modelSpec'
import {readMesh,readTexturedMesh} from '../importMesh'
import {modelCopies} from './artwork'
import {generatedModel,disposeModel,poseModel} from './generatedModel'
import {surfaceShader} from './sculpt'
import {rigSample} from './rigAsset.fixture'
import {wavTiming,speechTiming,addMouthClip,mouthAt} from '../mouthTiming'

describe('imported faces, skinning and metallic roughness',()=>{
  it('restarts mapped actions even when they share the default clip and respects manual previews',()=>{
    const spec=readMesh(rigSample(true))
    spec.rig!.motions={run:0,jump:1,attack:1}
    expect(isModelSpec(spec)).toBe(true)
    const root=generatedModel(spec)
    const p=(root.children[0] as Mesh).geometry.attributes.position
    poseModel(root,19,1)
    expect(p.getX(2)).toBeCloseTo(.5)
    poseModel(root,20,1)
    expect(p.getX(2)).toBeCloseTo(.9)
    poseModel(root,20,0,undefined,'jump')
    poseModel(root,21,0,undefined,'jump')
    expect(p.getZ(2)).toBeCloseTo(-1)
    poseModel(root,21,0,undefined,'attack')
    expect(p.getZ(2)).toBeCloseTo(0)
    poseModel(root,1,0,{clip:0,face:-1,amount:0},'attack')
    expect(p.getX(2)).toBeCloseTo(.9)
    disposeModel(root)
    for(const motions of [{run:-1},{attack:2},{jump:.3},{jump:'1'},{unknown:0},null,[]])
      expect(isModelSpec({...spec,rig:{...spec.rig,motions}})).toBe(false)
  })
  it('preserves a moving parent and non-origin rest transform on a rigid attachment',async()=>{
    const doc=JSON.parse(new TextDecoder().decode(rigSample()))
    delete doc.skins
    delete doc.nodes[2].skin
    delete doc.meshes[0].primitives[0].targets
    delete doc.materials[0].pbrMetallicRoughness.baseColorFactor
    doc.nodes[2].translation=[2,0,0]
    doc.nodes[1].children=[2]
    doc.scenes[0].nodes=[0]
    doc.animations[0].samplers[0].interpolation='STEP'
    const spec=await readTexturedMesh(new TextEncoder().encode(JSON.stringify(doc)))
    expect(spec.parts[0]).toMatchObject({rigidNode:2,color:'#ffffff'})
    expect(spec.rig?.clips).toHaveLength(2)
    expect(isModelSpec({...spec,parts:[{...spec.parts[0],rigidNode:3}]})).toBe(false)
    const root=generatedModel(spec)
    const p=(root.children[0] as Mesh).geometry.attributes.position
    poseModel(root,.75,0)
    expect(p.getX(2)).toBeCloseTo(.5)
    poseModel(root,1,0)
    expect(p.getX(2)).toBeCloseTo(.9)
    poseModel(root,1,0,{clip:1,face:-1,amount:1})
    expect(p.getZ(2)).toBeCloseTo(-3)
    disposeModel(root)
  })
  it('rejects truncated GLB, mismatched buffers and external texture sources',async()=>{
    const doc=JSON.parse(new TextDecoder().decode(rigSample()))
    doc.materials[0].pbrMetallicRoughness.baseColorTexture={index:0}
    doc.textures=[{source:0}]
    doc.images=[{uri:'https://example.invalid/texture.png'}]
    await expect(readTexturedMesh(new TextEncoder().encode(JSON.stringify(doc)))).rejects.toThrow(/Embed PNG/)
    doc.buffers[0].byteLength--
    expect(()=>readMesh(new TextEncoder().encode(JSON.stringify(doc)))).toThrow()
    expect(()=>readMesh(rigSample(true).slice(0,16))).toThrow()
  })
  it('extracts a local WAV envelope and saves only numeric keys at a fixed rate',()=>{
    const bytes=new ArrayBuffer(44+16000),view=new DataView(bytes)
    const u32=(i:number,n:number)=>view.setUint32(i,n,true)
    const u16=(i:number,n:number)=>view.setUint16(i,n,true)
    u32(0,0x46464952);u32(4,bytes.byteLength-8);u32(8,0x45564157);u32(12,0x20746d66)
    u32(16,16);u16(20,1);u16(22,1);u32(24,8000);u32(28,16000)
    u16(32,2);u16(34,16);u32(36,0x61746164);u32(40,16000)
    expect(()=>wavTiming(bytes)).toThrow(/audible/)
    for(let i=1000;i<3900;i++)u16(44+i*2,Math.sin(i*.1)*24000)
    const take=wavTiming(bytes)
    expect(mouthAt(take,.25)).toBeGreaterThan(.8)
    expect(mouthAt(take,.9)).toBeLessThan(.02)
    const model=readMesh(rigSample())
    addMouthClip(model.rig!,take,0,1)
    expect(isModelSpec(model)).toBe(true)
    const root=generatedModel(model)
    poseModel(root,.25,0)
    expect((root.children[0] as Mesh).geometry.attributes.position.getY(2)).toBeLessThan(.7)
    disposeModel(root)
    expect(JSON.stringify(model)).not.toContain('WAV')
    expect(()=>wavTiming(bytes.slice(0,110))).toThrow()
    expect(()=>wavTiming(bytes.slice(0,9))).toThrow()
  })
  it('keeps speech text off the asset and rejects invalid maps and weights',()=>{
    const asset=readMesh(rigSample())
    const take=speechTiming('Welcome back, explorer!')
    addMouthClip(asset.rig!,take,0,.7)
    expect(isModelSpec(asset)).toBe(true)
    expect(JSON.stringify(asset)).not.toContain('explorer')
    expect(()=>speechTiming('O'.repeat(400))).toThrow(/shorter/)
    expect(isModelSpec({...asset,atlas:{base:'x',mask:'x',columns:2}})).toBe(false)
    expect(isModelSpec({...asset,parts:[{...asset.parts[0],tex:[0,1,2]}]})).toBe(false)
  })
  it('caps the number of dynamic geometry buffers regardless of crowd size',()=>{
    const make=modelCopies(readMesh(rigSample()),surfaceShader(0,false))!
    const crowd=Array.from({length:32},()=>make())
    expect(new Set(crowd.map(m=>(m.children[0] as Mesh).geometry)).size).toBe(8)
    for(const actor of crowd.slice(0,8))disposeModel(actor)
  })
  it('retains PBR and TRS animation from GLB and embedded JSON alike',()=>{
    const model=readMesh(rigSample(true))
    expect(readMesh(rigSample())).toEqual(model)
    expect(isModelSpec(model)).toBe(true)
    expect(model.parts[0].surface).toEqual([.7,.4,0,0,0])
    expect(model.rig?.clips.map(c=>c.name)).toEqual(['Sway','Turn'])
    const root=generatedModel(model)
    const geometry=(root.children[0] as Mesh).geometry
    const p=geometry.attributes.position
    expect(geometry.attributes.surface.getX(1)).toBeCloseTo(.7)
    expect(p.getX(2)).toBeCloseTo(.5)
    poseModel(root,1,1)
    expect(p.getX(2)).toBeCloseTo(.9)
    expect(p.getX(5)).toBeCloseTo(-.3,2)
    expect(p.getX(0)).toBeCloseTo(-.5)
    poseModel(root,1,1,{clip:1,face:-1,amount:1})
    expect(p.getZ(2)).toBeCloseTo(-1)
    expect(p.getY(2)).toBeCloseTo(.65)
    poseModel(root,0,0,{clip:0,face:0,amount:1})
    expect(p.getY(2)).toBeCloseTo(.65)
    poseModel(root,0,0)
    expect(p.getY(2)).toBeCloseTo(1)
    disposeModel(root)
  })
  it('isolates independently posed actors',()=>{
    const make=modelCopies(readMesh(rigSample()),surfaceShader(0,false))!
    const a=make(),b=make()
    poseModel(a,1,1)
    const x=(o:typeof a)=>(o.children[0] as Mesh).geometry.attributes.position.getX(2)
    expect(x(a)).toBeCloseTo(.9)
    expect(x(b)).toBeCloseTo(.5)
    disposeModel(a);disposeModel(b)
  })
  it('rejects cyclic rig parents, invalid selectors and non-finite or unbounded animation',()=>{
    const asset=readMesh(rigSample())
    const rig=asset.rig!
    for(const patch of [{active:3},{nodes:[Array(11).fill(0)]},{faces:['x','y']},{clips:[{}]}, {bones:[Array(17).fill(Infinity)]}])
      expect(isModelSpec({...asset,rig:{...rig,...patch}})).toBe(false)
    const part=asset.parts[0]
    for(const patch of [{surface:[1,2,1,1,1]},{weights:Array(24).fill(1200)},{shapes:[[]]}])
      expect(isModelSpec({...asset,parts:[{...part,...patch}]})).toBe(false)
  })
})
