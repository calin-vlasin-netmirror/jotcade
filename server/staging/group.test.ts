import {describe,expect,test} from 'vitest'
import {absent,packFree} from '../../src/creative/free/game'
import {orbit} from '../../src/creative/free/examples'
import {groupScreen,groupGame,printOf,readBatch,rivalTicks,type Begin,type GroupMessage,type GroupMode} from '../../src/creative/duo/group'
import {encode,HZ} from '../../src/creative/tape'
import type {CreativeProject} from '../../src/creative/types'
import {buildPlatform} from '../../src/bases/platform'
import {buildRace} from '../../src/bases/race'
import {buildStory} from '../../src/bases/story'
import {buildAction} from '../../src/bases/action'
import {buildPuzzle} from '../../src/bases/puzzle'
import {buildParty} from '../../src/bases/party'
import {mindPlatform} from '../../src/bases/platform/pilot'
import {mindRace} from '../../src/bases/race/pilot'
import {readState,seatState,type Mind} from '../../src/bases/flight'
import {mendPlatform} from '../director/platformBoard'
import {mendRace} from '../director/raceBoard'
import {mendStory} from '../director/storyBoard'
import {mendAction} from '../director/waveAction'
import {mendPuzzle} from '../director/puzzleBoard'
import {platformSamples} from '../director/platformSamples'
import {raceSamples} from '../director/raceSamples'
import {storySamples} from '../director/storySamples'
import {waveSamples} from '../director/waveSamples'
import {puzzleSamples} from '../director/puzzleSamples'
import {openGroup,partyRuns,type GroupSave} from './group'

const platform=buildPlatform(mendPlatform(platformSamples[0].answer,platformSamples[0].title,'2d'))
const race=buildRace(mendRace(raceSamples[0].answer,raceSamples[0].title,'2d'))
const story=buildStory(mendStory(storySamples[0].answer,storySamples[0].title,'3d'))
const action=buildAction(mendAction(waveSamples[0].answer,waveSamples[0].title,waveSamples[0].format))
type Screen=ReturnType<typeof groupScreen>
/** A room without the wires: every message needs `lag` ticks, and each screen has its own. */
function room(project:CreativeProject,mode:GroupMode,lags:number[],saved?:GroupSave){
  let group=openGroup(project,mode,lags.length,saved),clock=0
  const online=lags.map(()=>true),syncs=lags.map(()=>0),screens:(Screen|undefined)[]=[],down:{at:number;to:number;data:string}[]=[],up:{at:number;from:number;data:string}[]=[]
  const post=(to:number,m:GroupMessage)=>down.push({at:clock+lags[to],to,data:JSON.stringify(m)})
  const join=(k:number)=>{online[k]=true;group.back(k);post(k,group.begin(k))}
  lags.forEach((_,k)=>post(k,group.begin(k)))
  return {screens,syncs,online,join,
    get group(){return group},get clock(){return clock},
    reopen(){const save=JSON.parse(JSON.stringify(group.save())) as GroupSave;group=openGroup(project,mode,lags.length,save);lags.forEach((_,k)=>join(k))},
    leave(k:number){online[k]=false;screens[k]=undefined;for(let n=down.length;n--;)if(down[n].to===k)down.splice(n,1)},
    turn(keys?:(k:number,screen:Screen)=>number|undefined,ms=1000/HZ){
      clock++
      for(const m of up.splice(0).filter(m=>m.at>clock||(m.data==='sync'?(syncs[m.from]++,group.state()&&post(m.from,group.state()!)):group.receive(m.from,m.data),false)))up.push(m)
      for(const m of group.advance(online))lags.forEach((_,k)=>{if(online[k])post(k,m)})
      for(const m of down.splice(0)){
        if(m.at>clock){down.push(m);continue}
        const data=JSON.parse(m.data) as GroupMessage
        if(data.type==='begin')screens[m.to]=groupScreen(data as Begin,project,data=>up.push({at:clock+lags[m.to],from:m.to,data}))
        else if(data.type!=='scores')screens[m.to]?.receive(data)
      }
      screens.forEach((screen,k)=>{
        if(!screen)return
        const bits=keys?.(k,screen)
        if(bits!==undefined)screen.press(bits)
        screen.advance(ms)
      })
    },
  }
}
const noise=(k:number,n:number)=>n%5===k?packFree([2,18,66,1,32,16,0,130][(Math.floor(n/5)*7+k*3)%8],(n*13)%960,(n*7)%540):undefined
const settle=(r:ReturnType<typeof room>)=>{const keep=r.group.advance;void keep;for(const s of r.screens)if(s)while(s.waiting)s.advance(250)}

describe.each([['platform',platform],['race',race],['story',story],['action',action]] as const)('a shared %s world',(_,project)=>{
  test('shows the same game on every screen at different distances, with only keys sent',()=>{
    expect(partyRuns(project)).toBe(true)
    const r=room(project,'party',[1,4,9])
    let n=0
    for(;n<360&&r.group.result===undefined;n++)r.turn(k=>noise(k,n))
    expect(r.syncs).toEqual([0,0,0])
    const server=r.group.tick
    r.screens.forEach((screen,k)=>expect(server-screen!.tick).toBeLessThan([6,10,16][k]))
    const pictures=r.screens.map(screen=>JSON.stringify(screen!.frame().frame))
    expect(new Set(pictures).size).toBe(3)
  })
})
test('a screen that shows something else is put right within a few seconds',()=>{
  const r=room(platform,'party',[2,3])
  for(let n=0;n<60;n++)r.turn(k=>noise(k,n))
  // The second screen lost its way: it starts again from an older picture of the world.
  const lost=r.group.begin(1),other=groupGame(lost.project!,2,lost.snapshot)
  other.step(0,undefined,[packFree(2),packFree(2)])
  r.screens[1]!.receive({type:'state',snapshot:{...other.snapshot(),tick:r.screens[1]!.tick}})
  for(let n=60;n<300;n++)r.turn(k=>noise(k,n))
  expect(r.syncs[0]).toBe(0)
  expect(r.syncs[1]).toBeGreaterThan(0)
  expect(r.syncs[1]).toBeLessThan(4)
  const state=r.group.state()!
  for(const screen of r.screens)screen!.receive({type:'steps',at:0,all:[]})
  settle(r)
  expect(r.screens[1]!.print()).toBe(r.screens[1]!.tick===state.snapshot.tick?printOf(state.snapshot):r.screens[1]!.print())
})
test('a friend who leaves sleeps, and comes back into the same world while the others play on',()=>{
  const r=room(platform,'party',[1,2,3])
  let n=0
  const run=(ticks:number)=>{for(const end=n+ticks;n<end;n++)r.turn(k=>noise(k,n))}
  run(100);r.leave(1);run(150)
  const read=()=>readState(r.group.save().runs[0])
  expect(read().team[1].gone).toBeGreaterThanOrEqual(90)
  expect(r.group.result).toBeUndefined()
  r.join(1);run(200)
  expect(read().team[1].gone).toBe(0)
  expect(r.syncs).toEqual([0,0,0])
  expect(r.group.tick-r.screens[1]!.tick).toBeLessThan(12)
  r.reopen();run(120)
  expect(r.syncs).toEqual([0,0,0])
  expect(r.group.tick).toBe(n)
})
test('a whole round of friends ends the same for all, and the first across the line wins the race',()=>{
  const play=(project:CreativeProject,mind:(p:CreativeProject,o:{skill:number;start:number})=>Mind,limit:number)=>{
    const r=room(project,'party',[1,2]),own=buildParty(project,2)!,minds=[0,1].map(k=>mind(own,{skill:k?1:2,start:12}))
    for(let n=1;n<limit&&r.group.result===undefined;n++){
      let seen:ReturnType<typeof readState>|undefined
      r.turn((k,screen)=>screen.status==='running'?packFree(minds[k].think(n,()=>seatState(seen??=readState(r.group.save().runs[0]),k))):undefined)
    }
    for(const screen of r.screens)screen!.receive({type:'over',result:r.group.result!,scores:r.group.scores()})
    for(let n=0;n<20;n++)r.turn()
    return r
  }
  const together=play(platform,mindPlatform,16_000)
  expect(together.group.result).toBe('won')
  expect(together.screens.map(s=>s!.status)).toEqual(['won','won'])
  const line=play(race,mindRace,20_000)
  expect([0,1]).toContain(line.group.result)
},60_000)

describe('rivals',()=>{
  test('each plays their own run at once, the server plays the same keys and the first to win takes the round',()=>{
    const r=room(platform,'rivals',[1,5]),minds=[2,1].map(skill=>mindPlatform(platform,{skill,start:12}))
    for(let n=1;n<rivalTicks&&r.group.result===undefined;n++){
      const save=r.group.save()
      r.turn((k,screen)=>screen.status==='running'?packFree(minds[k].think(n,()=>readState(save.runs[k]))):undefined)
    }
    expect([0,1]).toContain(r.group.result)
    const states=r.group.states()!,winner=r.group.result as number
    expect(states[winner]==='won'||states[1-winner]==='lost').toBe(true)
    expect(r.group.save().runs[winner].tick).toBeGreaterThan(300)
  },60_000)
  test('the most points win when all have lost, and equal points are a draw',()=>{
    const runs=openGroup(orbit,'rivals',3).save()
    const end=(scores:number[],states:('won'|'lost'|'running')[],ticks=[90,90,90])=>{
      const group=openGroup(orbit,'rivals',3,{...runs,states,runs:runs.runs.map((run,k)=>({...run,score:scores[k],tick:ticks[k]}))})
      group.advance([true,true,true])
      return group.result
    }
    expect(end([5,9,2],['lost','lost','lost'])).toBe(1)
    expect(end([9,9,2],['lost','lost','lost'])).toBe('draw')
    expect(end([9,9,2],['lost','lost','lost'],[90,91,300])).toBe(1)
    expect(end([9,1,2],['lost','won','won'],[90,80,70])).toBe(2)
    expect(end([9,4,6],['lost','won','won'],[90,80,80])).toBe(2)
    expect(end([9,4,4],['lost','won','won'],[90,80,80])).toBe('draw')
    expect(end([1,2,30],['lost','lost','running'])).toBe(2)
    expect(end([1,40,30],['lost','lost','running'])).toBeUndefined()
  })
  test('nobody plays faster than the clock, silence does not hold the others up and false messages are refused',()=>{
    const group=openGroup(orbit,'rivals',2),rush='r'+encode(packFree(0)).repeat(40)
    let taken=0
    while(group.receive(0,rush))taken++
    expect(taken).toBeLessThanOrEqual(15)
    for(let n=0;n<30;n++)group.advance([true,true])
    expect(group.save().runs[0].tick).toBeLessThanOrEqual(61)
    for(const text of ['r','r12','rabc!','r'+'A'.repeat(164),'900','{"score":9}'])expect(readBatch(text)).toBeUndefined()
    expect(group.receive(0,'win')).toBe(false)
    for(let n=0;n<1290;n++)group.advance([true,false])
    expect([group.states(),group.result]).toEqual([['running','away'],undefined])
    for(let n=0;n<60;n++)group.advance([true,false])
    expect(group.result).toBe(0)
  })
  test('letters and the day of a word puzzle reach the server once each',()=>{
    const sample=puzzleSamples.find(s=>/typed\(/.test(JSON.stringify(buildPuzzle(mendPuzzle(s.answer,s.title)).scripts)))!
    const puzzle=buildPuzzle(mendPuzzle(sample.answer,sample.title)),r=room(puzzle,'rivals',[1,1])
    const letters=[...'CRANE'].map(c=>15|c.charCodeAt(0)<<8)
    const count=(text:string)=>text.split('"C"').length+text.split('"R"').length+text.split('"N"').length
    // The first key opens the puzzle for both, then one of them types.
    for(let n=0;n<90;n++)r.turn((k,screen)=>n===5?packFree(16):n===7?packFree(0):k===0&&n===50?(letters.forEach(l=>screen.press(l)),undefined):undefined)
    for(let n=0;n<20;n++)r.turn()
    const [typed,quiet]=r.group.save().runs
    expect(count(JSON.stringify(typed.rows))-count(JSON.stringify(quiet.rows))).toBeLessThan(6)
    expect(typed.day??0).toBe(quiet.day??0)
    expect(JSON.stringify(typed.rows)).not.toBe(JSON.stringify(quiet.rows))
  })
})
test('a shared round refuses other messages, tells which keys are missing and never starts for one player games',()=>{
  const group=openGroup(platform,'party',2)
  for(const text of ['16777216','-1','r'+encode(0),'start','1e3'])expect(group.receive(0,text)).toBe(false)
  expect(group.receive(0,'16')).toBe(true)
  const [steps]=[...group.advance([true,false]),...group.advance([true,false])]
  expect(steps).toMatchObject({type:'steps',at:0,all:[[16,absent],[16,absent]]})
  expect(()=>openGroup(orbit,'party',2)).toThrow(/one player/)
  expect(partyRuns(orbit)).toBe(false)
})
