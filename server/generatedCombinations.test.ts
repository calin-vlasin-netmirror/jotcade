import {readFileSync} from 'node:fs'
import {test,expect} from 'vitest'
import {importProject} from '../src/creative/source'
import {readComposition} from './creativeComposition'
import {playScenarios} from './creativeScenarios'
import {runInteractions} from './creativeInteractions'

function loadExample(name:string){
  const p=importProject(readFileSync('docs/examples/'+name+'.json','utf8'))
  const graph=readComposition(p)!
  expect(graph.systems.length).toBeGreaterThanOrEqual(2)
  expect(graph.systems.some(s=>s.dependsOn.length>0)).toBe(true)
  const measured=runInteractions(p,graph.tests)
  expect(measured.length).toBeGreaterThan(0)
  expect(measured.every(t=>t.passed)).toBe(true)
  return p
}

test('staging 2D import keeps the key locked until two distinct presses',()=>{
  const p=loadExample('arhiva-zorilor')
  expect(p.format).toBe('2d')
  const scenarios=playScenarios(p,[
    {name:'two presses',actions:'a;a;b;c',expect:'won',score:0},
    {name:'hold',actions:'a 2;b;c',expect:'running',score:0},
  ])
  expect(scenarios.map(t=>[t.ticks,t.result])).toEqual([[5,'matched'],[4,'matched']])
  const results=runInteractions(p,[
    {actions:'a 20;b;c',field:'won',op:'eq',value:0},
    {actions:'a;b;c',field:'s.light',op:'eq',value:1},
    {actions:'a;b;c;a;b;c',field:'won',op:'eq',value:1},
    {actions:'a;a;b;c',field:'score',op:'eq',value:100},
  ])
  expect(results.map(r=>r.passed)).toEqual([true,true,true,true])
})

test('staging 3D import requires two charges, consumes them and freezes for five seconds',()=>{
  const p=loadExample('cloud-circuit')
  expect(p.format).toBe('3d')
  const balances=runInteractions(p,[
    {actions:'a;b;up 35',field:'s.charge',op:'eq',value:1},
    {actions:'a 45;b;up 30',field:'won',op:'eq',value:0},
    {actions:'a;a;b',field:'s.charge',op:'eq',value:0},
    {actions:'a;a;b;wait 151;up 30',field:'won',op:'eq',value:0},
  ])
  expect(balances.map(t=>t.passed)).toEqual([true,true,true,true])
  const timing=runInteractions(p,[
    {actions:'a;a;b;up 29',field:'score',op:'eq',value:0},
    {actions:'a;a;b;up 30',field:'score',op:'eq',value:100},
    {actions:'a;a;b;wait 119;up 30',field:'won',op:'eq',value:1},
    {actions:'a;a;b;wait 120;up 30',field:'won',op:'eq',value:0},
  ])
  expect(timing.map(t=>t.passed)).toEqual([true,true,true,true])
  expect(timing[1].ticks).toBe(34)
})
