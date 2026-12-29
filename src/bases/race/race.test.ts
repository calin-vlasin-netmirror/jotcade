import {describe,expect,test,vi} from 'vitest'
import {compileRace,mendRace,playRace} from '../../../server/director/raceBoard'
import {raceSamples} from '../../../server/director/raceSamples'
import {readComposition} from '../../../server/creativeComposition'
import {checkProject} from '../../creative/project'
import {sourceBudget,sourceSize} from '../../creative/free/modules'
import {acts,buildRace,cameras,changeRace,cleanRace,conflict,edges,effects,flatCamera,goals,moves,readRace,rides,ruleHint,shapes,styles,triggers,type RaceSpec} from './index'
import {balanceRace,flyRace} from './pilot'
import {applyRaceDials,raceDials} from './quick'
import {spot,trackOf} from './tracks'

vi.setConfig({testTimeout:60_000})
const specs=raceSamples.map(({answer,title})=>mendRace(answer,title,answer.camera.endsWith('2d')?'2d':'3d'))
const by=(goal:RaceSpec['goal'])=>specs.find(spec=>spec.goal===goal)!

test('the examples use every goal, camera and way to drive, and no two look the same',()=>{
  const all=<T>(pick:(spec:RaceSpec)=>T[])=>new Set(specs.flatMap(pick))
  expect(all(spec=>[spec.goal])).toEqual(new Set(goals))
  expect(all(spec=>[spec.camera])).toEqual(new Set(cameras))
  expect(all(spec=>[spec.track.shape])).toEqual(new Set(shapes))
  expect(all(spec=>[spec.track.edge])).toEqual(new Set(edges))
  expect(all(spec=>[spec.hero.ride])).toEqual(new Set(rides))
  expect(all(spec=>spec.rivals.map(item=>item.style))).toEqual(new Set(styles))
  expect(all(spec=>spec.traffic.map(item=>item.move))).toEqual(new Set(moves))
  expect(all(spec=>spec.powers.map(item=>item.act))).toEqual(new Set(acts))
  expect(new Set(specs.map(spec=>[spec.track.ground,spec.track.path,spec.look.accent].join())).size).toBe(specs.length)
  expect(new Set(specs.map(spec=>spec.twist.name)).size).toBe(specs.length)
})
describe.each(specs.map(spec=>[spec.title,spec] as const))('%s',(_,spec)=>{
  const project=buildRace(spec)
  test('is a complete editable project that the base can read again',()=>{
    expect(checkProject(project)).toEqual([])
    expect(project.format).toBe(flatCamera(spec.camera)?'2d':'3d')
    expect(sourceSize(project.scripts)).toBeLessThan(sourceBudget*.6)
    expect(readComposition(project)?.systems.map(s=>s.id)).toEqual(['drive_','road','own'])
    expect(readRace(project)).toEqual(spec)
  })
  test('can be won within the limits of the sandbox',()=>{
    const {fair,tries}=balanceRace(spec),run=flyRace(project,{look:12})
    expect(fair).toBe(true)
    expect(tries).toBeLessThan(4)
    expect(run.update).toBeLessThan(28_000)
    expect(run.draw).toBeLessThan(58_000)
    expect(run.commands).toBeLessThan(560)
  })
  test('is lost by doing nothing',()=>{
    expect(flyRace(project,{skill:0,limit:7000}).status).toBe('lost')
  })
})
test('every track is closed, smooth and wide enough, and nothing stands on the road',()=>{
  for(const shape of shapes)for(const width of ['narrow','normal','wide'] as const)for(let n=0;n<4;n++){
    const spec={...specs[0],title:'Track '+n+width,track:{...specs[0].track,shape,width}},track=trackOf(spec),{rows,gap,length}=track
    expect(length).toBeCloseTo(rows.length*gap,0)
    for(const [k,row] of rows.entries()){
      const next=rows[(k+1)%rows.length]
      expect(Math.hypot(next[0]-row[0],next[1]-row[1])).toBeLessThan(gap*1.25)
      expect(Math.abs(row[3])).toBeLessThan(.5)
    }
    const a=spot(track,0,0),b=spot(track,length,0)
    expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeLessThan(.1)
    const init=buildRace(spec).scripts[0].source,decor=JSON.parse(/^s\.decor=(\[.*?\]);/m.exec(init)![1].replace(/([{,])(\w+):/g,'$1"$2":')) as {x:number;y:number}[]
    expect(decor.length).toBeGreaterThan(15)
    for(const item of decor)expect(Math.min(...rows.map(p=>Math.hypot(p[0]-item.x,p[1]-item.y)))).toBeGreaterThan(track.width/2+1)
  }
})
test('every cause and effect of the simple rule runs',()=>{
  const base=by('survive')
  triggers.forEach((on,k)=>{
    const spec=cleanRace({...base,hearts:9,twist:{name:'Rule '+on,hint:'A rule.',rule:{on,every:on==='time'||on==='button'?3:1,effect:effects[k%effects.length]},code:null}})
    const run=flyRace(buildRace(spec),{look:60,limit:2500})
    expect(run.tick,on).toBeGreaterThan(500)
  })
  for(const effect of effects)flyRace(buildRace(cleanRace({...by('collect'),twist:{name:'Quick '+effect,hint:'A rule.',rule:{on:'time',every:2,effect},code:null}})),{limit:700})
})
test('a rule explains itself in every language',()=>{
  for(const locale of ['en','ro','es','fr','de'] as const)for(const on of triggers)for(const effect of effects){
    const hint=ruleHint({...specs[0],locale,twist:{...specs[0].twist,rule:{on,every:12,effect}}})
    expect(hint.length,hint).toBeGreaterThan(10)
    expect(hint.length,hint).toBeLessThanOrEqual(90)
  }
})
test('choices that do not work together are named',()=>{
  const race=by('race'),trial=by('trial')
  expect(conflict({...race,rivals:[]})).toMatch(/rival/)
  expect(conflict({...race,place:3,rivals:race.rivals.slice(0,2)})).toMatch(/place/)
  expect(conflict({...trial,rivals:race.rivals})).toMatch(/no rivals/)
  expect(conflict({...by('deliver'),prize:null})).toMatch(/delivered/)
  expect(conflict({...by('survive'),rivals:[],traffic:[],blocks:[]})).toMatch(/hunters/)
  expect(conflict({...trial,fuel:'prize',prize:null})).toMatch(/prize/)
  expect(conflict({...trial,fuel:'time',powers:[{act:'turbo',name:'A'},{act:'jump',name:'B'}]})).toMatch(/boxes/)
  expect(specs.map(conflict).filter(Boolean)).toEqual([])
})
test('small slips of a model are mended without another request',()=>{
  const {answer}=raceSamples[0],spec=mendRace({...answer,place:9,laps:99,camera:'chase3d',powers:[{act:'fly',name:''}],hero:{...answer.hero,figure:'spaceship9'},track:{...answer.track,decor:['castle9']}},'Slips','2d')
  expect(spec).toMatchObject({camera:'turn2d',place:3,laps:9,fuel:'time',powers:[{act:'turbo'}],hero:{figure:'racer'}})
  expect(mendRace({...answer,goal:'deliver',prize:null},'No prize','3d').prize?.figure).toBe('gem')
  expect(mendRace({...answer,goal:'trial'},'Alone','3d').rivals).toEqual([])
})
test('a race that is too hard becomes easier until it can be won',()=>{
  const hard=cleanRace({...by('race'),place:1,level:'hard',tune:{speed:100,rivals:118,dangers:100,time:100,power:100}}),{fair,tries,spec}=balanceRace(hard,8,120_000)
  expect(fair).toBe(true)
  expect(tries).toBeGreaterThan(1)
  expect(spec.tune.rivals).toBeLessThan(118)
})
test('code that stops the game, or wins it, gives way to the simple rule',()=>{
  const {answer,title}=raceSamples[3],code=answer.twist.code!
  const broken=compileRace({...answer,twist:{...answer.twist,code:{...code,step:['t.missing.value=1;']}}},title,'3d')
  expect(broken.codeError).toBeTruthy()
  expect(readRace(broken.project)?.twist.code).toBeNull()
  const free=compileRace({...answer,twist:{...answer.twist,code:{...code,step:['finish(1);']}}},title,'3d')
  expect(free.codeError).toBeTruthy()
  expect(free.fair).toBe(true)
  expect(playRace(free.project)).toMatchObject({verdict:'clean',won:{},lost:{}})
})
test('the Balance dials change numbers and keep a hand-written mechanic',()=>{
  const spec=by('survive'),project=buildRace(spec),dials=raceDials(project)!
  expect(dials.map(d=>d.key)).toEqual(['speed','rivals','laps','hearts','dangers','power'])
  const own={...project,scripts:project.scripts.map(file=>file.id==='twist'?{...file,source:file.source.replace('t.n++;','t.n+=2;')}:file)}
  const changed=applyRaceDials(own,new Map([['hearts',7],['speed',90]]))
  expect(readRace(changed)).toMatchObject({hearts:7,tune:{speed:90}})
  expect(changed.scripts.find(file=>file.id==='twist')!.source).toContain('t.n+=2;')
  expect(()=>applyRaceDials(project,new Map([['laps',99]]))).toThrow(/between/)
})
test('a changed description stays readable',()=>{
  const spec=by('race'),next=changeRace(buildRace(spec),{...spec,laps:2,hero:{...spec.hero,color:'#00aaff'}})
  expect(readRace(next)).toMatchObject({laps:2,hero:{color:'#00aaff'}})
})
