import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {chromium} from 'playwright'

const dir='local-report/quality/'
const root=dir+'showcase/'
const url=pathToFileURL(root+'index.html')
const games=JSON.parse(readFileSync(root+'games.json','utf8'))
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const errors=[],report=[]
async function launch(width,height){
  const page=await browser.newPage({viewport:{width,height},offline:true,serviceWorkers:'block'})
  page.setDefaultTimeout(18000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,180))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('External request '+new URL(r.url()).hostname)})
  return page
}
try{
  for(const width of [1440,390,320]){
    const page=await launch(width,width===1440?930:820)
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText(){throw Error('clipboard denied')}}}))
    await page.goto(url.href)
    await page.evaluate(()=>Promise.all([...document.images].map(i=>{i.loading='eager';return i.decode()})))
    assert.equal(await page.locator('.games article').count(),games.length)
    for(const path of await page.locator('a[href]').evaluateAll(links=>links.map(a=>a.getAttribute('href')))){
      if(path.startsWith('https://')||path.startsWith('#'))continue
      assert(!path.includes('..')&&existsSync(root+path))
    }
    await page.screenshot({path:dir+'overview-'+width+'.png'})
    for(const f of ['2d','3d','all']){
      await page.locator('[data-filter="'+f+'"]').click()
      assert.equal(await page.locator('article:visible').count(),games.filter(g=>f==='all'||f===g.format).length)
    }
    for(const i of await page.locator('input[type=range]').all()){
      await i.focus()
      await i.press('End')
      assert.equal(await i.evaluate(el=>document.getElementById(el.getAttribute('aria-controls')).style.getPropertyValue('--cut')),'100%')
    }
    await page.evaluate(()=>{for(const d of document.querySelectorAll('details'))d.open=true})
    const copy=page.getByRole('button',{name:'Copiază promptul'}).first()
    await copy.click()
    assert(await page.locator('textarea').first().evaluate(e=>e.selectionStart===0&&e.selectionEnd===e.value.length&&e.value.length>64))
    assert.equal(await page.locator('a[download][href$=".jotcade.json"]').count(),games.length)
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('video')).every(v=>v.readyState>=1))
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    await page.close()
  }
  if(!process.argv.includes('--layout-only')){
    for(const game of games){
      const page=await launch(1240,800)
      await page.goto(new URL(game.name+'.html',url).href)
      await page.getByRole('button',{name:'Play game'}).click()
      const canvas=page.getByTestId('free-play')
      await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>2)
      assert(Number(await canvas.getAttribute('data-draw-calls'))>0)
      const device=await page.evaluate(()=>document.querySelector('.free-player')?.dataset.phase)
      assert.equal(device,'running')
      if(['relay','smith','harbor','station','beacon','runes','orbit','lanterns','orchard','tide'].includes(game.name)){
        // Let the actual simulation read each press/release, including on
        // slow software GPUs. Keyboard and pointer events remain native.
        const turns=async(count)=>{
          const start=Number(await canvas.getAttribute('data-tick'))
          await page.waitForFunction(n=>document.querySelector('.free-player')?.dataset.phase!=='running'||
            Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>=n,start+count)
        }
        for(const item of game.proof.split(';')){
          const [k,x,y]=item.split(' ')
          if(k==='tap'){
            const rect=await canvas.boundingBox()
            await page.mouse.move(rect.x+rect.width*Number(x)/960,rect.y+rect.height*Number(y)/540)
            await page.mouse.down()
            await turns(1)
            await page.mouse.up()
          }else{
            const keys=k.split('+').map(key=>({a:'Space',b:'e',c:'q',up:'ArrowUp',left:'ArrowLeft',right:'ArrowRight',down:'ArrowDown'})[key])
            assert(keys.every(Boolean))
            for(const key of keys)await page.keyboard.down(key)
            await turns(Number(x??1))
            for(const key of keys)await page.keyboard.up(key)
          }
          await turns(2)
        }
        await page.locator('.free-player[data-phase=won]').waitFor({timeout:3200})
        const expected=game.trials.find(t=>t.actual==='won').observed
        assert.equal(await page.getByTestId('free-score').textContent(),String(expected))
      }
      report.push({name:game.name,phase:await page.locator('.free-player').getAttribute('data-phase')})
      console.log(report.at(-1))
      await page.close()
    }
    writeFileSync(dir+'offline-checks.json',JSON.stringify(report,null,2))
  }
  assert.deepEqual(errors,[])
  console.log('Offline, links, images, video metadata, filters, keyboard comparisons and overflow checked.')
}catch(e){console.log(errors.slice(0,3));throw e}
finally{await browser.close()}
