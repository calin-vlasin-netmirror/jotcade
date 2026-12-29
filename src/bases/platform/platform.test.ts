import {describe,expect,test,vi} from 'vitest'
import {compilePlatform,mendPlatform,playPlatform} from '../../../server/director/platformBoard'
import {platformSamples} from '../../../server/director/platformSamples'
import {readComposition} from '../../../server/creativeComposition'
import {checkProject} from '../../creative/project'
import {sourceBudget,sourceSize} from '../../creative/free/modules'
import {acts,bossActs,buildPlatform,changePlatform,cleanPlatform,conflict,effects,floors,foeKinds,goals,hazards,leaps,motion,pits,readPlatform,rides,ruleHint,triggers,type PlatformSpec} from './index'
import {levelOf} from './levels'
import {balancePlatform,flyPlatform} from './pilot'
import {applyPlatformDials,platformDials} from './quick'

vi.setConfig({testTimeout:60_000})
const specs=platformSamples.map(({answer,title})=>mendPlatform(answer,title,answer.view as '2d'|'3d'))
const by=(goal:PlatformSpec['goal'])=>specs.find(spec=>spec.goal===goal)!

test('the examples use every goal, ground, jump, action, enemy and danger, and no two look the same',()=>{
  const all=<T>(pick:(spec:PlatformSpec)=>T[])=>new Set(specs.flatMap(pick))
  expect(all(spec=>[spec.view])).toEqual(new Set(['2d','3d']))
  expect(all(spec=>[spec.goal])).toEqual(new Set(goals))
  expect(all(spec=>[spec.world.floor])).toEqual(new Set(floors))
  expect(all(spec=>[spec.world.pit])).toEqual(new Set(pits))
  expect(all(spec=>[spec.hero.ride])).toEqual(new Set(rides))
  expect(all(spec=>[spec.leap])).toEqual(new Set(leaps))
  expect(all(spec=>[spec.act.act])).toEqual(new Set(acts))
  expect(all(spec=>spec.foes.map(item=>item.kind))).toEqual(new Set(foeKinds))
  expect(all(spec=>spec.boss?[spec.boss.act]:[])).toEqual(new Set(bossActs))
  expect(all(spec=>spec.hazards)).toEqual(new Set(hazards))
  expect(new Set(specs.map(spec=>[spec.world.ground,spec.world.top,spec.look.accent].join())).size).toBe(specs.length)
  expect(new Set(specs.map(spec=>spec.twist.name)).size).toBe(specs.length)
})
describe.each(specs.map(spec=>[spec.title,spec] as const))('%s',(_,spec)=>{
  const project=buildPlatform(spec)
  test('is a complete editable project that the base can read again',()=>{
    expect(checkProject(project)).toEqual([])
    expect(project.format).toBe(spec.view)
    expect(sourceSize(project.scripts)).toBeLessThan(sourceBudget*.6)
    expect(readComposition(project)?.systems.map(s=>s.id)).toEqual(['play','own'])
    expect(readPlatform(project)).toEqual(spec)
  })
  test('can be won within the limits of the sandbox',()=>{
    const {fair,tries}=balancePlatform(spec),run=flyPlatform(project,{look:12})
    expect(fair).toBe(true)
    expect(tries).toBeLessThan(4)
    expect(run.update).toBeLessThan(28_000)
    expect(run.draw).toBeLessThan(58_000)
    expect(run.commands).toBeLessThan(560)
  })
  test('is lost by doing nothing',()=>{
    expect(flyPlatform(project,{skill:0,limit:7000}).status).toBe('lost')
  })
})
test('every level has steps that a jump can reach, and room to stand',()=>{
  for(const goal of goals)for(const ride of rides)for(const level of ['easy','normal','hard'] as const)for(let n=0;n<4;n++){
    const spec={...by(goal),title:'Level '+ride+level,level,levels:4,leap:'single',hero:{...by(goal).hero,ride},hazards:goal==='run'?['spikes','saw','crumble','spring']:[...hazards]} as PlatformSpec
    const made=levelOf(spec,n),{speed,jump,fall}=motion(spec),high=jump*jump/fall/2
    expect(made.way.length).toBeGreaterThan(5)
    // Every place on the way that is on the ground really has ground.
    for(const [x,y,kind] of made.way)if(!kind)expect(made.solids.some(b=>b[0]<3&&x>=b[1]&&x<=b[1]+b[3]&&Math.abs(b[2]-y)<.02),[goal,ride,level,n,x,y].join()).toBe(true)
    if(goal==='climb'){
      const lines=made.solids.slice(1,-2)
      for(const [k,b] of lines.entries()){
        const old=k?lines[k-1]:made.solids[0],gap=Math.max(0,b[1]-Math.abs(b[5])-old[1]-old[3],old[1]-b[1]-b[3]-Math.abs(b[5]))
        expect(old[2]-b[2]).toBeLessThan(high-.3)
        expect(gap).toBeLessThan(speed*jump/fall*1.4)
      }
    }
    for(const [x,y] of made.prizes)expect(made.solids.some(b=>b[0]===0&&x>b[1]&&x<b[1]+b[3]&&y>b[2]&&y<b[2]+b[4]),[goal,n,x,y].join()).toBe(false)
  }
})
test('every cause and effect of the simple rule runs',()=>{
  const base=by('exit')
  triggers.forEach((on,k)=>{
    const spec=cleanPlatform({...base,hearts:9,twist:{name:'Rule '+on,hint:'A rule.',rule:{on,every:on==='time'||on==='button'?3:1,effect:effects[k%effects.length]},code:null}})
    expect(flyPlatform(buildPlatform(spec),{look:60,limit:1500}).tick,on).toBeGreaterThan(500)
  })
  for(const effect of effects)flyPlatform(buildPlatform(cleanPlatform({...by('collect'),twist:{name:'Quick '+effect,hint:'A rule.',rule:{on:'time',every:2,effect},code:null}})),{limit:600})
})
test('a rule explains itself in every language',()=>{
  for(const locale of ['en','ro','es','fr','de'] as const)for(const on of triggers)for(const effect of effects){
    const hint=ruleHint({...specs[0],locale,twist:{...specs[0].twist,rule:{on,every:12,effect}}})
    expect(hint.length,hint).toBeGreaterThan(10)
    expect(hint.length,hint).toBeLessThanOrEqual(90)
  }
})
test('choices that do not work together are named',()=>{
  const exit=by('exit'),run=by('run'),boss=exit.boss!
  expect(conflict({...run,boss})).toMatch(/no boss/)
  expect(conflict({...exit,foes:[],boss:{...boss,act:'summon'}})).toMatch(/helpers/)
  expect(conflict({...exit,hazards:['saw','saw']})).toMatch(/once/)
  expect(conflict({...exit,act:{act:'none',name:'A'},foes:[{...exit.foes[0],kind:'spiky'}]})).toMatch(/spikes/)
  expect(conflict({...exit,boss:null,foes:[],twist:{...exit.twist,rule:{on:'kill',every:1,effect:'fast'}}})).toMatch(/enemies/)
  expect(specs.map(conflict).filter(Boolean)).toEqual([])
})
test('small slips of a model are mended without another request',()=>{
  const {answer}=platformSamples[0],foes=[{name:'Pike',figure:'dragon9',color:'#ff0000',trim:'#ffffff',kind:'spiky'}]
  const spec=mendPlatform({...answer,view:'2d',levels:99,leap:'fly',hazards:['saw','saw','laser'],act:{act:'sing',name:''},foes,hero:{...answer.hero as object,figure:'spaceship9'},world:{...answer.world as object,decor:['castle9']}},'Slips','3d')
  expect(spec).toMatchObject({view:'3d',levels:5,leap:'double',hazards:['saw'],act:{act:'none',name:'Action'},foes:[{kind:'walker',figure:'blob'}],hero:{figure:'explorer'}})
  expect(mendPlatform({...answer,goal:'run'},'No boss','2d').boss).toBeNull()
  expect(mendPlatform({...answer,foes:[],boss:null,twist:{name:'A',hint:'B',rule:{on:'kill',every:2,effect:'fast'},code:null}},'Alone','2d').twist.rule.on).toBe('prize')
})
test('a game that is too hard becomes easier until it can be won',()=>{
  const tower=by('climb'),hard=cleanPlatform({...tower,level:'hard',hearts:1,tune:{...tower.tune,rise:200}}),{fair,tries,spec}=balancePlatform(hard,8,120_000)
  expect(fair).toBe(true)
  if(tries>1)expect(spec.tune.rise).toBeLessThan(200)
})
test('code that stops the game, or wins it, gives way to the simple rule',()=>{
  const {answer,title}=platformSamples.find(sample=>(sample.answer.twist as PlatformSpec['twist']).code)!,twist=answer.twist as PlatformSpec['twist'],code=twist.code!
  const broken=compilePlatform({...answer,twist:{...twist,code:{...code,step:['t.missing.value=1;']}}},title,'3d')
  expect(broken.codeError).toBeTruthy()
  expect(readPlatform(broken.project)?.twist.code).toBeNull()
  const free=compilePlatform({...answer,twist:{...twist,code:{...code,step:['finish(1);']}}},title,'3d')
  expect(free.codeError).toBeTruthy()
  expect(free.fair).toBe(true)
  expect(playPlatform(free.project)).toMatchObject({verdict:'clean',won:{},lost:{}})
})
test('the Balance dials change numbers and keep a hand-written mechanic',()=>{
  const spec=specs.find(item=>item.twist.code)!,project=buildPlatform(spec),dials=platformDials(project)!
  expect(dials.map(d=>d.key)).toEqual(['hearts','levels','count','foes','dangers','time','power'])
  const own={...project,scripts:project.scripts.map(file=>file.id==='twist'?{...file,source:file.source.replace('t.n++;','t.n+=2;')}:file)}
  const changed=applyPlatformDials(own,new Map([['hearts',7],['foes',90]]))
  expect(readPlatform(changed)).toMatchObject({hearts:7,tune:{foes:90}})
  expect(changed.scripts.find(file=>file.id==='twist')!.source).toContain('t.n+=2;')
  expect(()=>applyPlatformDials(project,new Map([['levels',99]]))).toThrow(/between/)
})
test('a changed description stays readable',()=>{
  const spec=by('exit'),next=changePlatform(buildPlatform(spec),{...spec,levels:2,hero:{...spec.hero,color:'#00aaff'}})
  expect(readPlatform(next)).toMatchObject({levels:2,hero:{color:'#00aaff'}})
})
