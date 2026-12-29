import {tokenizer} from 'acorn'
import {controlGuide} from '../../src/creative/free/controlGuide'
import {createFree,packFree} from '../../src/creative/free/game'
import {sourceSize} from '../../src/creative/free/modules'
import {inputs} from '../../src/creative/interactions'
import type {PlaytestReport} from '../../src/creative/playtest'
import {HZ} from '../../src/creative/tape'
import type {CreativeProject} from '../../src/creative/types'
import {readComposition} from '../creativeComposition'
import {replayWork} from './replayWork'

const diagnostics={
  missing:'The objective has no win condition. Trigger win() when the player completes the requested goal.',
  unproven:'No route reached victory. Supply a replay from spawn that completes the requested objective within 600 ticks.',
  automatic:'Waiting also reached victory. Require the player to complete the requested objective before winning.',
  trivial:'One press at spawn followed by waiting wins. Require the actual objective before granting victory.',
  simulation:'Victory replay failed during simulation or drawing. Check the route and both ending screens.',
  budget:'The victory replay exceeded the simulation budget. Supply a shorter winning route or simplify expensive updates.',
}
type Reason=keyof typeof diagnostics
export type VictoryProof={ok:true;actions:string;tick:number;score:number;evidence:string}|
  {ok:false;reason:Reason;diagnostic:string}
const fail=(reason:Reason):VictoryProof=>({ok:false,reason,diagnostic:diagnostics[reason]})
const horizon=20*HZ
const keys=['left','right','up','down','a','b','c']
type Moves=NonNullable<ReturnType<typeof inputs>>

// Match inputs("tap x y;wait ...") exactly. A pointer release preserves
// its coordinates for one tick, unlike the default centered idle pointer.
function singlePress(bits:number,tick:number):Moves{
  const moves=[{bits,duration:1}]
  if(bits&128&&tick>1)moves.push({bits:bits&~128,duration:1})
  if(tick>moves.length)moves.push({bits:packFree(0),duration:tick-moves.length})
  return moves
}

// A missing instruction is a useful repair hint. A call in a dead branch is
// never evidence of a win. Ignore strings, comments and composition headers.
function hasWin(game:CreativeProject){
  return game.scripts.some(({id,source})=>{
    if(id==='draw')return false
    let namedWin=false
    for(const token of tokenizer(source,{ecmaVersion:2022})){
      if(namedWin&&token.type.label==='(')return true
      namedWin=token.type.label==='name'&&'value' in token&&token.value==='win'
    }
    return false
  })
}

function* candidates(game:CreativeProject,report:PlaytestReport,routes:readonly string[]){
  const tests=readComposition(game)?.tests??[]
  const observed=report.combination?.tests??[]
  const seeds=new Set([
    ...tests.filter(t=>t.field==='won'&&t.value===1).map(t=>t.actions),
    ...observed.filter(t=>t.field==='won').map(t=>t.actions),
    ...routes.slice(0,16),...tests.map(t=>t.actions),...observed.map(t=>t.actions),
  ])
  const valid=[...seeds].filter(a=>a.length<=200&&/^[a-z0-9+; ]+$/i.test(a)&&inputs(a)?.some(m=>m.bits&255))
  yield* valid
  // Extend incomplete recipes, try sustained movement and repeat physical
  // button presses. Every variant goes through the normal input parser.
  const {mask}=controlGuide(game)
  const buttons=keys.filter((_,i)=>mask&(1<<i))
  const presses=buttons.filter(key=>key.length===1)
  for(const prefix of valid.slice(0,2)){
    for(const key of presses)yield prefix+';'+key
  }
  for(const key of buttons)yield key+' '+horizon
  for(const key of presses)yield Array(12).fill(key).join(';')
  if(mask&128)yield 'tap 480 270;tap 480 270'
  for(const prefix of valid.slice(0,3)){
    const extra=horizon-inputs(prefix)!.reduce((n,m)=>n+m.duration,0)
    if(extra>0)yield prefix+';wait '+extra
  }
  for(const key of presses)yield 'wait 30;'+key
}

/** Re-evaluate every claim on this exact candidate. Only the measured
 * terminal state and the independently repeated player route can pass. */
export function proveVictory(game:CreativeProject,report:PlaytestReport,routes:readonly string[]=[],allowOnePress=false):VictoryProof{
  report.won=false
  const cost=sourceSize(game.scripts)
  let work=0,ticks=0,runs=0
  let automaticAt=Infinity
  const budget=Symbol()
  function charge(amount:number){
    work+=amount
    if(work>replayWork||ticks>7200||runs>60)throw budget
  }
  function play(moves:Moves,draw=false){
    runs++
    charge(cost)
    const sim=createFree(game)
    report.runs++
    const render=()=>{
      const frame=sim.frame()
      charge(sim.drawCost()+frame.commands.length*12)
    }
    if(draw)render()
    for(const {bits,duration} of moves){
      for(let n=0;n<duration&&sim.state.status==='running';n++){
        ticks++
        report.ticks++
        charge(sim.step(bits))
        if(draw&&(!n||n===duration-1||sim.state.tick%15===0||sim.state.status!=='running'))render()
      }
      if(sim.state.status!=='running')break
    }
    sim.snapshot()
    return sim.state
  }
  try{
    if(!hasWin(game))return fail('missing')
    const attempted=new Set<string>()
    for(const actions of candidates(game,report,routes)){
      if(attempted.size>=20)break
      if(actions.length>200||attempted.has(actions))continue
      const moves=inputs(actions)
      if(!moves)continue
      attempted.add(actions)
      const {status,tick,score}=play(moves)
      if(status!=='won'||tick>=automaticAt)continue
      const idle=play([{bits:packFree(0),duration:tick}],true)
      if(idle.status==='won'){
        automaticAt=idle.tick
        continue
      }
      // Count only inputs actually played. A long hold or decorative prefix
      // must not disguise a one-tap shortcut. A properly timed press still
      // passes if that same press followed by waiting fails from spawn.
      if(!allowOnePress){
        const singles=new Set<number>()
        let elapsed=0
        for(const {bits,duration} of moves){
          if(elapsed>=tick)break
          if(bits&128)singles.add(bits)
          for(let i=0;i<keys.length;i++)if(bits&(1<<i))singles.add(packFree(1<<i))
          elapsed+=duration
        }
        for(const bits of singles){
          if(play(singlePress(bits,tick)).status==='won')return fail('trivial')
        }
      }
      const again=play(moves,true)
      if(again.status!=='won'||again.tick!==tick||again.score!==score)return fail('simulation')
      report.won=true
      return {ok:true,actions,tick,score,evidence:actions+' · won twice from spawn at tick '+tick+
        ' with score '+score+'. Idle play '+(idle.status==='lost'?'lost at tick '+idle.tick:'was still running')+'.'}
    }
    return fail(automaticAt<Infinity?'automatic':'unproven')
  }catch(error){
    if(error!==budget)return fail('simulation')
    return fail(automaticAt<Infinity?'automatic':'budget')
  }
}
