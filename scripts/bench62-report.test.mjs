import assert from 'node:assert/strict'
import test from 'node:test'
import {metrics,score} from './bench62-report.mjs'
import {cases} from './bench62-corpus.mjs'
import {view} from './bench62-view.mjs'
import {runPaths} from './bench62-run.mjs'
import {breakdown,disagreements,transitions} from './bench63-comparison.mjs'
import {chromium} from 'playwright'
import {existsSync} from 'node:fs'

const spec=cases.find(r=>r.tests)
const frame={ticks:[3,14,28],width:480,height:270,input:'Space',renderer:spec.dimension==='2d'?'canvas2d':'webgl2',
  response:{tick:4,pixels:42}}
const roles=['Prompt coverage','Visual response','Browser response','Repeatable victory','Mechanic 1 · won']
const result={...spec,status:'complete',terminal:true,version:1,mode:'autonomous',goal:'win',saved:true,persisted:true,
  format:spec.dimension,savedFormat:spec.dimension,verifiedVersion:1,starts:1,steps:1,index:1,calls:4,unknown:0,
  verificationCalls:1,costMicros:200000,repairs:0,elapsedMs:1000,mechanics:[{effect:'won'}],
  firstPlayable:{early:true,version:1,costMicros:110000,elapsedMs:250,repairs:0},
  milestones:[{runs:6,frames:3,browser:frame,won:true,version:1,evidence:roles.map(role=>({role,passed:true,note:'OK'}))}]}
const audit={runs:4,passed:true,checks:Array(4).fill({passed:true})}

test('a repeat uses a separate folder and rejects ambiguous run identifiers',()=>{
  assert.equal(runPaths().folder,'local-report/quality/bench62/')
  assert.equal(runPaths('bench63').folder,'local-report/quality/bench63/')
  for(const bad of ['',null,'../bench62','bench62 ','bench63/','BENCH62'])assert.throws(()=>runPaths(bad))
})

test('diagnosis comes from the server, not the wording of the stop message or an older saved draft',()=>{
  const stopped={...result,status:'stopped',error:'Playtest failed after pressing Space.'}
  const draft=score(spec,stopped,audit)
  assert.equal(draft.diagnosis,'unknown')
  assert(draft.hiddenPassIncomplete&&!draft.verified&&!draft.strict)
  for(const diagnosis of ['gameplay','evaluator','implementation','presentation','unverified','service','budget','clarification']){
    const r=score(spec,{...stopped,diagnosis},audit)
    assert.equal(r.diagnosis,diagnosis)
    assert(!r.verified&&!r.strict&&r.hiddenPassIncomplete)
  }
  for(const diagnosis of ['complete','toString',null,{}])assert.equal(score(spec,{...stopped,diagnosis},audit).diagnosis,'unknown')
  assert.equal(score(spec,{...result,diagnosis:'gameplay'},audit).diagnosis,'complete')
})

test('missing drafts and unexecuted hidden scenarios are not counterexamples',()=>{
  const incomplete=score(spec,{...result,status:'stopped',diagnosis:'evaluator'},audit,undefined,
    {launched:true,passed:true,status:'won',score:spec.tests.at(-1)[2],presses:3,errors:[]})
  const accepted=score(spec,result,{...audit,passed:false})
  const missing=score(spec,{...result,saved:false,status:'stopped',diagnosis:'evaluator'},
    {passed:false,runs:0,reason:'missing-game'})
  const rows=[incomplete,accepted,missing]
  assert.deepEqual(disagreements(rows),{measured:2,missed:1,hiddenPassIncomplete:1,hiddenMissComplete:1,
    browserPassIncomplete:1,bothPassIncomplete:1,hiddenPassKeyboardMiss:0,hiddenMissKeyboardPass:0})
  assert.deepEqual(breakdown(rows).evaluator,{count:2,playable:1,verified:0,hidden:2,measured:1,hiddenPassed:1,
    hiddenMiss:0,launched:1,won:1,costUSD:.4})
  assert(!accepted.strict&&accepted.verified&&accepted.hiddenMissComplete)
  assert(!missing.hiddenPassIncomplete&&!missing.hiddenMiss&&!missing.hiddenMissComplete)
})

test('before and after transitions compare matched prompts, retaining absent games',()=>{
  const a=score(spec,result,audit)
  const b={...a,id:'other',prompt:'Other',verified:false,hiddenPassed:false}
  const change=transitions([{...b,verified:true},{...a,verified:false,hiddenPassed:false}],[a,b])
  assert.deepEqual(change.verified,{count:2,both:0,improved:1,declined:1})
  assert.deepEqual(change.hiddenPassed,{count:2,both:0,improved:0,declined:1})
  assert.equal(change.keyboardWon.count,0)
  assert.throws(()=>transitions([a,a],[a,b]))
  assert.throws(()=>transitions([a,b],[a,{...b,prompt:'Changed'}]))
})

test('first play is a checkpoint, never an extra charge or automatically a complete game',()=>{
  const first=score(spec,result,audit)
  assert(first.first&&first.strict&&first.verified&&first.playable)
  const stopped=score(spec,{...result,status:'stopped',unknown:1,costMicros:100000,
    firstPlayable:{...result.firstPlayable,costMicros:80000}},audit)
  const fixed=score(spec,{...result,calls:6,repairs:2,costMicros:300000},audit)
  assert(fixed.verified&&!fixed.first&&!stopped.verified)
  const m=metrics([first,fixed,stopped])
  assert.equal(m.costUSD,.6)
  assert.equal(m.perStartUSD,.2)
  assert.equal(m.perPlayableUSD,.2)
  const unsaved={...stopped,playable:false}
  assert.equal(metrics([first,unsaved]).perPlayableUSD,.3)
  assert.equal(metrics([unsaved]).perPlayableUSD,null)
  assert.equal(m.perVerifiedUSD,.3)
  assert.equal(m.failedUSD,.1)
  assert.equal(m.unknown,1)
  assert.equal(m.afterRepairs,1)
  assert.equal(m.hidden.verifiedAndPassed,2)
  assert.equal(m.hidden.passed,3)
  assert.equal(metrics([stopped]).perVerifiedUSD,null)
})

test('the real keyboard test requires the exact score and cannot override the platform result',()=>{
  const browser={launched:true,status:'won',presses:3,passed:true,errors:[],score:spec.tests.at(-1)[2]}
  const row=score(spec,{...result,status:'stopped'},audit,undefined,browser)
  assert(!row.verified&&row.keyboardWon)
  assert.deepEqual(metrics([row]).keyboard,{eligible:1,launched:1,passed:1,alsoPassedHidden:1,errors:0})
  assert.throws(()=>score(spec,result,audit,undefined,{...browser,score:browser.score+1}))
})

test('a hidden counterexample vetoes strict success without rewriting platform history',()=>{
  const row=score(spec,result,{...audit,passed:false})
  assert(row.verified&&row.strictInternal&&!row.strict)
  assert(!score(spec,result).strict)
  assert(!score(spec,{...result,persisted:false},audit).verified)
  assert(!score(spec,{...result,milestones:[]},audit).verified)
  assert.throws(()=>score(spec,{...result,starts:2},audit))
  assert.throws(()=>score(spec,{...result,costMicros:-1},audit))
})

test('the manifest holds 500 distinct inputs and 800 independent checks',()=>{
  assert.equal(new Set(cases.map(t=>t.prompt)).size,500)
  assert.equal(cases.flatMap(t=>t.tests??[]).length,800)
  assert.equal(cases.filter(t=>t.cohort==='fresh62').length,200)
  for(let i=0;i<500;i+=20){
    const batch=cases.slice(i,i+20)
    assert.equal(batch.filter(t=>t.dimension==='3d').length,10)
    assert.equal(batch.filter(t=>t.complex).length,10)
  }
})

test('the offline report filters results without exposing markup from model output',
  {skip:!existsSync(chromium.executablePath())&&!process.env.PLAYWRIGHT_BROWSERS_PATH},async()=>{
    const rows=[{...score(spec,result,audit),title:'</script><script>throw Error(1)</script>'},
      {...score(spec,{...result,status:'stopped',diagnosis:'evaluator'},audit),id:'other',title:'Lunar',dimension:'3d'}]
    const base={overall:metrics(rows),deployment:{site:'test',ai:'test'},disagreements:disagreements(rows)}
    const report={...base,run:'bench63',previous:base,transitions:transitions(rows,rows),diagnoses:breakdown(rows),failures:{simulation:1}}
    const browser=await chromium.launch()
    try{
      const page=await browser.newPage({offline:true})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.setContent(view(report,rows))
      assert.equal(await page.locator('#cases details').count(),2)
      assert.match(await page.locator('#name').innerText(),/63$/)
      assert.match(await page.locator('#comparison').innerText(),/Cost total/)
      await page.locator('#diagnosis').selectOption('evaluator')
      assert.equal(await page.locator('#cases strong').innerText(),'Lunar')
      await page.locator('#diagnosis').selectOption('')
      await page.locator('#filter').selectOption('hiddenPassIncomplete')
      assert.equal(await page.locator('#cases strong').innerText(),'Lunar')
      await page.locator('#filter').selectOption('')
      assert.equal(await page.locator('#cases strong').first().innerText(),rows[0].title)
      await page.locator('#filter').selectOption('verified')
      assert.equal(await page.locator('#cases details').count(),1)
      await page.locator('#filter').selectOption('')
      await page.locator('#query').fill('lunar')
      assert.equal(await page.locator('#cases strong').innerText(),'Lunar')
      await page.setViewportSize({width:375,height:700})
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      assert.deepEqual(errors,[])
    }finally{await browser.close()}
  })
