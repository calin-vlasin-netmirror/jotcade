// Run against the local checkout. All network requests except the test HTML
// are denied, including while the image sampler reads a local reference.
import {strict as assert} from 'node:assert'
import {mkdirSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'

const out='local-report/canvas-director'
mkdirSync(out,{recursive:true})
const bundle=buildSync({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
    import {createRoot} from 'react-dom/client'
    import './src/style.css'
    import CanvasDirector from './src/creative/free/CanvasDirector'
    import {orbit,rally} from './src/creative/free/examples'
    import {projectDirection} from './src/graphicsDirector'
    import {createFree} from './src/creative/free/game'
    import {pickScene} from './src/creative/free/pickScene'
    const flat=new URL(location.href).searchParams.get('mode')==='2d'
    const base=flat?orbit:rally
    const draw=flat?"backdrop('reef');sprite('ship',480,270,90,'#ff7520');":
      "backdrop('dunes');camera(0,4,8,0,1,0,60);box(0,1,0,2,2,2,'#ced987',0.42);box(0,-.2,0,12,.4,10,'#123458');"
    const game={...base,scripts:base.scripts.map(s=>s.id==='draw'?{...s,source:draw}:s)}
    createRoot(document.querySelector('main')).render(<CanvasDirector project={game} close={()=>{}}
      discuss={brief=>window.brief=brief}
      preview={p=>window.chosen={look:projectDirection(p),frame:createFree(p).frame()}}/>)
    window.measure=()=>{
      const times=[]
      for(let j=0;j<70;j++){
        const start=performance.now()
        pickScene(base)
        if(j>=10)times.push(performance.now()-start)
      }
      return times.sort((x,y)=>x-y)[56]
    }
  `},
  outdir:out,bundle:true,jsx:'automatic',format:'iife',write:false,platform:'browser',
  define:{'import.meta.env':'{"MODE":"portable","SSR":false}','process.env.NODE_ENV':'"production"'},
  loader:{'.webp':'dataurl','.svg':'dataurl','.png':'dataurl'},external:['/brand/*','/art/*','/jotcade.svg'],
})
const get=ext=>bundle.outputFiles.find(f=>f.path.endsWith(ext)).text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  for(const [mode,width] of [['2d',390],['3d',1320],['3d',768]]){
    const page=await browser.newPage({viewport:{width,height:880},hasTouch:width<850})
    const issues=[]
    page.on('pageerror',err=>issues.push(String(err)))
    page.setDefaultTimeout(7000)
    await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({
      contentType:'text/html',body:'<!DOCTYPE html><meta name="viewport" content="width=device-width,initial-scale=1"><main></main>'
    }):r.abort())
    await page.goto('http://127.0.0.1/?mode='+mode)
    await page.addStyleTag({content:get('.css')})
    await page.addScriptTag({content:get('.js')})
    const button=name=>page.getByRole('button',{name,exact:true})
    const surface=page.locator('.cd-target')
    const prompt=page.getByLabel('Describe a canvas edit')
    const opening=page.getByLabel('Opening frame part')
    const hash=()=>page.locator('.cd-view canvas').evaluate(c=>{
      const bytes=c.getContext('2d').getImageData(380,170,200,200).data
      let v=0
      for(let i=0;i<bytes.length;i+=4)v+=bytes[i]+3*bytes[i+1]+5*bytes[i+2]
      return v
    })
    await surface.waitFor()
    if(width<850)await surface.tap()
    else await surface.click()
    const first=await hash()
    assert.equal(await opening.inputValue(),mode==='2d'?'1':'2')
    await prompt.fill('Turn this into a moving bridge')
    await button('To chat').click()
    assert.match(await page.evaluate(()=>window.brief),mode==='2d'?/screen x,y 480, 270/:/world x,y,z 0, 1, 0/)
    await prompt.fill('Fă-l albastru')
    await button('Try locally').click()
    await page.getByText(/Preview updated/).waitFor()
    assert.notEqual(await hash(),first)
    assert(await button('To chat').isDisabled())
    await button('Compare').click()
    assert(Math.abs(await hash()-first)<first*.005)
    await button('Show edits').click()
    await button('Undo canvas edit').click()
    assert(await button('Review in Studio').isDisabled())
    await button('Redo canvas edit').click()
    await surface.scrollIntoViewIfNeeded()
    const b=await surface.boundingBox()
    await page.mouse.move(b.x+.08*b.width,b.y+.60*b.height)
    await page.mouse.down()
    await page.mouse.move(b.x+.43*b.width,b.y+.9*b.height,{steps:8})
    await page.mouse.up()
    await prompt.fill('Pune 3 felinare aici')
    await button('Try locally').click()
    await page.waitForFunction(()=>document.querySelectorAll('.cd-toolbar option').length>=6)
    await button('Clear').click()
    await page.locator('.reference-palette input[type=file]').setInputFiles('src/creative/free/northlight-cover.webp')
    await button('Use lighting').click()
    const overflow=await page.locator('html,dialog,.dialog-body,.canvas-director,.cd-stage,.cd-controls').evaluateAll(nodes=>
      nodes.filter(el=>el.scrollWidth>el.clientWidth+2).map(e=>e.className||e.tagName))
    assert.deepEqual(overflow,[])
    await page.screenshot({path:out+'/'+mode+'-'+width+'.png'})
    await button('Review in Studio').click()
    const result=await page.evaluate(()=>window.chosen)
    assert(result.look?.light)
    assert.equal(result.frame.commands.filter(c=>c.args[0]==='lantern').length,3)
    assert.equal(result.frame.commands[mode==='2d'?1:2].args[mode==='2d'?4:6],'#358bff')
    assert.deepEqual(issues,[])
    const p95=await page.evaluate(()=>window.measure())
    console.log(mode,width,'passed pointer, paint, history, placement, lighting, chat, review. Selection build p95',p95,'ms')
    assert(p95<100,'Opening selection took too long')
    await page.close()
  }
}finally{await browser.close()}
