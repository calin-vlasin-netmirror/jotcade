// Local WebGL smoke. Run from the project root with node src/creative/free/lighthouse-browser.mjs
// Set PLAYWRIGHT_BROWSERS_PATH=0 for project-local Chromium installations.
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'

const dir='.tmp/northlight'
mkdirSync(dir,{recursive:true})
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {lighthouse} from './src/creative/free/lighthouse'
  import {createFree,packFree} from './src/creative/free/game'
  import {freeRenderer} from './src/creative/free/render'
  import {setGraphicsLevel} from './src/graphics/preferences'
  import {setAdaptiveResolution} from './src/game3d/resolution'

  const run=createFree(lighthouse)
  const canvas=document.querySelector('canvas')
  setAdaptiveResolution(false)
  setGraphicsLevel(innerWidth<640?'Low':'High')
  const view=freeRenderer(canvas,'3d',false,undefined,lighthouse)
  window.closeView=view.dispose
  window.play=sequence=>{
    for(const [mask,n,x,y] of sequence){
      const input=packFree(mask,x,y)
      for(let k=0;k<n&&run.state.status==='running';k++)run.step(input)
    }
    const frame=run.frame()
    view.draw(frame)
    view.draw(frame)
    const gl=canvas.getContext('webgl2')
    return {...run.state,...canvas.dataset,commands:frame.commands.length,error:gl.getError()}
  }
`},bundle:true,platform:'browser',format:'iife',write:false,define:{'import.meta.env':'{"MODE":"portable","SSR":false}'}})

const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
  for(const width of [1280,400]){
    const page=await browser.newPage({viewport:{width,height:width*9/16},deviceScaleFactor:width<640?2:1,hasTouch:width<640})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.route('**/*',route=>route.abort())
    await page.setContent('<style>*{margin:0}canvas{width:100vw;display:block;aspect-ratio:16/9}</style><canvas></canvas>')
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const play=async(label,inputs,status='running')=>{
      const state=await page.evaluate(seq=>window.play(seq),inputs)
      console.log(width,label,state)
      assert.deepEqual(errors,[])
      assert.equal(state.error,0)
      assert.equal(state.status,status)
      assert.ok(+state.triangles>0)
      await page.locator('canvas').screenshot({path:dir+'/'+label+'-'+width+'.png'})
    }
    await play('launch',[])
    if(width<640){
      await play('tap',[[128,1,775,396],[0,47]])
      await play('touch-win',[
        [128,1,719,165],[0,71],[128,1,482,274],[0,71],
        [128,1,240,165],[0,71],[128,1,185,390],[0,71],
        [128,1,479,267],[0,91],
      ],'won')
    }else{
      await play('shield',[[18,23]])
      await play('charged',[[2,19],[4,64],[8,34],[1,42]])
      await play('win',[[1,42],[4,34],[8,64],[4,30],[2,42]],'won')
    }
    await page.evaluate(()=>window.closeView())
    await page.close()
  }
}finally{await browser.close()}
