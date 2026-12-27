import {createFree,packFree} from '../../src/creative/free/game'
import {sourceSize} from '../../src/creative/free/modules'
import {compare,inputs,readState} from '../../src/creative/interactions'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {CreativeProject} from '../../src/creative/types'
import {isMechanics,MAX_MECHANICS,type Mechanic} from '../../src/director/mechanics'
import type {MechanicExperiment} from './acceptance'

const masks={any:255,idle:0,left:1,right:2,up:4,down:8,a:16,b:32,c:64,tap:128}
const operators={lt:'<',lte:'≤',eq:'=',gte:'≥',gt:'>'}
const wait=packFree(0)
class Rejection extends Error {}
function reject(reason:string):never{throw new Rejection(reason)}
// Only a failed probe can be challenged. A fault in simulation, a missing
// state value or a demonstrated rule violation must survive a second opinion.
class ProbeFailure extends Rejection {}
class ComparisonFailure extends ProbeFailure {}
function badProbe(reason:string):never{throw new ProbeFailure(reason)}

export type ReplayBudget={ticks:number;work:number}

// Compare the physical inputs, including button releases and quantized taps.
function tape(actions:string){
  const steps=typeof actions==='string'&&/^[A-Za-z0-9+; ]{1,200}$/.test(actions)&&inputs(actions)
  if(!steps)badProbe('Supply valid player commands within 200 characters and 600 ticks per route.')
  return steps.flatMap(({bits,duration})=>Array<number>(duration).fill(bits))
}

function simulator(game:CreativeProject,report:PlaytestReport,budget:ReplayBudget){
  const cost=sourceSize(game.scripts)
  function charge(amount:number){
    budget.work+=amount
    if(budget.work>4_000_000||budget.ticks>21_600)reject('Simulation budget exceeded. Shorten the routes or simplify the game update.')
  }
  return (path:number[],field:string,endField?:string)=>{
    charge(cost)
    const sim=createFree(game)
    report.runs++
    const {state}=sim,values:(number|undefined)[]=[]
    const terminal=field==='won'||field==='lost'
    function sample(){
      if(terminal)return
      if(field==='score')values.push(state.score)
      else if(field==='stage')values.push(sim.currentStage())
      else{
        const snapshot=sim.snapshot()
        // Bound the cost of observing a large state every tick, including
        // automatic cycles and transient changes during a denied action.
        for(const rows of [snapshot.rows,snapshot.ecs])if(rows)for(const row of rows)
          charge(1+(Array.isArray(row)?row.length:Object.keys(row).length))
        values.push(readState(snapshot,field))
      }
    }
    sample()
    for(const bits of path){
      if(state.status!=='running')break
      budget.ticks++
      report.ticks++
      charge(sim.step(bits))
      sample()
      if(bits!==path[state.tick-2]||bits!==path[state.tick]||state.tick%15===0||state.status!=='running'){
        const frame=sim.frame()
        charge(sim.drawCost()+frame.commands.length*12)
      }
    }
    const snapshot=sim.snapshot()
    const ending=endField==='score'?state.score:endField==='stage'?sim.currentStage():
      endField?readState(snapshot,endField):undefined
    return {tick:state.tick,status:state.status,values,ending}
  }
}

function experiment(m:Mechanic,probe:MechanicExperiment,play:ReturnType<typeof simulator>,seen:Set<string>){
  const {control,effect,field}=m
  const active=tape(probe.actions)
  if(control==='idle'&&active.some(bits=>bits&255))badProbe('Use only wait for the idle route.')
  const other=effect==='cycle'&&probe.comparison===''?[]:tape(probe.comparison)
  const end=Math.max(active.length,other.length)
  while(active.length<end)active.push(wait)
  while(other.length<end)other.push(wait)
  const split=active.findIndex((bits,i)=>bits!==other[i])
  const evidence=(tick:number,result:string,comparisonTick=tick)=>{
    // Extra padding, input aliases and unplayed suffixes cannot create a
    // second proof. The same event may independently affect different fields.
    const key=JSON.stringify([field,active.slice(0,tick),other.slice(0,Math.min(tick,comparisonTick))])
    if(seen.has(key))badProbe('Duplicate replay. Isolate the distinct rule with its own trigger and comparison.')
    seen.add(key)
    return probe.actions+(probe.comparison?' vs '+probe.comparison:'')+' · tick '+tick+' · '+result
  }
  if(effect==='cycle'){
    if(probe.comparison!=='')badProbe('A cycle requires an empty comparison.')
    const run=play(active,field)
    const initial=run.values[0]
    let changed:number|undefined
    for(const [tick,value] of run.values.entries()){
      if(initial===undefined||value===undefined)reject('Initialize '+field+' as a numeric or boolean game value.')
      if(value!==initial)changed=value
      else if(changed!==undefined&&(tick<run.tick||run.status==='running'))
        return evidence(tick,field+' '+initial+' → '+changed+' → '+initial+' while idle.')
    }
    badProbe('Wait through a change and return of '+field+' to its starting value while running.')
  }
  if(split<0)badProbe('The routes have identical inputs. Change the trigger in the comparison.')
  const a=play(active,field,m.condition?.field),b=play(other,field)
  const mask=masks[control]
  const first=(path:number[],tick:number,bits:number)=>path.findIndex((input,i)=>i>=split&&i<tick&&(input&bits)!==0)
  const blocked=effect==='blocked'
  const attempt=first(active,a.tick,mask)
  const alternate=first(other,b.tick,control==='idle'?255:mask)
  if(control!=='idle'&&attempt<0){
    if(effect==='won'&&a.status==='won')reject('Victory occurred before the required '+control+' input.')
    badProbe('Use '+control+' after the shared setup and before the game ends.')
  }
  if(control==='idle'&&alternate<0)badProbe('The comparison must play an input before the ending.')
  if(blocked&&alternate<0)badProbe('Attempt '+control+' in the comparison when it is allowed.')

  // A reviewer can change several controls at once. Isolate the required
  // one too, keeping setup, timing, other buttons and pointer positions.
  // For a denial, it is the allowed action that must cause a real effect.
  const path=blocked?other:active,reference=blocked?active:other
  const omitted=path.map((bits,i)=>i<split?bits:bits&~mask)
  const without=control==='idle'?b:omitted.every((bits,i)=>bits===reference[i])?(blocked?a:b):play(omitted,field)
  if(effect==='won'||effect==='lost'){
    // Both tapes can win when the reviewer played another winning move
    // for comparison. Keep the active tape fixed. Removing its trigger must
    // already prevent victory, and all ordinary win checks still apply.
    const bothWon=effect==='won'&&a.status==='won'&&b.status==='won'&&other.slice(0,b.tick).some(bits=>bits&255)
    if(a.status!==effect||b.status===effect&&!bothWon||without.status===effect){
      const reason='Reach '+effect+' only by the specified cause. Observed '+a.status+' at tick '+a.tick+
        ' vs '+b.status+' at tick '+b.tick+(control==='idle'?'':', '+without.status+' without '+control)+'.'
      // A short route can be extended. Never trade a contradictory ending
      // (e.g. winning on a fatal hit) for a different, easier event.
      if(a.status==='running'&&b.status!==effect&&without.status!==effect)badProbe(reason)
      reject(reason)
    }
    if(effect==='won'&&control!=='idle'&&!omitted.every(bits=>bits===wait)&&!other.every(bits=>bits===wait)&&
        play(Array<number>(a.tick).fill(wait),field).status==='won')reject('Idle play also won. Require the requested action for victory.')
    let detail=''
    if(m.condition){
      const {field,op,value}=m.condition
      if(a.ending===undefined||!compare(a.ending,op,value))
        reject('At '+effect+' tick '+a.tick+' expected '+field+' '+operators[op]+' '+value+', observed '+(a.ending??'missing')+'.')
      detail=' The tested route ended with '+field+' = '+a.ending+' (required '+operators[op]+' '+value+').'
    }
    if(bothWon)throw new ComparisonFailure('Both routes won. Removing '+control+' prevented victory. Change only the comparison.')
    return evidence(a.tick,a.status+' vs '+b.status+' at tick '+b.tick+'.'+detail,b.tick)
  }
  const before=a.values[split]
  if(before===undefined)reject('Initialize '+field+' as a numeric or boolean game value before the trigger.')
  if(blocked&&a.values.slice(split).some(value=>value!==before))
    reject('The denied action must leave '+field+' unchanged after the shared setup.')
  const start=control==='idle'?alternate:blocked?Math.max(attempt,alternate):attempt
  const last=Math.min(a.tick,b.tick,without.tick)
  for(let tick=start+1;tick<=last;tick++){
    const x=a.values[tick],y=b.values[tick],z=without.values[tick]
    if(x===undefined||y===undefined||z===undefined)continue
    const proved=blocked?y!==before&&z===before:
      effect==='increase'?x>Math.max(before,y,z):
      effect==='decrease'?x<Math.min(before,y,z):x!==before&&x!==y&&x!==z
    if(proved)return evidence(tick,field+' '+before+' → '+x+' vs '+y+'.')
  }
  badProbe('Show '+effect+' on '+field+' after shared setup using '+control+'. Started at '+before+
    ', observed '+(a.values[last]??'missing')+' vs '+(b.values[last]??'missing')+' at tick '+last+'.')
}

/** Every frozen rule needs its own fresh, measured replay on this candidate.
 * Review labels, builder assertions and previous wins never supply evidence. */
export function verifyMechanics(game:CreativeProject,report:PlaytestReport,mechanics:Mechanic[],experiments:MechanicExperiment[],
  budget:ReplayBudget={ticks:0,work:0},onProbeFailure?:(id:number,comparisonOnly:boolean)=>void):string[]{
  if(!mechanics.length&&!experiments.length)return []
  if(!isMechanics(mechanics))return ['Invalid mechanic contract. Use distinct rules and safe numeric, boolean or ending fields.']
  if(experiments.length>MAX_MECHANICS||experiments.some(p=>!Number.isInteger(p?.id)||p.id<1||p.id>mechanics.length))
    return ['Supply one replay per mechanic using only the listed ids.']
  const play=simulator(game,report,budget),seen=new Set<string>(),failures:string[]=[]
  for(const [index,m] of mechanics.entries()){
    const id=index+1,requirement='Mechanic '+id+' · '+m.effect
    try{
      const probes=experiments.filter(p=>p.id===id)
      if(probes.length!==1)badProbe('Supply exactly one replay for this mechanic.')
      const evidence=experiment(m,probes[0],play,seen)
      report.checks.push({origin:'proof',requirement,status:'matched',evidence})
      if(m.effect==='won')report.won=true
    }catch(error){
      if(error instanceof ProbeFailure)onProbeFailure?.(id,error instanceof ComparisonFailure)
      failures.push(requirement+' · '+(error instanceof Rejection?error.message:'Simulation or drawing failed. Check both routes and ending screens.'))
    }
  }
  return failures
}
