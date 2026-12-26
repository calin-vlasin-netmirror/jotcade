// Compare cold Playground startup and real game controls against a local bundle.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {gzipSync} from 'node:zlib'
import {preview} from 'vite'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU} from './arena-hardware.mjs'

const dir=resolve(process.argv[2])
const server=await preview({configFile:false,envDir:false,logLevel:'error',build:{outDir:dir},preview:{host:'127.0.0.1',port:0}})
const origin=new URL(server.resolvedUrls.local[0]).origin
const native=process.argv.includes('--hardware')
const baseline=process.argv.includes('--baseline')
const browser=await chromium.launch(native?hardwareLaunch:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
async function sample(width){
  const page=await browser.newPage({baseURL:origin,viewport:{width,height:width<800?820:920},hasTouch:width<800,serviceWorkers:'block'})
  const errors=[],scripts=new Set(),assets=[]
  page.setDefaultTimeout(20000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    window.tasks=[]
    window.created=[]
    new PerformanceObserver(list=>{
      for(const item of list.getEntries())window.tasks.push(item.duration)
    }).observe({type:'longtask',buffered:true})
    const native=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(name,...args){
      const gl=native.call(this,name,...args)
      if(name==='webgl2'&&gl&&!window.created.includes(gl))window.created.push(gl)
      return gl
    }
    new MutationObserver(()=>{
      if(!window.first&&document.querySelector('.try-poster canvas[data-renderer]'))window.first=performance.now()
    }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-renderer']})
  })
  await page.route('**/*',route=>{
    const request=route.request(),url=new URL(request.url()),p=url.pathname
    if(request.method()!=='GET'||url.origin!==origin){
      errors.push(request.method()+' '+p)
      return route.abort()
    }
    if(p==='/api/session')return route.fulfill({json:{username:null}})
    if(p==='/api/app-releases')return route.fulfill({json:{releases:[]}})
    if(p.startsWith('/api/')){errors.push(p);return route.abort()}
    if(p.endsWith('.js'))scripts.add(p)
    if(p.endsWith('.webp'))assets.push(p)
    return route.continue()
  })
  try{
    await page.goto('/try')
    const frame=page.locator('.try-poster canvas[data-renderer]')
    await frame.waitFor()
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(250)
    const jsGzip=[...scripts].reduce((n,p)=>n+gzipSync(readFileSync(dir+p)).length,0)
    const metrics=await page.evaluate(()=>({
      firstMs:Math.round(window.first),worstTaskMs:Math.max(0,...window.tasks),
      blockingMs:window.tasks.reduce((n,t)=>n+t-50,0),contexts:window.created.length,
    }))
    const imageBytes=assets.reduce((n,p)=>n+readFileSync(dir+p).length,0)
    console.log(JSON.stringify({width,native,jsGzip,imageBytes,...metrics}))
    assert.deepEqual(errors,[])
    if(baseline)return
    assert.equal(metrics.contexts,0)
    assert.ok(jsGzip<150000)
    assert.ok(imageBytes>0&&imageBytes<180000)
    const btn=name=>page.getByRole('button',{name,exact:true})
    const snapshot=()=>frame.evaluate(c=>c.toDataURL())
    const first=await snapshot()
    await btn('Lagoon').click()
    assert.notEqual(await snapshot(),first,'Paint must change the ship')
    const repainted=await snapshot()
    await btn('90s').click()
    assert.notEqual(await snapshot(),repainted,'Time must update the clock')
    for(const name of ['Orbit','Reef','Skyline','Grove','Dunes','Aurora']){
      await btn(name).click()
      await frame.waitFor()
    }
    assert.equal(assets.filter(path=>/^\/assets\/(aurora|grove|reef|dunes|orbit|skyline)-/.test(path)).length,6,'Each world should load once')
    assert.equal(new Set(assets).size,assets.length,'Assets should not be requested twice')
    assert.equal(await page.evaluate(()=>window.created.length),0)
    await btn('Reset').click()
    assert.equal(await snapshot(),first,'Reset exactly restores the original')
    await btn('Play your version').click()
    const running=page.locator('.free-player[data-phase=running]')
    await running.waitFor()
    const board=page.getByTestId('free-play')
    if(native)console.log('Native game',await board.evaluate(physicalGPU))
    const pos=await board.boundingBox()
    const target=[pos.x+pos.width*.806,pos.y+pos.height*.73]
    if(width<800)await page.touchscreen.tap(...target)
    else await page.mouse.click(...target)
    await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-score]')?.innerText.trim())>=50)
    await btn('Stop & edit').click()
    await frame.waitFor()
    await page.waitForFunction(()=>window.created.every(gl=>gl.isContextLost()))
    await btn('Play your version').click()
    await running.waitFor()
    await board.evaluate(canvas=>canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
    await page.getByText(/Graphics context lost/).waitFor()
    await btn('Stop & edit').click()
    await frame.waitFor()
    assert.equal(await snapshot(),first)
    if(width<800){
      // Lose one image and check the fallback draws the real scene, then
      // releases its shared transient context while the editor stays open.
      const missing='**/assets/aurora-*.webp'
      await page.route(missing,route=>route.abort())
      await page.reload()
      await page.waitForFunction(()=>Number(document.querySelector('.try-poster canvas[data-renderer=three]')?.dataset.drawCalls)>0)
      await page.waitForFunction(()=>window.created.length>0&&window.created.every(gl=>gl.isContextLost()))
      await page.unroute(missing)
      // Deny WebGL completely. Editing and saving must remain available.
      await page.addInitScript(()=>{
        const original=HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext=function(name,...args){
          if(name==='webgl2')return null
          return original.call(this,name,...args)
        }
      })
      await page.reload()
      await frame.waitFor()
      await btn('Play your version').click()
      await page.getByText(/This game needs WebGL 2/).waitFor()
      await btn('Stop & edit').click()
      await btn('Orbit').click()
      await frame.waitFor()
      assert.ok(await btn('Download project').isEnabled())
      assert.ok(await btn('Sign in to save').isEnabled())
      console.log('Live fallback and graphics-unavailable recovery verified')
    }
    assert.deepEqual(errors,[])
    console.log('Preview, play, score, cleanup, loss and return verified',width)
  }finally{await page.close()}
}
try{
  await sample(1440)
  await sample(390)
}finally{
  await browser.close()
  await server.close()
}
