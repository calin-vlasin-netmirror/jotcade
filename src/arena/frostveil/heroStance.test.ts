import {expect,test} from 'vitest'
import {Box3,Group,SkinnedMesh,Vector3} from 'three'
import {heroes} from '../catalog'
import type {Hero,Portrait} from '../types'
import {holds,waysOf,type Held} from './appearance'
import type {Rig} from './characterRig'
import {stand} from './heroStance'
import {wardrobe} from './modelHeroes'
import {makeUnitVisual} from './models'
import {portraitMesh} from './portraitMesh'
import {draftFrost,frostSpec} from './spec'

const kinds:[Held,Partial<Hero>][]=[
  ['staff',{role:'mage',appearance:'sorcerer'}],['staff',{role:'support',appearance:'priest'}],['hammer',{role:'warden',appearance:'knight'}],
  ['sword',{role:'warden',appearance:'berserker'}],['bow',{role:'ranger',appearance:'archer'}],['daggers',{role:'assassin',appearance:'rogue'}],
  ['claws',{role:'assassin',appearance:'dragon'}],
]
const robes={armor:'robes',accent:'#8dd06a',cape:true,scale:1} as const
const hero=([weapon,patch]:typeof kinds[number],n=0,armor:'robes'|'plate'='plate'):Hero=>({...structuredClone(heroes.find(h=>h.role===patch.role)!),
  ...patch,id:'own'+n,name:'Own '+n,design:{...robes,armor,weapon:weapon as Exclude<Held,'cannon'>}} as Hero)
function posed(h:Hero,way:number,time=0){
  const spec={...frostSpec,heroes:[h.id],customHeroes:[h]}
  const actor=makeUnitVisual(draftFrost(h.id,0,52,spec).units[0],spec),stage=new Group(),bones={} as Rig['bones']
  stage.add(actor.root)
  actor.root.traverse(o=>{if('isBone' in o)Object.assign(bones,{[o.name]:o})})
  for(let t=0;t<=1.2;t+=.1)actor.pose(t,false,0)
  stand(bones,wardrobe(h,0),time,way)
  stage.updateMatrixWorld(true)
  let body:SkinnedMesh|undefined
  actor.root.traverse(o=>{if(o instanceof SkinnedMesh)body??=o})
  body!.computeBoundingBox()
  return {actor,bones,box:new Box3().copy(body!.boundingBox!).applyMatrix4(body!.matrixWorld)}
}
test('every weapon stands on the ground with its hero, and no hand covers the face',()=>{
  for(const [i,kind] of kinds.entries())for(let way=0;way<3;way++)for(const armor of ['plate','robes'] as const)for(const time of [0,1.7]){
    const {actor,bones,box}=posed(hero(kind,i,armor),way,time),what=[kind[0],kind[1].role,way,armor].join()
    expect(box.min.y,what).toBeGreaterThan(-1.2)
    expect(box.min.y,what).toBeLessThan(.6)
    const face=new Vector3(0,4,4).applyMatrix4(bones.head.matrixWorld)
    for(const grip of [bones.gripL,bones.gripR]){
      const hand=new Vector3().setFromMatrixPosition(grip.matrixWorld)
      expect(Math.hypot(hand.x-face.x,hand.y-face.y),what).toBeGreaterThan(5)
      expect([hand.x,hand.y,hand.z].every(Number.isFinite)).toBe(true)
    }
    actor.dispose()
  }
})
test('heroes with the same weapon take turns',()=>{
  const roster=[0,3,1,0,4].map((k,i)=>hero(kinds[k],i)),ways=waysOf(roster)
  expect(roster.map(h=>[holds(h),ways.get(h.id)])).toEqual([['staff',0],['sword',0],['staff',1],['staff',2],['bow',0]])
  const picture=(way:number,portrait?:Portrait)=>portraitMesh({...roster[0],portrait},64,false,way).join()
  expect(new Set([0,1,2].map(way=>picture(way))).size).toBe(3)
  expect(picture(1)).toBe(picture(1))
})
