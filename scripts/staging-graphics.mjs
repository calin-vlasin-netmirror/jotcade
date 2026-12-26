import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU} from './arena-hardware.mjs'

// Guest smoke. No cloud writes, sign-in, API keys or custom games required.
const origin='https://staging.jotcade.com'
const folder='.tmp/staging-graphics'
await mkdir(folder,{recursive:true})
const browser=await chromium.launch(hardwareLaunch)
try{
  for(const mobile of [false,true]){
    const name=mobile?'phone':'desktop'
    const page=await browser.newPage(mobile?{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}:{viewport:{width:1920,height:1080}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message.slice(0,180)))
    page.on('console',m=>{if(/shader error|program not valid|context lost|GL_INVALID/i.test(m.text()))errors.push(m.text().slice(0,180))})
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
    const click=label=>page.getByRole('button',{name:label,exact:true}).click({timeout:15000})
    const res=await page.goto(origin+'/play/frostveil',{waitUntil:'domcontentloaded'})
    assert.equal(res.status(),200)
    await page.locator('.fv-draft').waitFor()
    await click('Graphics settings')
    if(mobile)assert.equal(await page.getByRole('button',{name:'Medium',exact:true}).getAttribute('aria-pressed'),'true')
    else await click('Ultra')
    await click('Done')
    if(!mobile)assert.equal(await page.evaluate(()=>localStorage.getItem('jotcade.frostveil.quality')),'Ultra')
    await click('Inspect 3D')
    const model=page.getByLabel('Rotate hero')
    await model.waitFor()
    await click('Close-up')
    await page.waitForTimeout(mobile?1600:3800)
    const before=await model.screenshot()
    await page.screenshot({path:folder+'/'+name+'-hero.png'})
    await click('Run')
    await click('Try attack')
    await page.waitForTimeout(180)
    const moving=await model.screenshot()
    assert.ok(!before.equals(moving),'Pose did not change')
    await click('Idle')
    await click('Full body')
    await click('Back to draft')
    await click('Enter battle')
    await page.waitForFunction(()=>Number(document.querySelector('.fv-match')?.dataset.tick)>=65,null,{timeout:45000})
    const canvas=page.locator('canvas[data-film]').first()
    await canvas.waitFor()
    const gpu=await canvas.evaluate(physicalGPU)
    const metrics=await canvas.evaluate(el=>({film:el.dataset.film,backend:el.dataset.backend,fps:el.dataset.fps,width:el.width,height:el.height}))
    console.log(name,gpu,metrics)
    await page.screenshot({path:folder+'/'+name+'.png'})
    assert.equal(metrics.film,mobile?'Direct':'Ultra')
    assert.ok(metrics.width>=320&&metrics.height>150)
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
