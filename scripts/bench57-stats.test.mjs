import test from 'node:test'
import assert from 'node:assert/strict'
import {classify,stats,groups,verifiedGameplay} from './bench57-stats.mjs'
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
