// Standalone renderer validation, without sockets. Run in addition to room tests.
// Synthetic full snapshots deliberately recreate all objects on each delivery.
import {build} from 'esbuild'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {resolve} from 'node:path'

const out=resolve('.tmp/online-field')
mkdirSync(out,{recursive:true})
const src=`
import {createRoot} from 'react-dom/client'
import OnlineField from './OnlineField'
import {initializeRoom,ARENA_ENGINE} from '../net/protocol'
import {viewArena} from '../world'
import {stepArena} from '../simulation'
import {frostSpec} from './spec'
import '../ui/arena.css'

const root=createRoot(document.querySelector('#root'))
const state=initializeRoom(frostSpec,7,{0:'vaeli',5:'tharro'},ARENA_ENGINE)
const controls={current:null},feed={current:null}
window.burst=()=>{
  const stale=structuredClone(viewArena(state))
  for(let i=0;i<3;i++){stepArena(state);feed.current.receive(structuredClone(viewArena(state)))}
  feed.current.receive(stale)
  return state.tick
}
const audit=window.audit={orders:[],fallback:0,controls,feed}
window.show=(seat,ticks=0,blocked=false)=>{
  for(let i=0;i<ticks;i++)stepArena(state)
  root.render(<OnlineField key={seat??'watch'} room="BEADABCDAAAA" state={structuredClone(viewArena(state,seat==null?undefined:seat<5?0:1))}
    controls={controls} feed={feed} seat={seat} blocked={blocked} send={input=>audit.orders.push(input)}
    muted={true} aim={()=>{}} fallback={()=>audit.fallback++}/>)
  return state.tick
}
window.cleanup=()=>root.unmount()
window.play=(seat)=>setInterval(()=>window.show(seat,1),1000/(state.hz??10))
`
const bundle=await build({stdin:{contents:src,loader:'tsx',resolveDir:resolve('src/arena/frostveil')},bundle:true,write:false,
  outdir:out,format:'iife',jsx:'automatic',loader:{'.png':'dataurl','.woff2':'dataurl','.wav':'dataurl'},
  define:{'process.env.NODE_ENV':'"production"','import.meta.env.MODE':'"test"'}})
const source=ext=>bundle.outputFiles.find(f=>f.path.endsWith(ext)).text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1060,height:650}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',m=>{if(/GL_INVALID|shader error/i.test(m.text()))errors.push(m.text())})
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',
    body:'<style>body{margin:0}</style><div class="rf"><div id="root" class="rf-field" style="height:550px;width:1024px"></div></div>'}))
  await page.goto('https://localhost/')
  await page.evaluate(()=>localStorage.setItem('jotcade.frostveil.quality','Low'))
  await page.addStyleTag({content:source('.css')})
  await page.addScriptTag({content:source('.js')})
  const board=page.getByTestId('arena-board')
  const canvas=page.getByTestId('arena-3d-canvas')
  let tick=0
  const display=async(seat,steps,blocked=false)=>{
    tick=await page.evaluate(args=>window.show(...args),[seat,steps,blocked])
    await page.waitForFunction(({seat,tick})=>{
      const c=document.querySelector('[data-testid=arena-3d-canvas]')
      return c?.dataset.seat===String(seat??'observer')&&Number(c.dataset.tick)===tick&&Number(c.dataset.drawCalls)>0
    },{seat,tick})
  }
  if(process.argv.includes('--performance')){
    // Full authoritative frames in one tab. The simulation here is a fixture
    // and consumes CPU on this same renderer thread. No network latency.
    for(const [seat,width,height] of [[0,1280,720],[5,390,844]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>{
        const board=document.querySelector('#root')
        board.style.width='100vw'
        board.style.height='calc(100dvh - 186px)'
      })
      await display(seat,145)
      const result=await page.evaluate(async seat=>{
        const node=document.querySelector('[data-testid=arena-3d-canvas]')
        const gl=node.getContext('webgl2'),debug=gl.getExtension('WEBGL_debug_renderer_info')
        const renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'unknown'
        const timer=window.play(seat)
        const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
        for(let i=0;i<12;i++)await frame()
        const start=Number(node.dataset.tick),samples=[]
        let now=performance.now()
        for(let i=0;i<48;i++){await frame();const t=performance.now();samples.push(t-now);now=t}
        clearInterval(timer)
        const ticks=Number(node.dataset.tick)-start
        return {renderer,ticks,scale:node.dataset.scale,drawCalls:node.dataset.drawCalls,triangles:node.dataset.triangles,
          fps:+(48000/samples.reduce((a,b)=>a+b,0)).toFixed(2),p95:+samples.sort((a,b)=>a-b)[45].toFixed(2)}
      },seat)
      assert(result.ticks>0&&Number(result.drawCalls)>0&&result.fps>0)
      console.log(JSON.stringify({seat,width,height,...result}))
      await page.screenshot({path:resolve(out,'benchmark-'+width+'.jpg')})
    }
  }else for(const seat of [0,5,null]){
    await display(seat,10)
    const box=await board.boundingBox()
    const center={x:box.width*.5,y:box.height*.5}
    assert.equal(await board.evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)')
    await page.screenshot({path:resolve(out,String(seat??'observer')+'.jpg')})
    await board.click({position:center})
    const orders=await page.evaluate(()=>window.audit.orders)
    if(seat!==null){
      const target=orders.at(-1)?.move
      assert(target&&Math.sign(target.x-500)===(seat?1:-1)&&Math.sign(target.y-500)===(seat?-1:1))
    }else assert.equal(orders.length,2)
    await display(seat,4,true)
    await board.click({position:center})
    await page.waitForTimeout(175)
    assert.equal(await canvas.getAttribute('data-tick'),String(tick))
    assert.equal(await page.evaluate(()=>window.audit.orders.length),orders.length)
    await display(seat,17)
    assert.equal(await page.evaluate(()=>window.audit.fallback),0)
  }
  // Simulate a burst of WebSocket events without a single React commit.
  // A stale HUD render must not cause a rollback of the renderer.
  if(!process.argv.includes('--performance')){
    const expected=await page.evaluate(()=>window.burst())
    await page.waitForFunction(t=>Number(document.querySelector('[data-testid=arena-3d-canvas]')?.dataset.tick)===t,expected)
    assert.equal(expected,tick+1.5)
  }
  await canvas.dispatchEvent('webglcontextlost')
  assert.equal(await page.evaluate(()=>window.audit.fallback),1)
  await page.evaluate(()=>window.cleanup())
  assert.equal(await page.evaluate(()=>window.audit.controls.current),null)
  assert.equal(await page.evaluate(()=>window.audit.feed.current),null)
  assert.equal(await page.locator('canvas').count(),0)
  assert.deepEqual(errors,[])
  console.log(process.argv.includes('--performance')?'Synthetic rendering benchmark passed':
    'Both team cameras, click projection, spectator, overlay, frozen packets, modal guard and context loss passed')
}finally{await browser.close()}
