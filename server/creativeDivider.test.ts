import {expect,test} from 'vitest'
import relay from '../docs/examples/aurora-relay.json'
import {createCreative} from '../src/creative/physics'
import {checkProject} from '../src/creative/project'
import type {CreativeProject} from '../src/creative/types'
import {layoutFailure} from './creativeLayout'
import {repairDivider} from './creativeDivider'

const intent='Ice lab with two rooms separated by a door.'
function proposal(){
  const p=structuredClone(relay) as CreativeProject
  const scene=p.scenes[0]
  scene.map=Array.from({length:9},(_,i)=>i===0||i===8?'#########':'#.......#')
  scene.spawn={x:4.5,z:7.5,yaw:0}
  scene.entities=scene.entities.filter(e=>e.kind!=='light')
  const points={item:[3.5,6.5],switch:[4.5,5.5],door:[4.5,4.5],exit:[4.5,1.5]}
  for(const e of scene.entities)[e.x,e.z]=points[e.kind as keyof typeof points]
  p.scripts=[{id:'game',source:[
    'on touch battery -> set charged 1; hide battery',
    'on use consoleA if charged == 1 -> open doorA',
    'on touch exitA -> win',
  ].join('\n')}]
  return p
}
test('repairs the partition while preserving IDs, artwork, rules and all other objects',()=>{
  const original=proposal(),before=structuredClone(original)
  const repaired=repairDivider(original)!
  expect(repaired).toBeDefined()
  expect(original).toEqual(before)
  expect(repaired).toEqual(repairDivider(original))
  expect(repaired.scripts).toEqual(original.scripts)
  const scene=repaired.scenes[0]
  expect(scene.map[4]).toBe('####.####')
  for(const [i,e] of scene.entities.entries()){
    const prior=original.scenes[0].entities[i]
    expect(e).toEqual(e.kind==='door'?{...prior,width:1,depth:.18}:prior)
  }
  expect(checkProject(repaired)).toEqual([])
  expect(layoutFailure(repaired,intent)).toBeUndefined()
  const sim=createCreative(repaired)
  sim.step({right:-1})
  for(let i=0;i<70;i++)sim.step({forward:1})
  expect(sim.state.status).toBe('running')
  expect(sim.state.z).toBeGreaterThan(4.5)
  for(let i=0;i<6;i++)sim.step({forward:-1})
  sim.step({use:true})
  for(let i=0;i<40;i++)sim.step({forward:1})
  expect(sim.state.status).toBe('won')
})
test('finds a nearby safe gap in a perpendicular wall and avoids the switch',()=>{
  const p=proposal(),scene=p.scenes[0]
  scene.spawn={x:7.5,z:4.5,yaw:-90}
  for(const e of scene.entities)[e.x,e.z]=[e.z,e.x]
  const gate=scene.entities.find(e=>e.kind==='door')!
  gate.x=5.5;gate.z=3.5;gate.width=1;gate.depth=.18
  const repaired=repairDivider(p)!
  expect(repaired.scenes[0].entities.find(e=>e.kind==='door')).toMatchObject({x:4.5,z:3.5,width:.18,depth:1})
  expect(layoutFailure(repaired,intent)).toBeUndefined()
})
test('declines an exit adjacent to the required console, existing partitions and ambiguous scenes',()=>{
  const p=proposal(),scene=p.scenes[0]
  scene.entities.find(e=>e.kind==='switch')!.z=2.5
  expect(repairDivider(p)).toBeUndefined()
  expect(repairDivider(relay as CreativeProject)).toBeUndefined()
  expect(repairDivider({...p,format:'3d'})).toBeUndefined()
  expect(repairDivider({...p,scenes:[scene,scene]})).toBeUndefined()
  const extra=proposal()
  extra.scenes[0].entities.push({...scene.entities.find(e=>e.kind==='door')!,id:'second'})
  expect(repairDivider(extra)).toBeUndefined()
  const locked=proposal()
  locked.scripts[0].source='on touch exitA -> win'
  expect(repairDivider(locked)).toBeUndefined()
})
