import {createPairedArena,defaultRules,HZ,stepArena,validArena,type ArenaSpec} from '../../src/arena'
import type {BalanceReport,BalanceSample} from '../../src/director/balance'
import type {DedicatedInput} from './dedicatedTypes'

// Independent of machine speed, worker clock and provider latency. The
// quadratic term bounds crowded wave scans. Never count partial matches as
// clock decisions or compare a candidate against fewer completed pairs.
const WORK_LIMIT=220_000_000
type Meter={ticks:number;matches:number;work:number}
const empty=():BalanceSample=>({matches:0,blueWins:0,redWins:0,clockDecisions:0,meanSeconds:0,sweeps:0,earlyFinishes:0})
function sample(spec:ArenaSpec,seeds:number[],meter:Meter):BalanceSample|undefined {
  const summary=empty()
  let ticks=0
  const limit=spec.minutes*60*HZ
  for(const seed of seeds){
    let first:number|undefined
    for(const mirror of [false,true]){
      const s=createPairedArena(spec,seed,mirror)
      s.advanced={}
      while(s.winner===null){
        const units=s.units.length
        meter.work+=units*(70+units)
        if(meter.work>WORK_LIMIT||s.tick>=limit)return
        stepArena(s)
        meter.ticks++
      }
      meter.matches++
      summary.matches++
      if(s.winner===0)summary.blueWins++
      else summary.redWins++
      if(s.winner===first)summary.sweeps++
      first=s.winner
      if(s.tick===limit&&s.units.every(u=>u.kind!=='core'||u.hp>0))summary.clockDecisions++
      if(s.tick<limit/3)summary.earlyFinishes++
      ticks+=s.tick
    }
  }
  summary.meanSeconds=Math.round(ticks/(HZ*summary.matches))
  return summary
}

// When the paired sample did not fit, one match on its own still shows that a
// long or crowded map comes to an end.
const MATCH_LIMIT=130_000_000
export function wholeMatch(spec:ArenaSpec,limit=MATCH_LIMIT){
  const s=createPairedArena(spec,8101,false)
  s.advanced={}
  let work=0
  while(s.winner===null){
    const units=s.units.length
    work+=units*(70+units)
    if(work>limit||s.tick>spec.minutes*60*HZ)return
    stepArena(s)
  }
  return {winner:s.winner,ticks:s.tick,seconds:Math.round(s.tick/HZ),clock:s.units.every(u=>u.kind!=='core'||u.hp>0)}
}

// Don't trade worse side bias, more one-sided drafts or very short games
// for fewer clock decisions. Two fresh samples must agree on improvement.
export function improved(before:BalanceSample,after:BalanceSample){
  const metrics=(s:BalanceSample)=>[
    Math.abs(s.blueWins-s.redWins),s.sweeps,s.clockDecisions,s.earlyFinishes,
  ]
  const prior=metrics(before),tested=metrics(after)
  return before.matches===after.matches&&before.matches>=2&&
    tested.every((v,i)=>v<=prior[i])&&tested.some((v,i)=>v<prior[i])
}
function normalized(text:string){
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
}
export function balanceRequested(input:DedicatedInput){
  return /\b(?:autobalanc\w*|(?:re)?balance|balancing|(?:re)?echilibr(?:eaza|are|ati|am)|balanseaza)\b/.test(
    normalized(input.design.steps[input.index].prompt+' '+(input.index?'':input.prompt)))
}

/** A listed wish for fair matches. The paired matches carry it out, not the answer of the model.
 * A number in it is a setting of its own, such as "balanced 3v3 matches". */
export const balanceWish=(wish:{want:string;in:string})=>wish.in==='match'&&!/\d/.test(wish.want)&&/\b(?:auto ?|re)?(?:balan[cs]|echilibr)/.test(normalized(wish.want))

// Deliberately limited to author-unspecified, symmetric durability defaults.
// Preserve custom stats, arena layout, requested economy and every authored
// rule. A subsequent targeted edit must not retune earlier checkpoints.
export function allowedKnobs(input:DedicatedInput,spec:ArenaSpec){
  const step=input.design.steps[input.index]
  if(input.repair||input.base&&!balanceRequested(input))return []
  const text=normalized([input.prompt,input.directorBrief,...input.design.constraints,step.prompt,step.acceptance].join(' '))
  if(/\b(?:unchanged|neschimbat\w*|no (?:auto.?balanc\w*|tuning)|without (?:balancing|tuning)|(?:do not|don['’]t|never) (?:auto.?)?(?:re)?balance|nu (?:re)?echilibra|fara (?:auto.?)?echilibrare|default rules|reguli (?:standard|implicite)|keep (?:all|the) (?:rules|stats)|pastreaza (?:toate )?(?:regulile|statisticile))\b/.test(text))return []
  const fields=['towerHp','coreHp'] as const
  if(/\b(?:hp|health|viata|durabil\w*|rezistent\w*|fortificat\w*|durability)\b/.test(text))return []
  const original=input.base&&'arena' in input.base?input.base.arena:undefined
  return fields.filter(field=>spec.rules?.[field]===undefined&&original?.rules?.[field]===undefined)
}

export function autoBalance(spec:ArenaSpec,input:DedicatedInput){
  const meter:Meter={ticks:0,matches:0,work:0}
  const report:BalanceReport={status:'limited',reason:'The simulation budget ended before a reliable comparison. Settings kept.',
    before:empty(),matches:0,ticks:0,changes:[]}
  const result=(arena=spec)=>({arena,report:{...report,matches:meter.matches,ticks:meter.ticks}})
  const kept=(reason:string)=>{
    report.status='kept'
    report.reason=reason
    return result()
  }
  const small=spec.teamSize<=3&&spec.minutes<=6&&(spec.rules?.creeps??defaultRules.creeps)<=5
  const train=small?[8101,8102]:[8101]
  const test=small?[8191,8192]:[8191]
  const before=sample(spec,train,meter)
  if(!before)return result()
  report.before=before
  const fields=allowedKnobs(input,spec)
  if(!fields.length)return kept('The tested settings are fixed by this brief or a previous draft.')
  if(!before.clockDecisions&&!before.sweeps&&!before.earlyFinishes)
    return kept('The paired sample showed no side sweeps, early finishes or clock decisions.')
  // Test one preselected symmetric intervention. Never search the held-out
  // seeds for a patch that happens to win, nor handicap a particular team.
  const factor=before.clockDecisions>before.earlyFinishes ? .8 : 1.2
  const changes=fields.map(setting=>({setting,from:defaultRules[setting],to:Math.round(defaultRules[setting]*factor)}))
  const rules={...spec.rules}
  for(const change of changes)rules[change.setting]=change.to
  const trial={...spec,rules}
  if(!validArena(trial))return kept('The proposed settings were outside the allowed match rules.')
  const candidate=sample(trial,train,meter)
  if(!candidate)return result()
  report.candidate=candidate
  if(!improved(before,candidate))return kept('The trial did not improve the paired sample without regressions.')
  const baseline=sample(spec,test,meter)
  if(!baseline)return result()
  const check=sample(trial,test,meter)
  if(!check)return result()
  report.holdout={before:baseline,candidate:check}
  if(!improved(baseline,check))return kept('Fresh drafts did not confirm the initial improvement.')
  report.changes=changes
  report.status='adjusted'
  report.reason='Both paired samples improved with the same adjustment for both sides. Check balance with human players.'
  return result(trial)
}
