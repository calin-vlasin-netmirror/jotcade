import test from 'node:test'
import assert from 'node:assert/strict'
import {verifiedSteps} from './verified-steps.mjs'

function inspect(milestones){
  const game={id:'project',version:1,verifiedVersion:1,config:{title:'Game'}}
  const job={status:'complete',index:milestones.length,design:{steps:milestones.map(()=>({}))},
    projectId:game.id,milestones,version:1,verifiedVersion:1,currentVersion:1}
  return verifiedSteps(job,game,{verifiedVersion:1,versions:[game]})
}

test('verification in place references a real earlier version, including verified fragments',()=>{
  const first={version:1},replay={version:1,verificationOnly:true}
  const fragment={...replay,repaired:true,intermediateVersion:1}
  assert.equal(inspect([first,replay]).length,2)
  assert.equal(inspect([fragment]).length,1)
  assert.throws(()=>inspect([replay]))
  assert.throws(()=>inspect([first,first]))
  assert.throws(()=>inspect([{...fragment,verificationOnly:false}]))
  assert.throws(()=>inspect([{...fragment,intermediateVersion:2}]))
})
