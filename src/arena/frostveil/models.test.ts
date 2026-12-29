import {describe,expect,it,vi} from 'vitest'
import {Mesh,MeshStandardMaterial,SkinnedMesh,Vector3} from 'three'
import {arenaItems} from '../catalog'
import {draftFrost,frostSpec} from './spec'
import {makeUnitVisual,type UnitVisual} from './models'

function skins(actor:UnitVisual){
  const list:SkinnedMesh[]=[]
  actor.root.traverse(o=>{if(o instanceof SkinnedMesh)list.push(o)})
  return list
}
function checkMesh(mesh:SkinnedMesh){
  const {position,skinIndex,skinWeight,glaze}=mesh.geometry.attributes
  expect(mesh.material).toBeInstanceOf(MeshStandardMaterial)
  expect(mesh.castShadow&&mesh.receiveShadow).toBe(true)
  expect(position.count).toBeGreaterThan(0)
  expect([skinIndex,skinWeight,glaze].every(a=>a.count===position.count)).toBe(true)
  expect(skinIndex.array.every(i=>i>=0&&i<mesh.skeleton.bones.length)).toBe(true)
  const point=new Vector3()
  for(let i=0;i<position.count;i++){
    if(Math.abs(skinWeight.getX(i)+skinWeight.getY(i)-1)>1e-6)throw new Error('Invalid skin weights')
    if(!Number.isFinite(mesh.getVertexPosition(i,point).lengthSq()))throw new Error('Invalid posed vertex')
  }
}

describe('Frostveil character visuals',()=>{
  it.each([false,true])('reuses the fort shader on the first visible camp at detail %s',detail=>{
    const {units}=draftFrost(frostSpec.heroes[0],1,3)
    const fort=makeUnitVisual(units.find(u=>u.kind==='tower')!,frostSpec,false,detail)
    const camp=makeUnitVisual(units.find(u=>u.kind==='neutral'&&!u.boss)!,frostSpec,false,detail)
    try{
      const tower=fort.root.getObjectByName('bastion') as Mesh
      const monster=camp.root.getObjectByName('stonehorn') as Mesh
      expect(monster.material).toBe(tower.material)
      expect(monster.geometry.hasAttribute('inlay')).toBe(detail)
      expect(monster.castShadow&&monster.receiveShadow).toBe(true)
    }finally{camp.dispose();fort.dispose()}
  })

  it.each([false,true])('binds each hero to one indexed skin with independent bones and a signature attack, detailed %s',(detail)=>{
    const attacks=new Set<string>()
    let triangles=0
    for(const id of frostSpec.heroes){
      const unit=draftFrost(id,1,3).units[0]
      const actor=makeUnitVisual(unit,frostSpec,false,detail)
      const [skin,...extra]=skins(actor)
      expect(extra).toHaveLength(0)
      expect(skin.skeleton.bones.length).toBe(detail?25:18)
      triangles+=skin.geometry.index!.count/3
      actor.pose(.2,true,0,{unit,intro:.5})
      actor.root.updateMatrixWorld(true)
      checkMesh(skin)
      const joint=(name:string)=>skin.skeleton.getBoneByName(name)!
      const before=joint('gripR').matrixWorld.clone()
      actor.pose(.5,false,1)
      actor.root.updateMatrixWorld(true)
      expect(joint('gripR').matrixWorld.equals(before)).toBe(false)
      attacks.add(joint('gripR').matrixWorld.elements.map(n=>n.toFixed(2)).join(','))
      actor.dispose()
    }
    expect(attacks.size).toBe(10)
    expect(triangles).toBeLessThan(detail?165000:40000)
  })

  it('weights every close articulation and keeps eye, fingers and cloth independent of combat state',()=>{
    const unit=draftFrost('vaeli',1,6).units[0]
    const before=structuredClone(unit)
    const actor=makeUnitVisual(unit,frostSpec)
    const [skin]=skins(actor)
    const joints=skin.skeleton.bones
    const {skinIndex,skinWeight}=skin.geometry.attributes
    const influences=new Set<number>()
    for(let i=0;i<skinIndex.count;i++){
      if(skinWeight.getX(i)>0)influences.add(skinIndex.getX(i))
      if(skinWeight.getY(i)>0)influences.add(skinIndex.getY(i))
    }
    for(const bone of joints.slice(18))expect(influences.has(joints.indexOf(bone)),bone.name).toBe(true)
    const joint=(name:string)=>skin.skeleton.getBoneByName(name)!
    expect(joint('fingersL').parent).toBe(joint('gripL'))
    expect(joint('pennantR').parent).toBe(joint('hem'))
    expect(joint('jaw').parent).toBe(joint('head'))
    const eye=joint('eyeL'),pennant=joint('pennantR'),fingers=joint('fingersL')
    const rest=pennant.rotation.x,open=fingers.rotation.y
    let min=1,max=0
    for(let n=1;n<=300;n++){
      actor.pose(n/60,true,0,{unit})
      min=Math.min(min,eye.scale.y);max=Math.max(max,eye.scale.y)
    }
    expect(min).toBeLessThan(.1)
    expect(max).toBe(1)
    expect(pennant.rotation.x).not.toBeCloseTo(rest,3)
    expect(fingers.rotation.y).not.toBeCloseTo(open,3)
    expect(unit).toEqual(before)
    actor.dispose()
  })

  it('shares only immutable geometry and frees replaced equipment without rebinding',()=>{
    const unit=draftFrost('orrun',1,8).units[0]
    const actor=makeUnitVisual(unit,frostSpec)
    const other=makeUnitVisual(unit,frostSpec)
    const [skin]=skins(actor)
    const [twin]=skins(other)
    expect(skin.geometry).toBe(twin.geometry)
    expect(skin.skeleton).not.toBe(twin.skeleton)
    const original=skin.skeleton.boneInverses.map(m=>m.clone())
    const freed=vi.fn()
    skin.geometry.addEventListener('dispose',freed)
    actor.root.position.set(500,10,500)
    actor.pose(.2,true,1)
    actor.root.updateMatrixWorld(true)
    unit.items.push('damage-1','armor-1')
    actor.pose(.3,true,0,{unit})
    const [,first]=skins(actor)
    expect(first.skeleton).toBe(skin.skeleton)
    expect(first.skeleton.boneInverses).toEqual(original)
    const replaced=vi.fn()
    first.geometry.addEventListener('dispose',replaced)
    actor.pose(.4,false,0,{unit})
    expect(skins(actor)[1]).toBe(first)
    unit.items[0]='veil-damage'
    actor.pose(.5,false,0,{unit})
    expect(replaced).toHaveBeenCalledOnce()
    expect(skins(actor)[1]).not.toBe(first)
    unit.items=[]
    actor.pose(.6,false,0,{unit})
    expect(skins(actor)).toHaveLength(1)
    actor.dispose();actor.dispose()
    expect(freed).not.toHaveBeenCalled()
    other.dispose()
    expect(freed).toHaveBeenCalledOnce()
  })

  it('preserves torso inertia across the yaw seam during a stride',()=>{
    const unit=draftFrost('kaiv',1,12).units[0]
    const a=makeUnitVisual(unit,frostSpec),b=makeUnitVisual(unit,frostSpec)
    const [skinA]=skins(a),[skinB]=skins(b)
    try{
      for(let i=0;i<48;i++){
        const yaw=Math.PI-.1+i/200
        a.root.rotation.y=yaw
        b.root.rotation.y=Math.atan2(Math.sin(yaw),Math.cos(yaw))
        for(const actor of [a,b])actor.pose(i/60,true,0,{unit,ground:()=>0})
      }
      for(const name of ['spine','hem','pennantL','head','footR']){
        const joint=(skin:SkinnedMesh)=>skin.skeleton.getBoneByName(name)!
        expect(joint(skinA).quaternion.angleTo(joint(skinB).quaternion)).toBeLessThan(.00001)
      }
    }finally{a.dispose();b.dispose()}
  })

  it('fits the full catalog to every weapon class in one extra draw',()=>{
    for(const id of frostSpec.heroes){
      const unit=draftFrost(id,1,3).units[0]
      const actor=makeUnitVisual(unit,frostSpec)
      const inventory=arenaItems(frostSpec).map(item=>item.id)
      for(let i=0;i<inventory.length;i+=6){
        unit.items=inventory.slice(i,i+6)
        actor.pose(i/10,true,0,{unit})
        actor.root.updateMatrixWorld(true)
        const list=skins(actor)
        expect(list).toHaveLength(2)
        checkMesh(list[1])
      }
      actor.dispose()
    }
  })

  it('distinguishes a delayed meteor from an instant support cast',()=>{
    const unit=draftFrost('selyth',1,8).units[0]
    const actor=makeUnitVisual(unit,frostSpec)
    const orbit=skins(actor)[0].skeleton.getBoneByName('orbit')!
    unit.windup={kind:'meteor',target:5,aim:{x:80,y:100},power:80,start:1,until:4}
    unit.cooldowns[3]=260
    actor.pose(.25,false,0,{unit,tick:2.5})
    expect(orbit.scale.y).toBe(1)
    unit.windup=undefined
    actor.pose(.4,false,0,{unit,tick:4})
    expect(orbit.scale.y).toBeGreaterThan(1.4)
    actor.dispose()
    const ally=draftFrost('meiri',1,8).units[0]
    const support=makeUnitVisual(ally,frostSpec)
    const hand=skins(support)[0].skeleton.getBoneByName('shoulderR')!
    ally.cooldowns[0]=80
    support.pose(.1,false,0,{unit:ally})
    expect(hand.rotation.x).toBeLessThan(-.9)
    support.pose(.6,false,0,{unit:ally})
    expect(hand.rotation.x).toBeGreaterThan(-.1)
    support.dispose()
  })

  it('matches the attack clock, cancels interrupted swings and handles hit, death and respawn',()=>{
    const unit=draftFrost('orrun',1,8).units[0]
    const actor=makeUnitVisual(unit,frostSpec)
    const [skin]=skins(actor)
    const bone=(name:string)=>skin.skeleton.getBoneByName(name)!
    const wind={kind:'attack' as const,target:5,aim:{x:80,y:100},power:20,start:1,until:4}
    unit.windup=wind
    actor.pose(.2,false,1,{unit,tick:2})
    expect(bone('shoulderR').rotation.x).toBeLessThan(-1)
    unit.windup=undefined
    actor.pose(.3,false,1,{unit,tick:3})
    expect(bone('gripR').rotation.x).toBeLessThan(.3)
    unit.windup={...wind,start:4,until:7}
    actor.pose(.5,false,1,{unit,tick:5})
    unit.windup=undefined
    actor.pose(.7,false,0,{unit,tick:7})
    expect(bone('gripR').rotation.x).toBeGreaterThan(1.4)
    unit.hp--
    actor.pose(.8,false,0,{unit})
    expect(bone('head').rotation.x).toBeLessThan(-.16)
    unit.hp=0
    actor.pose(1,false,0,{unit})
    actor.pose(1.7,false,0,{unit})
    expect(bone('hips').rotation.z).toBeGreaterThan(1.4)
    expect(actor.expired()).toBe(false)
    actor.pose(2.3,false,0,{unit})
    expect(actor.expired()).toBe(true)
    unit.hp=unit.maxHp
    actor.pose(9,false,0,{unit})
    expect(actor.expired()).toBe(false)
    expect(bone('hips').scale.y).toBe(1)
    actor.dispose()
  })
})
