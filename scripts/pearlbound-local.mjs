// Portable, local render and input replay test. --write-cover refreshes only
// the public-facing still from the live 2D renderer. No hand-painted overlays.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU,stats} from './arena-hardware.mjs'

const dir='local-report/pearlbound'
mkdirSync(dir,{recursive:true})
const native=process.argv.includes('--hardware')
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {pearlbound} from './src/creative/free/pearlbound'
  import {createFree,packFree} from './src/creative/free/game'
  import {freeRenderer} from './src/creative/free/render'
  import {inputs} from './src/creative/interactions'
  const canvas=document.querySelector('canvas')
  const view=freeRenderer(canvas,'2d',false,undefined,pearlbound)
  let game=createFree(pearlbound)
  const render=()=>view.draw(game.frame())
  window.resetDive=()=>{game=createFree(pearlbound);render()}
  window.advance=actions=>{
    for(const {bits,duration} of inputs(actions)){
      for(let n=0;n<duration&&game.state.status==='running';n++)game.step(bits)
    }
    render()
    return {...game.state,calls:canvas.dataset.drawCalls}
  }
  window.measure=async()=>{
    const graph=JSON.parse(pearlbound.scripts[1].source.split('\\n')[0].slice('// @jotcade-composition-v1 '.length))
    const route=inputs(graph.tests[3].actions)
    game=createFree(pearlbound)
    let peak=0
    const samples=[]
    for(const {bits,duration} of route){
      for(let n=0;n<duration&&game.state.status==='running';n++){
        await new Promise(requestAnimationFrame)
        const at=performance.now()
        game.step(bits)
        const frame=game.frame()
        view.draw(frame)
        const ms=performance.now()-at
        if(game.state.tick>20)samples.push(ms)
        peak=Math.max(peak,frame.commands.length)
      }
    }
    return {peak,samples,...game.state}
  }
  window.webP=()=>{
    const dst=document.createElement('canvas')
    dst.width=640;dst.height=360
    const ctx=dst.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(canvas,0,0,640,360)
    return dst.toDataURL('image/webp',.88)
  }
  canvas.addEventListener('pointerdown',ev=>{
    const point=canvas.getBoundingClientRect()
    game.step(packFree(128,(ev.clientX-point.left)*960/point.width,(ev.clientY-point.top)*540/point.height))
    render()
  })
  render()
`},bundle:true,format:'iife',write:false,platform:'browser',define:{'import.meta.env':'{"MODE":"portable","SSR":false}'}})
const font=readFileSync('node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2').toString('base64')
const report=[]
const browser=await chromium.launch(native?hardwareLaunch:{})
try{
  for(const width of [1280,320]){
    const height=width*9/16
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<640,deviceScaleFactor:width<640?2:1})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',route=>route.abort())
    await page.setContent('<style>@font-face{font-family:"DM Sans Variable";font-weight:100 900;src:url(data:font/woff2;base64,'+font+') format("woff2")}body{margin:0}canvas{display:block;width:100vw;aspect-ratio:16/9}</style><canvas></canvas>')
    await page.evaluate(()=>document.fonts.load('700 24px "DM Sans Variable"').then(()=>true))
    const gpu=native?await page.evaluate(`(${physicalGPU})(document.createElement('canvas'))`):'default'
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const step=seq=>page.evaluate(actions=>window.advance(actions),seq)
    const snap=id=>page.locator('canvas').screenshot({path:dir+'/'+id+'-'+width+'.png'})
    const start=await step('wait 2')
    assert(start.calls>300&&start.calls<=600)
    await snap('start')
    if(width===1280&&process.argv.includes('--write-cover')){
      const src=await page.evaluate(()=>window.webP())
      assert(src.startsWith('data:image/webp;base64,'))
      const bytes=Buffer.from(src.split(',')[1],'base64')
      assert.ok(bytes.byteLength<105000)
      writeFileSync('src/creative/free/pearlbound-cover.webp',bytes)
    }
    const tap=async(x,y,n)=>{
      const px=x*width/960,py=y*height/540
      if(width<640)await page.touchscreen.tap(px,py)
      else await page.mouse.click(px,py)
      return step('wait '+n)
    }
    assert.equal((await tap(160,155,50)).score,50)
    await snap('pearl')
    await tap(216,389,41)
    await tap(480,401,45)
    await snap('strand')
    assert((await tap(480,100,53)).score>=900)
    await tap(744,389,62)
    await tap(800,155,46)
    const end=await tap(480,100,60)
    assert.equal(end.status,'won')
    await snap('win')
    await page.evaluate(()=>window.resetDive())
    await step('down+a 14')
    await snap('boost')
    const run=await page.evaluate(()=>window.measure())
    assert.equal(run.status,'won')
    assert.deepEqual(errors,[])
    const summary={width,gpu,peak:run.peak,tick:run.tick,score:run.score,cpuMs:stats(run.samples)}
    console.log(summary)
    report.push(summary)
    await page.close()
  }
  writeFileSync(dir+(native?'/hardware.json':'/browser.json'),JSON.stringify(report,null,2))
}finally{await browser.close()}
