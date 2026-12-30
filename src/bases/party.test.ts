import {describe,expect,test} from 'vitest'
import {waveSamples} from '../../server/director/waveSamples'
import {platformSamples} from '../../server/director/platformSamples'
import {raceSamples} from '../../server/director/raceSamples'
import {storySamples} from '../../server/director/storySamples'
import {puzzleSamples} from '../../server/director/puzzleSamples'
import {mendAction} from '../../server/director/waveAction'
import {mendPlatform} from '../../server/director/platformBoard'
import {mendRace} from '../../server/director/raceBoard'
import {mendStory} from '../../server/director/storyBoard'
import {mendPuzzle} from '../../server/director/puzzleBoard'
import {absent,createFree,packFree} from '../creative/free/game'
import type {CreativeProject} from '../creative/types'
import {buildAction} from './action'
import {mindAction} from './action/pilot'
import {buildPlatform} from './platform'
import {mindPlatform} from './platform/pilot'
import {buildRace} from './race'
import {mindRace} from './race/pilot'
import {buildStory} from './story'
import {mindStory} from './story/pilot'
import {buildPuzzle} from './puzzle'
import {flyCrew,readState,seatState,type Mind} from './flight'
import {buildParty,partyKind} from './party'

type View='2d'|'3d'
const wave=waveSamples.find(s=>s.format==='2d')!
const kinds:[name:string,limit:number,make:(view:View,crew?:number)=>CreativeProject,mind:(p:CreativeProject,look:{skill:number;start:number})=>Mind][]=[
  ['action',16_000,(_,crew)=>buildAction(mendAction(wave.answer,wave.title,wave.format),crew),mindAction],
  ['platform',16_000,(view,crew)=>buildPlatform(mendPlatform(platformSamples[0].answer,platformSamples[0].title,view),crew),mindPlatform],
  ['race',30_000,(view,crew)=>buildRace(mendRace(raceSamples[0].answer,raceSamples[0].title,view),crew),mindRace],
  ['story',30_000,(view,crew)=>buildStory(mendStory(storySamples[0].answer,storySamples[0].title,view),crew),mindStory],
]
const party=(project:CreativeProject,crew:number)=>createFree(project,'',undefined,false,false,undefined,crew)

describe.each(kinds)('friends in a %s game',(name,limit,make,mind)=>{
  test('the version for a room is made from the published game and keeps what was changed by hand',()=>{
    for(const crew of [2,3,4])expect(buildParty(make('3d'),crew)!.scripts).toEqual(make('3d',crew).scripts)
    expect(buildParty(make('3d'),1)).toBeUndefined()
    expect(buildParty(make('3d'),5)).toBeUndefined()
    const own=make('2d'),twist=own.scripts.find(file=>file.id==='twist')!
    twist.source+='\n// a line of its owner'
    const made=buildParty(own,2)!
    expect(made.scripts.find(file=>file.id==='twist')!.source).toBe(twist.source)
    expect(made.scripts[0].source).not.toBe(own.scripts[0].source)
    const changed=make('2d')
    changed.scripts[1]={...changed.scripts[1],source:changed.scripts[1].source+'\ns.extra=1;'}
    expect([buildParty(changed,2),partyKind(changed)]).toEqual([undefined,undefined])
    expect(partyKind(make('2d'))).toBe(name==='race'?'race':'team')
  })
  test.each([[2,'2d'],[3,'3d'],[4,'2d']] as const)('%i players finish it together (%s)',(crew,view)=>{
    const project=make(view,crew),end=flyCrew(project,Array.from({length:crew},(_,k)=>mind(project,{skill:k%2?1:2,start:12})),{limit,look:40})
    expect(end.status).toBe('won')
    expect(end.update).toBeLessThan(80_000)
    expect(end.draw).toBeLessThan(65_000)
    expect(end.commands).toBeLessThanOrEqual(600)
  },60_000)
  test('each player moves only their own hero, sees their own picture and may leave and return',()=>{
    const game=party(make('2d',3),3),still=packFree(0),read=()=>readState(game.snapshot())
    const step=(n:number,all:number[])=>{for(let t=0;t<n&&game.state.status==='running';t++)game.step(0,undefined,all)}
    // The race counts down first, and somebody reads the first words of the story.
    for(let n=0;n<30;n++)step(8,[still,still,n%2?still:packFree(name==='story'||name==='race'?16:0)])
    // Everybody's vehicle drives by itself, so there the wheel shows whose keys they are.
    const place=()=>read().team.map((p:{x:number;y:number;a:number})=>name==='race'?[p.a*20,0]:[p.x,p.y]) as number[][],before=place()
    step(name==='race'?9:25,[packFree(2),still,still])
    const after=place(),gone=(k:number)=>Math.hypot(after[k][0]-before[k][0],after[k][1]-before[k][1])
    expect(gone(0)).toBeGreaterThan(1)
    expect(Math.max(gone(1),gone(2))).toBeLessThan(gone(0))
    const pictures=[1,2,3].map(seat=>JSON.stringify(game.frame(seat).commands))
    expect(new Set(pictures).size).toBe(3)
    const snapshot=JSON.stringify(game.snapshot())
    game.frame(2)
    expect(JSON.stringify(game.snapshot())).toBe(snapshot)
    step(120,[still,absent,still])
    expect(game.state.status).toBe('running')
    step(30,[still,still,still])
    expect(seatState(read(),1).p.id).toBe(read().team[1].id)
  })
  test('a saved round goes on exactly as it was',()=>{
    const project=make('3d',2),keys=[2,18,64,16,34,1],game=party(project,2),all=(n:number)=>[0,1].map(k=>packFree(keys[(Math.floor(n/9)+k)%keys.length],300+n%200,200))
    for(let n=0;n<200;n++)game.step(0,undefined,all(n))
    const again=createFree(project,'',JSON.parse(JSON.stringify(game.snapshot())),false,false,undefined,2)
    for(let n=200;n<320&&game.state.status==='running';n++){game.step(0,undefined,all(n));again.step(0,undefined,all(n))}
    expect(again.snapshot()).toEqual(game.snapshot())
    expect(again.frame(2)).toEqual(game.frame(2))
  })
})
test('a game for one player at a time has no shared version',()=>{
  const puzzle=buildPuzzle(mendPuzzle(puzzleSamples[0].answer,puzzleSamples[0].title))
  expect([buildParty(puzzle,2),partyKind(puzzle)]).toEqual([undefined,undefined])
})
test('a room needs the keys of every seat and a game that has seats',()=>{
  const project=kinds[1][2]('2d',2)
  expect(()=>party(project,2).step(0,undefined,[packFree(0)])).toThrow(/Every player/)
  expect(()=>party(kinds[1][2]('2d'),2)).toThrow()
})
