import {describe,expect,it,vi} from 'vitest'
import * as T from 'three'
import type {ArenaSpec} from '../types'
import {draftFrost,frostSpec} from './spec'
import {makeUnitVisual} from './models'
import {elevation} from './climate'
import {terrainKit} from './terrainKit'

const edit={r:[.2,.6,-.1],s:[.8,1.7,1.2],color:'#23b8f2',height:1.3} satisfies NonNullable<ArenaSpec['visualEdits']>[string]
const edited=new T.Matrix4().compose(new T.Vector3(0,26,0),
  new T.Quaternion().setFromEuler(new T.Euler(...edit.r)),new T.Vector3(...edit.s))
function sameMatrix(a:T.Matrix4,b:T.Matrix4){
  for(let i=0;i<16;i++)expect(a.elements[i]).toBeCloseTo(b.elements[i],4)
}

describe('Frostveil map edits in the renderer',()=>{
  it('samples local relief at the exact high-resolution vertices without spreading edits to adjacent rows',()=>{
    const step=1024/192
    const spec:ArenaSpec={...frostSpec,sculpt:[[500,500,7],[500+step,500,-4],[-12,-12,20]]}
    const delta=(x:number,z:number)=>elevation(x,z,spec)-elevation(x,z,frostSpec)
    expect(delta(500,500)).toBeCloseTo(7)
    expect(delta(500+step,500)).toBeCloseTo(-4)
    expect(delta(500,500+step)).toBeCloseTo(0)
    expect(delta(500+step/2,500)).toBeCloseTo(1.5)
    expect(delta(-12,-12)).toBeCloseTo(20)
    expect(delta(800,600)).toBe(0)
  })
  it('replays the transform before fort yaw and animated keystone, isolates sculpt edits and releases local resources',()=>{
    const {units}=draftFrost(frostSpec.heroes[0],1,7)
    for(const u of units.filter(u=>u.kind==='core'||u.kind==='tower'||u.kind==='neutral')){
      const id=u.kind==='core'?'core-'+u.team:u.kind==='tower'?'tower-'+u.team+'-'+u.lane:'camp-'+u.home.x+'-'+u.home.y
      const actor=makeUnitVisual(u,{...frostSpec,visualEdits:{[id]:edit},meshEdits:{
        [id]:{bastion:[[0,5,-2,1]],keystone:[[0,5,-2,1]]},
      }})
      const reference=makeUnitVisual(u,frostSpec)
      const releases:ReturnType<typeof vi.spyOn>[]=[]
      actor.facing!.rotation.y=reference.root.rotation.y=u.team?-Math.PI/4:Math.PI*.75
      for(const a of [actor,reference]){a.pose(.8,false,0);a.root.updateMatrixWorld(true)}
      let seen=0
      actor.root.traverse(o=>{
        if(!(o instanceof T.Mesh))return
        const original=reference.root.getObjectByName(o.name) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
        sameMatrix(o.matrixWorld,edited.clone().multiply(original.matrixWorld))
        expect(o.material.color.getHexString()).toBe(edit.color.slice(1))
        expect(original.material.color.getHexString()).toBe('ffffff')
        if(o.name==='bastion'||o.name==='keystone'){
          const p=o.geometry.getAttribute('position'),v=original.geometry.getAttribute('position')
          expect(p.getX(0)-v.getX(0)).toBeCloseTo(5)
          expect(p.getY(0)-v.getY(0)).toBeCloseTo(-2)
          expect(p.getZ(0)-v.getZ(0)).toBeCloseTo(1)
          expect(p.getX(1)).toBe(v.getX(1))
          releases.push(vi.spyOn(o.geometry,'dispose'))
        }
        if(!seen++)releases.push(vi.spyOn(o.material,'dispose'))
      })
      expect(seen).toBeGreaterThan(0)
      actor.dispose();actor.dispose()
      for(const release of releases)expect(release).toHaveBeenCalledTimes(1)
      reference.dispose()
    }
  })
  it('moves an entire terrain cluster together around its base and leaves unrelated props in place',()=>{
    const group=new T.Group()
    const kit=terrainKit(group,'ice',{...frostSpec,visualEdits:{'rock-500-500':edit}})
    kit.owner('rock-500-500',500,500)
    kit.put('boulder','#ffffff',502,3,507,2,3,1)
    kit.owner()
    kit.put('boulder','#ffffff',502,3,507,2,3,1)
    const batch=kit.build()
    batch.animate(0,0,[])
    const stones=group.children[0] as T.InstancedMesh
    const actual=new T.Matrix4(),baseline=new T.Matrix4()
    stones.getMatrixAt(0,actual);stones.getMatrixAt(1,baseline)
    const origin=new T.Matrix4().makeTranslation(500,elevation(500,500),500)
    sameMatrix(actual,origin.clone().multiply(edited).multiply(origin.invert()).multiply(baseline))
    const color=new T.Color()
    stones.getColorAt(0,color);expect(color.getHexString()).toBe(edit.color.slice(1))
    stones.getColorAt(1,color);expect(color.getHexString()).toBe('ffffff')
    batch.dispose()
  })
})
