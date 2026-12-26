import {afterEach,describe,expect,it,vi} from 'vitest'
import {Color,Scene,SkinnedMesh,Vector3} from 'three'
import {setGraphicsLevel} from '../graphics/preferences'
import {makeScene} from '../creative/free/scene'
import {actorPool} from './actorRig'
import {bindPoints,costume,type Costume} from './actorSculpt'

const cast:Costume[]=['knight','scout','robot','guard','beast','boss','drone']
describe('Generated characters',()=>{
  afterEach(()=>setGraphicsLevel('Auto'))
  it('constructs a bounded indexed mesh with real joint weights and multiple finishes for every role',()=>{
    for(const shape of cast){
      const g=costume(shape),attr=g.attributes
      expect(g.index!.count/3).toBeLessThan(9000)
      expect(g.index!.count/3).toBeGreaterThan(shape==='drone'?700:2800)
      expect(attr.glaze.count).toBe(attr.position.count)
      expect(attr.inlay.count).toBe(attr.position.count)
      expect(attr.position.array.every(Number.isFinite)).toBe(true)
      expect(attr.skinIndex.array.every(v=>v<bindPoints.length)).toBe(true)
      expect(attr.skinWeight.count).toBe(attr.position.count)
      let maxError=0,blended=0
      for(let i=0;i<attr.position.count;i++){
        const w=attr.skinWeight
        maxError=Math.max(maxError,Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1))
        if(w.getX(i)>0&&w.getX(i)<1)blended++
      }
      expect(maxError).toBeLessThan(.00001)
      if(shape!=='drone')expect(blended).toBeGreaterThan(10)
      g.dispose()
    }
  })
  it('shares immutable role geometry, keeps individual poses and restores bind-space deterministically',()=>{
    const scene=new Scene(),pool=actorPool(scene)
    try{
      const idle=pool.draw('knight',0xff0000,1,{})!
      const leap=pool.draw('knight',0xff0000,1,{air:true,weapon:'boomerang'})!
      const a=idle.children.find(c=>c instanceof SkinnedMesh) as SkinnedMesh
      const b=leap.children.find(c=>c instanceof SkinnedMesh) as SkinnedMesh
      expect(a.geometry).toBe(b.geometry)
      expect(a.skeleton).not.toBe(b.skeleton)
      expect(b.skeleton.getBoneByName('RightWrist')!.children[0].visible).toBe(true)
      idle.position.x=8
      idle.scale.setScalar(.04)
      scene.updateMatrixWorld(true)
      const sample=(mesh:SkinnedMesh)=>{
        const index=mesh.geometry.attributes.skinIndex
        const vertex=Array.from({length:index.count},(_,i)=>i).find(i=>index.getX(i)===12)!
        return mesh.getVertexPosition(vertex,new Vector3())
      }
      const rest=sample(a)
      expect(rest.distanceTo(sample(b))).toBeGreaterThan(1)
      pool.begin()
      pool.draw('robot',0x0000ff,2,{attack:1})
      pool.draw('knight',0xff0000,1,{weapon:'boomerang',thrown:true})
      scene.updateMatrixWorld(true)
      expect(b.skeleton.getBoneByName('RightWrist')!.children[0].visible).toBe(false)
      expect(rest.distanceTo(sample(b))).toBeLessThan(1e-5)
    }finally{pool.dispose()}
  })
  it('caps individual skeletons, hides surplus actors and releases shared resources once',()=>{
    const scene=new Scene(),pool=actorPool(scene)
    const actor=pool.draw('drone',0xff0000,1,{})!
    const mesh=actor.children.find(c=>c instanceof SkinnedMesh) as SkinnedMesh
    const geom=vi.spyOn(mesh.geometry,'dispose'),bones=vi.spyOn(mesh.skeleton,'dispose')
    for(let i=0;i<7;i++)expect(pool.draw('drone',0xff0000,1,{})).toBeDefined()
    expect(pool.draw('drone',0xff0000,1,{})).toBeUndefined()
    pool.begin()
    expect(actor.visible).toBe(false)
    pool.dispose()
    expect(geom).toHaveBeenCalledOnce()
    expect(bones).toHaveBeenCalledOnce()
    expect(scene.children).toHaveLength(0)
  })
  it('keeps distant and lower-tier Free 3D actors batched and supports live switching',()=>{
    const view=makeScene(false)
    const paint=()=> '#77ffff'
    const render=(x:number,time:number)=>view.update([
      {op:'model',args:['hero',x,1,0,2,'red']},
      {op:'model',args:['hero',100,1,0,2,'red']},
    ],paint,new Color(0x123456),undefined,undefined,undefined,time)
    try{
      setGraphicsLevel('High')
      render(0,1)
      const actor=view.world.getObjectByName('Character / scout')!
      expect(actor.visible).toBe(true)
      const knee=actor.getObjectByName('RightThigh')!,before=knee.rotation.x
      render(.13,1.05)
      expect(knee.rotation.x).not.toBe(before)
      expect(view.batches.box.count).toBeGreaterThan(0)
      const distant=view.batches.box.count
      setGraphicsLevel('Medium')
      render(.15,1.1)
      expect(actor.visible).toBe(false)
      expect(view.batches.box.count).toBe(distant*2)
    }finally{view.dispose()}
  })
})
