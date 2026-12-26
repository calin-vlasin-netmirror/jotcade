import {buildSync} from 'esbuild'
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'

const script=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {createFree,packFree} from './src/creative/free/game'
  import {expeditionDrive as p} from './src/creative/free/expeditionDrive'
  import {freeRenderer} from './src/creative/free/render'
  import {setDirection,artStyles} from './src/graphicsDirector'
  const canvas=document.querySelector('canvas')
  const view=freeRenderer(canvas,'3d',false,undefined,window.neon?setDirection(p,artStyles[0]):p)
  const sim=createFree(p)
  window.sample=tick=>{
    while(sim.state.tick<tick&&sim.state.status==='running'){
      const n=sim.state.tick
      sim.step(packFree(n===0||n===36?32:n<=35?4:n===64?64:16))
    }
    view.resize()
    const frame=sim.frame()
    view.draw(frame)
    return {tick:frame.tick,status:frame.status,score:frame.score,draws:frame.commands.length,
      triangles:Number(canvas.dataset.triangles),calls:Number(canvas.dataset.drawCalls)}
  }
  window.release=()=>view.dispose()
`},bundle:true,write:false,format:'iife'}).outputFiles[0].text
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
mkdirSync('.tmp',{recursive:true})
try{
  for(const [width,neon] of [[960,false],[390,false],[960,true]]){
    const page=await browser.newPage({viewport:{width,height:Math.ceil(width*9/16)}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.setContent('<style>body{margin:0}canvas{display:block;width:100%;height:auto}</style><canvas width="960" height="540"></canvas>')
    await page.evaluate(v=>window.neon=v,neon)
    await page.addScriptTag({content:script})
    for(const tick of [0,20,42,80,285,530]){
      const result=await page.evaluate(n=>window.sample(n),tick)
      assert.ok(result.draws>=95&&result.draws<=600)
      assert.ok(result.calls>0&&result.triangles>0)
      assert.equal(result.status,tick===530?'won':'running')
      if(tick===530)assert.equal(result.score,990)
      await page.screenshot({path:'.tmp/duskline-'+(neon?'neon-':'')+width+'-'+tick+'.png'})
      console.log(width,result)
    }
    await page.evaluate(()=>window.release())
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
