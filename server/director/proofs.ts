import {requiredProofs} from '../../src/director/requirements'
import type {GameDesign,Proof,Witness} from '../../src/director/types'
import type {CreativeProject} from '../../src/creative/types'
import type {PlaytestReport} from '../../src/creative/playtest'
import {createFree,packFree} from '../../src/creative/free/game'
import {inputs} from '../../src/creative/interactions'
import {HZ} from '../../src/creative/tape'
import {replayWork} from './replayWork'

const masks={any:255,left:1,right:2,up:4,down:8,a:16,b:32,c:64,tap:128}
const sample:Record<Proof['control'],string>={
  any:'right 6;left 6;up 6;down 6;a;wait;b;wait;c;tap 480 270',
  left:'left 10',right:'right 10',up:'up 10',down:'down 10',a:'a;wait 8',b:'b;wait 8',c:'c;wait 8',tap:'tap 480 270;wait 8'
}
type Sim=ReturnType<typeof createFree>

function observable(run:Sim){
  // Input masks, RNG seeds and tape length are not gameplay.
  const {rows,ecs}=run.snapshot()
  return JSON.stringify([run.state.score,run.state.status,run.currentStage(),rows,ecs])
}

// Independent probes for a control omitted from the supplied tapes, or one
// that only works after an earlier action. A prefix comes from a real replay,
// never from names, script literals, private fields or the proposed label.
function variations(control:Proof['control'],effect:Proof['effect'],routes:string[]){
  if(effect!=='change'&&effect!=='score'&&effect!=='won')return []
  if(control==='any')return effect==='won'?['right 90','up 90','a;wait 89']:[]
  const single=control==='tap'?'tap 480 270':control
  const probes=new Set<string>([single])
  if(control==='tap')for(const action of ['tap 240 270','tap 720 270','tap 480 405'])probes.add(action)
  for(const route of routes){
    if(probes.size>=5)break
    const moves=inputs(route)
    if(!moves?.some(m=>m.bits&255)||moves.some(m=>m.bits&masks[control]))continue
    const combined=route+';'+single
    if(combined.length<=200&&inputs(combined))probes.add(combined)
  }
  if(control!=='tap'&&probes.size<5)probes.add(control+' 30')
  return [...probes]
}

function requirements(design:GameDesign,index:number){
  return design.steps.slice(0,index+1).flatMap((item,step)=>{
    return requiredProofs(item).map((spec,proof)=>({step,proof,...spec}))
  })
}

type Budget={work:number;pairs:number}
const MAX_PAIRS=28
function compare(game:CreativeProject,actions:string,control:Proof['control'],budget:Budget,report:PlaytestReport){
  const steps=inputs(actions),mask=masks[control]
  if(!steps?.some(s=>s.bits&mask)||budget.work>=replayWork||budget.pairs>=MAX_PAIRS)return
  const active=createFree(game),without=createFree(game)
  budget.pairs++
  report.runs+=2
  const seen=new Set([active.currentStage()]),baseline=new Set([without.currentStage()])
  let used=false,firstChange=0
  for(const {bits,duration} of steps){
    for(let n=0;n<duration&&active.state.status==='running';n++){
      const first=!used&&!!(bits&mask)
      used ||= !!(bits&mask)
      budget.work+=active.step(bits)
      seen.add(active.currentStage())
      report.ticks++
      if(without.state.status==='running'){
        budget.work+=without.step(control==='any'?packFree(0):bits&~mask)
        baseline.add(without.currentStage())
        report.ticks++
      }
      if(budget.work>=replayWork)return
      // A held control can release before the end of a long route. Sample
      // its first applied tick as well as the final outcome. Never infer
      // score, survival, a stage or an ending from this transient change.
      if(first&&observable(active)!==observable(without))firstChange=active.state.tick
    }
  }
  if(!used)return // the named button might only occur after the ending
  const effects=new Map<Proof['effect'],string>()
  if(active.state.score>without.state.score)effects.set('score','score '+active.state.score+' vs '+without.state.score)
  if(seen.size>1&&Array.from(seen).some(stage=>!baseline.has(stage)))
    effects.set('stage',seen.size+' distinct stages vs '+baseline.size+' without required input')
  if(active.state.status!=='running'&&active.state.status!==without.state.status)
    effects.set(active.state.status,active.state.status+' vs '+without.state.status)
  // Avoiding a loss is the opposite causal claim to pressing a control to lose.
  // Measure the actual defeat on the baseline, never infer it from score or time.
  if(active.state.status!=='lost'&&without.state.status==='lost')
    effects.set('survive',active.state.status+' vs lost at tick '+without.state.tick)
  if(firstChange)effects.set('change','game state differed at tick '+firstChange)
  else if(effects.size||observable(active)!==observable(without))effects.set('change','game state differed')
  // An independently discovered route may be absent from every drawn test.
  // A broken result screen on either branch cannot become replay evidence.
  if(effects.size)for(const sim of [active,without]){
    const frame=sim.frame()
    budget.work+=sim.drawCost()+frame.commands.length*12
    if(budget.work>=replayWork)return
  }
  return {effects,tick:active.state.tick,score:active.state.score,stages:seen.size,
    active:active.state.status,baseline:without.state.status,baselineTick:without.state.tick}
}

const awaiting='Awaiting a paired replay of the hazard.'
/** An ending that no short recipe reached. A longer game needs a player that watches the screen. */
type Open={requirement:string;step:number;proof:number;failure?:string}
type Outcome=ReturnType<typeof checkProofs>
export const automaticRoute='automatic player'
/** The automatic player won and lost this exact game from its start, so what the player does decides the ending. */
export function settleEndings(outcome:Outcome,report:PlaytestReport,evidence:string):Outcome{
  const {open}=outcome
  if(!open.length)return outcome
  const failures=outcome.failures.filter(f=>!open.some(o=>o.failure===f))
  report.checks=report.checks.filter(c=>!(c.evidence===awaiting&&open.some(o=>o.requirement===c.requirement)))
  for(const {requirement} of open)report.checks.push({origin:'proof',requirement,status:'matched',evidence})
  if(outcome.needsChallengeRepair&&report.checks.every(c=>c.status==='matched'))report.status='passed'
  return {witnesses:[...outcome.witnesses,...open.map(({step,proof})=>({step,proof,actions:automaticRoute}))],failures,needsChallengeRepair:false,open:[]}
}

/** Only persist input recipes. Every new checkpoint and every repair must
 * independently reproduce the outcome against a control-removed baseline.
 * Model claims or test names alone can never match a requirement. */
export function checkProofs(game:CreativeProject,design:GameDesign,index:number,report:PlaytestReport,
  history:Witness[]=[],reviewRoutes:string[]=[],allowPrivatePreview=false){
  let needsChallengeRepair=false
  const open:Open[]=[]
  const budget:Budget={work:0,pairs:0}
  const witnesses:Witness[]=[],failures:string[]=[]
  const cache=new Map<string,ReturnType<typeof compare>>()
  const routes=[...new Set([...(report.combination?.tests??[]).filter(t=>t.passed).map(t=>t.actions),
    ...reviewRoutes.filter(r=>r.length<=200&&!!inputs(r))])]
  for(const req of requirements(design,index)){
    const {step,proof,control,effect,minimum=0}=req
    const requirement='Requirement '+(step+1)+'.'+(proof+1)+' · '+req.label
    if(effect==='manual'){
      report.status='partial'
      report.checks.push({origin:'proof',requirement,status:'unverified',evidence:'Needs a creator check in the playable preview.'})
      continue
    }
    const previous=history.find(w=>w.step===step&&w.proof===proof)
    const candidates=new Set([...(previous?[previous.actions]:[]),...routes,sample[control]])
    // A one-tick control check can be shorter than the trip to the hazard.
    // Probe the rest of that run in the existing replay budget. Never edit the
    // game's own assertions, or reuse evidence for a different control.
    const challenge=design.steps[step]
    if(control==='any'&&(effect==='survive'||effect==='won')&&
        design.steps.slice(0,index+1).some(s=>s.check==='win')&&
        design.steps.slice(0,index+1).some(s=>s.proofs?.some(p=>p.effect==='survive'))){
      // The plan allows 20 seconds. Stopping at 10 would miss a finish line
      // beyond tick 300. Also try already proven controls from earlier steps.
      const horizon=20*HZ
      const starts=new Set([...routes,...witnesses.map(w=>w.actions)])
      let extended=0
      for(const route of starts){
        const moves=inputs(route)
        if(!moves?.some(s=>s.bits&255))continue
        const ticks=moves.reduce((n,m)=>n+m.duration,0)
        if(ticks>=horizon)continue
        const continuation=route+';wait '+(horizon-ticks)
        if(continuation.length>200||!inputs(continuation))continue
        candidates.add(continuation)
        if(++extended===4)break
      }
    }
    for(const route of variations(control,effect,routes))candidates.add(route)
    let evidence='',diagnostic='',furthest=0
    for(const actions of candidates){
      if(!actions||actions.length>200)continue
      const key=control+'|'+actions
      if(!cache.has(key)){
        try{cache.set(key,compare(game,actions,control,budget,report))}
        catch{
          failures.push(requirement+' · simulation failed when comparing '+actions+' with and without '+control+'.')
          break
        }
      }
      const replay=cache.get(key)
      if(!replay)continue
      if((effect==='survive'||effect==='won'||effect==='lost')&&replay.tick>furthest){
        // Repair receives the longest measured pair, not just a guess that
        // the player missed a hazard. Never let this count as a witness.
        furthest=replay.tick
        diagnostic=' Played '+actions.slice(0,72)+(actions.length>72?'…':'')+
          ' → '+replay.active+' at '+replay.tick+', without '+(control==='any'?'input':control)+
          ' → '+replay.baseline+' at '+replay.baselineTick+'.'
      }
      if(effect==='score'&&replay.score<minimum||effect==='stage'&&replay.stages<minimum)continue
      const observation=replay.effects.get(effect)
      if(!observation)continue
      if(effect==='won')report.won=true
      evidence=actions+' · tick '+replay.tick+' · '+observation+' '+(control==='any'?'compared with idle.':'when omitting '+control+'.')
      witnesses.push({step,proof,actions})
      break
    }
    if(!evidence){
      // The first playable may be missing a balanced loss condition. Never
      // invent a witness or promote it. Repairs and subsequent steps are strict.
      if(allowPrivatePreview&&step===0&&!previous&&!failures.length&&
         challenge.proofs?.some(p=>p.effect==='survive')&&
         (effect==='survive'||effect==='won'&&control==='any'&&report.won)){
        needsChallengeRepair=true
        report.status='partial'
        report.checks.push({origin:'proof',requirement,status:'unverified',evidence:awaiting})
        open.push({requirement,step,proof})
        continue
      }
      const reason=budget.work>=replayWork||budget.pairs>=MAX_PAIRS?'Replay budget reached. Use shorter working routes.':
        'No route demonstrated '+effect+(minimum?' (minimum '+minimum+')':'')+' with '+control+' compared with the same run without that input.'
      const guidance=effect==='survive'?' The active route must stay alive through a real defeat on the same route without the specified control. Replay through the hazard.':
        effect==='lost'?' The active route must lose because of the specified input. Waiting alone cannot prove this.':''
      const failure=requirement+' · '+reason+diagnostic+guidance+(previous?' Previously observed route: '+previous.actions+'.':'')+
        ' Restore the behavior. Keep existing controls, objectives, timings and player checks.'
      failures.push(failure)
      if(effect==='survive'||effect==='won'&&control==='any')open.push({requirement,step,proof,failure})
      continue
    }
    report.checks.push({origin:'proof',requirement,status:'matched',evidence})
  }
  return {witnesses,failures,needsChallengeRepair,open}
}
