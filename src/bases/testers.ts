import type {CreativeProject} from '../creative/types'
import {mindAction} from './action/pilot'
import {flyAim} from './aim/pilot'
import {flyBuild} from './build/pilot'
import {fly,type Mind} from './flight'
import type {Crowd,Outcome,Tester} from './level'
import {mindPlatform} from './platform/pilot'
import {flyPuzzle} from './puzzle/pilot'
import {mindRace} from './race/pilot'
import {mindStory} from './story/pilot'

// Test players with human hands. The players in the pilots never miss a key, so
// a game that they win can still be far too hard. These react later and slip,
// each in their own way, so that many games together show how hard a game is.
type Hand={skill:number;late:number;slip:number;still:number}
/** `late`: ticks until a key arrives. `slip`: how often in a second a hand stays where it was. `still`: for how long. */
const steady:Record<Crowd,Hand>={beginner:{skill:1,late:6,slip:.55,still:14},average:{skill:2,late:3,slip:.3,still:9},good:{skill:2,late:1,slip:.1,still:5}}
/** Where one late key ends a try, people look further ahead, so their hands are late less often. */
const exact:Record<Crowd,Hand>={beginner:{skill:1,late:1,slip:.16,still:7},average:{skill:2,late:0,slip:.12,still:6},good:{skill:2,late:0,slip:.03,still:4}}
const hands:Record<string,Record<Crowd,Hand>>={action:steady,platform:exact,
  race:{beginner:{skill:1,late:2,slip:.3,still:9},average:{skill:2,late:2,slip:.25,still:8},good:steady.good},
  story:{beginner:{skill:1,late:2,slip:.3,still:9},average:{skill:2,late:1,slip:.2,still:7},good:{skill:2,late:0,slip:.06,still:5}}}
export const dice=(seed:number)=>{let at=seed*7919%2147483646+1;return ()=>(at=at*16807%2147483647)/2147483647}
/** Keys that arrive late, and now and then stay as they were for a moment. */
export function human(mind:Mind,{late,slip,still}:{late:number;slip:number;still:number},seed:number):Mind{
  const line:number[]=[],rnd=dice(seed)
  let held=0,stuck=0
  return {hits:0,think(t,read){
    line.push(mind.think(t,read))
    const next=line.length>late?line.shift()!:0
    if(stuck>0){stuck--;return held}
    if(t>20&&rnd()<slip/30){stuck=Math.round(still*(.5+rnd()));return held}
    return held=next
  }}
}
const minds:Record<string,(project:CreativeProject,how:{skill:number;start:number})=>Mind>={action:mindAction,platform:mindPlatform,race:mindRace,story:mindStory}
const limits:Record<string,number>={action:9000,platform:12_000,race:12_000,story:24_000}
export function playAs(project:CreativeProject,base:string,{who,seed}:Tester):Outcome{
  const start=12+seed*17%41
  const done=(run:{status:string;tick:number})=>({won:run.status==='won',ticks:run.tick})
  if(base==='aim')return done(flyAim(project,{skill:who==='good'?2:1,start,unsteady:{beginner:.05,average:.022,good:.02}[who],seed}))
  if(base==='build')return done(flyBuild(project,{skill:who==='beginner'?1:2,pace:{beginner:36,average:60,good:28}[who],seed}))
  if(base==='puzzle')return done(flyPuzzle(project,{skill:who==='beginner'?1:2,pace:{beginner:2.6,average:1.8,good:1}[who],seed,limit:60_000}))
  const hand=hands[base][who],mind=human(minds[base](project,{skill:hand.skill,start}),hand,seed)
  return done(fly(project,mind,{limit:base==='race'&&project.scripts.some(file=>file.id==='cup')?30_000:limits[base]}).state)
}
/** Whether a game can be won by somebody who starts it and then does nothing. */
export function idleWins(project:CreativeProject,base:string){
  const how={skill:0,start:12}
  if(base==='aim')return flyAim(project,how).status==='won'
  if(base==='build')return flyBuild(project,how).status==='won'
  if(base==='puzzle')return flyPuzzle(project,{skill:0,limit:9000}).status==='won'
  return fly(project,minds[base](project,how),{limit:Math.min(9000,limits[base])}).state.status==='won'
}
