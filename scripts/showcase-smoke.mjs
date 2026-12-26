// node scripts/showcase-smoke.mjs [--staging]
// Local mode uses the same build and dry-run Worker bundles as studio-free.mjs.
import assert from 'node:assert/strict'
import {existsSync, mkdirSync, readFileSync} from 'node:fs'
import {creativeLocal} from './creative-local.mjs'

if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
}
const {chromium} = await import('playwright')
const staging = process.argv.includes('--staging')
const issues = []
const {local, origin, login} = staging ? {
  origin:'https://staging.jotcade.com',
  login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8')),
} : await creativeLocal(() => { throw Error('Unexpected AI generation') }, issues)

const listed = ['rooftop-rush','pulse-patrol','petal-post','pearlbound']
const unlisted = ['coast-dash','blossom-leap','moonlit-run','ember-sprint']
const demos = [...listed,...unlisted]
let browser
const button = (page,name) => page.getByRole('button',{name,exact:true})
const tick = (page,min) => page.waitForFunction(n => Number(document.querySelector('[data-testid="game"], [data-testid="free-play"]')?.dataset.tick) >= n, min)

async function open(context) {
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror',error => issues.push(error.message))
  page.on('response',res => {
    if (res.status() >= 400 && ['image','font','script','stylesheet'].includes(res.request().resourceType())) {
      issues.push(res.status()+' '+new URL(res.url()).pathname)
    }
  })
  return page
}

async function visit(page,path) {
  const res = await page.goto(path,{waitUntil:'domcontentloaded', timeout:30000})
  assert.equal(res.status(),200,path)
  assert.equal(new URL(page.url()).pathname,path)
}

async function shot(page,path,fullPage = false) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),'Horizontal overflow at '+path)
  await page.screenshot({path:path+'.png', fullPage, animations:'disabled', caret:'hide'})
}

async function listing(page,home,dir) {
  await visit(page,home?'/':'/explore')
  const gallery=page.locator('.gallery')
  await gallery.waitFor()
  if(home) {
    await gallery.getByRole('link',{name:'Play Frostveil',exact:true}).waitFor()
    assert.equal(await page.locator('a[href^="/play/frostveil"]').count(),1)
  }
  for(const slug of unlisted)assert.equal(await gallery.locator('a[href^="/play/'+slug+'"]').count(),0)
  for(const slug of listed) {
    const card = gallery.locator('a.card[href="/play/'+slug+(home?'':'?via=community')+'"]')
    await card.scrollIntoViewIfNeeded()
    const image=card.locator('.card-art img').first()
    assert.equal(await image.getAttribute('src'),'/brand/'+slug+'-hd.webp')
    await image.evaluate(node => node.decode())
    assert(await card.isVisible(),'Missing demo card '+slug)
  }
  await page.evaluate(() => {window.scrollTo(0,0);return document.fonts.ready})
  await shot(page,dir+(home?'home':'explore'),true)
}

async function play(page,slug,mobile,dir) {
  const press = async name => mobile ? button(page,name).tap() : button(page,name).click()
  await visit(page,'/play/'+slug)
  await button(page,'Play now').waitFor()
  await page.waitForLoadState('load')
  await page.evaluate(() => document.fonts.ready)
  const cover=page.locator('img[src="/brand/'+slug+'-hd.webp"]')
  await cover.evaluate(node=>node.decode())
  assert(await cover.isVisible(),'Missing HD cover for '+slug)
  await shot(page,dir+slug+'-intro')
  await press('Play now')
  const dive=slug==='pearlbound'
  const surface=page.getByTestId(dive?'free-play':'game')
  await button(page,'Pause').waitFor()
  await tick(page,3)
  if(!dive)await page.waitForFunction(slug=>performance.getEntriesByType('resource').some(e=>e.name.endsWith('/art/showcase-'+slug+'.webp')&&e.decodedBodySize>0),slug)
  assert(await surface.evaluate(node => {
    const canvas=node.matches('canvas')?node:node.querySelector('canvas')
    if(!canvas || !canvas.width || !canvas.height) return false
    const box=canvas.getBoundingClientRect()
    return box.width>250 && box.height>100 && box.left>=-1 && box.right<=innerWidth+1
  }),'Empty or clipped canvas in '+slug)

  if(dive) {
    if(mobile) {
      const box=await surface.boundingBox()
      await surface.tap({position:{x:box.width/2,y:box.height*401/540}})
    } else {
      await page.keyboard.press('ArrowDown',{delay:1150})
    }
    await page.getByTestId('free-score').filter({hasText:/^[1-9]/}).waitFor()
  } else if(slug==='petal-post') {
    for(let i=0;i<3;i++) {
      if(mobile) await press('Right')
      else await page.keyboard.press('ArrowRight')
      // The render tick can lag the input batch by several frames. Leave
      // a distinct released frame between consecutive pressRight edges.
      await tick(page,Number(await surface.getAttribute('data-tick'))+6)
    }
    await page.getByLabel('Score',{exact:true}).filter({hasText:'1'}).waitFor()
  } else if(slug==='pulse-patrol') {
    let release
    if(mobile) {
      const action=button(page,'Fire')
      await action.scrollIntoViewIfNeeded()
      const b=await action.boundingBox()
      const cdp=await page.context().newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]})
      release=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    } else {
      await page.keyboard.down('Space')
      release=()=>page.keyboard.up('Space')
    }
    try {
      await page.getByLabel('Score',{exact:true}).filter({hasText:/^[1-9]/}).waitFor()
    } finally {await release()}
  } else {
    const y = Number(await surface.getAttribute('data-y'))
    if(mobile)await press('Jump')
    else await page.keyboard.press('Space')
    await page.waitForFunction(start => {
      const state = document.querySelector('[data-testid="game"]')?.dataset
      return state?.jumps==='1' && Number(state.y)<start-45
    },y)
  }
  await shot(page,dir+slug)
  await press('Pause')
  await button(page,'Resume').waitFor()
  let paused = await surface.getAttribute('data-tick')
  if(dive) {
    // Creative can finish one pre-pause worker batch (up to four ticks).
    // Once it lands the simulation must remain frozen until Resume.
    await page.waitForTimeout(160)
    const settled=await surface.getAttribute('data-tick')
    assert(Number(settled)>=Number(paused)&&Number(settled)-Number(paused)<=4,'Unexpected simulation progress after Pause')
    paused=settled
  }
  await page.waitForTimeout(dive?250:90)
  assert.equal(await surface.getAttribute('data-tick'),paused,'Clock running while paused in '+slug)
  await press('Resume')
  await tick(page,Number(paused)+2)
  console.log(mobile?'Touch':'Keyboard',slug,'passed')
}

try {
  browser=await chromium.launch()
  for(const mobile of [false,true]) {
    const dir='.tmp/showcase/'+(mobile?'mobile':'desktop')+'/'
    mkdirSync(dir,{recursive:true})
    const options={baseURL:origin,ignoreHTTPSErrors:!staging,serviceWorkers:'block',
      viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile}
    // Only the homepage requires the staging gate. No creator or player login.
    const home=await browser.newContext({...options,httpCredentials:{...login,origin,send:'always'}})
    await listing(await open(home),true,dir)
    await home.close()
    const guest=await browser.newContext(options)
    const page=await open(guest)
    await listing(page,false,dir)
    for(const slug of demos)await play(page,slug,mobile,dir)
    await guest.close()
  }
  assert.deepEqual(issues,[])
  console.log('Showcase passed. Screenshots saved in .tmp/showcase/.')
} finally {
  await browser?.close()
  await local?.dispose()
}
