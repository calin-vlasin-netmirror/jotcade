import {buildSync} from 'esbuild'
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
const js=buildSync({stdin:{resolveDir:process.cwd(),contents:`
import {createFree,packFree} from './src/creative/free/game'
import {relay} from './src/creative/free/relay'
import {colorReader,drawFlat} from './src/creative/free/drawing'
const game=createFree(relay,'',undefined,true)
const color=colorReader(),brush=document.querySelector('canvas').getContext('2d')
window.sample=(tick)=>{
  while(game.state.tick<tick&&game.state.status==='running')game.step(packFree(0),packFree(20))
  const frame=game.frame()
  const calls=drawFlat(brush,frame.commands,color)
  return {calls,level:game.snapshot().level??1,status:game.state.status}
}
`},bundle:true,write:false,format:'iife'}).outputFiles[0].text
const browser=await chromium.launch({headless:true})
mkdirSync('.tmp',{recursive:true})
try{
  for(const width of [960,375]){
    const page=await browser.newPage({viewport:{width,height:Math.ceil(width*9/16)}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.setContent('<style>body{margin:0}canvas{display:block;width:100%;height:auto}</style><canvas width="960" height="540"></canvas>')
    await page.addScriptTag({content:js})
    for(const [tick,stage] of [[0,1],[36,1],[143,2],[245,3],[320,3]]){
      const frame=await page.evaluate(t=>window.sample(t),tick)
      assert.ok(frame.calls>70&&frame.calls<=600)
      assert.equal(frame.level,stage)
      assert.equal(frame.status,tick===320?'won':'running')
      await page.screenshot({path:'.tmp/relay-'+width+'-'+tick+'.png'})
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log('Pulse Relay passed desktop and mobile viewport canvas checks in Chromium.')
}finally{await browser.close()}
