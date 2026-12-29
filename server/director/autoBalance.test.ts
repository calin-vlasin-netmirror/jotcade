import {expect,test} from 'vitest'
import {defaultArena,validArena,type ArenaSpec} from '../../src/arena'
import {arenaWorld} from '../../src/arena/project'
import {allowedKnobs,autoBalance,improved,wholeMatch} from './autoBalance'
import type {DedicatedInput} from './dedicatedTypes'

const input:DedicatedInput={
  prompt:'Build a two-lane arena.',index:0,
  design:{title:'Citadel',format:'3d',concept:'Siege',controls:'Point and click',goal:'Destroy the enemy core',
    art:'Snow',audio:'Ambient',roles:[{role:'gameplay',brief:'Siege'}],constraints:[],
    steps:[{title:'Arena',prompt:'Build the battlefield.',acceptance:'Defend two lanes.',roles:['gameplay']}]},
}
test('only unspecified symmetric durability rules are eligible, never targeted edits or repairs',()=>{
  const arena=defaultArena()
  const base=arenaWorld(arena,'Citadel')
  expect(allowedKnobs(input,arena)).toEqual(['towerHp','coreHp'])
  expect(allowedKnobs(input,{...arena,rules:{towerHp:1400}})).toEqual(['coreHp'])
  expect(allowedKnobs(input,{...arena,rules:{towerHp:1800,coreHp:2200}})).toEqual([])
  expect(allowedKnobs({...input,base},arena)).toEqual([])
  expect(allowedKnobs({...input,base,prompt:'Rebalance.'},arena)).toEqual(['towerHp','coreHp'])
  expect(allowedKnobs({...input,base,prompt:'Rebalance.',repair:'Add lights.'},arena)).toEqual([])
  for(const prompt of ['Default rules.','Do not balance.','Fără echilibrare.','Nu echilibra.','Keep all stats.',
    'Păstrează regulile.','Turnuri rezistente.','Give both sides 1400 tower HP.','Keep core health unchanged.']){
    expect(allowedKnobs({...input,prompt},arena),prompt).toEqual([])
  }
})
test('a smaller side gap cannot hide more clock decisions, early finishes, side sweeps or fewer trials',()=>{
  const baseline={matches:4,blueWins:3,redWins:1,sweeps:1,clockDecisions:1,earlyFinishes:0,meanSeconds:282}
  const closer={...baseline,blueWins:2,redWins:2,sweeps:0}
  expect(improved(baseline,closer)).toBe(true)
  for(const change of [{sweeps:2},{earlyFinishes:1},{clockDecisions:2},{matches:2,blueWins:1,redWins:1},baseline]){
    expect(improved(baseline,{...closer,...change})).toBe(false)
  }
})
test('fresh mirrored drafts can veto an apparent improvement and keep the submitted arena intact',()=>{
  const arena:ArenaSpec={...defaultArena(),teamSize:2,lanes:2,minutes:6,waveSeconds:20,startingGold:400}
  const snapshot=structuredClone(arena)
  const result=autoBalance(arena,input)
  expect(result.report).toMatchObject({status:'kept',changes:[],matches:16,
    before:{clockDecisions:1},candidate:{clockDecisions:0},
    holdout:{before:{clockDecisions:2},candidate:{clockDecisions:2}}})
  expect(result.arena).toBe(arena)
  expect(arena).toEqual(snapshot)
},60000)
test('performance: a 45-minute, maximum-wave 5v5 exhausts deterministic simulation work without applying a partial trial',()=>{
  const arena:ArenaSpec={...defaultArena(),teamSize:5,minutes:45,rules:{creeps:12},waveSeconds:12}
  expect(validArena(arena)).toBe(true)
  const started=performance.now()
  const result=autoBalance(arena,input)
  console.info('MOBA maximum waves',result.report.ticks,'ticks in',Math.round(performance.now()-started),'ms')
  expect(result.arena).toBe(arena)
  expect(result.report).toMatchObject({status:'limited',changes:[],matches:2,before:{matches:2}})
  expect(result.report.candidate).toBeUndefined()
  expect(result.report.ticks).toBeLessThan(10000)
},60000)
test('a map that is too large for the paired sample still plays one whole match',()=>{
  const arena:ArenaSpec={...defaultArena(),teamSize:3,lanes:1,minutes:6}
  const match=wholeMatch(arena)!
  expect([0,1]).toContain(match.winner)
  expect(match.ticks).toBeGreaterThan(0);expect(match.seconds).toBeLessThanOrEqual(360)
  expect(wholeMatch(arena)).toEqual(match)
  expect(wholeMatch(arena,1000)).toBeUndefined()
},60000)
