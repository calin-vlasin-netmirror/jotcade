// Act on the portable game's real canvas, with touch, while disconnected.
import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
const dir='local-report/quality/'
const paths={
  pearlbound:[[160,155,50],[216,389,41],[480,401,45],[480,100,53],[744,389,62],[800,155,46],[480,100,60]],
  lighthouse:[[775,396,50],[719,165,75],[480,270,16],[860,490,63],[240,165,80],[185,390,75],[860,490,3],[480,270,66]],
}
const report=[]
const b=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
  for(const [name,taps] of Object.entries(paths)){
    const page=await b.newPage({hasTouch:true,viewport:{width:390,height:844},offline:true,serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network')})
    await page.goto(pathToFileURL(dir+'showcase/'+name+'.html').href)
    await page.getByRole('button',{name:'Play game'}).tap()
    const canvas=page.getByTestId('free-play')
    await canvas.waitFor()
    await canvas.scrollIntoViewIfNeeded()
    const ticks=async n=>page.waitForFunction(goal=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>=goal||
      document.querySelector('.free-player')?.dataset.phase==='won',n+Number(await canvas.getAttribute('data-tick')))
    await ticks(4)
    const scores=[]
    for(const [x,y,n] of taps){
      const box=await canvas.boundingBox()
      await canvas.tap({position:{x:box.width*x/960,y:box.height*y/540}})
      await ticks(n)
      scores.push(Number((await page.getByTestId('free-score').innerText()).trim()))
    }
    const phase=await page.locator('.free-player').getAttribute('data-phase')
    console.log(name,phase,scores)
    await page.screenshot({path:dir+name+'-offline-390.png',fullPage:true})
    assert.deepEqual(errors,[])
    assert.equal(phase,'won')
    assert(scores.at(-1)>1000)
    report.push({name,phase,scores})
    await page.close()
  }
  writeFileSync(dir+'touch-offline.json',JSON.stringify(report,null,2))
}finally{await b.close()}
