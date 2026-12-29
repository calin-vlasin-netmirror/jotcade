import {describe,expect,test,vi} from 'vitest'
import {aimRequest,compileAim,mendAim,playAim} from '../../../server/director/aimBoard'
import {aimSamples} from '../../../server/director/aimSamples'
import {readComposition} from '../../../server/creativeComposition'
import {createFree,packFree} from '../../creative/free/game'
import {checkProject} from '../../creative/project'
import {sourceBudget,sourceSize} from '../../creative/free/modules'
import type {GameDesign} from '../../director/types'
import {readState} from '../action/pilot'
import {acts,buildAim,changeAim,cleanAim,conflict,effects,fitting,floors,goals,hazards,mostCount,needOf,readAim,ruleHint,triggers,useful,type AimSpec} from './index'
import {throwBall} from './mirror'
import {balanceAim,flyAim} from './pilot'
import {aimDials,applyAimDials} from './quick'
import {field,stageOf} from './stages'

vi.setConfig({testTimeout:60_000})
const specs=aimSamples.map(({answer,title})=>mendAim(answer,title,answer.view as '2d'|'3d'))
const by=(goal:AimSpec['goal'])=>specs.find(spec=>spec.goal===goal)!

test('the examples use every goal, ground, ball and obstacle, and no two look the same',()=>{
  const all=<T>(pick:(spec:AimSpec)=>T[])=>new Set(specs.flatMap(pick))
  for(const goal of goals)expect(new Set(specs.filter(spec=>spec.goal===goal).map(spec=>spec.view)),goal).toEqual(new Set(['2d','3d']))
  expect(all(spec=>[spec.world.floor])).toEqual(new Set(floors))
  expect(all(spec=>spec.balls.map(item=>item.act))).toEqual(new Set(acts))
  expect(all(spec=>spec.hazards)).toEqual(new Set(hazards))
  expect(all(spec=>[!!spec.rival])).toEqual(new Set([true,false]))
  expect(new Set(specs.map(spec=>[spec.world.ground,spec.world.top,spec.look.accent].join())).size).toBe(specs.length)
  expect(new Set(specs.map(spec=>spec.twist.name)).size).toBe(specs.length)
})
describe.each(specs.map(spec=>[spec.title,spec] as const))('%s',(_,spec)=>{
  const project=buildAim(spec)
  test('is a complete editable project that the base can read again',()=>{
    expect(checkProject(project)).toEqual([])
    expect(project.format).toBe(spec.view)
    expect(sourceSize(project.scripts)).toBeLessThan(sourceBudget*.6)
    expect(readComposition(project)?.systems.map(s=>s.id)).toEqual(['play','own'])
    expect(readAim(project)).toEqual(spec)
  })
  test('can be won within the limits of the sandbox, also with an unsteady hand',()=>{
    const {fair,tries}=balanceAim(spec),run=flyAim(project,{look:12})
    expect(fair).toBe(true)
    expect(tries).toBeLessThan(5)
    expect(run.status).toBe('won')
    expect(run.update).toBeLessThan(28_000)
    expect(run.draw).toBeLessThan(58_000)
    expect(run.commands).toBeLessThan(560)
  })
  test('is lost by doing nothing',()=>{
    expect(flyAim(project,{skill:0}).status).toBe('lost')
  })
})
test.each(goals)('the test player knows exactly how a ball moves: %s',goal=>{
  // Every obstacle of the goal, a plain ball, several throws.
  const spec=cleanAim({...by(goal),title:'Mirror '+goal,levels:1,shots:16,count:mostCount[goal],hazards:[...fitting[goal]],balls:[{...by(goal).balls[0],act:'none'}],rival:null,
    twist:{...by(goal).twist,rule:{on:'time',every:60,effect:'points'},code:null}}),sim=createFree(buildAim(spec))
  let checked=0
  for(let t=0;t<12;t++)sim.step(packFree(0))
  sim.step(packFree(16));sim.step(packFree(0))
  for(let k=0;k<700&&checked<4&&sim.state.status==='running';k++){
    const before=readState(sim.snapshot())
    if(before.mode!==0||before.gate>0||before.phase!==1){sim.step(packFree(0));continue}
    if(before.fly===0&&checked%2)sim.step(packFree(2|4))
    const s=readState(sim.snapshot())
    // Space throws in this tick, after everything that moves by itself has moved once.
    const now={...s,beat:s.beat+(s.slow>0?.4:1)},guess=throwBall(now,goal,s.aim,s.force)
    sim.step(packFree(16))
    let after=readState(sim.snapshot())
    for(let n=0;n<guess.ticks&&after.mode===1;n++){sim.step(packFree(0));after=readState(sim.snapshot())}
    if(goal!=='slide')expect(after.got,'hits of throw '+checked).toBe(guess.got)
    if(guess.ball.on&&after.ball.on&&after.mode!==0){expect(after.ball.x).toBeCloseTo(guess.ball.x,5);expect(after.ball.y).toBeCloseTo(guess.ball.y,5)}
    checked++
  }
  expect(checked).toBeGreaterThan(1)
})
test('every stage fits its field, has room at the start and asks for what it holds',()=>{
  for(const goal of goals)for(const level of ['easy','normal','hard'] as const)for(let n=0;n<5;n++)for(const seed of ['A','B','C']){
    const spec={...by(goal),title:'Stage '+seed+level,level,levels:5,count:mostCount[goal],hazards:[...fitting[goal]]} as AimSpec,made=stageOf(spec,n),[x,y]=made.ball,name=[goal,level,n,seed].join()
    expect(made.need,name).toBeGreaterThan(0)
    if(goal==='topple'){
      expect(made.things.filter(b=>!b[0]).length,name).toBe(made.need)
      expect(made.things.length+made.walls.length,name).toBeLessThan(20)
      for(const b of made.things){expect(b[1]-b[3]/2,name).toBeGreaterThan(9.5);expect(b[1]+b[3]/2,name).toBeLessThan(24);expect(b[2]+b[4]/2,name).toBeLessThan(.01)}
    }
    if(goal==='pocket'||goal==='pins')expect(made.balls.length,name).toBeGreaterThanOrEqual(made.need)
    for(const b of made.walls)if(goal==='golf'||goal==='pocket')expect(Math.abs(b[1]-x)>b[3]+.3||Math.abs(b[2]-y)>b[4]+.3,name).toBe(true)
    if(goal==='golf'){
      const [,hx,hy]=made.marks[0]
      expect(Math.abs(hx-field.x),name).toBeLessThan(field.w-.8);expect(Math.abs(hy-field.y),name).toBeLessThan(field.h-.8)
      for(const b of made.walls)expect(Math.abs(b[1]-hx)>b[3]+.4||Math.abs(b[2]-hy)>b[4]+.4,name).toBe(true)
    }
  }
})
test('every cause and effect of the simple rule runs',()=>{
  triggers.forEach((on,k)=>{
    const spec=cleanAim({...by(goals[k%goals.length]),twist:{name:'Rule '+on,hint:'A rule.',rule:{on,every:on==='time'||on==='button'?3:1,effect:effects[k%effects.length]},code:null}})
    expect(flyAim(buildAim(spec),{look:60,limit:900}).tick,on).toBeGreaterThan(200)
  })
  for(const goal of goals)for(const effect of effects)flyAim(buildAim(cleanAim({...by(goal),twist:{name:'Quick '+effect,hint:'A rule.',rule:{on:'time',every:1,effect},code:null}})),{limit:220,skill:1})
})
test('every ball does what it can, in every kind of game',()=>{
  for(const goal of goals)for(const act of useful[goal]){
    const spec=cleanAim({...by(goal),balls:[{...by(goal).balls[0],act}]}),sim=createFree(buildAim(spec))
    for(let t=0;t<60;t++)sim.step(packFree(t===12||t===20?16:t===34?32:t>34?2:0))
    expect(readState(sim.snapshot()).turn,goal+' '+act).toBeGreaterThan(0)
  }
})
test('a rule explains itself in every language',()=>{
  for(const locale of ['en','ro','es','fr','de'] as const)for(const on of triggers)for(const effect of effects){
    const hint=ruleHint({...specs[0],locale,twist:{...specs[0].twist,rule:{on,every:12,effect}}})
    expect(hint.length,hint).toBeGreaterThan(10)
    expect(hint.length,hint).toBeLessThanOrEqual(90)
  }
})
test('choices that do not work together are named',()=>{
  const golf=by('golf'),hoop=by('hoop'),slide=specs.find(spec=>spec.rival)!
  expect(conflict({...golf,rival:slide.rival})).toMatch(/rival/)
  expect(conflict({...golf,hazards:['wind']})).toMatch(/no wind/)
  expect(conflict({...golf,hazards:['sand','sand']})).toMatch(/once/)
  expect(conflict({...golf,balls:[{...golf.balls[0],act:'bomb'}]})).toMatch(/bomb/)
  expect(conflict({...hoop,count:9,shots:4})).toMatch(/throws/)
  expect(conflict({...by('topple'),count:9})).toMatch(/at most/)
  expect(specs.map(conflict).filter(Boolean)).toEqual([])
  expect(needOf({goal:'golf',count:9})).toBe(1)
})
test('small slips of a model are mended without another request',()=>{
  const {answer}=aimSamples[0],spec=mendAim({...answer,levels:99,shots:0,count:40,hazards:['wind','wind','lava','sand'],rival:{name:'X'},balls:[{name:'Rock',figure:'dragon9',color:'#ff0000',trim:'#ffffff',act:'sing'}],marks:[],hero:{...answer.hero as object,figure:'spaceship9'},
    world:{...answer.world as object,decor:['castle9']}},'Slips','3d')
  expect(spec).toMatchObject({view:'3d',levels:5,shots:2,count:4,hazards:['wind'],rival:null,balls:[{act:'none',figure:'rock'}],marks:[{figure:'pig'}],hero:{figure:'slinger'}})
  expect(mendAim({...answer,goal:'golf',count:12},'Hole','2d')).toMatchObject({count:1,hazards:[]})
  expect(mendAim({...answer,goal:'hoop',count:9,shots:3},'Many','2d').shots).toBe(12)
})
test('a game that is too hard becomes easier until it can be won',()=>{
  const hard=cleanAim({...by('hoop'),level:'hard',hearts:1,count:10,shots:10,tune:{...by('hoop').tune,size:70}}),{fair,tries,spec}=balanceAim(hard,8,120_000)
  expect(fair).toBe(true)
  if(tries>1)expect(spec.shots).toBeGreaterThan(10)
})
test('code that stops the game, or wins it, gives way to the simple rule',()=>{
  const {answer,title}=aimSamples.find(sample=>(sample.answer.twist as AimSpec['twist']).code)!,twist=answer.twist as AimSpec['twist'],code=twist.code!
  const broken=compileAim({...answer,twist:{...twist,code:{...code,step:['t.missing.value=1;']}}},title,'2d')
  expect(broken.codeError).toBeTruthy()
  expect(readAim(broken.project)?.twist.code).toBeNull()
  const free=compileAim({...answer,twist:{...twist,code:{...code,step:['finish(1);']}}},title,'2d')
  expect(free.codeError).toBeTruthy()
  expect(free.fair).toBe(true)
  expect(playAim(free.project)).toMatchObject({verdict:'clean',won:{},lost:{}})
})
test('the Balance dials change numbers and keep a hand-written mechanic',()=>{
  const spec=specs.find(item=>item.twist.code)!,project=buildAim(spec),dials=aimDials(project)!
  expect(dials.map(d=>d.key)).toEqual(['shots','hearts','levels','size','moves','sight','time'])
  const own={...project,scripts:project.scripts.map(file=>file.id==='twist'?{...file,source:file.source.replace('t.hot++;','t.hot+=2;')}:file)}
  const changed=applyAimDials(own,new Map([['shots',12],['size',130]]))
  expect(readAim(changed)).toMatchObject({shots:12,tune:{size:130}})
  expect(changed.scripts.find(file=>file.id==='twist')!.source).toContain('t.hot+=2;')
  expect(()=>applyAimDials(project,new Map([['levels',99]]))).toThrow(/between/)
})
test('a changed description stays readable',()=>{
  const spec=by('golf'),next=changeAim(buildAim(spec),{...spec,levels:2,hero:{...spec.hero,color:'#00aaff'}})
  expect(readAim(next)).toMatchObject({levels:2,hero:{color:'#00aaff'}})
})
test('the request names every goal with its obstacles and balls',()=>{
  const body=JSON.stringify(aimRequest('A minigolf game',{title:'Golf',format:'2d',steps:[{title:'Golf',prompt:'Golf'}]} as unknown as GameDesign))
  for(const goal of goals)expect(body).toContain(goal)
  expect(body).toContain('jotcade_aim_board_v1')
})
