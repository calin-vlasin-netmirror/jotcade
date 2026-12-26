import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('@playwright/test')
const code=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {orbit,rally} from './src/creative/free/examples'
  import {skyforge} from './src/creative/free/skyforge'
  import {physicsDemo} from './src/creative/free/physicsDemo'
  import {tide} from './src/creative/free/tide'
  import {createFree,packFree} from './src/creative/free/game'
  import {freeRenderer} from './src/creative/free/render'
  import {convertProject} from './src/development/convert'
  window.render=(id)=>{
    const project={orbit,rally,skyforge,physicsDemo,tide}[id]
    const next=convertProject(project,project.format==='2d'?'3d':'2d')
    const game=createFree(next),canvas=document.querySelector('canvas')
    const renderer=freeRenderer(canvas,next.format,false,undefined,next)
    renderer.draw(game.frame())
    for(let j=0;j<30;j++)game.step(packFree(id==='rally'?4:2))
    renderer.draw(game.frame())
    window.dispose=renderer.dispose
    return {...canvas.dataset,format:next.format}
  }
`},bundle:true,write:false,format:'iife',define:{'import.meta.url':'"file:///offline/convert.js"','import.meta.env':'{}'}}).outputFiles[0].text
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
mkdirSync('.tmp',{recursive:true})
try{
  for(const id of ['orbit','rally','skyforge','physicsDemo','tide']){
    const page=await browser.newPage({viewport:{width:768,height:432},offline:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.setContent('<style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>')
    await page.addScriptTag({content:code})
    const view=await page.evaluate(name=>window.render(name),id)
    assert.equal(view.tick,'30')
    assert(Number(view.drawCalls)>0)
    if(view.format==='3d')assert(Number(view.triangles)>0)
    const image=await page.screenshot({path:'.tmp/converted-'+id+'.png'})
    assert(image.byteLength>4096)
    await page.evaluate(()=>window.dispose())
    assert.deepEqual(errors,[])
    console.log(id,view)
    await page.close()
  }
}finally{
  await browser.close()
}
