import {describe,expect,test} from 'vitest'
import {allBaseGames} from '../../server/staging/baseGames.fixture'
import {readDials} from '../creative/free/tuning'
import {testProgram} from '../creative/free/game'
import {checkProject} from '../creative/project'
import type {CreativeProject} from '../creative/types'
import {aims,balance,baseOf,canBalance,crew,tolerance,winners,type Balancing,type Play} from './level'
import {dice,human,idleWins,playAs} from './testers'

const games=allBaseGames().map(([name,text]):[string,CreativeProject]=>[name,JSON.parse(text)]),game=(name:string)=>games.find(one=>one[0]===name)![1]
/** Players who win when the game is easier than they are good. `hard` says how hard a game is, 1 as it was made. */
const pretend=(hard:(project:CreativeProject)=>number,lazy=false):Play=>({idle:async()=>lazy,
  games:async(project,testers)=>testers.map(({who,seed})=>({won:{beginner:.7,average:1.1,good:1.6}[who]+(dice(seed)()-.5)*.5>hard(project),ticks:900+seed}))})
const value=(project:CreativeProject,key:string)=>readDials(project).find(dial=>dial.key===key)!.value

test('every base can be balanced, a game without a base cannot',()=>{
  expect(new Set(games.filter(([,project])=>canBalance(project)).map(([,project])=>baseOf(project))).size).toBe(7)
  expect(games.every(([,project])=>canBalance(project))).toBe(true)
  const own=structuredClone(game('race 0 2d'));own.scripts.at(-1)!.source+='\n// Mine.'
  expect([canBalance(own),canBalance({...own,scripts:[]})]).toEqual([false,false])
})
test('half of the test players are average, and every one has a hand of their own',()=>{
  const all=crew(3)
  expect([all.length,all.filter(one=>one.who==='average').length,new Set(all.map(one=>one.seed)).size]).toEqual([12,6,12])
})
describe('the search',()=>{
  const strength=(project:CreativeProject)=>value(project,'foeHealth')/100*Math.sqrt(value(project,'foeCount')/100)*100/value(project,'damage')
  test('leaves a game alone that is as hard as wanted',async()=>{
    const found=await balance(game('action 0 2d'),'normal',pretend(()=>.84))
    expect([found.fits,found.proposals,found.games]).toEqual([true,[],12])
  })
  test.each([[.35,'normal'],[.35,'hard'],[2.2,'normal'],[2.2,'easy']] as const)('moves a game of strength %s to %s',async(start,aim)=>{
    const project=game('action 0 2d'),seen:Balancing[]=[],found=await balance(project,aim,pretend(next=>start*strength(next)/strength(project)),{tell:part=>seen.push(part)})
    expect(found.fits).toBe(false)
    expect(found.proposals.length).toBeGreaterThan(0)
    expect(seen.length).toBeGreaterThan(1)
    const [best]=found.proposals,harder=winners(found.now)>aims[aim]
    expect(best.close).toBe(true)
    expect(Math.abs(winners(best.share)-aims[aim])).toBeLessThanOrEqual(tolerance)
    for(const {key,from,to} of best.changes){
      expect([key,from,value(best.project,key)]).toEqual([key,value(project,key),to])
      expect(['foeCount','foeSpeed','foeHealth','bossHealth'].includes(key)?to>from:to<from,key).toBe(harder)
    }
  })
  test('makes a game harder that is won by doing nothing',async()=>{
    const found=await balance(game('platform 0 2d'),'easy',pretend(next=>.6*value(next,'dangers')/100,true))
    expect([found.idle,found.fits]).toEqual([true,false])
    for(const {changes} of found.proposals)for(const {key,from,to} of changes)expect(['foes','dangers','rise'].includes(key)?to>from:to<from,key).toBe(true)
  })
  test('says so when no setting helps',async()=>{
    expect((await balance(game('puzzle 0'),'hard',pretend(()=>0))).proposals).toEqual([])
  })
})
describe('human hands',()=>{
  const mind=()=>({hits:0,think:(t:number)=>t%256})
  test('a key arrives late, and always in the same way for one seed',()=>{
    const run=(late:number,slip:number,seed:number)=>{const one=human(mind(),{late,slip,still:8},seed);return Array.from({length:240},(_,t)=>one.think(t,()=>({})))}
    expect(run(3,0,1).slice(3,9)).toEqual([0,1,2,3,4,5])
    expect(run(2,.6,5)).toEqual(run(2,.6,5))
    expect(run(2,.6,5)).not.toEqual(run(2,.6,6))
  })
})
// Every offer for every kind of game has to be a game that runs, and a real test player has to get through a round of it.
test.each(['action 4 2d','aim 4 2d','build 7 2d','platform 7 2d','puzzle 6','race 6 2d','story 2 2d'])('%s: what is offered can be played',async name=>{
  const project=game(name),base=baseOf(project)!,before=JSON.stringify(readDials(project))
  const found=await balance(project,'hard',pretend(next=>JSON.stringify(readDials(next))===before?0:1.05),{steps:2})
  expect(found.proposals.length).toBeGreaterThan(0)
  for(const {project:next,changes} of found.proposals){
    expect(changes.length).toBeGreaterThan(0)
    expect([checkProject(next),testProgram(next),readDials(next).length]).toEqual([[],undefined,readDials(project).length])
  }
  const tester={who:'good',seed:2} as const,run=playAs(found.proposals[0].project,base,tester)
  expect(run.ticks).toBeGreaterThan(200)
  expect(playAs(found.proposals[0].project,base,tester)).toEqual(run)
  expect(idleWins(project,base)).toBe(false)
},60_000)
