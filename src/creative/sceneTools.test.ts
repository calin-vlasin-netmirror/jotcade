import {describe,it,expect} from 'vitest'
import {createCreative} from './physics'
import {checkProject,creativeWorld} from './project'
import {compatibilitySource} from '../catalog'
import {lookName,looks,setLook} from './sceneLooks'
import {importProject} from './source'
import {blackout} from './blackout'
import {breakable,effectsOf,paint,removeObject,replaceScene,stamp,switchRule,tag,turn} from './sceneTools'
import type {CreativeProject} from './types'

function fresh():CreativeProject{
  return {...blackout,scenes:[{...blackout.scenes[0],entities:[]}],scripts:[{id:'test',source:'on second if seconds == 200 -> win'}]}
}
describe('Visual FPS scene tools',()=>{
  it('applies weather and lighting per scene without invalidating saved progress',()=>{
    const signature=compatibilitySource(creativeWorld(blackout))
    for(const [label,env] of Object.entries(looks)){
      const p=setLook(blackout,'power',env)
      expect(lookName(p.environments?.[0].environment)).toBe(label)
      expect(checkProject(p)).toEqual([])
      expect(compatibilitySource(creativeWorld(p))).toBe(signature)
      const pair=setLook(p,'lab',looks['Sunset ruins'])
      expect(setLook(pair,'lab')).toEqual(p)
      expect(setLook(p,'power')).toEqual(blackout)
    }
  })
  it('keeps the border and occupied tiles intact and preserves the other maps',()=>{
    const scene=blackout.scenes[0]
    expect(()=>paint(scene,0,4,'.')).toThrow(/outer wall/)
    expect(()=>paint(scene,5,10,'#')).toThrow(/spawn/)
    expect(()=>paint(scene,3,9,'#')).toThrow(/object/)
    const next=replaceScene(blackout,paint(scene,2,5,'#'))
    expect(next.scenes[0].map[5][2]).toBe('#')
    expect(next.scenes[1]).toBe(blackout.scenes[1])
    expect(scene.map[5][2]).toBe('.')
    const gate=scene.entities.find(e=>e.id==='lock')!
    expect(turn(gate).width).toBe(gate.depth)
  })
  it('stamps independently linked prefab instances and preserves custom scripts on import',()=>{
    let p=fresh()
    for(const x of [3.5,6.5])p=stamp(p,p.scenes[0],'lock',{x,z:7.5}).project
    expect(p.scripts[1].source).toContain('on use switch2 -> open door2')
    expect(p.scripts[1].source).toContain('on use switch1 -> open door1')
    expect(importProject(JSON.stringify(p))).toEqual(p)
    const broken=removeObject(p,p.scenes[0],'door1')
    expect(checkProject(broken)[0]).toMatch(/Unknown entity door1/)
  })
  it('applies breakable cover and reproduces shots on replay',()=>{
    let p=fresh()
    p=stamp(p,p.scenes[0],'outpost',{x:5.5,z:8.5}).project
    const sim=createCreative(p)
    for(let i=0;i<12;i++)sim.step({fire:true})
    expect(sim.state.entities[0].hp).toBe(0)
    expect(sim.state.entities[0].visible).toBe(false)
    expect(createCreative(p,sim.save()).state).toEqual(sim.state)
    expect(effectsOf(p).pulse.has('light1')).toBe(true)
    p=stamp(p,p.scenes[0],'copy',{x:3.5,z:9.5},p.scenes[0].entities[0]).project
    expect(p.scripts[1].source).toContain(breakable('crate2'))
  })
  it('pushes only opted-in crates, never through the perimeter, and replays identically',()=>{
    let p=fresh()
    p=stamp(p,p.scenes[0],'crate',{x:5.5,z:8.5}).project
    const solid=createCreative(p)
    p=switchRule(p,tag('push','crate1'))
    const sim=createCreative(p)
    for(let i=0;i<100;i++){
      solid.step({forward:1})
      sim.step({forward:1})
    }
    expect(solid.state.entities[0].z).toBe(8.5)
    expect(sim.state.entities[0].z).toBeLessThan(1.6)
    expect(sim.state.entities[0].z).toBeGreaterThanOrEqual(1.39)
    expect(createCreative(p,sim.save()).state).toEqual(sim.state)
    expect(checkProject(p)).toEqual([])
  })
  it('supports reusable supply stations and protects linked rules',()=>{
    const p=fresh()
    const {project}=stamp(p,p.scenes[0],'supply',{x:5.5,z:9.5})
    const sim=createCreative(project)
    for(let i=0;i<12;i++)sim.step({forward:1})
    expect(sim.state.reserve).toBe(76)
    expect(sim.state.entities.every(e=>!e.visible)).toBe(true)
    expect(effectsOf(project).embers.has('light1')).toBe(true)
  })
})
