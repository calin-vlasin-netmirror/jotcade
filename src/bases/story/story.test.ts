import {describe,expect,test,vi} from 'vitest'
import {compileStory,mendStory,playStory} from '../../../server/director/storyBoard'
import {storySamples} from '../../../server/director/storySamples'
import {readComposition} from '../../../server/creativeComposition'
import {createFree} from '../../creative/free/game'
import {checkProject} from '../../creative/project'
import {sourceBudget,sourceSize} from '../../creative/free/modules'
import {buildStory,changeStory,cleanStory,conflict,effects,limits,pages,placeKinds,readStory,ruleHint,tasks,triggers,type StorySpec} from './index'
import {readState} from '../action/pilot'
import {balanceStory,flyStory} from './pilot'
import {applyStoryDials,storyDials} from './quick'
import {mainQuests,sites} from './world'

vi.setConfig({testTimeout:90_000})
const specs=storySamples.map(({answer,title,view})=>mendStory(answer,title,view))
const [train,island,winter,station]=specs

test('the examples use every shape of a place, every task, and all four ways to act, and no two look the same',()=>{
  const all=<T>(pick:(spec:StorySpec)=>T[])=>new Set(specs.flatMap(pick))
  expect(all(spec=>[spec.view])).toEqual(new Set(['2d','3d']))
  expect(all(spec=>spec.places.map(place=>place.kind))).toEqual(new Set(placeKinds))
  expect(all(spec=>spec.quests.map(quest=>quest.task))).toEqual(new Set(tasks))
  expect(all(spec=>[spec.hero.weapon]).size).toBe(4)
  expect(all(spec=>[spec.locale]).size).toBeGreaterThan(1)
  expect(new Set(specs.map(spec=>[spec.places[0].ground,spec.look.accent].join())).size).toBe(specs.length)
  expect(new Set(specs.map(spec=>spec.twist.name)).size).toBe(specs.length)
})
describe.each(specs.map(spec=>[spec.title,spec] as const))('%s',(_,spec)=>{
  const project=buildStory(spec)
  test('is a complete editable project that the base can read again',()=>{
    expect(checkProject(project)).toEqual([])
    expect(project.format).toBe(spec.view)
    expect(sourceSize(project.scripts)).toBeLessThan(sourceBudget*.6)
    expect(readComposition(project)?.systems.map(s=>s.id)).toEqual(['play','own'])
    expect(readStory(project)).toEqual(spec)
  })
  test('can be finished within the limits of the sandbox',()=>{
    const {fair,tries,win}=balanceStory(spec)
    expect(fair).toBe(true)
    expect(tries).toBe(1)
    expect(win).toMatchObject({done:mainQuests(spec).length,wrong:0})
    const run=flyStory(project,{look:12})
    expect(run.status).toBe('won')
    expect(run.update).toBeLessThan(28_000)
    expect(run.draw).toBeLessThan(52_000)
    expect(run.commands).toBeLessThan(480)
  })
  test('is not finished by doing nothing',()=>{expect(flyStory(project,{skill:0,limit:1500}).status).not.toBe('won')})
})
test('a player can close the game and go on at the same place with the same things',()=>{
  const project=buildStory(island),first=createFree(project),tape=flyStory(project).tape,half=Math.floor(tape.length/2)
  for(const pack of tape.slice(0,half))first.step(pack)
  const saved=JSON.parse(JSON.stringify(first.snapshot())),next=createFree(project,'',saved)
  expect(readState(saved).done).toBeGreaterThan(0)
  for(const pack of tape.slice(half))next.step(pack)
  expect(next.state.status).toBe('won')
})
test.each(specs)('every place of $title can be walked: gates, people, things and enemies are reachable in every arrangement',spec=>{
  for(let n=0;n<10;n++){
    const other={...spec,title:spec.title+' '+n},all=sites(other)
    expect(all).toHaveLength(spec.places.length)
    for(const site of all){
      expect(site.gates.length).toBeGreaterThan(0)
      for(const [x,y] of [...site.folk.map(([,x,y])=>[x,y]),...site.things.map(([,x,y])=>[x,y]),...site.wells.map(([,x,y])=>[x,y])] as number[][]){
        expect(x).toBeGreaterThan(.5);expect(x).toBeLessThan(site.w-.5)
        expect(y).toBeGreaterThan(.5);expect(y).toBeLessThan(site.h-.5)
      }
    }
  }
  for(let n=0;n<3;n++)expect(balanceStory({...spec,title:spec.title+' '+n}).fair,spec.title+n).toBe(true)
})
test.each(triggers.map((on,k)=>({on,effect:effects[k%effects.length]})))('the simple rule runs when $on, and does $effect',({on,effect})=>{
  const spec=cleanStory({...island,twist:{name:'Rule '+on,hint:'A rule.',rule:{on,every:on==='time'||on==='button'?3:1,effect},code:null}})
  expect(flyStory(buildStory(spec),{look:90,limit:4000}).tick,on).toBeGreaterThan(3000)
})
test('every effect of the simple rule runs, and explains itself in every language',()=>{
  for(const effect of effects)flyStory(buildStory(cleanStory({...station,twist:{name:'Quick '+effect,hint:'A rule.',rule:{on:'time',every:2,effect},code:null}})),{limit:900})
  for(const locale of ['en','ro','es','fr','de'] as const)for(const on of triggers)for(const effect of effects){
    const hint=ruleHint({...train,locale,twist:{...train.twist,rule:{on,every:12,effect}}})
    expect(hint.length,hint).toBeGreaterThan(10)
    expect(hint.length,hint).toBeLessThanOrEqual(90)
  }
})
test('choices that could never be finished are named',()=>{
  expect(specs.map(conflict).filter(Boolean)).toEqual([])
  expect(conflict({...train,quests:train.quests.map(quest=>({...quest,main:false}))})).toMatch(/main quest/)
  expect(conflict({...island,hero:{...island.hero,weapon:'none'}})).toMatch(/weapon/)
  expect(conflict({...island,recipes:[]})).toMatch(/how to make|recipe/)
  const asks=train.quests.findIndex(quest=>quest.task==='answer')
  expect(conflict({...train,quests:train.quests.map((quest,k)=>k===asks?{...quest,options:quest.options.map(option=>({...option,good:false}))}:quest)})).toMatch(/good answer/)
  const made=island.recipes[0].makes
  expect(conflict({...island,recipes:[{makes:made,needs:[{item:made,count:1}]}]})).toMatch(/itself/)
})
test('small slips of a model are mended without another request',()=>{
  const {answer,title}=storySamples[1],raw=answer as Record<string,any>
  const spec=mendStory({...raw,hero:{...raw.hero,weapon:'none',figure:'spaceship9'},
    people:raw.people.map((item:object,k:number)=>k?item:{...item,place:'a place that is nowhere'}),
    quests:raw.quests.map((item:Record<string,unknown>)=>({...item,target:String(item.target).toUpperCase()})),hearts:99},title,'2d')
  expect(spec).toMatchObject({view:'2d',hearts:9})
  expect(spec.hero.weapon).not.toBe('none')
  expect(conflict(spec)).toBeUndefined()
  expect(balanceStory(spec).fair).toBe(true)
  const bare=mendStory({...raw,boss:null,foes:[],recipes:[],items:[],quests:raw.quests.slice(0,2)},title,'3d')
  expect(conflict(bare)).toBeUndefined()
  expect(bare.quests.some(quest=>quest.main)).toBe(true)
})
test('a long talk is cut into pages of short lines and nothing is lost',()=>{
  const text='One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty and then some more words to fill the page until it ends here at last.'
  const made=pages(text)
  expect(made.flat().join(' ')).toBe(text)
  for(const page of made){expect(page.length).toBeLessThanOrEqual(limits.page);for(const line of page)expect(line.length).toBeLessThanOrEqual(limits.line)}
})
test('code that stops the game, or wins it, gives way to the simple rule',()=>{
  const {answer,title,view}=storySamples[0],raw=answer as Record<string,any>,code=Object.fromEntries(['init','step','talk','item','kill','hit','quest','place','make','draw'].map(key=>[key,[] as string[]]))
  const broken=compileStory({...raw,twist:{...raw.twist,code:{...code,step:['t.missing.value=1;']}}},title,view)
  expect(broken.codeError).toBeTruthy()
  expect(readStory(broken.project)?.twist.code).toBeNull()
  const free=compileStory({...raw,twist:{...raw.twist,code:{...code,step:['finish(1);']}}},title,view)
  expect(free.codeError).toBeTruthy()
  expect(free.fair).toBe(true)
  expect(playStory(free.project)).toMatchObject({verdict:'clean',won:{}})
})
test('the Balance dials change numbers, and a change keeps a hand-written mechanic',()=>{
  const project=buildStory(winter),dials=storyDials(project)!
  expect(dials.map(d=>d.key)).toEqual(expect.arrayContaining(['hearts','lives','foes','power']))
  const own={...project,scripts:project.scripts.map(file=>file.id==='twist'?{...file,source:file.source+'\n// mine'}:file)}
  const changed=applyStoryDials(own,new Map([['hearts',7]]))
  expect(changed.scripts.find(file=>file.id==='twist')!.source).toContain('// mine')
  expect(storyDials(changed)!.find(d=>d.key==='hearts')?.value).toBe(7)
  expect(readStory(changeStory(project,{...winter,hearts:2}))?.hearts).toBe(2)
})
