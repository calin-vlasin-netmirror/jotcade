import {Mesh,MeshStandardMaterial,RepeatWrapping,ShaderLib,type WebGLRenderer} from 'three'
import {describe,expect,it,vi} from 'vitest'
import {layers,surfaceBake,useSurfaces} from './surfaceLibrary'
import {paintedSurface} from './paintedSurface'
import {generatedModel,disposeModel,poseModel} from '../game3d/generatedModel'
import {rigSample} from '../game3d/rigAsset.fixture'
import {readMesh} from '../importMesh'

describe('Streamed PBR finishes',()=>{
  it('bakes eight different reusable tiles with relief, tone and roughness, one row at a time',()=>{
    const side=128,count=side*side,stride=4*count
    const a=surfaceBake(side),b=surfaceBake(side)
    let steps=1
    while(a.next())steps++
    expect(steps).toBe(side*2*layers.length)
    expect(a.next()).toBe(false)
    while(b.next()){/* uninterrupted */}
    expect(a.bytes.length).toBe(stride*8)
    expect(a.bytes.every((x,i)=>x===b.bytes[i])).toBe(true)
    const signatures=new Set<string>()
    for(let k=0;k<layers.length;k++){
      const offset=k*stride
      const min=[255,255,255,255],max=[0,0,0,0]
      let peaks=0
      for(let i=offset;i<offset+stride;i+=4){
        peaks=Math.max(peaks,Math.hypot(a.bytes[i]-128,a.bytes[i+1]-128))
        for(let j=0;j<4;j++){
          min[j]=Math.min(a.bytes[i+j],min[j]);max[j]=Math.max(a.bytes[i+j],max[j])
        }
      }
      expect(peaks).toBeLessThan(128)
      expect(min.every((m,i)=>m<max[i]-4)).toBe(true)
      signatures.add(min.join('.')+max.join('.'))
    }
    expect(signatures.size).toBe(8)
    for(const n of [0,10,48,4096])expect(()=>surfaceBake(n)).toThrow()
  })

  it('cancels an unfinished bake on last release and keeps other users alive',()=>{
    const cancelIdleCallback=vi.fn(),requestIdleCallback=vi.fn(()=>42)
    vi.stubGlobal('window',{cancelIdleCallback,requestIdleCallback})
    try{
      const a=new MeshStandardMaterial(),b=a.clone()
      const uniform=useSurfaces(a)
      expect(useSurfaces(b)).toBe(uniform)
      expect(uniform.value.generateMipmaps).toBe(true)
      expect(uniform.value.wrapS).toBe(RepeatWrapping)
      expect(uniform.value.image.depth).toBe(8)
      expect(requestIdleCallback).toHaveBeenCalledTimes(1)
      const disposed=vi.fn()
      uniform.value.addEventListener('dispose',disposed)
      a.dispose();a.dispose()
      expect(cancelIdleCallback).not.toHaveBeenCalled()
      b.dispose()
      expect(cancelIdleCallback).toHaveBeenCalledWith(42)
      expect(disposed).toHaveBeenCalledTimes(1)
    }finally{vi.unstubAllGlobals()}
  })

  it('keeps custom skin coordinates fixed during playback and respects authored surfaces',()=>{
    const asset=readMesh(rigSample())
    const root=generatedModel(asset)
    const model=root.children[0] as Mesh
    const bind=model.geometry.getAttribute('bindPoint')
    expect(bind).not.toBe(model.geometry.getAttribute('position'))
    const initial=bind.array.slice()
    poseModel(root,.35,1)
    expect(bind.array).toEqual(initial)
    expect(model.geometry.getAttribute('surface')).toBeTruthy()
    disposeModel(root)
  })

  it('selectively textures unpainted prompt shapes using the original emissive mask',()=>{
    const {material,enable}=paintedSurface()
    const shader={...ShaderLib.standard,uniforms:{}} as Parameters<typeof material.onBeforeCompile>[0]
    material.onBeforeCompile(shader,{} as WebGLRenderer)
    expect(shader.uniforms.paintDetail.value).toBe(0)
    expect(shader.uniforms.reliefLayers.value).toBeNull()
    enable(true)
    expect(shader.uniforms.paintDetail.value).toBe(1)
    expect(shader.vertexShader).toContain('surfaceCoordinates(bindPoint')
    expect(shader.fragmentShader).toContain('mix(outgoingLight,vColor.rgb*diffuse,glow)')
    material.dispose()
  })
})
