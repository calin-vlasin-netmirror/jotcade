import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('@playwright/test')

const js=buildSync({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client'
  import PlacementEditor from './src/creative/free/PlacementEditor'
  import {orbit,rally} from './src/creative/free/examples'
  import {readLayout,readLayer} from './src/creative/free/layout'
  import {createFree,packFree} from './src/creative/free/game'
  const root=createRoot(document.querySelector('main'))
  const project=window.demo==='3d'?rally:orbit
  root.render(<PlacementEditor project={project} apply={next=>{
    const saved=JSON.parse(JSON.stringify(next))
    window.applied=readLayout(saved)
    const {binding}=readLayer(saved)
    if(!binding)return
    const game=createFree(saved)
    if(saved.format==='2d')game.step(packFree(128,630,180))
    else for(let k=0;k<16;k++)game.step(packFree(2))
    window.observed={binding,score:game.state.score}
  }}/>)
`},bundle:true,write:false,jsx:'automatic',loader:{'.css':'empty'},format:'iife'}).outputFiles[0].text
const css=readFileSync('src/creative/free/placement.css','utf8')
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
mkdirSync('.tmp',{recursive:true})
try{
  for(const [width,format] of [[375,'2d'],[670,'3d']]){
    const page=await browser.newPage({viewport:{width,height:1100}})
    page.setDefaultTimeout(8000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.setContent('<style>*{box-sizing:border-box}body{padding:0;background:#101825;color:white;font:16px Arial;--white:white;--edge:#363e54;--muted:#acbed9;--lime:#d4fb65} svg{width:18px;height:18px}button,select{min-height:42px}pre{max-width:100%;overflow:auto}'+css+'</style><main class="project-browser"></main>')
    await page.evaluate(f=>{window.demo=f},format)
    await page.addScriptTag({content:js})
    const btn=name=>page.getByRole('button',{name,exact:true})
    await page.locator('summary').first().click()
    await btn('Add').click()
    const grid=page.locator('.prop-grid svg')
    const box=await grid.boundingBox()
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
    await page.mouse.down()
    await page.mouse.move(box.x+box.width*.625,box.y+box.height/3,{steps:6})
    await page.mouse.up()
    await btn('Undo placement').click()
    await btn('Redo placement').click()
    await grid.press('ArrowRight')
    await page.getByLabel('Size',{exact:true}).fill(format==='2d'?'84':'3')
    await page.getByLabel('Size',{exact:true}).press('Enter')
    await btn('Preview layout').click()
    await btn('Propose layout').waitFor({timeout:5000})
    assert.equal(await page.locator('[role=alert]').count(),0)
    assert.equal(await page.locator('canvas[hidden]').count(),0)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.screenshot({path:'.tmp/creative-props-'+format+'.png',fullPage:true})
    await btn('Propose layout').click()
    const list=await page.evaluate(()=>window.applied)
    assert.equal(list.length,1)
    assert.equal(list[0].x,format==='2d'?630:5)
    assert.equal(list[0].size,format==='2d'?84:3)
    const field=name=>page.getByLabel(name,{exact:true})
    const number=async(name,n)=>{await field(name).fill(String(n));await field(name).press('Enter')}
    await field('Motion').selectOption(format==='2d'?'depth':'x')
    if(format==='3d'){
      await number('Z',0)
      await number('X',3)
      await number('Travel each way',.25)
    }
    await field('Interaction').selectOption('pickup')
    await number('Bonus points',120)
    await field('Score panel').selectOption('bottom')
    await btn('Undo placement').click()
    assert.equal(await field('Score panel').inputValue(),'top')
    await btn('Redo placement').click()
    if(format==='2d')await field('Trigger').selectOption('tap')
    await btn('Duplicate prop').click()
    await btn('Remove prop').click()
    await page.getByText('Share or import a layout').click()
    await btn('Copy layout').click()
    const raw=await field('Layout text').inputValue()
    assert.equal(JSON.parse(raw).items[0].action.points,120)
    await btn('Remove prop').click()
    await btn('Load into editor').click()
    assert.equal(await field('Bonus points').inputValue(),'120')
    await page.getByText('Share or import a layout').click()
    await page.getByRole('slider').press('ArrowRight')
    await btn('Preview layout').click()
    await btn('Propose layout').waitFor({timeout:5000})
    assert.equal(await page.locator('[role=alert]').count(),0)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.screenshot({path:'.tmp/creative-events-'+format+'.png',fullPage:true})
    await btn('Propose layout').click()
    const observed=await page.evaluate(()=>window.observed)
    assert.equal(observed.binding.hud,'bottom')
    assert.equal(observed.binding.mode,format==='2d'?'tap':'contact')
    assert.equal(observed.score,120)
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log('Placement editor passed canvas and WebGL, drag, keyboard, history, motion, pickup, HUD, saved proposal and gameplay.')
}finally{await browser.close()}
