import {buildSync} from 'esbuild'
import {existsSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('@playwright/test')
const out='local-report/tide-foundry'
mkdirSync(out,{recursive:true})
const js=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {tideFoundry} from './src/creative/free/tideFoundry'
  import {createFree,packFree} from './src/creative/free/game'
  import {freeRenderer} from './src/creative/free/render'
  const canvas=document.querySelector('canvas')
  const view=freeRenderer(canvas,'2d',false,undefined,tideFoundry)
  window.run=()=>{
    const game=createFree(tideFoundry)
    const timings=[]
    for(let tick=0;tick<180;tick++){
      const start=performance.now()
      const key=tick===8||tick===18||tick===58||tick===68?16:tick===28||tick===78?32:tick===38||tick===88?64:0
      game.step(canvas.clientWidth<500&&key?packFree(128,key===16?182:key===32?480:778,449):packFree(key))
      view.draw(game.frame())
      timings.push(performance.now()-start)
    }
    const restored=createFree(tideFoundry,'',JSON.parse(JSON.stringify(game.snapshot())))
    const score=restored.state.score
    const identical=JSON.stringify(restored.frame())===JSON.stringify(game.frame())
    for(const mask of [16,0,16,0,32,0,64])restored.step(packFree(mask))
    return {score,status:restored.state.status,identical,p95ms:timings.sort((a,b)=>a-b)[170]}
  }
`},bundle:true,format:'iife',define:{'import.meta.env.MODE':'"test"'},write:false}).outputFiles[0].text
const browser=await chromium.launch({headless:true,...(process.env.JOTCADE_CHROME?{channel:'chrome'}:{})})
try{
  for(const width of [960,390]){
    const page=await browser.newPage({viewport:{width,height:Math.ceil(width*9/16)}})
    const errors=[]
    page.on('pageerror',e=>errors.push(String(e)))
    await page.setContent('<style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>')
    await page.addScriptTag({content:js})
    const result=await page.evaluate(()=>window.run())
    assert.equal(result.score,200)
    assert.equal(result.status,'won')
    assert.equal(result.identical,true)
    assert.deepEqual(errors,[])
    await page.screenshot({path:out+'/'+width+'.png'})
    console.log(width,result)
    await page.close()
  }
}finally{await browser.close()}
