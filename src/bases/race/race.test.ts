import {describe,expect,test,vi} from 'vitest'
import {compileRace,mendRace,playRace} from '../../../server/director/raceBoard'
import {raceSamples} from '../../../server/director/raceSamples'
import {readComposition} from '../../../server/creativeComposition'
import {checkProject} from '../../creative/project'
import {sourceBudget,sourceSize} from '../../creative/free/modules'
import {acts,buildRace,cameras,changeRace,cleanRace,conflict,edges,effects,flatCamera,goals,moves,readRace,rides,ruleHint,shapes,styles,triggers,type RaceSpec} from './index'
import {createFree,packFree} from '../../creative/free/game'
import {readState} from '../action/pilot'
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
test('the simple rule can always happen',()=>{
  const answer=raceSamples[1].answer,rule=(on:string,more:object)=>mendRace({...answer,...more,twist:{...answer.twist,rule:{on,every:2,effect:'turbo'}}},'Rule','2d')
  expect(rule('prize',{prize:null}).twist.rule).toMatchObject({on:'time',every:12})
  expect(rule('pass',{}).twist.rule).toMatchObject({on:'lap',every:2})
  expect(rule('jump',{pads:{boost:0,slick:0,ramp:0}}).pads.ramp).toBe(1)
  expect(rule('jump',{pads:{boost:0,slick:0,ramp:0},powers:[{act:'jump',name:'Hop'}]}).pads.ramp).toBe(0)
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

describe('a cup',()=>{
  const cup=specs.find(spec=>spec.cup)!,A=packFree(16,480,270),D=packFree(8,480,270)
  /** Every state in which the phase changed, with the test driver at the wheel. */
  const story=(spec:RaceSpec)=>{
    const project=buildRace(spec),{tape,status}=flyRace(project),sim=createFree(project),seen:ReturnType<typeof readState>[]=[]
    let was=0
    tape.forEach((pack,t)=>{sim.step(pack);if(t%5===0||t===tape.length-1){const s=readState(sim.snapshot());if(s.phase!==was){was=s.phase;seen.push(s)}}})
    return {status,seen}
  }
  test('runs every race on its own track, adds the points and ends with the table',()=>{
    const {status,seen}=story(cup),races=seen.filter(s=>s.phase===1),stops=seen.filter(s=>s.phase===3),end=seen.at(-1)!
    expect(status).toBe('won')
    expect(races.map(s=>s.round)).toEqual([0,1,2])
    expect(stops.length).toBe(2)
    expect(new Set(races.map(s=>JSON.stringify(s.track))).size).toBe(3)
    expect(races.map(s=>s.look.ground)).toEqual([cup.track.ground,...cup.cup!.rounds.map(item=>item.ground)])
    for(const s of [...stops,end]){
      const sums=s.table.map((row:{sum:number})=>row.sum)
      expect(sums).toEqual([...sums].sort((a,b)=>b-a))
      expect(s.table.length).toBe(cup.rivals.length+1)
      // Every place gives its points exactly once in each race.
      expect(s.table.map((row:{won:number})=>row.won).sort((a:number,b:number)=>b-a)).toEqual([10,7,5,3,2])
    }
    expect(end.table.reduce((sum:number,row:{sum:number})=>sum+row.sum,0)).toBe(27*3)
    expect(end.table[end.at9-1].n).toBe(-1)
  })
  test('sells improvements for the things collected, and they change the next race',()=>{
    const {seen}=story(cup),[,first,,second]=seen,last=seen.at(-1)!
    expect(first.money).toBe(first.got)
    expect(second.shop.some((item:{got:number})=>item.got>0)).toBe(true)
    expect(second.spent).toBeGreaterThan(0)
    expect(second.money).toBe(second.got-second.spent)
    expect(last.top*last.grip*last.force).toBeGreaterThan(last.first)
  })
  test('never sells what the player cannot pay, and never above the last level',()=>{
    const dear=cleanRace({...cup,cup:{...cup.cup!,levels:1,shop:[{name:'Engine',part:'speed',price:99,gain:40}]}}),sim=createFree(buildRace(dear))
    const {tape}=flyRace(buildRace(dear))
    let s=readState(sim.snapshot()),t=0
    while(s.phase!==3&&t<tape.length){sim.step(tape[t++]);if(t%5===0)s=readState(sim.snapshot())}
    // The highest price is what a very good race can bring, never more.
    expect(s.shop[0].price).toBeLessThan(99)
    const poor=s.money<s.shop[0].price
    for(let k=0;k<30;k++)sim.step(packFree(0,480,270))
    for(let k=0;k<6;k++){sim.step(A);sim.step(packFree(0,480,270))}
    s=readState(sim.snapshot())
    expect(s.phase).toBe(3)
    expect(s.shop[0].got).toBe(poor?0:1)
    expect(s.money).toBeGreaterThanOrEqual(0)
    sim.step(D);sim.step(packFree(0,480,270));sim.step(A)
    expect(readState(sim.snapshot())).toMatchObject({phase:1,round:1})
  })
  test('a finger buys and starts the next race',()=>{
    const project=buildRace(cup),sim=createFree(project),{tape}=flyRace(project)
    let s=readState(sim.snapshot()),t=0
    while(s.phase!==3){sim.step(tape[t++]);if(t%5===0)s=readState(sim.snapshot())}
    for(let k=0;k<30;k++)sim.step(packFree(0,480,270))
    const touch=(x:number,y:number)=>{sim.step(packFree(128,x,y));sim.step(packFree(0,x,y));return readState(sim.snapshot())}
    expect(touch(200,300).phase).toBe(3)
    const bought=touch(700,260)
    expect(bought.shop.map((item:{got:number})=>item.got)).toEqual(s.money>=s.shop[1].price?[0,1,0]:[0,0,0])
    expect(touch(700,440)).toMatchObject({phase:1,round:1})
  })
  test('works with one more track, without a garage, without prizes and with own points',()=>{
    const small=cleanRace({...cup,prize:null,laps:1,cup:{...cup.cup!,rounds:cup.cup!.rounds.slice(0,1),shop:[],points:[4,3]}}),{status,seen}=story(small)
    expect(status).toBe('won')
    expect(seen.at(-1)!.table.reduce((sum:number,row:{sum:number})=>sum+row.sum,0)).toBe(14)
    expect(readRace(buildRace(small))).toEqual(small)
  })
  test('the Balance sliders keep working',()=>{
    const changed=applyRaceDials(buildRace(cup),new Map([['laps',1]]))
    expect(readRace(changed)).toMatchObject({laps:1,cup:{name:'Livada'}})
  })
  test('an answer with small slips still gives a cup, and other goals give none',()=>{
    const answer=raceSamples.map(item=>item.answer).find(item=>'cup' in item) as typeof raceSamples[number]['answer']&{cup:{laterTracks:object[]}},raw=answer as Record<string,unknown>,messy={...raw,laps:9,cup:{...answer.cup,races:4,points:[1,9,4],levels:9,shop:[{name:'',part:'speed',price:0,gain:90},{name:'Wings',part:'fly',price:2,gain:3}],laterTracks:[...answer.cup.laterTracks,{shape:'moebius'}],words:['one']}}
    expect(mendRace(messy,'Messy','3d')).toMatchObject({laps:4,cup:{points:[9,4,1],levels:4,shop:[{name:'speed',price:1,gain:40}],rounds:[{name:'Pasul Înghețat'},{name:'Orașul de Zahăr'}],words:[]}})
    expect(mendRace({...raw,goal:'survive'},'Hunt','3d').cup).toBeUndefined()
    expect(mendRace({...raw,cup:null},'One race','3d').cup).toBeUndefined()
    expect(mendRace({...raw,cup:{races:3,firstTrack:'Empty',laterTracks:[]}},'One race','3d').cup).toBeUndefined()
    // Three races are three tracks, also when an answer lists all three as later ones.
    const three=[...answer.cup.laterTracks,{...answer.cup.laterTracks[0],name:'One too many'}]
    expect(mendRace({...raw,cup:{...answer.cup,races:3,laterTracks:three}},'Three','3d')).toMatchObject({track:{shape:'snake',floor:'snow',length:'medium'},cup:{name:'Pasul Înghețat',rounds:[{name:'Orașul de Zahăr'},{name:'One too many'}]}})
    expect(answer.track.shape).toBe('bean')
    expect(conflict({...by('trial'),cup:cup.cup})).toMatch(/cup/)
  })
})
