import {buildSync} from 'esbuild'
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'

// Run the display path in genuine WebGL, independently of server replay tests.
const script=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {createFree,packFree} from './src/creative/free/game'
  import {physicsDemo} from './src/creative/free/physicsDemo'
  import {freeRenderer} from './src/creative/free/render'
  const canvas=document.querySelector('canvas')
  const view=freeRenderer(canvas,'3d',false,undefined,physicsDemo)
  const sim=createFree(physicsDemo)
  window.sample=tick=>{
    const shots=[0,-1.75,1.75,-2.5,0,2.5,-2.5,0,2.5]
    while(sim.state.tick<tick&&sim.state.status==='running'){
      const i=sim.state.tick
      const target=shots[i/48]
      sim.step(target===undefined?packFree(0):packFree(128,480+40*target,265))
    }
    view.resize()
    const frame=sim.frame()
    view.draw(frame)
    return {tick:frame.tick,status:frame.status,score:frame.score,draws:frame.commands.length,stage:sim.snapshot().level??1}
  }
  window.release=()=>view.dispose()
`},bundle:true,write:false,format:'iife'}).outputFiles[0].text
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
mkdirSync('.tmp',{recursive:true})
try{
  for(const width of [960,375]){
    const page=await browser.newPage({viewport:{width,height:Math.ceil(width*9/16)}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.setContent('<style>body{margin:0}canvas{display:block;width:100%;height:auto}</style><canvas width="960" height="540"></canvas>')
    await page.addScriptTag({content:script})
    const stages=new Set()
    for(const tick of [0,10,17,23,48,68,144,205,440]){
      const result=await page.evaluate(n=>window.sample(n),tick)
      stages.add(result.stage)
      assert.ok(result.draws>=100&&result.draws<=600)
      await page.screenshot({path:'.tmp/lantern-'+width+'-'+tick+'.png'})
      if(tick===440){
        assert.equal(result.status,'won')
        assert.ok(result.score>=1200)
        console.log(width,result)
      }
    }
    assert.equal(await page.locator('canvas').getAttribute('data-renderer'),'three')
    assert.deepEqual(Array.from(stages),[1,2,3])
    assert.deepEqual(errors,[])
    await page.evaluate(()=>window.release())
    await page.close()
  }
  console.log('Lantern Strike passed WebGL desktop and mobile viewport checks.')
}finally{await browser.close()}
