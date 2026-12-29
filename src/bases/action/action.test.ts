import {describe,expect,test,vi} from 'vitest'
import {mendAction} from '../../../server/director/waveAction'
import {waveSamples} from '../../../server/director/waveSamples'
import {readComposition} from '../../../server/creativeComposition'
import {checkProject} from '../../creative/project'
import {sourceBudget,sourceSize} from '../../creative/free/modules'
import {buildAction,changeAction,cleanAction,effects,flatCamera,hookLimits,readAction,triggers,type ActionSpec} from './index'
import {ruleHint} from './twist'
import {locales} from './types'
import {balanceAction,flyAction} from './pilot'

vi.setConfig({testTimeout:30_000})
const specs=waveSamples.map(({answer,title,format})=>mendAction(answer,title,format))
const [bees]=specs
const raw=(part:object)=>({...structuredClone(bees),...part})

describe.each(specs.map(spec=>[spec.title,spec] as const))('%s',(_,spec)=>{
  const project=buildAction(spec)
  test('is a complete editable project that the base can read again',()=>{
    expect(checkProject(project)).toEqual([])
    expect(project.format).toBe(flatCamera(spec.camera)?'2d':'3d')
    expect(sourceSize(project.scripts)).toBeLessThan(sourceBudget*.6)
    expect(readComposition(project)?.systems.map(s=>s.id)).toEqual(['pace','hero','enemies','own','rounds_flow'])
    expect(readAction(project)).toEqual(spec)
  })
  test('plays within the limits of the sandbox, with its own mechanic',()=>{
    const run=flyAction(project,{skill:2,limit:1500,look:10})
    expect(run.score).toBeGreaterThan(0)
    expect(run.update).toBeLessThan(32_000)
    expect(run.draw).toBeLessThan(60_000)
    expect(run.commands).toBeLessThan(580)
  })
})
test('ten ideas make ten different games',()=>{
  const facts=[(s:ActionSpec)=>s.hero.weapon,(s:ActionSpec)=>s.look.ground,(s:ActionSpec)=>s.twist.name]
  for(const fact of facts)expect(new Set(specs.map(fact)).size).toBe(10)
  expect(new Set(specs.map(s=>s.camera)).size).toBe(5)
  expect(new Set(specs.map(s=>[s.camera,s.goal,s.rhythm,s.look.finish].join())).size).toBe(10)
  const own=(s:ActionSpec)=>buildAction(s).scripts.find(file=>file.id==='twist')!.source
  expect(new Set(specs.map(own)).size).toBe(10)
})
test.each(triggers.map((on,k)=>[on,k] as const))('a simple rule caused by "%s" works with two effects',(on,k)=>{
  const base=specs[k%specs.length]
  for(const effect of [effects[k%effects.length],effects[(k+7)%effects.length]]){
    const project=buildAction({...base,twist:{...base.twist,rule:{on,every:2,effect},code:null}})
    expect(checkProject(project)).toEqual([])
    expect(flyAction(project,{skill:1,limit:600,look:30}).tick).toBeGreaterThan(300)
  }
})
test('the balance never leaves an unwinnable game when smaller numbers help',()=>{
  const {fair,tries,win,idle,spec}=balanceAction({...specs[6],hero:{...specs[6].hero,hp:1,speed:1},tune:{...specs[6].tune,foeHealth:230,damage:60}})
  expect(fair).toBe(true)
  expect(tries).toBeGreaterThan(1)
  expect(win?.status).toBe('won')
  expect(idle?.status).not.toBe('won')
  expect(spec.tune.foeHealth).toBeLessThan(230)
})
test('changes keep a mechanic that was edited by hand, unless the mechanic itself changes',()=>{
  const project=buildAction(bees),own={...project,scripts:project.scripts.map(f=>f.id==='twist'?{...f,source:f.source+'\n// by hand'}:f)}
  expect(readAction(own)).toEqual(bees)
  const text=(p=own)=>p.scripts.find(f=>f.id==='twist')!.source
  expect(text(changeAction(own,{...bees,waves:6}))).toContain('// by hand')
  expect(text(changeAction(own,{...bees,twist:{...bees.twist,code:null}}))).not.toContain('// by hand')
  expect(readAction({...project,scripts:project.scripts.slice(0,-1)})).toBeUndefined()
  // The light and the keys of the creator survive a change of numbers.
  const lit={...project,keyboard:{horizontal:'letters' as const},scripts:project.scripts.map(f=>f.id==='draw'?{...f,source:'// @jotcade-audio-v1 0rain\n'+f.source+'\n// @jotcade-light-v1 day'}:f)}
  expect(readAction(lit)).toEqual(bees)
  const next=changeAction(lit,{...bees,waves:6})
  expect(next.keyboard).toEqual(lit.keyboard)
  expect(next.scripts[2]).toEqual(lit.scripts[2])
  expect(readAction(next)?.waves).toBe(6)
  expect(readAction({...project,scripts:project.scripts.map(f=>f.id==='draw'?{...f,source:f.source+'\ncircle(1,1,1,"#fff");'}:f)})).toBeUndefined()
  expect(readAction(undefined)).toBeUndefined()
})
test.each([
  [raw({camera:'isometric'}),'camera'],[raw({waves:40}),'Waves'],[raw({foes:[]}),'enemy types'],[raw({core:null}),'defends'],
  [raw({title:'<b>'}),'Title'],[raw({look:{...bees.look,ground:'green'}}),'ground'],[raw({tune:{damage:9000}}),'damage'],
  [raw({hero:{...bees.hero,figure:'nobody'}}),'player'],[raw({twist:{...bees.twist,code:{...bees.twist.code,step:['let a=1;'.repeat(hookLimits.chars)]}}}),''],[null,''],[[],''],
])('refuses a wrong description %#',(input,word)=>{
  expect(()=>buildAction(cleanAction(input))).toThrow(word||undefined)
})
test('every simple rule has a hint that fits the title card',()=>{
  for(const locale of locales)for(const on of triggers)for(const effect of effects){
    const hint=ruleHint(locale,{on,every:30,effect})
    expect(hint.length,hint).toBeLessThanOrEqual(80)
    expect(hint).not.toContain('#')
  }
})
test('a long goal takes two lines of the title card',()=>{
  const goal='Apără grădina: supraviețuiește valurilor de melci uriași și învinge șeful final.'
  const project=buildAction(raw({objective:goal}) as ActionSpec)
  expect(project.scripts[0].source).toContain('s.goalLine=["Apără grădina: supraviețuiește valurilor","de melci uriași și învinge șeful final."];')
  expect(checkProject(project)).toEqual([])
  expect(readAction(project)?.objective).toBe(goal)
})
