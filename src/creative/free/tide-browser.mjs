import {buildSync} from 'esbuild'
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'

const player=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {createFree,packFree} from './src/creative/free/game'
  import {tide} from './src/creative/free/tide'
  import {colorReader,drawFlat} from './src/creative/free/drawing'
  import {localizedFrame} from './src/creative/free/rewards'
  import {creativeSound} from './src/creative/sound'
  const sim=createFree(tide),brush=document.querySelector('canvas').getContext('2d')
  const color=colorReader(),sound=creativeSound()
  let starts=0
  const start=OscillatorNode.prototype.start
  OscillatorNode.prototype.start=function(...args){starts++;return start.apply(this,args)}
  window.begin=()=>sound.unlock()
  window.closeAudio=()=>sound.close()
  window.sample=(tick,locale)=>{
    while(sim.state.tick<tick&&sim.state.status==='running')sim.step(packFree(2))
    const frame=localizedFrame(sim.frame(),locale)
    sound.arrange(frame.track,tick)
    return {status:frame.status,score:frame.score,music:frame.track.style,starts,
      labels:frame.commands.filter(c=>c.op==='text').map(c=>c.args[0]),
      draws:drawFlat(brush,frame.commands,color)}
  }
`},bundle:true,write:false,format:'iife'}).outputFiles[0].text
const browser=await chromium.launch({headless:true})
mkdirSync('.tmp',{recursive:true})
try{
  for(const width of [960,375]){
    const page=await browser.newPage({viewport:{width,height:Math.ceil(width*9/16)}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.setContent('<style>body{margin:0}canvas{display:block;width:100%;height:auto}</style><canvas width="960" height="540" onclick="window.begin()"></canvas>')
    await page.addScriptTag({content:player})
    await page.locator('canvas').click()
    let audio=0
    for(const tick of [0,18,60,111,274,353,565,700]){
      const result=await page.evaluate(t=>window.sample(t,'ro'),tick)
      assert.ok(result.draws>150&&result.draws<=600)
      if(tick===60)assert.ok(result.labels.some(t=>t.startsWith('Ține dreapta')))
      if(tick===700){
        assert.equal(result.score,420)
        assert.equal(result.status,'won')
      }
      await page.screenshot({path:'.tmp/tide-'+width+'-'+tick+'.png'})
      audio=result.starts
    }
    assert.ok(audio>0,'Expected the audio graph to emit notes after a click')
    await page.evaluate(()=>window.closeAudio())
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log('Tide Runner passed Chromium desktop/mobile canvas, labels, adaptive audio and final score checks.')
}finally{await browser.close()}
