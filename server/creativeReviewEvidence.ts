import type {CreativeProject} from '../src/creative/types'
import {inputs} from '../src/creative/interactions'
import {fixedVictoryRoute} from './creativeAlternatives'
import {playScenarios,type Trial} from './creativeScenarios'
import type {SimulationSignal} from './creativeSignals'
import type {readReview} from './creativeReview'

type Review=ReturnType<typeof readReview>
type Meter={ticks:number;runs:number}

// An unambiguous terminal score is binding. "exactly 140 points" is not
// itself a deadline. Leave any timing, other scores or prescribed input in
// the text passed to the original route guard. Do not infer per-item scores.
export function finalScoreConstraint(brief:string){
  const text=brief.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  const targets=[...text.matchAll(/\bexact(?:ly)?\s+(\d{1,9})\s+(?:de\s+)?(?:points?|puncte)\b/g)]
  if(targets.length!==1||[...text.matchAll(/\d+\s+(?:de\s+)?(?:points?|puncte)\b/g)].length!==1)return
  const target=targets[0]
  const sentence=text.split(/[.!?\n]/).find(line=>line.includes(target[0]))!
  if(!sentence||!/\b(?:(?:win with|castig(?:a|i)? cu|victory with|victorie cu|castig si primesc|la victorie[^.!?]{0,20}(?:primesc|obtin)) exact(?:ly)? \d+ (?:de )?(?:points?|puncte)|award exactly \d+ points? and win on the final successful action)\b/.test(sentence)||
      /\b(?:each|every|per|each time|fiecare|pentru|at least|minimum|cel putin|not|never|nu|if|unless|daca|sau|or|except|before|inainte)\b/.test(sentence))return
  const route=text.replace(target[0],'points')
  if(fixedVictoryRoute(route))return
  return Number(target[1])
}

// Missing coverage, a disagreement about the goal, or a reviewer that
// explicitly could not verify a claim warrants a review of unchanged bytes.
// A reported missing feature still goes through ordinary defect handling.
export function reviewSignal(review:Review,gaps:string[]):SimulationSignal|undefined{
  if(!gaps.length)return
  if(review.problems.length||review.checks.some(row=>row.status==='missing'))return
  if(gaps.some(g=>g.startsWith('The independent review did not ')))return 'evaluator'
  if(gaps.every(g=>g.startsWith('Unverified requirement. ')))return 'unverified'
}

function buttons(path:string){
  const steps=inputs(path)
  if(!steps||steps.some(s=>s.bits&128))return
  const active=path.toLowerCase().split(';').map(a=>a.trim().split(' ')[0]).filter(a=>a!=='wait')
  if(active.length)return active.join(';')
}

// Only fresh, positive reviewer estimates are eligible. Preserve the target
// and active keys in order. A different duration can be demonstrated by a
// separately proposed route, or by waiting for an effect already in motion.
// A lost or terminal run, counterexample or bounded deadline is never edited.
export function reconcileTiming(project:CreativeProject,trial:Trial,paths:string[],brief:string,meter:Meter):Trial{
  const {test}=trial
  if(!project.format||trial.result!=='miss'||trial.status!=='running'||!trial.ticks||trial.ticks>=600||
    test.atTick!==undefined||test.perGate!==undefined||test.finalScore!==undefined||
    !(test.expect==='won'||test.expect==='score'&&test.score>0))return trial
  const score=finalScoreConstraint(brief)
  if((score===undefined&&fixedVictoryRoute(brief))||fixedVictoryRoute(test.name)||
    test.expect==='score'&&score!==test.score)return trial
  const active=buttons(test.actions)
  if(!active)return trial
  const pathsToTest=new Set(paths.filter(a=>a!==test.actions&&buttons(a)===active))
  const wait=test.actions+';wait '+(600-trial.ticks)
  if(inputs(wait))pathsToTest.add(wait)
  const candidates=[...pathsToTest].slice(0,3).map(actions=>({...test,actions}))
  if(!candidates.length)return trial
  const runs=playScenarios(project,candidates)
  const record=(r:Trial)=>{if(r.ticks)meter.runs++;meter.ticks+=r.ticks}
  for(const r of runs)record(r)
  if(runs.some(r=>r.result==='error'||r.result==='budget'||r.result==='invalid'))return trial
  const exact=runs.find(r=>r.result==='matched'&&r.status==='won'&&
    (score===undefined||r.finalPoints===score))
  if(!exact)return trial
  const [repeat,idle]=playScenarios(project,[exact.test,
    {name:'Input counterexample',actions:'wait '+exact.ticks,expect:'observe',score:0}])
  record(idle)
  if(repeat.result!=='matched'||repeat.status!=='won'||repeat.ticks!==exact.ticks||
     repeat.finalPoints!==exact.finalPoints||idle.result!=='observed'||idle.won||
     test.expect==='score'&&idle.finalPoints===test.score){
    record(repeat)
    return trial
  }
  // makeReport accounts for the returned trial. The original failed estimate
  // and all extra replays remain visible in the diagnostic and run count.
  record(trial)
  return {...repeat,outcome:trial.outcome+'. Same buttons, replayed twice: '+repeat.outcome+'. Idle did not win.'}
}
