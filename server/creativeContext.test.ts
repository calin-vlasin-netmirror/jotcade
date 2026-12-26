import {expect,test} from 'vitest'
import {prepareCreative} from './creative'
import {proposedRoute} from './creativeAlternatives'
import {runInteractions,type Interaction} from './creativeInteractions'
import {pearlbound} from '../src/creative/free/pearlbound'

test('3D object scenes can request a panorama without opting in to a second procedural landscape',()=>{
  const puzzle=prepareCreative('An orbital 3D logic puzzle with a starry backdrop',undefined,[],'3d')
  expect(puzzle.scenery).toBe(false)
  const message=JSON.parse(puzzle.body).instructions
  expect(message).toContain('worldLabel(')
  expect(message).toContain('overrides the panorama')
  expect(message).not.toContain('For chase games')
  expect(message).not.toContain("streamWorld(31,24,'alpine')")
  expect(prepareCreative('A puzzle with a starry backdrop and gentle snow',undefined,[],'3d').scenery).toBe(true)
  expect(prepareCreative('Fă un puzzle cu ploaie, ceață și lumină rece',undefined,[],'3d').scenery).toBe(true)
  expect(JSON.parse(prepareCreative('Create a 3D car race against time',undefined,[],'3d').body).instructions).toContain('For chase games')
})
test('a proposed alternate can swap two gestures, never stretch a final hold or lower the goal',()=>{
  const project=structuredClone(pearlbound)
  project.scripts=[
    {id:'init',source:'s.n=0;s.elapsed=0;'},
    {id:'update',source:"if(i.pressA)s.n=advancePattern(s.n,0,'1 0 0 2');if(i.pressB)s.n=advancePattern(s.n,2,'1 0 0 2');if(i.pressC)s.n=advancePattern(s.n,1,'1 0 0 2');if(s.n===4&&i.up){s.elapsed++;if(s.elapsed===12){score(200);win();}}else s.elapsed=0;"},
    {id:'draw',source:"circle(400,200,30,'#e4cc55');"},
  ]
  const t:Interaction={actions:'c;a;b;a;up 12',field:'score',op:'eq',value:200}
  const witness=(test:Interaction)=>proposedRoute(project,[test],runInteractions(project,[test]))
  expect(witness(t)?.test).toEqual({...t,actions:'c;a;a;b;up 12'})
  expect(witness({...t,actions:'c;a;b;a;up 11'})).toBeUndefined()
  expect(witness({...t,value:205})).toBeUndefined()
})
