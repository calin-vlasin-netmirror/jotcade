// Local WebGL and frame timing checks. The real binary encoder answers
// intercepted requests entirely in memory. No accounts or network required.
import {build} from 'esbuild'
import {chromium} from 'playwright'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'

const bundle=await build({bundle:true,write:false,format:'iife',globalName:'testWorld',
  stdin:{resolveDir:process.cwd(),contents:[
    "export {freeRenderer} from './src/creative/free/render'",
    "export {encodeTiles} from './src/creative/free/tileCodec'",
    "export {worldHeight} from './src/creative/free/worldTiles'",
    "export {worldDemo} from './src/creative/free/worldDemo'",
    "export {createFree} from './src/creative/free/game'",
  ].join('\n')}})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const capture=process.argv.includes('--capture')
  if(capture)mkdirSync('.tmp/terrain',{recursive:true})
  for(const compact of [false,true]){
    const w=compact?560:1088,h=compact?315:612
    const page=await browser.newPage({viewport:{width:w,height:h}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
    await page.setContent('<body style="margin:0;background:#212438"><canvas style="display:block;width:100%;height:100%"></canvas></body>')
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    await page.evaluate(()=>{
      const {freeRenderer,encodeTiles,worldHeight}=window.testWorld
      const sim=window.testWorld.createFree(window.testWorld.worldDemo)
      window.courier=()=>sim.frame()
      const canvas=document.querySelector('canvas')
      window.calls=0
      window.fetch=async(path,options)=>{
        if(path!=='/api/world/tiles')throw Error('Unexpected request')
        window.calls++
        const bytes=encodeTiles(JSON.parse(options.body))
        return new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}})
      }
      window.view=freeRenderer(canvas,'3d')
      window.stats=()=>JSON.parse(canvas.dataset.streamStats)
      window.frame=(biome,tick=0,x=16,z=32,alt=16,seed=129)=>{
        const amplitude=biome==='alpine'?38:biome==='islands'?18:22
        const y=worldHeight({biome,seed,amplitude},x,z)
        const py=Math.max(0,y)+alt
        const sky=biome==='alpine'?['#398bcc','#e2f4fb']:biome==='desert'?['#90457a','#ffdb94']:['#0e86d5','#f1f8f2']
        const commands=[
          {op:'sky',args:sky},{op:'streamWorld',args:[seed,amplitude,biome]},
          {op:'camera',args:[x,py,z,x+1,py-.61*alt-1.5,z-25,62]},
        ]
        return {tick,score:0,status:'running',commands}
      }
      window.draw=frame=>{
        const start=performance.now()
        window.view.draw(frame)
        return performance.now()-start
      }
    })
    const results=await page.evaluate(async({compact})=>{
      const {frame,draw,stats}=window
      const results=[]
      const canvas=document.querySelector('canvas')
      const gl=canvas.getContext('webgl2')
      const target=compact?9:25
      const assert=(pass,why)=>{if(!pass)throw Error(why)}
      const settle=async f=>{
        draw(f)
        const start=performance.now()
        do{
          await new Promise(resolve=>setTimeout(resolve,45))
          draw(f)
          assert(performance.now()-start<12000,'stream did not converge')
        }while(stats().active!==target||stats().pending)
      }
      // A poster paints terrain and HUD synchronously without starting a stream.
      const poster=document.createElement('canvas')
      poster.width=480;poster.height=270
      const painting=window.testWorld.freeRenderer(poster,'3d',true)
      painting.draw(frame('alpine'))
      assert(!window.calls&&+poster.dataset.triangles>1000,'static poster')
      painting.draw({tick:0,commands:[{op:'sky',args:['#996699','#884488']}]})
      assert(+poster.dataset.triangles<10,'poster scene cleanup')
      painting.dispose()
      for(const biome of ['alpine','desert','islands']){
        await settle(frame(biome))
        const times=[]
        let calls=0,tris=0
        for(let i=0;i<14;i++){
          const tick=90+i*3
          const elapsed=draw(frame(biome,tick,16+i*.45,32-i*.6))
          if(i>2)times.push(elapsed)
          calls=Math.max(calls,+canvas.dataset.drawCalls)
          tris=Math.max(tris,+canvas.dataset.triangles)
        }
        times.sort((a,b)=>a-b)
        const {renderer:s,fallback}=stats()
        assert(!fallback,'the binary stream should not fall back')
        assert(s.active===target&&s.allocations===target,'pool capacity')
        assert(s.visible>0&&s.visible<target,'frustum visibility')
        assert(s.near>0&&s.near<s.visible,'distance bands')
        assert((biome==='islands')===(s.ocean>0),'water visibility on '+biome)
        assert(s.instances>0&&s.instances<=target*72,'prop instances on '+biome)
        assert(calls<70&&tris<115000,'draw budget exceeded')
        // Sample the actual framebuffer below the horizon. A cleared frame
        // or a backdrop gradient alone cannot produce this many column changes.
        const pixels=new Uint8Array(gl.drawingBufferWidth*4)
        gl.readPixels(0,Math.floor(gl.drawingBufferHeight*.23),gl.drawingBufferWidth,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        const tones=new Set(new Uint32Array(pixels.buffer)).size
        assert(tones>12,'terrain scanline rendered flat in '+biome)
        assert(gl.getError()===gl.NO_ERROR,'WebGL error')
        results.push({biome,compact,calls,tris,tones,tiles:s.visible,near:s.near,coarse:s.coarse,props:s.instances,
          medianSubmitMs:+times[Math.floor(times.length/2)].toFixed(2),p90SubmitMs:+times[Math.floor(times.length*.9)].toFixed(2)})
      }
      const before=stats()
      await settle(frame('islands',240,72))
      const away=stats()
      await settle(frame('islands',270))
      const back=stats()
      assert(back.hits>before.hits&&away.renderer.reuses>before.renderer.reuses,'cache and pool on border crossing')
      assert(back.renderer.allocations===target,'no GPU tile reallocation')
      return results
    },{compact})
    assert.deepEqual(errors,[])
    console.table(results)
    if(capture){
      await page.evaluate(async()=>{
        const {draw,courier,stats}=window
        const f=courier()
        draw(f)
        const start=performance.now()
        while(stats().pending||stats().active<9){
          if(performance.now()-start>12000)throw Error('Demo did not converge')
          await new Promise(r=>setTimeout(r,60));draw(f)
        }
        await new Promise(r=>requestAnimationFrame(r))
        draw(f)
      })
      await page.screenshot({path:'.tmp/terrain/courier'+(compact?'-compact':'')+'.png'})
    }
    if(capture&&!compact){
      for(const [biome,x,z,alt,seed,label] of [
        ['alpine',16,32,16,129,'alpine'],['alpine',16,32,3.5,129,'alpine-low'],
        ['desert',16,32,16,129,'desert'],['islands',36,-35,13,129,'islands'],
      ]){
        await page.evaluate(async args=>{
          const {draw,frame,stats}=window
          const [biome,x,z,alt,seed]=args
          const f=frame(biome,120,x,z,alt,seed)
          draw(f)
          const start=performance.now()
          while(stats().active!==25){
            if(performance.now()-start>12000)throw Error('Capture did not converge')
            await new Promise(r=>setTimeout(r,60));draw(f)
          }
          await new Promise(r=>requestAnimationFrame(r))
          draw(f)
        },[biome,x,z,alt,seed])
        await page.screenshot({path:'.tmp/terrain/'+label+'.png'})
      }
    }
    await page.evaluate(()=>{
      const canvas=document.querySelector('canvas')
      window.draw({tick:300,commands:[]})
      if(+canvas.dataset.triangles>10||canvas.dataset.streamStats)throw Error('stale world after removing command')
      window.view.dispose()
    })
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
