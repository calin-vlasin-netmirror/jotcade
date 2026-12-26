import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {copyFileSync,existsSync,mkdirSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'

// Replay the accepted live games through the actual browser player without
// contacting staging or the provider. The clock advances only between inputs.
const cases=[['stars',3],['catch-final',5],['shooter-final',3]]
mkdirSync('.tmp',{recursive:true})
const files=cases.map(([name])=>{
  const file='.tmp/check-'+name+'.json'
  copyFileSync('server/fixtures/2d/'+name+'.json',file)
  execFileSync(process.execPath,['scripts/world-replay.mjs',file],{stdio:'inherit',windowsHide:true})
  return file
})
execFileSync(process.execPath,['scripts/world-showcase.mjs','--test',...files],{stdio:'inherit',windowsHide:true})
if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const browser=await chromium.launch()
const keys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyX']
const masks='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
try{
  for (const [run,expected] of cases){
    const {title}=JSON.parse(readFileSync('.tmp/check-'+run+'.json'))
    const {tick,tape,score}=JSON.parse(readFileSync('.tmp/check-'+run+'.tape.json'))
    assert.equal(score,expected)
    const page=await browser.newPage({offline:true})
    page.setDefaultTimeout(15000)
    const start=Date.now()
    await page.clock.install({time:new Date(start)})
    await page.goto(pathToFileURL('.tmp/jotcade-games.html').href)
    const click=async name=>page.getByRole('button',{name,exact:true}).click()
    await click(title)
    await page.clock.pauseAt(new Date(start+60000))
    await click('Play now')
    await page.getByRole('button',{name:'Pause',exact:true}).waitFor()
    const current=()=>page.evaluate(()=>Number(document.querySelector('[data-testid=game]')?.dataset.tick))
    assert.equal(await current(),0)
    let held=0
    for(let i=0;i<tape.length;i++){
      const mask=masks.indexOf(tape[i])
      for(let k=0;k<6;k++)if((held^mask)&(1<<k)){
        if(mask&(1<<k))await page.keyboard.down(keys[k])
        else await page.keyboard.up(keys[k])
      }
      held=mask
      let t=i
      for(let m=0;m<10&&t===i;m++){
        await page.clock.runFor(16)
        t=await current()
      }
      assert.equal(t,i+1)
    }
    await page.getByText('You win!',{exact:true}).waitFor()
    assert.equal(await page.locator('.final-score strong').innerText(),String(score))
    await page.screenshot({path:'.tmp/verified-win-'+run+'.png'})
    console.log('Won offline with keyboard in real Chromium worker',title,score,tick)
    await page.close()
  }
}finally{await browser.close()}
