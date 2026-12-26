// Local browser verification. The game, art, scripts and CSS are bundled from
// this checkout. Network requests outside this page are blocked.
import {strict as assert} from 'node:assert'
import {mkdirSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'

const out='local-report/direction'
mkdirSync(out,{recursive:true})
const bundle=buildSync({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
    import {createRoot} from 'react-dom/client'
    import './src/style.css'
    import LookEditor from './src/creative/free/LookEditor'
    import {pearlbound} from './src/creative/free/pearlbound'
    import {projectDirection,setDirection,artStyles} from './src/graphicsDirector'
    import {createFree} from './src/creative/free/game'
    import {freeRenderer} from './src/creative/free/render'
    const profile=new URL(location.href).searchParams.get('mode')
    const game=profile==='2d'?pearlbound:{
      version:1,format:'3d',title:'Watch',memory:'',objective:'Find the beacon.',scenes:[],
      scripts:[{id:'init',source:'s.x=0;'},{id:'update',source:'s.x=s.x-.05*i.left; if(s.x<=-2){score(20);win();}'},
        {id:'draw',source:"backdrop('dunes');camera(0,5,10,0,1,0);surface('stone',0,-.5,0,8,1,6,'#567799');model('hero',s.x,.6,0,1,'#68f3eb');box(-2,1.1,0,1,2.2,1,'#bfb1be');model('lantern',-2,2.6,0,.5,'#fadea5');"}]
    }
    createRoot(document.querySelector('main')).render(
      <LookEditor project={game} close={()=>{}} preview={p=>window.chosen=projectDirection(p)}/>
    )
    window.measure=()=>{
      const canvas=document.createElement('canvas')
      const samples=[]
      const sim=createFree(game)
      const frame=sim.frame()
      const view=freeRenderer(canvas,'2d',false,undefined,setDirection(game,artStyles[3]))
      for(let i=0;i<300;i++){
        const start=performance.now()
        view.draw({...frame,tick:i,score:Math.floor(i/45)})
        if(i>=30)samples.push(performance.now()-start)
      }
      view.dispose()
      return samples.sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]
    }
  `},
  outdir:out,bundle:true,jsx:'automatic',format:'iife',write:false,platform:'browser',
  define:{'import.meta.env':'{"MODE":"portable","SSR":false}','process.env.NODE_ENV':'"production"'},
  loader:{'.webp':'dataurl','.svg':'dataurl','.png':'dataurl'},external:['/brand/*','/art/*','/jotcade.svg'],
})
const get=ext=>bundle.outputFiles.find(f=>f.path.endsWith(ext)).text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  for(const [mode,width] of [['2d',390],['3d',1320]]){
    const page=await browser.newPage({viewport:{width,height:880},hasTouch:width<700})
    const issues=[]
    page.on('pageerror',error=>issues.push(String(error)))
    page.setDefaultTimeout(12_000)
    await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({
      contentType:'text/html',body:'<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main></main></body></html>'
    }):r.abort())
    await page.goto('http://127.0.0.1/?mode='+mode)
    await page.addStyleTag({content:get('.css')})
    await page.addScriptTag({content:get('.js')})
    const button=name=>page.getByRole('button',{name,exact:true})
    const pixels=()=>page.getByLabel('Opening frame').evaluate(canvas=>{
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
      if(!window.basePixels)window.basePixels=data
      let total=0
      for(let i=0;i<data.length;i+=4)for(let j=i;j<i+3;j++)total+=Math.abs(data[j]-window.basePixels[j])
      return total/(canvas.width*canvas.height*3)
    })
    const flush=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    await page.getByRole('dialog').waitFor()
    await flush()
    await pixels()
    await page.locator('.light-picker summary').click()
    await page.getByLabel('Describe lighting').fill('Stil neon, lumină violetă, contur #bbff11')
    await button('Try').click()
    await flush()
    assert.equal(await page.getByLabel('Rim light color').inputValue(),'#bbff11')
    const delta=await pixels()
    if(delta<=1){
      console.log(issues,await page.getByRole('alert').allTextContents())
      await page.screenshot({path:out+'/'+mode+'-issue.png'})
    }
    assert(delta>1,'No visible change for '+mode+' ('+delta+')')
    await button('Compare').click()
    await flush()
    // Browser compositing and cached raster edges vary by a fraction of a channel.
    const drift=await pixels()
    assert(drift<.5&&drift<delta*.1,'Shared lighting leaked into '+mode+' ('+drift+' vs '+delta+')')
    await button('Show edits').click()
    if(mode==='3d'){
      await page.locator('details.look-camera:not(.light-picker) summary').click()
      await button('Diorama').click()
      assert.notEqual(await page.getByLabel('Camera elevation').inputValue(),'0')
    }
    await page.locator('.light-picker').scrollIntoViewIfNeeded()
    const overflow=await page.locator('html,dialog,.dialog-body,.look-editor,.look-pane,.light-picker').evaluateAll(nodes=>
      nodes.filter(el=>el.scrollWidth>el.clientWidth+2).map(e=>e.className||e.tagName))
    assert.deepEqual(overflow,[])
    await page.screenshot({path:out+'/'+mode+'.png'})
    await button('Preview changes').click()
    assert.equal(await page.evaluate(()=>window.chosen.id),'neon')
    assert.deepEqual(issues,[])
    console.log(mode,width,'passed preview, compare, fit and save candidate')
    if(mode==='2d'){
      const p95=await page.evaluate(()=>window.measure())
      console.log('2D p95 for Canvas draw submission, 270 samples',p95,'ms')
      assert(p95<33.3,'2D render exceeded the 30 Hz frame budget')
    }
    await page.close()
  }
} finally {await browser.close()}
