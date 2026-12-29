import {describe,expect,test,vi} from 'vitest'
import {mendBuild} from '../../../server/director/buildBoard'
import {buildSamples} from '../../../server/director/buildSamples'
import {readComposition} from '../../../server/creativeComposition'
import {checkProject} from '../../creative/project'
import {sourceBudget,sourceSize} from '../../creative/free/modules'
import {applyDials,readDials} from '../../creative/free/tuning'
import {bossActs,buildBuild,changeBuild,cleanBuild,conflict,effects,fights,foeKinds,goals,locales,readBuild,roles,ruleHint,shapes,triggers,type BuildSpec} from './index'
import {cols,layout,lines} from './maps'
import {balanceBuild,flyBuild} from './pilot'

vi.setConfig({testTimeout:60_000})
const specs=buildSamples.map(({answer,title})=>mendBuild(answer,title,answer.view as '2d'|'3d'))
const orchard=specs[0],town=specs.find(spec=>spec.goal==='people'&&!spec.waves)!,manor=specs.find(spec=>spec.map.shape==='open'&&spec.goal==='waves')!

test('the examples use every goal, map, role and enemy, and no two look the same',()=>{
  const all=<T>(pick:(spec:BuildSpec)=>T[])=>new Set(specs.flatMap(pick))
  expect(all(spec=>[spec.goal])).toEqual(new Set(goals))
  expect(all(spec=>[spec.map.shape])).toEqual(new Set(shapes))
  expect(all(spec=>spec.buildings.map(item=>item.role))).toEqual(new Set(roles))
  expect(all(spec=>spec.foes.map(item=>item.kind))).toEqual(new Set(foeKinds))
  expect(all(spec=>spec.boss?[spec.boss.act]:[])).toEqual(new Set(bossActs))
  expect(all(spec=>[spec.view]).size).toBe(2)
  expect(new Set(specs.map(spec=>[spec.map.ground,spec.map.path,spec.look.accent].join())).size).toBe(specs.length)
  expect(new Set(specs.map(spec=>spec.twist.name)).size).toBe(specs.length)
})
describe.each(specs.map(spec=>[spec.title,spec] as const))('%s',(_,spec)=>{
  const project=buildBuild(spec)
  test('is a complete editable project that the base can read again',()=>{
    expect(checkProject(project)).toEqual([])
    expect(project.format).toBe(spec.view)
    expect(sourceSize(project.scripts)).toBeLessThan(sourceBudget*.6)
    expect(readComposition(project)?.systems.map(s=>s.id)).toEqual(['play','works',...(fights(spec)?['enemies']:[]),'own'])
    expect(readBuild(project)).toEqual(spec)
  })
  test('can be won within the limits of the sandbox',()=>{
    const {fair,win,tries}=balanceBuild(spec)
    expect(fair).toBe(true)
    expect(tries).toBeLessThan(4)
    expect(win!.built).toBeGreaterThan(4)
    const run=flyBuild(project,{look:12})
    expect(run.update).toBeLessThan(28_000)
    expect(run.draw).toBeLessThan(58_000)
    expect(run.commands).toBeLessThan(560)
  })
  test('is lost by doing nothing',()=>{
    expect(flyBuild(project,{skill:0,limit:26_000}).status).toBe('lost')
  })
})
test('every map leads each way from the edge to the core, one field at a time',()=>{
  for(const shape of shapes.filter(name=>name!=='none'))for(let n=0;n<12;n++){
    const spec={...orchard,title:'Map '+n,map:{...orchard.map,shape}},{ways,cells,core,gates}=layout(spec)
    expect(cells).toHaveLength(cols*lines)
    expect(cells[core]).toBe(4)
    expect(gates).toHaveLength(ways.length)
    expect(cells.filter(cell=>cell===0||cell===3).length).toBeGreaterThan(40)
    if(shape!=='open')for(const way of ways){
      for(let k=2;k<way.length;k+=2)expect(Math.abs(way[k]-way[k-2])+Math.abs(way[k+1]-way[k-1])).toBe(1)
      expect(way[way.length-1]*cols+way[way.length-2]).toBe(core)
      for(let k=2;k<way.length;k+=2)expect([1,4]).toContain(cells[way[k+1]*cols+way[k]])
    }
  }
})
test('a maze can never be closed',()=>{
  // Somebody who builds on every field still leaves the enemies a way.
  const project=buildBuild({...manor,tune:{...manor.tune,income:400,foeHealth:25}})
  const run=flyBuild(project,{skill:1,pace:6,limit:9000})
  expect(run.built).toBeGreaterThan(12)
  expect(run.wave).toBeGreaterThan(3)
})
test.each(triggers.map((on,k)=>[on,k] as const))('a simple rule caused by "%s" works in different games',(on,k)=>{
  for(const step of [0,1,2]){
    const base=specs[(k*3+step*5)%specs.length],effect=effects[(k+step*4)%effects.length]
    const project=buildBuild({...base,twist:{...base.twist,rule:{on,every:on==='button'||on==='time'?5:2,effect},code:null}})
    expect(checkProject(project)).toEqual([])
    expect(flyBuild(project,{limit:2500,look:40}).tick).toBeGreaterThan(900)
  }
})
test('every rule can be explained in one line in every language',()=>{
  for(const locale of locales.filter(name=>name!=='custom'))for(const on of triggers)for(const effect of effects){
    const hint=ruleHint({...orchard,locale,twist:{...orchard.twist,rule:{on,every:40,effect}}})
    expect(hint.length).toBeGreaterThan(10)
    expect(hint.length).toBeLessThanOrEqual(90)
  }
})
test('choices that cannot work together are named',()=>{
  const say=(part:Partial<BuildSpec>,from=orchard)=>conflict({...from,...part})
  expect(conflict(orchard)).toBeUndefined()
  expect(say({waves:0})).toContain('at least one wave')
  expect(say({foes:[]})).toContain('Describe the enemies')
  expect(say({buildings:orchard.buildings.filter(item=>item.role==='cannon'||item.role==='trap')})).toContain('Flying enemies')
  expect(say({goal:'people'},{...town,buildings:town.buildings.filter(item=>item.role!=='home')})).toContain('role home')
  expect(say({buildings:town.buildings.filter(item=>item.role!=='works')},town)).toContain('Nothing makes')
  expect(say({foes:orchard.foes},town)).toContain('need waves')
})
test('a game that is too hard becomes easier until it can be won',()=>{
  const {fair,tries,spec}=balanceBuild({...orchard,level:'hard',tune:{...orchard.tune,foeHealth:260}},8,250_000)
  expect(fair).toBe(true)
  expect(tries).toBeGreaterThan(1)
  expect(spec.tune.foeHealth).toBeLessThan(260)
})
test('the balance panel changes numbers without a model and keeps the own mechanic',()=>{
  const project=buildBuild(orchard),own={...project,scripts:project.scripts.map(f=>f.id==='twist'?{...f,source:f.source+'\n// by hand'}:f)}
  expect(readDials(own).map(dial=>dial.key)).toEqual(['income','damage','foeHealth','foeCount','foeSpeed','core','waves'])
  expect(readDials(buildBuild(town)).map(dial=>dial.key)).toEqual(['income','target','minutes'])
  const next=applyDials(own,new Map([['waves',4],['income',200]]))
  expect(readBuild(next)).toMatchObject({waves:4,tune:{income:200}})
  expect(next.scripts.find(f=>f.id==='twist')!.source).toContain('// by hand')
  expect(checkProject(next)).toEqual([])
  expect(()=>applyDials(own,new Map([['waves',40]]))).toThrow('between 1 and 15')
})
test('a changed description keeps the game readable',()=>{
  const next=changeBuild(buildBuild(orchard),{...orchard,level:'hard',map:{...orchard.map,ground:'#334455'}})
  expect(readBuild(next)).toMatchObject({level:'hard',map:{ground:'#334455'}})
  expect(()=>cleanBuild({...orchard,buildings:orchard.buildings.slice(0,2)})).toThrow('3 to 8')
})
