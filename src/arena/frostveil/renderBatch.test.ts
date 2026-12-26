import {describe,it,expect,vi} from 'vitest'
import * as T from 'three'
import {draftFrost,frostSpec} from './spec'
import {elevation} from './climate'
import {groundWindow,terrainWindow} from './terrainWindow'
import {terrainKit} from './terrainKit'
import {makeUnitVisual} from './models'
import {waveBatches} from './waveBatches'
import {localSight} from './vision'
import type {Terrain} from '../types'

describe('3D arena render batches',()=>{
  it('reuses buffers while following, keeps projected relief visible at every quality and restores the full grid',()=>{
    const area=terrainWindow(undefined,500,500,480,360)
    expect(terrainWindow(area,508,496,480,360)).toBe(area)
    expect(terrainWindow(area,508,496,240,180)).not.toBe(area)
    const far=terrainWindow(area,900,98,480,360)
    for(const n of [96,128,192]){
      const bed=new T.PlaneGeometry(1024,1024,n,n).rotateX(-Math.PI/2)
      const original=bed.index!.array.slice()
      const crop=groundWindow(bed)
      for(const cut of [area,far,area]){
        crop(cut)
        expect(bed.drawRange.count).toBeLessThan(original.length*.28)
        const drawn=new Set(bed.index!.array.subarray(0,bed.drawRange.count))
        const p=bed.attributes.position
        for(let i=0;i<p.count;i++){
          const x=p.getX(i)+500,z=p.getZ(i)+500
          if(x<cut.left||x>cut.right)continue
          const projected=z-1.58*(elevation(x,z,frostSpec)-.42)
          if(projected>=cut.near&&projected<=cut.far&&!drawn.has(i))throw Error('Missing visible vertex '+i)
        }
      }
      crop(terrainWindow(undefined,500,500,1500,1500))
      expect(bed.drawRange.count).toBe(original.length)
      expect(bed.index!.array.every((v,i)=>v===original[i])).toBe(true)
      bed.dispose()
    }
  })
  it('culls distant props but retains shadow casters and falling trees across camera jumps in all biomes',()=>{
    for(const theme of ['ice','forest','volcanic','desert','neon'] as const){
      const root=new T.Group(),parts=terrainKit(root,theme,{...frostSpec,theme})
      const tree:Terrain={kind:'tree',x:904,y:900}
      const terrain=[tree]
      parts.put('pine','#ffffff',500,0,500,14,48,14)
      parts.put('pine','#ffffff',640,0,500,14,48,14)
      parts.trunk(tree)
      parts.put('pine','#00ffff',904,0,900,14,48,14)
      const kit=parts.build(true)
      const layer=root.children[0] as T.InstancedMesh
      const here=terrainWindow(undefined,500,500,160,160)
      const there=terrainWindow(undefined,900,900,160,160)
      kit.animate(0,1,terrain,here)
      expect(layer.count).toBe(2)
      const version=layer.instanceMatrix.version
      kit.animate(.1,1,terrain,here)
      expect(layer.instanceMatrix.version).toBe(version)
      kit.animate(.2,1,terrain,there)
      expect(layer.count).toBe(1)
      const color=new T.Color()
      layer.getColorAt(0,color)
      expect(color.getHex()).toBe(0x00ffff)
      const after:Terrain[]=[]
      kit.animate(.3,1,after,there)
      kit.animate(.5,1,after,there)
      const m=new T.Matrix4()
      layer.getMatrixAt(0,m)
      expect(m.elements[12]).toBe(904)
      expect(m.elements[1]).not.toBe(0)
      kit.animate(.9,1,after,there)
      expect(layer.visible).toBe(false)
      kit.animate(1,1,after,here)
      expect(layer.count).toBe(2)
      kit.animate(1.2,1,after,there)
      expect(layer.count).toBe(0)
      kit.dispose()
    }
  })
  it('submits one draw per visible wave family with independent poses, culling, growth and teardown',()=>{
    const source=draftFrost('vaeli',1,19).units[0]
    const scene=new T.Scene(),waves=waveBatches(scene)
    const camera=new T.OrthographicCamera(-160,160,160,-160,1,1200)
    camera.position.set(500,500,500);camera.up.set(0,0,-1);camera.lookAt(500,0,500)
    const units=Array.from({length:74},(_,id)=>{
      const actor=makeUnitVisual({...source,kind:'creep',team:id%2?1:0,id,range:20,radius:6},frostSpec)
      actor.root.position.set(id>=72?860:460+id,0,500)
      actor.pose(.7,true,id%3===0?1:0)
      return actor
    })
    const batch=(n:number)=>{
      waves.begin(camera)
      for(const actor of units.slice(0,n))waves.add(actor.waveMesh!)
      waves.flush()
      return scene.children as T.InstancedMesh[]
    }
    expect(batch(4).map(m=>m.count)).toEqual([2,2])
    expect(batch(74).map(m=>m.count)).toEqual([36,36])
    const matrix=new T.Matrix4()
    ;(scene.children[0] as T.InstancedMesh).getMatrixAt(5,matrix)
    const expected=units[10].waveMesh!.matrixWorld
    expect(matrix.elements.every((v,i)=>Math.abs(expected.elements[i]-v)<1e-4)).toBe(true)
    camera.position.x=850
    expect(batch(74).map(m=>m.count)).toEqual([1,1])
    expect(batch(1)).toHaveLength(1)
    expect(scene.children[0].visible).toBe(false)
    waves.dispose()
    expect(scene.children).toHaveLength(0)
    units.forEach(actor=>actor.dispose())
  })
  it('reuses sight across identical packets, invalidating on movement or cover changes',()=>{
    vi.stubGlobal('Path2D',class{moveTo(){} lineTo(){} arc(){} closePath(){}})
    try{
      const view=draftFrost('vaeli',1,17)
      const u=view.units[0]
      const first=localSight(view,u)
      expect(localSight(view,{...u})).toBe(first)
      expect(localSight({...view,terrain:[...view.terrain]},u)).not.toBe(first)
      expect(localSight(view,{...u,x:u.x+.01})).not.toBe(first)
    }finally{vi.unstubAllGlobals()}
  })
})
