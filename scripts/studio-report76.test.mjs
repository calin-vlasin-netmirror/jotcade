import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {compile,report} from './studio-report76.mjs'

const tag='sample'
const ids=Array.from({length:100},(_,i)=>(i<50?'regular':'complex')+'-'+String(i%50+1).padStart(2,'0'))
const matrix=Object.fromEntries(ids.map((id,i)=>[id,{
  title:'Turnul zânelor '+i,prompt:'Cerere '+i,format:i%2?'3d':'2d',language:i%4<2?'ro':'en',
  tests:[['a','running',0],['b','lost',0],['wait 6','running',0],['b;a;c','won',9]]
}]))
function trial(i,patch={}){
  const id=ids[i],s=matrix[id]
  return {tag,id,language:s.language,format:s.format,hash:createHash('sha256').update(JSON.stringify(s)).digest('hex'),
    ok:true,stage:'complete',status:200,submitted:true,removed:true,saved:true,pageErrors:0,track:{passed:10},
    frame:{nonFlat:true},local:{passed:3,total:3},repaired:i%2===0,costMicros:7300,playableMs:(i+1)*1000,
    checks:s.tests.map(([actions,expect,score])=>({actions,expect,score,actual:expect,observed:score,pass:true})),...patch}
}
const failed={ok:false,stage:'generation',status:422,saved:false,diagnostic:'playtest_interaction',
  frame:undefined,local:undefined,track:undefined,checks:undefined,playableMs:null,repaired:undefined}
const batch=()=>ids.map((_,i)=>trial(i,i>79?failed:{}))

test('a single batch accounts for every submission, including paid rejections',()=>{
  const data=compile(matrix,tag,batch())
  assert.equal(data.rows.length,100)
  assert.equal(data.sent,100)
  assert.equal(data.cost,730000)
  assert.equal(data.unpriced,0)
  assert.equal(data.p50,40000)
  assert.equal(data.p95,76000)
  assert.equal(data.measured,80)
  assert.equal(data.rows.filter(r=>r.status==='pass').length,80)
  assert.equal(data.rows.filter(r=>r.repair==='direct').length,40)
  assert.equal(data.rows.filter(r=>r.repair==='repaired').length,40)
  assert.equal(data.rows.filter(r=>r.repair==='unknown').length,20)
  assert.equal(data.rows.filter(r=>r.status==='pass'&&r.difficulty==='complex').length,30)
  assert.equal(data.rows.filter(r=>r.status==='fail').length,20)
})

test('duplicate, stale, unsent and unverifiable submissions never increase successes or shrink the denominator',()=>{
  const bad=trial(5)
  bad.checks.at(-1).observed=8
  const data=compile(matrix,tag,[trial(0),trial(0),trial(1,{tag:'other'}),trial(2,{hash:'old'}),
    trial(3,{submitted:false}),trial(4,{repaired:null,costMicros:null}),bad,
    trial(6,{frame:{nonFlat:false}}),trial(7,{track:{passed:9}}),trial(8,{local:{passed:1,total:2}}),
    trial(9,{checks:[]}),trial(10,{saved:false}),trial(11,{pageErrors:1}),trial(12,{status:404})])
  assert.equal(data.rows.length,100)
  assert.equal(data.sent,13)
  assert.equal(data.cost,12*7300)
  assert.equal(data.unpriced,1)
  assert.equal(data.rows.filter(r=>r.status==='unknown').length,99)
  assert.equal(data.rows[4].repair,'unknown')
  assert.equal(data.rows[4].status,'pass')
  const empty=compile(matrix,tag,[])
  assert.equal(empty.cost,null)
  assert.equal(empty.p95,null)
  assert.equal(empty.rows.length,100)
})

test('offline page exports canonical prompt text, never credentials, error messages or arbitrary image paths',()=>{
  assert.throws(()=>compile(matrix,'../bad',[]))
  const secret='pii-fixture</script><script>bad()'
  const maliciousInput=structuredClone(matrix)
  maliciousInput[ids[0]].prompt='</script><script>bad()'
  const data=compile(maliciousInput,tag,[trial(1,{username:secret,detail:secret,diagnostic:secret,
    local:{total:2,passed:2,notes:[secret]},screenshot:'https://bad.invalid',code:secret,prompt:secret})],()=>true)
  const html=report(data)
  assert.doesNotMatch(html,/pii-fixture|bad\.invalid|<script>bad\(\)/)
  assert.equal((html.match(/<\/script>/g)||[]).length,1)
  assert.equal(data.rows[1].image,'regular-02-sample.png')
  assert.equal(data.rows[1].prompt,matrix[ids[1]].prompt)
})

test('desktop and mobile filters, result dialog, reset and partial ledgers work offline',
  {skip: !existsSync(chromium.executablePath()) && !process.env.PLAYWRIGHT_BROWSERS_PATH},async()=>{
    const browser=await chromium.launch()
    try{
      const page=await browser.newPage()
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.route('**/*',r=>r.abort())
      await page.setContent(report(compile(matrix,tag,batch())))
      for(const width of [1366,768,375,320]){
        await page.setViewportSize({width,height:800})
        assert.equal(await page.locator('#score').textContent(),'80 / 100')
        assert.equal(await page.locator('.cell').count(),100)
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow at '+width)
        await page.selectOption('#difficulty','complex')
        await page.selectOption('#status','fail')
        assert.equal(await page.locator('.cell').count(),20)
        await page.selectOption('#language','ro')
        await page.selectOption('#format','3d')
        assert.equal(await page.locator('.cell').count(),5)
        await page.locator('.cell').first().click()
        assert.equal(await page.locator('.check').count(),4)
        assert.equal(await page.locator('#details').evaluate(d=>d.scrollWidth<=d.clientWidth),true)
        await page.click('#close')
        await page.click('#reset')
        await page.selectOption('#repair','repaired')
        assert.equal(await page.locator('.cell').count(),40)
        await page.fill('#query','zanelor 12')
        assert.equal(await page.locator('.cell').count(),1)
        await page.locator('.cell').click()
        assert.equal(await page.locator('.check.pass').count(),4)
        await page.keyboard.press('Escape')
        await page.click('#reset')
        await page.locator('.cause').click()
        assert.equal(await page.locator('.cell').count(),20)
        await page.click('#reset')
      }
      await page.setContent(report(compile(matrix,tag,[])))
      assert.equal(await page.locator('.cell.unknown').count(),100)
      assert.match(await page.locator('#summary').textContent(),/Fără estimare/)
      assert.deepEqual(errors,[])
    }finally{await browser.close()}
  })
