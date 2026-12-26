// Local WebGL2 test. No Cloudflare or OpenAI dependency.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU,stats} from './arena-hardware.mjs'

const native=process.argv.includes('--hardware')
const folder='.tmp/creative-surfaces'
mkdirSync(folder,{recursive:true})
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {Color,Scene,Vector3,WebGLRenderer,PerspectiveCamera} from 'three'
  import {materialLayer} from './src/creative/free/surfaces'
  import {surfaceKinds} from './src/creative/free/api'
  import {colorReader} from './src/creative/free/drawing'
  const colors=['#057ba8','#8fe3fa','#f9561f','#566876','#a546ff','#45aaff','#b96939','#8b7c81','#81776d','#efa562']
  const renderer=new WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(1080,496)
  renderer.setClearColor(0x132239)
  document.body.append(renderer.domElement)
  const scene=new Scene(),cam=new PerspectiveCamera(31,1080/496,.01,200)
  cam.position.set(.7,12,14.85)
  cam.lookAt(0,0,0)
  const surface=materialLayer(scene),reader=colorReader(true),sun=new Vector3(-1,3,2),horizon=new Color('#96a0db')
  const blocks=surfaceKinds.map((material,n)=>({op:'box',args:[((n%5)-2)*3.52,0,(Math.floor(n/5)-.5)*4.6,3.3,1.3,4,colors[n]],material}))
  const gl=renderer.getContext()
  window.sample=t=>{
    surface.update(blocks,reader,horizon,t,sun)
    renderer.render(scene,cam)
    return renderer.info.render.calls
  }
  window.measure=async()=>{
    let samples=[]
    const pixel=new Uint8Array(4)
    for(let tick=0;tick<65;tick++){
      await new Promise(resolve=>requestAnimationFrame(resolve))
      const start=performance.now()
      window.sample(tick/30)
      gl.readPixels(540,195,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
      if(tick>=5)samples.push(performance.now()-start)
    }
    const error=gl.getError()
    surface.dispose()
    const memory={...renderer.info.memory}
    renderer.dispose()
    return {samples,error,memory}
  }
`},bundle:true,format:'iife',write:false}).outputFiles[0].text
const browser=await chromium.launch(native?hardwareLaunch:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1080,height:496}})
  const errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>r.abort())
  await page.setContent('<style>*{margin:0}</style>')
  await page.addScriptTag({content:bundle})
  const canvas=page.locator('canvas')
  const gpu=native?await canvas.evaluate(physicalGPU):'Software'
  const name=folder+(native?'/device':'/software')
  assert.equal(await page.evaluate(()=>window.sample(0)),2)
  const start=await canvas.screenshot({path:name+'.png'})
  assert.deepEqual(errors,[])
  await page.evaluate(()=>window.sample(1))
  assert(!start.equals(await canvas.screenshot()))
  const {samples,error,memory}=await page.evaluate(()=>window.measure())
  assert.equal(error,0)
  assert.deepEqual(errors,[])
  assert.deepEqual(memory,{geometries:0,textures:0})
  const summary={gpu,drawCalls:2,includingSyncReadbackMs:stats(samples),memory}
  writeFileSync(name+'.json',JSON.stringify(summary,null,2))
  console.log(summary)
} finally {await browser.close()}
