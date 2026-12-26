import {expect,test} from 'vitest'
import type {Experiment,Group} from './optimization'
import {adviceFor,aggregate,checkInsights,checkLab,comparison,devices,rate,stageLosses,zone} from './creatorInsightsMetrics'

const returns={eligible1:3,returned1:1,eligible7:0,returned7:0}
const base={starts:8,finishes:10,wins:4,players:5,releases:[{number:2,starts:3,finishes:10,wins:4}],...returns}
const group:Group={device:'touch',arm:'A',release:2,starts:12,verified:10,wins:4,seconds:220}
const sample:Experiment={mode:'off',release:2,groups:[group],spots:[],channels:[],retention:{guests:1,...returns}}

test('verified win rate uses completed rounds independently of the older play counter',()=>{
  expect(checkInsights(base)).toEqual(base)
  expect(rate(0,0)).toBe('—')
  expect(rate(0,3)).toBe('0%')
  expect(rate(2,3)).toBe('67%')
  const latest=base.releases[0],prior={...latest,number:1}
  expect(comparison(latest,{...prior,finishes:5})).toBe('40 percentage points lower than release 1.')
  expect(comparison(latest,{...prior,wins:39,finishes:100})).toBe('1 percentage point higher than release 1.')
  expect(comparison(latest,prior)).toBe('About the same as release 1.')
  expect(comparison(latest,{...prior,finishes:0,wins:0})).toBeUndefined()
})
test('broken or unrelated results never produce recommendations',()=>{
  expect(()=>checkInsights({...base,returned7:1})).toThrow()
  expect(()=>checkInsights({...base,wins:11})).toThrow()
  expect(()=>checkInsights({...base,releases:null as never})).toThrow()
  expect(checkLab(sample)).toBe(sample)
  for(const broken of [
    {groups:[{...group,release:3}]},{groups:[{...group,verified:13}]},{groups:[{...group,seconds:NaN}]},
    {retention:null},{spots:[{stage:1,cell:100,losses:1}]},{channels:[{channel:'community',starts:1,verified:2}]}
  ])expect(()=>checkLab({...sample,...broken} as Experiment)).toThrow()
})
test('device summary combines opening arms and weights duration by verified ends',()=>{
  const groups=[group,{...group,arm:'B',starts:6,verified:2,wins:1,seconds:20},{...group,device:'desktop'}]
  expect(devices(groups)[0]).toEqual({device:'touch',starts:18,verified:12,wins:5,seconds:240})
  expect(aggregate(groups)).toEqual({starts:30,verified:22,wins:9,seconds:460})
})
test('cold starts and small samples do not propose changes to difficulty',()=>{
  expect(adviceFor({...sample,groups:[]}).summary).toMatch(/No tracked starts/)
  expect(adviceFor({...sample,groups:[{...group,starts:9,verified:9}]}).summary).toMatch(/1 more start on/)
  expect(adviceFor({...sample,groups:[{...group,verified:8,wins:8}]}).prompt).toBeUndefined()
  expect(adviceFor({...sample,groups:[{...group,verified:10,wins:10}]}).prompt).toMatch(/optional/)
})
test('weak device coverage is visible despite healthy aggregate results',()=>{
  const data={...sample,groups:[{...group,verified:3,wins:1},{...group,device:'desktop',starts:40,verified:36}]}
  expect(adviceFor(data).prompt).toContain('on touch')
  expect(adviceFor({...sample,groups:[{...group,verified:0,wins:0}]}).prompt).toContain('first 10 seconds')
})
test('loss zones use the selected stage and account for unmapped losses',()=>{
  const spots=[{stage:1,cell:98,losses:2},{stage:1,cell:14,losses:6},{stage:1,cell:-1,losses:3},{stage:2,cell:0,losses:55}]
  const summary=stageLosses(spots,1)
  expect(summary.total).toBe(11)
  expect(summary.missing).toBe(3)
  expect(summary.cells[0].cell).toBe(14)
  expect(zone(14)).toBe('X 40–50% · Y 10–20%')
  expect(zone(99)).toBe('X 90–100% · Y 90–100%')
  expect(zone(-1)).toBe('Position unavailable')
  expect(adviceFor({...sample,groups:[{...group,starts:100,verified:80}],spots}).prompt).toContain('stage 2')
  const noPositions=adviceFor({...sample,spots:[{stage:1,cell:-1,losses:6}]})
  expect(noPositions.prompt).toBeUndefined()
  expect(noPositions.summary).toContain('did not report positions')
})
