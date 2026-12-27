import test from 'node:test'
import assert from 'node:assert/strict'
import {benchmarkEvidence,benchmarkKPIs,classify,stats,groups,verifiedGameplay} from './bench57-stats.mjs'
import {benchmarkPaths} from './bench57-paths.mjs'

test('each paid rerun uses an isolated directory and the immediately preceding baseline',()=>{
  assert.equal(benchmarkPaths('60').previousRoot,benchmarkPaths('59').root)
  assert.equal(benchmarkPaths('59').previousRoot,benchmarkPaths('58').root)
  assert.equal(benchmarkPaths('58').previousRoot,benchmarkPaths('57').root)
  assert.notEqual(benchmarkPaths('59').root,benchmarkPaths('58').root)
  assert.throws(()=>benchmarkPaths('../old'))
})

test('all three checks require matching final evidence on a completed game',()=>{
  const evidence=['Prompt coverage','Repeatable victory','Visual response','Browser response'].map(role=>({role,passed:true,note:role}))
  const stage={version:2,won:true,evidence,browser:{response:{tick:8,pixels:25}}}
  const row={goal:'win',complete:true,verifiedVersion:2,milestones:[stage]}
  assert(verifiedGameplay(row).verifiedAll)
  for(const changed of [{won:false},{version:1},{evidence:evidence.slice(1)},{browser:{response:{tick:8,pixels:0}}}])
    assert(!verifiedGameplay({...row,milestones:[stage,{...stage,...changed}]}).verifiedAll)
  assert(!verifiedGameplay({...row,complete:false}).verifiedAll)
})

test('each branch needs its own proof on the final saved version, including each defeat',()=>{
  const evidence=['Prompt coverage','Repeatable victory','Visual response','Browser response',
    'Mechanic 1 · won','Mechanic 2 · lost','Mechanic 3 · lost'].map(role=>({role,passed:true,note:role}))
  const stage={version:2,won:true,evidence,browser:{response:{tick:8,pixels:25}}}
  const row={goal:'win',complete:true,verifiedVersion:2,milestones:[stage]}
  assert.equal(verifiedGameplay(row).allMechanics,undefined)
  const mechanics=['won','lost','lost'].map(effect=>({effect}))
  const full=verifiedGameplay({...row,mechanics})
  assert.equal(full.requiredMechanics,3)
  assert.equal(full.passedLosses,2)
  assert(full.verifiedAll)
  for(const changed of [evidence.slice(0,-1),[...evidence,evidence.at(-1)]]){
    const incomplete=verifiedGameplay({...row,mechanics,milestones:[stage,{...stage,evidence:changed}]})
    assert.equal(incomplete.passedLosses,1)
    assert(!incomplete.allMechanics)
    assert(!incomplete.verifiedAll)
  }
})

test('a bounded solver timeout is a simulation result, not an API spending limit',()=>{
  assert.equal(classify({...clean,status:'stopped',error:'Victory check. The victory replay exceeded the simulation budget.'}).failure,'simulation')
  assert.equal(classify({...clean,status:'stopped',error:'Staging budget exhausted.'}).failure,'capacity')
})

test('stopping costly follow-ups is a failed attempt with the known costs counted once',()=>{
  const failed=classify({...clean,status:'stopped',error:'Automatic repairs cost more than twice the initial build for this step.',automaticCostMicros:9000})
  assert.equal(failed.failure,'recovery')
  assert.equal(failed.outcome,'failed')
  assert.equal(stats([failed]).failedCost,12000)
})

const stage={runs:2,frames:3,issues:[],browser:{renderer:'canvas2d',ticks:[0,9,18],input:'Left',width:900,height:505}}
const clean={id:'2d-01',terminal:true,status:'complete',starts:1,dimension:'2d',savedFormat:'2d',format:'2d',steps:1,index:1,
  version:1,verifiedVersion:1,milestones:[stage],calls:3,saved:true,persisted:true,costMicros:12000,elapsedMs:16000,unknown:0}
test('a clean run can contain multiple planned steps and no unplanned calls',()=>{
  const r=classify({...clean,milestones:[stage,stage],steps:2,index:2,version:2,verifiedVersion:2,calls:5})
  assert.equal(r.first,true)
  assert.equal(r.outcome,'first')
  assert.equal(r.runs,4)
})
test('internal corrections and cloud rebuilds are both repairs, not resampling',()=>{
  for(const values of [{repairs:1},{milestones:[{...stage,repaired:true}]},{events:[{phase:'repair'}]},
    {milestones:[{...stage,intermediateVersion:1}]}]){
    assert.equal(classify({...clean,...values}).outcome,'repaired')
  }
  assert.equal(classify({...clean,calls:4}).outcome,'rechecked')
})
test('a draft, a previous verified step or a mismatched dimension cannot count as a finished game',()=>{
  for(const data of [{index:0},{status:'ready'},{status:'stopped'},{savedFormat:'3d'},{version:2},{persisted:false},
    {starts:2},{milestones:[{...stage,browser:{...stage.browser,ticks:[1,1,1]}}]}]){
    assert.equal(classify({...clean,...data}).outcome,'failed')
  }
})
test('success rate uses all attempts, costs include losses and never double count repairs',()=>{
  const rows=[clean,{...clean,repairs:1,costMicros:18000,automaticCostMicros:3000},
    {...clean,status:'stopped',saved:false,costMicros:30000},{...clean,terminal:false}].map(classify)
  const s=stats(rows)
  assert.deepEqual([s.n,s.success,s.first,s.repaired,s.failed],[3,2,1,1,1])
  assert.deepEqual([s.cost,s.auto,s.failedCost,s.perPrompt,s.perSuccess,s.successOnly],[60000,3000,30000,20000,30000,15000])
  assert.equal(groups(rows,r=>r.dimension)[0].cost,s.cost)
  assert.equal(stats([]).perSuccess,null)
})
test('report checks still pending human review separately from a successful automated run',()=>{
  const r=classify({...clean,milestones:[{...stage,issues:['Unverified'],issueCount:1}]})
  assert.equal(stats([r]).unverified,1)
  assert.equal(r.complete,true)
})

const evidence=['Prompt coverage','Repeatable victory','Visual response','Browser response',
  'Mechanic 1 · won','Mechanic 2 · lost'].map(role=>({role,passed:true,note:role}))
const finalStage={...stage,version:1,won:true,evidence,browser:{...stage.browser,response:{tick:9,pixels:40}}}
const early={...clean,mode:'autonomous',calls:4,verificationCalls:1,repairs:0,goal:'win',
  firstPlayable:{version:1,early:true,elapsedMs:8000,repairs:0,costMicros:6000},
  mechanics:[{effect:'won'},{effect:'lost'}],milestones:[finalStage]}
const measure=row=>benchmarkEvidence(classify(row))

test('one early verification operation is planned, extra attempts and contract repairs are not',()=>{
  const approved=classify({...early,events:[{phase:'verify',verificationCalls:1},{phase:'review',verificationCalls:1}]})
  assert.equal(approved.first,true)
  assert.equal(approved.verificationRetries,0)
  assert.equal(stats([approved]).calls,4)
  assert.equal(stats([approved]).cost,12000)
  const extra=classify({...early,calls:5,verificationCalls:2})
  assert.equal(extra.outcome,'rechecked')
  assert.equal(extra.verificationRetries,1)
  assert.equal(classify({...early,calls:4,verificationCalls:2}).first,false)
  assert.equal(classify({...early,verificationCalls:0}).first,false)
  assert.equal(classify({...early,events:[{phase:'contract'},{phase:'verify'}]}).outcome,'repaired')
  const regular={...early,calls:3,verificationCalls:0,firstPlayable:{...early.firstPlayable,early:false}}
  assert.equal(classify(regular).first,true)
  assert.equal(classify({...regular,calls:4,verificationCalls:1}).outcome,'rechecked')
  assert.equal(benchmarkKPIs([classify(clean)]),undefined)
})

test('a real private playable checkpoint survives later repairs or a failed review, never proving completion',()=>{
  const stopped={...early,status:'stopped',index:0,verifiedVersion:undefined,milestones:[],persisted:false,repairs:1}
  assert.deepEqual(measure(stopped),{playableOnce:true,playableWithoutRepair:true,
    firstPlayableMs:8000,firstPlayableCostMicros:6000,autonomousComplete:false,strictAdherence:false,technicalIntervention:true})
  const fixed=measure({...stopped,firstPlayable:{...early.firstPlayable,repairs:1}})
  assert.equal(fixed.playableOnce,true)
  assert.equal(fixed.playableWithoutRepair,false)
  for(const patch of [{starts:2},{saved:false},{savedFormat:'3d'},{mode:'professional'},{firstPlayable:undefined},
    ...[{version:2},{costMicros:13000},{elapsedMs:-1},{elapsedMs:17000},{repairs:2}].map(r=>({firstPlayable:{...early.firstPlayable,...r}}))]){
    assert.equal(measure({...stopped,...patch}).playableOnce,false)
  }
})

test('strict adherence needs every independent final receipt and no unresolved issues',()=>{
  assert.equal(measure(early).strictAdherence,true)
  for(const removed of evidence){
    const incomplete=measure({...early,milestones:[{...finalStage,evidence:evidence.filter(e=>e!==removed)}]})
    assert.equal(incomplete.autonomousComplete,true)
    assert.equal(incomplete.strictAdherence,false)
  }
  for(const patch of [{mechanics:undefined},{mechanics:[]},{inspection:'mismatch'},{inspection:'simplified'},
    ...[{evidence:[...evidence,evidence[0]]},{issueCount:1},{won:false},{version:2},{browser:stage.browser}]
      .map(m=>({milestones:[{...finalStage,...m}]}))])
    assert.equal(measure({...early,...patch}).strictAdherence,false)
  const open={...early,goal:'controls',mechanics:[{effect:'change'}],milestones:[{...finalStage,won:false,
    evidence:[evidence[0],evidence[2],evidence[3],{role:'Mechanic 1 · change',passed:true,note:'Moved'}]}]}
  assert.equal(measure(open).strictAdherence,true)
  assert.equal(verifiedGameplay(classify(open)).verifiedAll,false)
})

test('goals use the entire cohort and a strict intervention threshold even at exactly two percent',()=>{
  const stopped={...early,status:'stopped',index:0,milestones:[]}
  const conflict={...stopped,status:'ready',conflicts:['Two mutually exclusive endings']}
  const sample=[...Array(90).fill(early),...Array(5).fill(conflict),
    ...Array(3).fill({...conflict,saved:false}),...Array(2).fill({...stopped,saved:false})].map(classify)
  const rates=benchmarkKPIs(sample)
  assert.deepEqual(rates.playableOnce,{count:95,percent:95,op:'>=',target:95,met:true})
  assert.equal(rates.playableWithoutRepair.count,95)
  assert.equal(rates.autonomousComplete.met,true)
  assert.deepEqual(rates.strictAdherence,{count:90,percent:90,op:'>=',target:90,met:true})
  assert.deepEqual(rates.technicalIntervention,{count:2,percent:2,op:'<',target:2,met:false})
  assert.deepEqual(rates.firstPlayableMs,{p50:8000,p95:8000})
  sample[99]=classify(conflict)
  assert.equal(benchmarkKPIs(sample).technicalIntervention.met,true)
  const partial=benchmarkKPIs(sample.slice(0,90),100)
  assert.equal(partial.finished,90)
  assert.equal(partial.autonomousComplete.percent,90)
  assert.equal(partial.autonomousComplete.met,null)
  assert.equal(partial.technicalIntervention.met,null)
})
