import assert from 'node:assert/strict'
import test from 'node:test'
import {inspectRoute,evidenceFor,evidenceStats} from './bench63-evidence.mjs'

const spec={id:'chase',prompt:'Stay on the road',tests:[
  ['wait 3','running',0],['left','lost',0],['right','running',0],['right;a','won',25],
]}
const job={terminal:true,id:spec.id,prompt:spec.prompt,diagnosis:'unverified'}
const good={passed:true,checks:spec.tests.map(([,status,score],i)=>({route:i+1,status,score,ticks:3,passed:true,result:'matched'}))}
const browser={launched:true,presses:2,status:'won',score:10,errors:[],passed:false}
const bad={passed:false,checks:good.checks.map(c=>c.route===2?{...c,passed:false,status:'running',result:'miss'}:
  c.route===4?{...c,passed:false,score:10,result:'miss'}:c)}

test('repeated failure to lose and wrong victory score stay separate from the server label',()=>{
  const result=evidenceFor(spec,job,bad,bad,browser)
  assert.equal(result.diagnosis,'unverified')
  assert.equal(result.repeatedMismatch,true)
  assert.equal(result.sameBrowserMiss,true)
  assert.equal(evidenceFor(spec,job,bad,bad,{...browser,score:12}).sameBrowserMiss,false)
  assert.equal(evidenceFor(spec,job,bad,bad,{...browser,errors:['Error']}).sameBrowserMiss,false)
  const stats=evidenceStats([result])
  assert.equal(stats.byExpected.lost.wrongState,1)
  assert.equal(stats.byExpected.won.wrongScore,1)
  assert.equal(stats.byDiagnosis.unverified.repeatedMismatch,1)
  assert.equal(stats.overall.repeatedMismatch,1)
})

test('missing evidence, unstable simulations and budget exhaustion are not gameplay misses',()=>{
  const absent=evidenceFor(spec,job,{},{})
  const unstable=evidenceFor(spec,job,good,bad)
  const exhausted={...bad.checks[1],result:'budget'}
  assert.equal(absent.repeatedMismatch,false)
  assert.equal(unstable.repeatedMismatch,false)
  assert.equal(inspectRoute(spec,1,exhausted,exhausted).outcome,'inconclusive')
  const stats=evidenceStats([absent,unstable])
  assert.equal(stats.byExpected.running.unavailable,2)
  assert.equal(stats.byExpected.lost.unstable,1)
  assert.equal(stats.overall.repeatedMismatch,0)
})

test('the disputed Lantern Market expectation stays separate, other checks still count',()=>{
  const disputed={...spec,id:'studio76-complex-17'}
  const miss={...good.checks[2],passed:false,result:'miss',status:'won',score:195}
  assert.equal(inspectRoute(disputed,2,miss,miss).outcome,'disputed')
  assert.equal(inspectRoute(disputed,1,bad.checks[1],bad.checks[1]).outcome,'wrongState')
  assert.throws(()=>evidenceFor(spec,{...job,prompt:'Another game'},good,good))
})
