// Use the staging build with ephemeral Workers by default. No AI requests are allowed.
import assert from 'node:assert/strict'
import {assertCreativeFormat,openCreateOptions} from './studio-controls.mjs'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { creativeLocal } from './creative-local.mjs'

const live = process.argv.includes('--staging')
const issues = []
const { local, origin, login } = live
  ? { origin:'https://staging.jotcade.com', login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8')) }
  : await creativeLocal(() => { throw Error('Unexpected OpenAI request') }, issues)
const out = '.tmp/interface-' + (live ? 'staging' : 'local')
mkdirSync(out,{ recursive:true })
let browser, cleanup, page
try {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  const { chromium } = await import('playwright')
  browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  const options = { baseURL:origin, ignoreHTTPSErrors:!live, reducedMotion:'reduce', serviceWorkers:'block' }
  const ctx = await browser.newContext({ ...options, httpCredentials:{ ...login, origin, send:'always' } })
  const guest = await browser.newContext(options)
  const button = name => page.getByRole('button',{ name, exact:true })
  const open = async context => {
    page = await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror',e=>issues.push(e.message))
    await page.route('**/api/**', route=>{
      const request = route.request()
      if (request.method() !== 'GET' && request.method() !== 'HEAD') {
        issues.push('Unexpected write '+new URL(request.url()).pathname)
        return route.abort()
      }
      return route.continue()
    })
  }
  const snap = async name => {
    if (name==='studio' || name==='preview' || name==='home') {
      await page.waitForLoadState('networkidle')
      await page.evaluate(async()=>{
        const panel=document.querySelector('.studio-welcome .empty-screen')
        if (!panel || !panel.offsetWidth) return
        const src=getComputedStyle(panel).backgroundImage.match(/url\("([^"]+)"\)/)?.[1]
        if (!src || !new URL(src).pathname.startsWith('/brand/orbit')) throw Error('Missing Studio illustration')
        const img=new Image()
        img.src=src
        await img.decode()
      })
      if (name==='preview' || (name==='studio' && page.viewportSize().width>1024)) {
        await page.waitForFunction(()=>{
          const cards=Array.from(document.querySelectorAll('.creative-starters canvas'))
            .filter(el=>el.offsetWidth && el.getBoundingClientRect().top < innerHeight)
          return cards.length>0 && cards.every(el=>{
            const copy=document.createElement('canvas')
            copy.width=copy.height=12
            const ctx=copy.getContext('2d')
            ctx.drawImage(el,0,0,12,12)
            return new Set(new Uint32Array(ctx.getImageData(0,0,12,12).data.buffer)).size>5
          })
        },undefined,{polling:220})
      }
    }
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForFunction(()=>Array.from(document.images)
      .filter(el=>el.getBoundingClientRect().top < innerHeight && el.offsetWidth)
      .every(el=>el.complete && el.naturalWidth>0))
    const w = page.viewportSize().width
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' at '+w+'px overflows')
    await page.screenshot({ path:out+'/'+name+'-'+w+'.png', animations:'disabled', caret:'hide' })
  }
  await open(guest)
  await page.setViewportSize({width:390,height:844})
  await page.goto('/explore')
  const catalog = page.getByRole('searchbox',{name:'Search games'})
  await catalog.waitFor()
  await page.getByText('Loading community games…').waitFor({state:'hidden'})
  await catalog.fill('absent_'+randomBytes(9).toString('hex'))
  await button('Clear filters').click()
  assert.equal(await catalog.inputValue(),'')
  await catalog.fill('Pulse Patrol')
  const item = page.locator('a.card[href="/play/pulse-patrol?via=community"]')
  await item.waitFor()
  await snap('explore')
  await item.click()
  await button('Play now').waitFor()
  await snap('play')
  await guest.close()
  console.log('Public catalog, search, clear and game launch screen passed')
  await open(ctx)
  await page.setViewportSize({width:1440,height:960})
  await page.goto('/')
  await button('How it works').waitFor()
  await snap('home')
  await button('How it works').click()
  await button('Start with an idea').click()
  const idea=page.getByLabel('Game idea',{exact:true})
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Game idea')
  for (const width of [320,390,540,768,1024,1280]) {
    await page.setViewportSize({width,height:900})
    await snap('home')
    const play = page.getByRole('region',{name:'Featured games'}).getByRole('link',{name:'Play Frostveil'})
    const demo = await play.boundingBox()
    const form = await page.locator('form.composer').boundingBox()
    assert(demo.y >= form.y+form.height,'Featured game overlaps prompt at '+width+'px')
    for (const target of [button('Create game'),button('Surprise me'),play]) {
      await target.click({trial:true})
    }
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
  }
  await page.setViewportSize({width:390,height:844})
  await button('Menu').click()
  await button('How it works').click()
  await snap('guide')
  await button('Close').click()
  await button('Log in').click()
  await page.locator('form.account-form').waitFor()
  await snap('login')
  await button('Close').click()
  await button('3D racing').click()
  const prompt = await idea.inputValue()
  assert.match(prompt,/hovercar/)
  assert.equal(await page.getByLabel('Preferred game format').inputValue(),'3d')
  await page.reload()
  await idea.waitFor()
  assert.equal(await idea.inputValue(),prompt)
  assert.equal(await page.getByLabel('Preferred game format').inputValue(),'3d')
  console.log('Home, guide, prompt starter, reload and login passed at phone, tablet and desktop widths')

  const post = (path,data) => ctx.request.post(path,{ data,headers:{ Origin:origin },maxRedirects:0 })
  const account={username:'qa_'+randomBytes(9).toString('hex'),password:randomBytes(24).toString('hex')}
  assert((await post('/api/signup',account)).ok(),'Temporary creator registration')
  cleanup=async()=>assert((await post('/api/account/delete',{password:account.password})).ok(),'Temporary creator cleanup')
  await page.goto('/')
  await page.getByRole('link',{name:'My Games',exact:true}).waitFor()
  await button('3D racing').click()
  await openCreateOptions(page)
  await button('Open Creative Studio').waitFor()
  assert.equal(await button('3D Game').getAttribute('aria-pressed'),'true')
  await snap('create')
  await button('Open Creative Studio').click()
  const chat=page.getByLabel('Message Jotcade AI',{exact:true})
  await chat.waitFor()
  assert.equal(await chat.inputValue(),prompt)
  await assertCreativeFormat(page,'3d')
  await button('Prompt builder').click()
  await page.getByLabel('What is the goal?').fill('Finish without hitting any rocks.')
  await snap('builder')
  await button('Use this prompt').click()
  assert.equal(await chat.inputValue(),prompt+'\nFinish without hitting any rocks.')
  await snap('studio')
  await page.getByRole('tab',{name:'Preview',exact:true}).click()
  await snap('preview')
  await page.getByRole('tab',{name:'Chat',exact:true}).click()
  assert.match(await chat.inputValue(),/without hitting/)
  await page.setViewportSize({width:1440,height:960})
  await snap('studio')
  for (const [path,title] of [['my-games','My Games'],['dashboard','Dashboard'],['library','My Library'],['profile','My profile']]) {
    await page.goto('/'+path)
    await page.getByRole('heading',{name:title,level:1,exact:true}).waitFor()
    for (const width of [1440,390]) {
      await page.setViewportSize({width,height:900})
      await snap(path)
    }
  }
  assert.deepEqual(issues,[])
  console.log('3D prompt handoff, builder, Studio tabs, My Games, Dashboard, Library and Profile passed')
} catch(error) {
  if (page && !page.isClosed()) await page.screenshot({path:out+'/unexpected.png'}).catch(()=>{})
  throw error
} finally {
  try { await cleanup?.() } finally {
    await browser?.close()
    await local?.dispose()
  }
}
