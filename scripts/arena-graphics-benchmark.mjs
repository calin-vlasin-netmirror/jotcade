// Standalone builds. Use identical viewports, quality and frame counts for comparisons.
// A software rasterizer result is a regression signal, not a target device FPS claim.
import {chromium} from 'playwright'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const baseline=process.argv.includes('--baseline')
const file=baseline?'.tmp/frostveil-before38.html':'Frostveil/Frostveil.html'
const quality=process.argv.includes('--high')?'High':'Low'
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const records=[]
const combat=process.argv.includes('--combat')
const root='.tmp/graphics-38/'+(baseline?'before':'after')+'-'+quality+(combat?'-combat':'')
mkdirSync(root,{recursive:true})
try{
  for(const [width,height] of [[1280,720],[390,844]]){
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(/GL_INVALID|shader error|context lost/i.test(m.text()))errors.push(m.text().slice(0,160))})
    await page.addInitScript(()=>{
      const next=crypto.getRandomValues.bind(crypto)
      crypto.getRandomValues=a=>a instanceof Uint32Array&&a.length===1?(a[0]=74,a):next(a)
      localStorage.setItem('jotcade.frostveil.muted','1')
    })
    await page.goto(pathToFileURL(resolve(file)).href)
    const click=name=>page.getByRole('button',{name,exact:true}).click()
    await click('Graphics settings')
    await click(quality)
    await page.keyboard.press('Escape')
    await click('Mid')
    const start=Date.now()
    await click('Enter battle')
    await page.waitForFunction(()=>Number(document.querySelector('.fv-match')?.dataset.tick)>=5)
    const startup=Date.now()-start
    await page.keyboard.press('a')
    if(combat)await page.waitForFunction(()=>Number(document.querySelector('.fv-match')?.dataset.tick)>=145,undefined,{timeout:75000})
    const result=await page.evaluate(async()=>{
      const gl=[...document.querySelectorAll('canvas')].map(c=>c.getContext('webgl2')).find(Boolean)
      const info=gl?.getExtension('WEBGL_debug_renderer_info')
      const renderer=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'unknown'
      const initial=Number(document.querySelector('.fv-match').dataset.tick)
      const deltas=[]
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
      for(let i=0;i<8;i++)await frame()
      let t=performance.now()
      for(let i=0;i<48;i++){await frame();let next=performance.now();deltas.push(next-t);t=next}
      const ms=deltas.reduce((a,b)=>a+b,0)
      deltas.sort((a,b)=>a-b)
      return {renderer,fps:+(deltas.length*1000/ms).toFixed(2),p95:+deltas[Math.floor(deltas.length*.95)].toFixed(1),
        ticks:Number(document.querySelector('.fv-match').dataset.tick)-initial,metrics:{...gl?.canvas.dataset}}
    })
    await page.screenshot({path:root+'/'+width+'.jpg',quality:90})
    records.push({width,height,quality,startup,...result})
    console.log(JSON.stringify(records.at(-1)))
    assert(result.ticks>0&&Number.isFinite(result.fps)&&result.fps>0)
    assert.deepEqual(errors,[])
    await page.close()
  }
  writeFileSync(root+'/measurements.json',JSON.stringify(records,null,2))
}finally{await browser.close()}
