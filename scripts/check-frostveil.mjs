/** Build the portable game first with node scripts/build-frostveil.mjs. */
import {chromium} from 'playwright'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const url=process.argv[2]||pathToFileURL(resolve('Frostveil/Frostveil.html')).href
const dest=resolve('.tmp/frostveil-qa')
mkdirSync(dest,{recursive:true})
const errors=[]
try{
  const stage='https://staging.jotcade.com'
  const remote=new URL(url).origin===stage
  const guestDemo=remote&&new URL(url).pathname==='/play/frostveil'
  const httpCredentials=remote&&!guestDemo?{...JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8')),origin:stage,send:'always'}:undefined
  const p=await browser.newPage({viewport:{width:1440,height:900},httpCredentials})
  p.setDefaultTimeout(25000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error'&&/shader|webgl|three\./i.test(m.text()))errors.push(m.text().slice(-900))})
  if(url.startsWith('file:'))p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const shot=name=>p.screenshot({path:resolve(dest,name+'.jpg'),quality:92})
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  const press=k=>p.keyboard.press(k)
  const tick=async()=>Number(await p.locator('.fv-match').getAttribute('data-tick'))
  async function waitTick(n){await p.waitForFunction(t=>Number(document.querySelector('.fv-match')?.dataset.tick)>=t,n,{timeout:40000})}
  await p.addInitScript(()=>{
    // Observe the real browser mix through a parallel, unconnected analyser.
    // Playback still reaches the browser's own destination unmodified.
    const stats=window.frostQA={decoded:[],plays:[],peak:0,looping:0}
    const oldConnect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(dest,...rest){
      if(dest===this.context.destination){
        const meter=this.context.createAnalyser(),buf=new Float32Array(4096)
        meter.fftSize=buf.length
        oldConnect.call(this,meter)
        const poll=setInterval(()=>{
          if(this.context.state==='closed'){clearInterval(poll);return}
          meter.getFloatTimeDomainData(buf)
          for(const v of buf)stats.peak=Math.max(stats.peak,Math.abs(v))
        },16)
      }
      return oldConnect.call(this,dest,...rest)
    }
    const oldDecode=AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData=function(...args){
      return oldDecode.apply(this,args).then(b=>{stats.decoded.push(b.duration.toFixed(1));return b})
    }
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      stats.plays.push(this.buffer.duration.toFixed(1))
      if(this.loop){
        stats.looping++
        this.addEventListener('ended',()=>stats.looping--)
      }
      return start.apply(this,args)
    }
  })
  if(guestDemo){
    const response=await p.goto(url)
    assert.equal(response.status(),200)
    assert.equal(response.headers()['www-authenticate'],undefined)
  }else if(remote){
    await p.goto(stage)
    const link=p.getByRole('link',{name:'Play Frostveil',exact:true})
    assert.equal(await link.getAttribute('href'),'/play/frostveil')
    await link.scrollIntoViewIfNeeded()
    await shot('staging-home')
    await link.click()
    await p.waitForURL(stage+'/play/frostveil')
    await p.locator('.fv-draft').waitFor()
    await p.goto(url)
  }else await p.goto(url)
  await p.locator('.fv-draft').waitFor()
  await p.evaluate(()=>document.fonts.ready)
  await p.waitForTimeout(1300)
  assert.equal(await p.locator('.fv-grid button').count(),10)
  async function checkHeroSwitches(){
    // Vaeli is painted on the cover. Every other hero needs exactly one portrait over it.
    for(const name of ['Vaeli','Orrun','Vaeli','Orrun','Meiri','Vaeli']){
      await click(name)
      assert.deepEqual(await p.locator('.fv-hero h1').allTextContents(),[name])
      const selected=p.locator('.fv-grid [aria-pressed="true"]')
      assert.equal(await selected.getAttribute('aria-label'),name)
      const art=p.locator('.fv-home > .fv-art')
      assert.equal(await art.count(),name==='Vaeli'?0:1,'Unexpected portrait count for '+name)
      if(name!=='Vaeli'){
        const tile=locator=>locator.locator('.fv-portrait').evaluate(el=>el.style.backgroundPosition)
        assert.equal(await tile(art),await tile(selected),'Wrong portrait for '+name)
      }
    }
  }
  await shot('selection')
  await checkHeroSwitches()
  await click('Inspect 3D')
  await p.getByLabel('Rotate hero').waitFor()
  await click('Try attack')
  await p.waitForTimeout(320)
  await shot('showcase')
  await click('Back to draft')
  await click('How to play')
  await p.waitForFunction(()=>window.frostQA.peak>.001)
  await click('Got it')
  await click('Mute sound')
  await p.reload()
  await p.getByRole('button',{name:'Enable sound'}).waitFor()
  await click('Meiri')
  assert.equal(await p.evaluate(()=>window.frostQA.plays.length),0)
  await click('Enable sound')
  assert.equal(await p.locator('.fv-hero h1').textContent(),'Meiri')
  await click('Vaeli')
  await click('Mid')
  await click('Graphics settings')
  await click('High')
  await click('Done')
  await click('Enter battle')
  await waitTick(2)
  await p.waitForFunction(()=>window.frostQA.looping===3&&window.frostQA.decoded.length===14)
  await p.waitForFunction(()=>window.frostQA.plays.includes('21.0'))
  await press('m')
  await p.waitForFunction(()=>window.frostQA.looping===0)
  await press('m')
  await p.waitForFunction(()=>window.frostQA.looping===3)
  await shot('departure')
  await press('i')
  await p.locator('.fv-stock').waitFor()
  await p.waitForFunction(()=>window.frostQA.looping===0)
  const paused=await tick()
  await shot('shop')
  const stock=p.locator('.fv-stock button')
  assert.ok((await stock.first().boundingBox()).height>=62)
  await stock.filter({hasText:'River Blade'}).first().click()
  assert.ok((await p.locator('.fv-inventory').textContent()).includes('River Blade'))
  await p.locator('.fv-inventory button').first().click()
  assert.equal(await p.locator('.fv-inventory button').count(),0)
  await stock.filter({hasText:'River Bow'}).first().click()
  assert.equal(await tick(),paused)
  await click('Back to battle')
  await press('a')
  assert.equal(await p.locator('.fv-push').getAttribute('aria-pressed'),'true')
  await press('s')
  assert.equal(await p.locator('.fv-push').getAttribute('aria-pressed'),'false')
  await press('r')
  await p.getByText('Ultimate unlocks at level 3').waitFor()
  await press('w')
  await p.locator('.fv-spell.aiming').waitFor()
  await press('Escape')
  assert.equal(await p.locator('.fv-spell.aiming').count(),0)
  await press('w')
  await p.mouse.click(765,428)
  await p.waitForFunction(()=>window.frostQA.plays.includes('1.4'))
  await press('e')
  await p.mouse.click(977,300)
  await p.locator('.fv-spell.spent').first().waitFor()
  await p.waitForFunction(()=>document.querySelector('.fv-spell:nth-child(3)').classList.contains('spent'))
  await p.waitForFunction(()=>window.frostQA.plays.includes('1.1'))
  const map=p.getByLabel('Minimap')
  const box=await map.boundingBox()
  await map.click({position:{x:box.width*.5,y:box.height*.5},button:'right'})
  await p.locator('.fv-map .active').waitFor({state:'hidden'})
  await press('Space')
  await p.locator('.fv-map .active').waitFor()
  await map.click({position:{x:box.width*.45,y:box.height*.55}})
  await waitTick((await tick())+54)
  await shot('midlane')
  await press('w')
  await p.mouse.click(840,407)
  await waitTick((await tick())+2)
  await shot('combat')
  const stats=await p.evaluate(()=>window.frostQA)
  assert.ok(stats.peak>.001)
  for(const duration of ['0.9','1.4','1.1','15.0','21.0','30.0','16.7'])assert.ok(stats.plays.includes(duration),'Missing clip '+duration)
  console.log('Audio checked',stats.decoded.length,'buffers, peak',stats.peak.toFixed(4),'sounded clips',[...new Set(stats.plays)].join(', '))
  await press('Tab')
  await p.locator('.fv-scoregrid').waitFor()
  assert.equal(await p.locator('.fv-stats:not(.header)').count(),10)
  await shot('scores')
  await press('Escape')
  await press('p')
  await click('Low')
  const held=await tick()
  await click('Watch replay')
  await waitTick(1)
  await click('1×')
  await click('2×')
  await p.locator('.fv-replay').waitFor()
  await shot('replay')
  await click('Back to match')
  assert.equal(await tick(),held)
  await click('Leave match')
  await click('Return to hero selection')
  await p.setViewportSize({width:390,height:844})
  await p.waitForTimeout(1000)
  await shot('portrait')
  await checkHeroSwitches()
  await p.setViewportSize({width:844,height:390})
  await p.waitForTimeout(450)
  await shot('landscape')
  await click('Orrun')
  await click('Graphics settings')
  await click('Medium')
  await click('Done')
  await click('Mute sound')
  await click('Enable sound')
  await click('Enter battle')
  await waitTick(5)
  await shot('mobile')
  await p.getByTitle('Pause (P)').click()
  await click('Resume')
  await waitTick((await tick())+3)
  assert.deepEqual(errors,[])
  console.log('PASS • hero draft, trade, active controls, level gate, cast, scout, center, lane, stats, pause, leave, mobile rematch. No page errors.',url)
}finally{await browser.close()}
