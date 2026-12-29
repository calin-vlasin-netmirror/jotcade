import {describe,expect,test,vi} from 'vitest'
import {mendPuzzle} from '../../../server/director/puzzleBoard'
import {puzzleSamples} from '../../../server/director/puzzleSamples'
import {readComposition} from '../../../server/creativeComposition'
import {checkProject} from '../../creative/project'
import {sourceBudget,sourceSize} from '../../creative/free/modules'
import {applyDials,readDials} from '../../creative/free/tuning'
import {buildPuzzle,changePuzzle,cleanPuzzle,effects,hookLimits,locales,puzzles,readPuzzle,ruleHint,triggers,type PuzzleSpec} from './index'
import {balancePuzzle,flyPuzzle} from './pilot'

vi.setConfig({testTimeout:60_000})
const specs=puzzleSamples.map(({answer,title})=>mendPuzzle(answer,title))
const of=(puzzle:string)=>specs.find(spec=>spec.puzzle===puzzle)!
const raw=(puzzle:string,part:object)=>({...structuredClone(of(puzzle)),...part})
const init=(spec:PuzzleSpec)=>buildPuzzle(spec).scripts[0].source

test('there is one example for every puzzle and no two look the same',()=>{
  expect(specs.map(spec=>spec.puzzle).sort()).toEqual([...puzzles].sort())
  expect(new Set(specs.map(spec=>spec.twist.name)).size).toBe(16)
  expect(new Set(specs.map(spec=>[spec.look.top,spec.look.tile,spec.look.accent].join())).size).toBe(16)
})
describe.each(specs.map(spec=>[spec.puzzle,spec] as const))('%s',(_,spec)=>{
  const project=buildPuzzle(spec)
  test('is a complete editable project that the base can read again',()=>{
    expect(checkProject(project)).toEqual([])
    expect(project.format).toBe('2d')
    expect(sourceSize(project.scripts)).toBeLessThan(sourceBudget*.6)
    expect(readComposition(project)?.systems.map(s=>s.id)).toEqual(['play','own','effects'])
    expect(readPuzzle(project)).toEqual(spec)
  })
  test('can be solved to the end within the limits of the sandbox',()=>{
    const run=flyPuzzle(project,{look:12})
    expect(run).toMatchObject({status:'won',round:spec.rounds})
    expect(run.score).toBeGreaterThan(0)
    expect(run.update).toBeLessThan(32_000)
    expect(run.draw).toBeLessThan(60_000)
    expect(run.commands).toBeLessThan(580)
    expect(run.events.share).toEqual(expect.any(String))
    expect(run.events.daily).toBeUndefined()
  })
  test('is not won by doing nothing',()=>{
    expect(flyPuzzle(project,{skill:0,limit:1500}).status).not.toBe('won')
  })
})
test('the hard level can be solved too',()=>{
  for(const spec of specs){
    const run=flyPuzzle(buildPuzzle({...spec,level:'hard'}),{pace:spec.limit==='time'?1:.3,limit:50_000})
    expect([spec.puzzle,run.status]).toEqual([spec.puzzle,'won'])
  }
})
test('the puzzle of the day is the same for everybody and changes every day',()=>{
  for(const spec of [of('guess'),of('pipes'),of('match')]){
    const project=buildPuzzle(spec),first=flyPuzzle(project,{day:20816,limit:900}),again=flyPuzzle(project,{day:20816,limit:900}),next=flyPuzzle(project,{day:20817,limit:900})
    expect(again.tape).toEqual(first.tape)
    expect(next.tape).not.toEqual(first.tape)
  }
  const {status,events}=flyPuzzle(buildPuzzle(of('guess')),{day:20816})
  expect(status).toBe('won')
  expect(events.daily).toBe(1)
  expect(String(events.share)).not.toMatch(/[A-Z]{4}/)
})
test.each(triggers.map((on,k)=>[on,k] as const))('a simple rule caused by "%s" works in different puzzles',(on,k)=>{
  for(const step of [0,1,2]){
    const base=specs[(k*3+step*5)%specs.length],effect=effects[(k+step*4)%effects.length]
    const project=buildPuzzle({...base,twist:{...base.twist,rule:{on,every:on==='button'||on==='time'?5:2,effect},code:null}})
    expect(checkProject(project)).toEqual([])
    expect(flyPuzzle(project,{limit:1500,look:30}).tick).toBeGreaterThan(300)
  }
})
test('every rule can be explained in one line in every language',()=>{
  for(const locale of locales.filter(name=>name!=='custom'))for(const on of triggers)for(const effect of effects){
    const hint=ruleHint(locale,{on,every:40,effect})
    expect(hint.length).toBeGreaterThan(10)
    expect(hint.length).toBeLessThanOrEqual(80)
  }
})
test('too little time is raised until the puzzle can be won',()=>{
  const {fair,tries,spec}=balancePuzzle({...of('search'),level:'hard',tune:{...of('search').tune,time:25}})
  expect(fair).toBe(true)
  expect(tries).toBeGreaterThan(1)
  expect(spec.tune.time).toBeGreaterThan(25)
})
test('the balance panel changes numbers without a model and keeps the own mechanic',()=>{
  const project=buildPuzzle(of('pairs')),own={...project,scripts:project.scripts.map(f=>f.id==='twist'?{...f,source:f.source+'\n// by hand'}:f)}
  expect(readDials(own).map(dial=>dial.key)).toEqual(['rounds','level','moves','points'])
  const next=applyDials(own,new Map([['rounds',2],['level',1]]))
  expect(readPuzzle(next)).toMatchObject({rounds:2,level:'easy'})
  expect(next.scripts.find(f=>f.id==='twist')!.source).toContain('// by hand')
  expect(checkProject(next)).toEqual([])
  expect(()=>applyDials(own,new Map([['rounds',40]]))).toThrow('between 1 and 12')
  expect(()=>applyDials(own,new Map([['time',100]]))).toThrow('Reopen')
  expect(readPuzzle({...project,scripts:project.scripts.slice(0,-1)})).toBeUndefined()
  expect(changePuzzle(project,{...of('pairs'),rounds:3}).scripts[0].source).toContain('"rounds":3')
})
test('answers are never written in plain sight at the wrong place',()=>{
  // The title card and the shared line may not give the word away.
  const words=of('guess').content[0].items.map(word=>word.toUpperCase())
  const {events}=flyPuzzle(buildPuzzle(of('guess')))
  for(const word of words)expect(String(events.share)).not.toContain(word)
  expect(init(of('guess'))).toContain('s.list=')
})
test.each([
  [raw('guess',{puzzle:'chess'}),'puzzle'],[raw('guess',{limit:'moves'}),'limit'],[raw('quiz',{content:[]}),''],[raw('push',{pieces:[]}),'pieces'],
  [raw('match',{title:'<b>'}),'title'],[raw('match',{look:{...of('match').look,top:'red'}}),''],[raw('match',{tune:{...of('match').tune,moves:9000}}),'moves'],
  [raw('lights',{pieces:[{name:'X',figure:'nobody',color:'#ffffff',trim:'#ffffff'}]}),'figure'],
  [raw('pairs',{twist:{...of('pairs').twist,code:{...of('pairs').twist.code,step:['let a=1;'.repeat(hookLimits.chars)]}}}),''],[null,''],[[],''],
])('refuses a wrong description %#',(input,word)=>{
  expect(()=>buildPuzzle(cleanPuzzle(input))).toThrow(word?new RegExp(word,'i'):undefined)
})
