import assert from 'node:assert/strict'
import test from 'node:test'
import {metrics,score} from './bench62-report.mjs'
import {cases} from './bench62-corpus.mjs'
import {view} from './bench62-view.mjs'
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
      {...score(spec,{...result,status:'stopped'}),title:'Lunar',dimension:'3d'}]
    const report={overall:metrics(rows),deployment:{site:'test',ai:'test'},failures:{simulation:1}}
    const browser=await chromium.launch()
    try{
      const page=await browser.newPage({offline:true})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.setContent(view(report,rows))
      assert.equal(await page.locator('#cases details').count(),2)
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
