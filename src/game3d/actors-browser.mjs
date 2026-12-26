// Validate the posed geometry in an actual WebGL2 context. Render with
// SwiftShader by default so that the test also works on a headless builder.
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {hardwareLaunch,physicalGPU,stats} from '../../scripts/arena-hardware.mjs'

const bundle=buildSync({bundle:true,write:false,format:'iife',globalName:'api',stdin:{resolveDir:process.cwd(),contents:`
  export {actorPool} from './src/game3d/actorRig'
  export {Scene,PerspectiveCamera,WebGLRenderer,Color} from 'three'
`}}).outputFiles[0].text
const hardware=process.argv.includes('--hardware')
const browser=await chromium.launch(hardware?hardwareLaunch:{args:['--enable-unsafe-swiftshader']})
try{
  const errors=[]
  const page=await browser.newPage({viewport:{width:1536,height:480},offline:true})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.setContent('<body style="margin:0"><canvas></canvas></body>')
  await page.addScriptTag({content:bundle})
  await page.evaluate(()=>{
    const {actorPool,Scene,PerspectiveCamera,WebGLRenderer,Color}=window.api
    const device=new WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,preserveDrawingBuffer:true})
    device.setSize(innerWidth,innerHeight)
    const scene=new Scene(),camera=new PerspectiveCamera(26,innerWidth/innerHeight,.1,200)
    scene.background=new Color(0x182139)
    camera.position.set(0,22,110)
    camera.lookAt(0,16,0)
    const cast=actorPool(scene)
    const colors=[0xff8433,0x3ba8df,0xffd24f,0x9875ff,0x9e2821,0xe24e75,0xff6262]
    const shapes=['knight','scout','robot','guard','beast','boss','drone']
    window.draw=t=>{
      cast.begin()
      for(const [i,shape] of shapes.entries()){
        const actor=cast.draw(shape,colors[i],t,{speed:i===0||i===4?.85:0,weapon:i===3?'blaster':undefined,attack:i===3?.82:0,interact:i===1})
        actor.position.set((i-3)*22,0,0)
        actor.rotation.y=Math.atan2((3-i)*22,110)+.38
        actor.scale.setScalar(shape==='drone'?.67:1)
        if(shape==='drone')actor.position.y=6
      }
      device.render(scene,camera)
    }
    window.device=device
    window.release=()=>{cast.dispose();device.render(scene,camera)}
    window.draw(.56)
  })
  if(hardware)console.log(await page.locator('canvas').evaluate(physicalGPU))
  if(process.argv.includes('--capture')){
    mkdirSync('.tmp/actors',{recursive:true})
    await page.screenshot({path:'.tmp/actors/roster.png'})
  }
  const results=await page.evaluate(async frames=>{
    const dt=[]
    let previous=0
    for(let i=-2;i<frames;i++){
      const now=await new Promise(requestAnimationFrame)
      window.draw(.8+i/60)
      if(i>=0)dt.push(now-previous)
      previous=now
    }
    const {calls,triangles}=window.device.info.render
    const gl=window.device.getContext()
    const pixels=new Uint8Array(innerWidth*innerHeight*4)
    gl.readPixels(0,0,innerWidth,innerHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
    const counts=Array(7).fill(0)
    for(let i=0;i<pixels.length;i+=4){
      if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>85)counts[Math.floor(i/4%innerWidth*7/innerWidth)]++
    }
    const err=gl.getError()
    window.release()
    const memory={...window.device.info.memory}
    window.device.dispose()
    return {calls,triangles,err,memory,counts,dt}
  },hardware?100:3)
  assert.deepEqual(errors,[])
  assert.equal(results.err,0)
  assert.equal(results.calls,8)
  assert.ok(results.triangles>16000&&results.triangles<58000)
  assert.ok(results.counts.every(n=>n>4000),'Missing character '+results.counts)
  assert.equal(results.memory.geometries,0)
  assert.equal(results.memory.textures,0)
  console.log({...results,dt:stats(results.dt)})
}finally{await browser.close()}
