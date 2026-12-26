// Flat surfaces at a grazing angle reveal incorrect depth reconstruction as
// horizontal bands. Exercise real GPU shaders, temporal re-projection, resize,
// HUD isolation and complete teardown. This test never needs a live API.
import {chromium} from 'playwright'
import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'
import {hardwareLaunch,physicalGPU} from '../../scripts/arena-hardware.mjs'

const hardware=process.argv.includes('--hardware')
const source=buildSync({bundle:true,write:false,format:'iife',globalName:'checks',
  stdin:{resolveDir:process.cwd(),contents:`
  export * as T from 'three'
  export {createFilm} from './src/graphics/film'
  export {cinematic} from './src/graphics/cinematic'
  export {setGraphicsLevel} from './src/graphics/preferences'
  `}}).outputFiles[0].text
const browser=await chromium.launch(hardware?hardwareLaunch:{args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID/.test(m.text()))errors.push(m.text())})
  await page.setContent('<canvas></canvas>')
  await page.addScriptTag({content:source})
  const result=await page.evaluate(()=>{
    const {T,createFilm,cinematic,setGraphicsLevel}=window.checks
    const canvas=document.querySelector('canvas')
    const renderer=new T.WebGLRenderer({canvas,preserveDrawingBuffer:true})
    const gl=renderer.getContext()
    if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('Test requires half-float render targets')
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1.66,.04,500)
    camera.position.set(0,2.5,5)
    camera.lookAt(0,0,0)
    const floor=new T.Mesh(new T.PlaneGeometry(250,250),new T.MeshBasicMaterial({color:0x979797}))
    floor.rotation.x=-Math.PI/2
    scene.add(floor)
    const proj=camera.projectionMatrix.clone(),inv=camera.projectionMatrixInverse.clone()
    const results=[]
    for(const ultra of [false,true]){
      const fx=createFilm(renderer,{ultra,arena:false})
      for(const [w,h] of [[320,192],[445,271]]){
        renderer.setSize(w,h,false)
        camera.position.x=.5
        for(let i=0;i<9;i++){
          camera.position.x+=.025
          fx.render(scene,camera)
          if(!proj.equals(camera.projectionMatrix)||!inv.equals(camera.projectionMatrixInverse))throw Error('Lens not restored')
        }
        const count=Math.floor(h*.65),pixels=new Uint8Array(4*count)
        gl.readPixels(Math.floor(w/2),2,1,count,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        const values=pixels.filter((_,i)=>i%4===0)
        results.push({ultra,w,min:Math.min(...values),max:Math.max(...values)})
        floor.material.color.set(0x367ae4)
        fx.render(scene,camera)
        const now=new Uint8Array(4)
        gl.readPixels(154,42,1,1,gl.RGBA,gl.UNSIGNED_BYTE,now)
        if(now[2]-now[0]<125)throw Error('Stale colour after a cut')
        floor.material.color.set(0x979797)
      }
      fx.dispose()
    }
    setGraphicsLevel('Ultra')
    const has=renderer.extensions.has
    renderer.extensions.has=key=>key==='EXT_color_buffer_float'?false:has.call(renderer.extensions,key)
    const fallback=cinematic(renderer,{poster:false,compact:false})
    fallback.render(scene,camera)
    const direct=canvas.dataset.film
    fallback.dispose()
    floor.geometry.dispose()
    floor.material.dispose()
    const memory={...renderer.info.memory}
    const error=gl.getError()
    renderer.dispose()
    return {results,direct,memory,error}
  })
  if(hardware)console.log(await page.locator('canvas').evaluate(physicalGPU))
  assert.deepEqual(errors,[])
  console.log(result)
  assert.equal(result.error,0)
  assert.equal(result.direct,'Direct')
  assert.deepEqual(result.memory,{textures:0,geometries:0})
  for(const v of result.results)assert(v.min>105&&v.max-v.min<=3,'Occlusion bands on a flat surface')
}finally{await browser.close()}
