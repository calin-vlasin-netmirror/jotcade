// Run in a secure loopback Chromium context with no network. Verify the
// native WebGL scene first, then try the optional Ultra presentation path.
import {build} from 'esbuild'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {resolve} from 'node:path'

const out=resolve('.tmp/arena-renderer')
mkdirSync(out,{recursive:true})
const src=`
import * as T from 'three'
import {defaultArena} from '../spec'
import {createArena} from '../units'
import {spellFx} from './spellfx'
import {gpuResolve,resolveShader} from './gpuResolve'
window.resolveShader=resolveShader
import {lighting} from './lighting'
import {elevation} from './climate'

const canvas=document.querySelector('canvas')
const engine=new T.WebGLRenderer({canvas,preserveDrawingBuffer:true})
canvas.addEventListener('webglcontextlost',()=>console.error('WebGL context lost'))
engine.setSize(640,360)
const scene=new T.Scene(),camera=new T.OrthographicCamera(-180,180,101.25,-101.25,1,1800)
const center={x:500,y:500}
camera.position.set(500,620,990)
camera.lookAt(500,0,500)
camera.updateProjectionMatrix()
const spec={...defaultArena(),theme:'ice',art:{style:'cinematic',palette:'#4acfff',intensity:69,landscape:'highlands'}}
const state=createArena(spec,5)
const ground=new T.PlaneGeometry(500,500,50,50).rotateX(-Math.PI/2)
const pos=ground.getAttribute('position')
for(let i=0;i<pos.count;i++)pos.setY(i,elevation(500+pos.getX(i),500+pos.getZ(i),spec)-.2)
ground.computeVertexNormals()
const floor=new T.Mesh(ground,new T.MeshStandardMaterial({color:0x5c7183}))
floor.position.set(500,0,500);floor.receiveShadow=true
scene.add(floor)
const effects=spellFx(scene),light=lighting(engine,scene,'High')
const resolve=gpuResolve(canvas)
state.effects=['meteor','frost','death','attack','dash','mend'].map((kind,i)=>({
  x:403+(i%3)*98,y:455+Math.floor(i/3)*97,from:{x:407,y:559},radius:38,kind,ttl:6,team:i%2,
}))
window.frame=(t,active)=>{
  state.tick=t
  for(const effect of state.effects)effect.ttl=Math.max(0,(effect.kind==='attack'?3:6)-t)
  if(t>6)state.effects=[]
  effects.show(state,.42,center,200)
  light.render(state,camera,center,.42,4)
  const result=resolve?.present(active)
  return Boolean(result)
}
window.clean=()=>{
  effects.dispose();light.dispose();resolve?.dispose()
  floor.material.dispose();ground.dispose();scene.remove(floor)
  return [engine.info.memory.textures,engine.info.memory.geometries,document.querySelectorAll('canvas').length]
}
`
const bundle=await build({stdin:{contents:src,resolveDir:resolve('src/arena/frostveil')},bundle:true,write:false,format:'iife'})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--enable-unsafe-webgpu']})
try{
  const page=await browser.newPage({viewport:{width:640,height:360}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/validation error|WGSL|shader error/i.test(m.text()))errors.push(m.text())})
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<style>body{margin:0}</style><canvas></canvas>'}))
  await page.goto('https://localhost/')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  assert.equal(await page.evaluate(()=>window.frame(0,false)),false)
  const before=await page.screenshot({path:resolve(out,'first.jpg')})
  const gpu=await page.evaluate(async()=>{
    const adapter=await navigator.gpu?.requestAdapter()
    if(!adapter)return 'unavailable'
    const d=await adapter.requestDevice()
    const module=d.createShaderModule({code:window.resolveShader})
    const info=await module.getCompilationInfo()
    for(const m of info.messages)if(m.type==='error')throw new Error(m.message)
    await d.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vertex'},
      fragment:{module,entryPoint:'pixel',targets:[{format:navigator.gpu.getPreferredCanvasFormat()}]}})
    d.destroy()
    return adapter.info?.isFallbackAdapter||adapter.info?.architecture==='swiftshader'?'software':'native'
  })
  if(gpu==='native')await page.waitForFunction(()=>window.frame(2,true),null,{timeout:10000})
  else assert.equal(await page.evaluate(()=>window.frame(2,true)),false)
  const impact=await page.screenshot({path:resolve(out,'impact.jpg')})
  assert(impact.length>3000)
  assert(!before.equals(impact))
  assert.equal(await page.evaluate(()=>window.frame(15,false)),false)
  await page.screenshot({path:resolve(out,'scorch.jpg')})
  assert.deepEqual(await page.evaluate(()=>window.clean()),[0,0,1])
  assert.deepEqual(errors,[])
  console.log('Combat graphics, WebGL2 fallback and resource cleanup passed. WebGPU resolve:',gpu==='native'?'verified':gpu==='software'?'WGSL compiled on software adapter, hardware pass skipped':'no adapter')
}finally{await browser.close()}
