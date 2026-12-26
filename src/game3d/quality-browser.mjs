// Local, deterministic 3D renderer comparison. No network, account or provider access.
import {chromium} from 'playwright'
import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {hardwareLaunch,physicalGPU,stats} from '../../scripts/arena-hardware.mjs'
const hardware=process.argv.includes('--hardware')
const captures=process.argv.includes('--capture')
const source=buildSync({bundle:true,define:{'import.meta.env':'{"MODE":"test"}'},write:false,format:'iife',globalName:'sceneTest',stdin:{resolveDir:process.cwd(),contents:`
  export {createRenderer} from './src/game3d/renderer'
  export {creativeRenderer} from './src/creative/renderer'
  export {freeRenderer} from './src/creative/free/render'
  export {fromBunker} from './src/creative/project'
  export {createCreative} from './src/creative/physics'
  export {mazeAdventure,moonlitAdventure} from './src/game3d/adventure'
  export {createWorld,frame} from './src/game2d/rules'
  export {setGraphicsLevel} from './src/graphics/preferences'
  export {setAdaptiveResolution} from './src/game3d/resolution'
`}}).outputFiles[0].text
const browser=await chromium.launch(hardware?hardwareLaunch:{args:['--enable-unsafe-swiftshader']})
if(captures)mkdirSync('.tmp/graphics46',{recursive:true})
try{
  for(const name of ['free','maze','creative','adventure']){
    const errors=[]
    const page=await browser.newPage({viewport:{width:1280,height:768},offline:true})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.setContent('<body style="margin:0"><canvas width="1280" height="768" style="width:1280px"></canvas></body>')
    await page.addScriptTag({content:source})
    await page.evaluate(name=>{
      const api=window.sceneTest,canvas=document.querySelector('canvas')
      api.setAdaptiveResolution(false)
      api.setGraphicsLevel('Medium')
      const maze=api.mazeAdventure()
      if(name==='free'){
        const view=api.freeRenderer(canvas,'3d')
        const commands=[
          ['camera',5,3,7,0,1,0,42],['sky','#4688cc','#fdeec9'],
          ['box',0,-.1,0,17,.2,14,'#6ba754'],['box',0,.01,0,4,.02,14,'#302e3e'],
          ['model','car',0,.52,0,2.5,'#fa773a',2.7],
          ['model','robot',2.2,1,-1,2,'#f7b52a'],
          ['model','gem',-1.9,1.6,-2,1.2,'#4bd6d1'],
          ['rect',0,0,120,32,'#2cadd1'],['text','START',60,17,18,'white'],
        ]
        for(let i=-3;i<=3;i++){
          commands.push(['model','tree',-3.8,1.95,i*2,3.9,'#158965'])
          commands.push(['box',1.82,.05,i*2,.15,.04,1.3,'white'])
        }
        const frame={tick:1,commands:commands.map(([op,...args])=>({op,args}))}
        window.draw=()=>view.draw(frame)
        window.dispose=view.dispose
      }else if(name==='creative'){
        const project=api.fromBunker(maze)
        const view=api.creativeRenderer(canvas,project)
        const {state}=api.createCreative(project)
        window.draw=()=>view.draw(state)
        window.dispose=view.dispose
      }else{
        const project=name==='maze'?maze:api.moonlitAdventure()
        const view=api.createRenderer(canvas,project)
        const frame=api.frame(api.createWorld(project))
        window.draw=()=>view.render(frame)
        window.dispose=view.dispose
      }
    },name)
    if(hardware&&name==='free')console.log(await page.locator('canvas').evaluate(physicalGPU))
    const total=hardware?48:2
    for(const tier of ['Medium','High','Ultra','Low']){
      const {pixel,width,film,image,frames,calls,err}=await page.evaluate(async({tier,total,captures})=>{
        const canvas=document.querySelector('canvas')
        const gl=canvas.getContext('webgl2')
        window.sceneTest.setGraphicsLevel(tier)
        const frames=[]
        let last=0
        for(let i=-3;i<total;i++){
          const now=await new Promise(requestAnimationFrame)
          if(i>=0)frames.push(now-last)
          last=now
          window.draw()
        }
        const pixel=new Uint8Array(4)
        gl.readPixels(4,canvas.height-4,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        return {frames,pixel:[...pixel],width:canvas.width,film:canvas.dataset.film,calls:+canvas.dataset.drawCalls,
          err:gl.getError(),image:captures?canvas.toDataURL('image/png'):undefined}
      },{tier,total,captures})
      assert.deepEqual(errors,[])
      assert.equal(err,0)
      assert.equal(film,tier==='High'||tier==='Ultra'?tier:'Direct')
      assert(calls>0)
      if(name==='free')assert(pixel.slice(0,3).every((v,i)=>Math.abs(v-[44,173,209][i])<=2),'HUD color changed '+pixel)
      if(image)writeFileSync('.tmp/graphics46/'+name+'-'+tier+'.png',Buffer.from(image.split(',')[1],'base64'))
      console.log(name,tier,width,calls,stats(frames))
    }
    await page.evaluate(()=>window.dispose())
    await page.close()
  }
}finally{await browser.close()}
