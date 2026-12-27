// Read-only offline checks. Treat generated projects as data in the
// existing interpreter. Never import or execute generated JavaScript.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {build} from 'esbuild'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {classify,stats,verifiedGameplay} from './bench57-stats.mjs'

import {benchmarkPaths} from './bench57-paths.mjs'
const base=benchmarkPaths().root+'/'
const read=file=>JSON.parse(readFileSync(base+file+'.json','utf8'))
const live=process.argv[2]==='--progress'
const rows=live?read('manifest').cases.filter(x=>existsSync(base+x.id+'.json')).map(x=>classify(read(x.id))).filter(r=>r.terminal):read('results').rows
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:[
  "export {runInteractions} from './src/creative/interactions'",
  "export {readComposition} from './server/creativeComposition'",
  "export {checkProject} from './src/creative/project'",
].join('\n')},bundle:true,write:false,platform:'node',format:'esm',target:'node22'})
const {runInteractions,readComposition,checkProject}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const audit=[]
for(const row of rows.filter(x=>x.saved)){
  const {config}=read(row.id+'-game')
  const game=config.creative
  const record={id:row.id,complete:row.complete,engine:row.engine}
  audit.push(record)
  if(!game)continue
  record.projectIssues=checkProject(game)
  const proof=verifiedGameplay(row)
  if(proof.repeatedWin){
    const match=/^([a-z0-9+; ]+) · won twice from spawn at tick (\d+) /.exec(proof.winEvidence)
    if(match){
      const test={actions:match[1],field:'won',op:'eq',value:1}
      const [first]=runInteractions(game,[test])
      const [second]=runInteractions(game,[test])
      const [idle]=runInteractions(game,[{...test,actions:'wait '+match[2]}])
      record.winningRoute=!!(first?.passed&&second?.passed&&first.ticks===Number(match[2])&&
        second.ticks===first.ticks&&!idle?.passed&&idle?.outcome.startsWith('Observed '))
    }else record.winningRoute=false
  }
  const tests=readComposition(game)?.tests??[]
  if(tests.length){
    const one=runInteractions(game,tests)
    const two=runInteractions(game,tests)
    record.count=tests.length
    record.reproduced=one.length===tests.length&&one.every(r=>r.passed)&&JSON.stringify(one)===JSON.stringify(two)
    if(!record.reproduced)record.observed=[one,two]
  }
}
const finished=audit.filter(x=>x.complete)
console.log('Offline saved drafts',audit.length,'verified jobs',finished.length,'creative checks replayed',
  finished.reduce((n,x)=>n+(x.count??0),0),'tested games',finished.filter(x=>x.count).length,'mismatches',
  finished.filter(x=>x.reproduced===false||x.projectIssues?.length).map(x=>x.id))
console.log('Winning receipts verified independently',finished.filter(x=>x.winningRoute).length,
  'mismatches',finished.filter(x=>x.winningRoute===false).map(x=>x.id))
if(live)process.exit(0)
writeFileSync(base+'offline.json',JSON.stringify(audit,null,2))
const browser=await chromium.launch()
try{
  const ctx=await browser.newContext({offline:true})
  const page=await ctx.newPage()
  const problems=[]
  if(read('results').quality){
    assert.equal(finished.filter(x=>x.winningRoute).length,read('results').quality.won)
    assert.equal(rows.filter(x=>x.verifiedAll).length,read('results').quality.all)
  }
  page.on('pageerror',e=>problems.push(e.message))
  await page.goto(pathToFileURL(resolve(base+'index.html')).href)
  assert.equal(await page.locator('#list tbody tr').count(),rows.length)
  if(rows.some(r=>r.objectiveProof)){
    for(const key of ['verified','visible','unconfirmed']){
      await page.selectOption('#proof',key)
      assert.equal(await page.locator('#list tbody tr').count(),rows.filter(r=>key==='visible'?
        r.objectiveProof==='verified'&&r.visualResponse>0:r.objectiveProof===key).length)
    }
    if(rows.some(r=>r.inspection)){
      for(const key of ['mismatch','simplified','reviewed','allThree']){
        await page.selectOption('#proof',key)
        assert.equal(await page.locator('#list tbody tr').count(),rows.filter(r=>key==='allThree'?r.verifiedAll:r.inspection===key).length)
      }
    }
    await page.selectOption('#proof','')
    await page.selectOption('#change','lost')
    assert.equal(await page.locator('#list tbody tr').count(),rows.filter(r=>r.change==='lost').length)
    await page.selectOption('#change','')
  }
  await page.selectOption('#dimension','3d')
  await page.selectOption('#complex','true')
  assert.equal(await page.locator('#list tbody tr').count(),25)
  await page.selectOption('#outcome','first')
  assert.equal(await page.locator('#list tbody tr').count(),stats(rows.filter(x=>x.dimension==='3d'&&x.complex)).first)
  await page.reload()
  await page.locator('#list summary').first().click()
  assert.equal(await page.locator('#list details[open] p').first().innerText(),rows.find(r=>r.id==='2d-01').prompt)
  for(const width of [1400,390]){
    await page.setViewportSize({width,height:950})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1))
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.screenshot({path:base+'report-'+width+'.png'})
  }
  assert.deepEqual(problems,[])
  console.log('Report OK, all cases, filters and mobile layout.')
}finally{await browser.close()}
