// Use PLAYWRIGHT_BROWSERS_PATH=0 for project-local browser binaries. Requests stay on loopback.
import assert from 'node:assert/strict'
import react from '@vitejs/plugin-react'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const server=await createServer({
  configFile:false,envDir:false,plugins:[react()],cacheDir:'.tmp/a11y-vite',mode:'staging',logLevel:'error',
  define:{'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00')},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
async function verify(engine,origin){
  const browser=await engine.launch()
  try{
    const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:390,height:844}})
    page.setDefaultTimeout(10000)
    const issues=[]
    page.on('pageerror',e=>issues.push(e.message))
    await page.route('**/*',route=>{
      const req=route.request(), url=new URL(req.url())
      if(url.origin!==origin)return route.abort()
      if(url.pathname.startsWith('/embed/'))return route.fulfill({contentType:'text/html',body:'<title>Playable demo</title><button>Play</button>'})
      if(!url.pathname.startsWith('/api/'))return route.continue()
      const feed={viewer:null,following:[],saved:[],weekly:{},ranked:{},authors:{},today:'petal-post',releases:[]}
      const json={
        '/api/app-releases':{releases:[{version:'0.1.117',changes:['Preview updates.'],date:'2026-12-21T12:00:00Z',target:'site'}]},
        '/api/session':{username:null},'/api/preview':{enabled:true,remaining:5,unlimited:true},'/api/player/session':{player:null},
        '/api/player/discover':feed,'/api/explore':{games:[],builtinRatings:{}},
      }[url.pathname]
      if(req.method()!=='GET'&&url.pathname!=='/api/player/discover')return route.abort()
      return json?route.fulfill({json}):route.fulfill({status:404,json:{}})
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const press=key=>page.keyboard.press(key)
    const tab=()=>press('Tab')
    const nav=page.locator('#phone-nav')
    const dialog=page.getByRole('dialog')
    const game=page.getByRole('textbox',{name:'Game idea'})
    const search=page.getByRole('searchbox',{name:'Search games'})
    const target=locator=>locator.evaluate(e=>document.activeElement===e)
    const menu=button('Menu')
    const hasRing=locator=>locator.evaluate(e=>{
      const css=getComputedStyle(e)
      return css.outlineStyle!=='none'&&parseFloat(css.outlineWidth)>=2
    })

    const focused=async (locator,message)=>{
      await locator.waitFor()
      await locator.evaluate(el=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      assert(await target(locator),message+' [focus on '+await page.evaluate(()=>document.activeElement.outerHTML.slice(0,100))+']')
    }
    const noOverflow=async label=>{
      await page.evaluate(()=>document.fonts.ready)
      const failures=await page.locator('html,dialog[open],.dialog-body,.home-nav,#phone-nav,.gallery-heading,.feed-steps').evaluateAll(
        nodes=>nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>[n.tagName,n.className,n.clientWidth,n.scrollWidth]))
      assert.deepEqual(failures,[],label)
    }
    const zoom=async width=>{
      await page.setViewportSize({width,height:750})
      for (const font of [100,200]){
        await page.evaluate(font=>document.documentElement.style.fontSize=font+'%',font)
        await noOverflow(width+'px, '+font+'% text')
      }
      await page.evaluate(()=>document.documentElement.style.fontSize='')
    }

    await page.goto('/')
    await menu.waitFor()
    const version=page.getByTestId('app-version')
    await page.getByRole('link',{name:'Play Frostveil',exact:true}).waitFor()
    await page.evaluate(()=>document.fonts.ready)
    await version.click().catch(async error=>{
      console.error(engine.name(),await version.evaluate(e=>({
        viewport:[innerWidth,innerHeight],badge:e.getBoundingClientRect().toJSON(),
        controls:[...document.querySelectorAll('button,a[href],select,input,textarea,summary,[role=button],canvas')].flatMap(el=>{
          const b=el.getBoundingClientRect()
          return b.bottom>=innerHeight-160&&b.top<innerHeight?[[el.tagName,el.className,b.left,b.right,b.top,b.bottom]]:[]
        })
      })))
      throw error
    })
    await page.getByTestId('release-history').waitFor()
    await press('Escape')
    await page.getByTestId('release-history').waitFor({state:'hidden'})
    assert.equal(await page.getByRole('link',{name:/Remix a 2D game/}).getAttribute('href'),'/try#pearl')
    assert.equal(await page.getByRole('link',{name:/Remix a 3D game/}).getAttribute('href'),'/try')
    const skip=page.getByRole('link',{name:'Skip to content'})
    await skip.focus()
    await press('Enter')
    await focused(page.getByRole('main'),'Skip to content')
    await menu.focus()
    await press('Enter')
    await nav.waitFor()
    await focused(nav.getByRole('link').first(),'Mobile navigation entry')
    assert(await hasRing(nav.getByRole('link').first()),'Missing focus outline in mobile navigation')
    await press('ArrowDown')
    await focused(nav.getByRole('link',{name:'Explore'}),'Next navigation link')
    await press('End')
    await focused(nav.getByRole('button').last(),'Last navigation option')
    await tab()
    await nav.waitFor({state:'hidden'})
    // WebKit skips links by default on this platform.
    await focused(engine===webkit?game:page.getByRole('link',{name:'Play demo'}),'Mobile navigation exit')
    await menu.focus()
    await press('Enter')
    await focused(nav.getByRole('link').first(),'Mobile navigation reentry')
    await nav.getByRole('button',{name:'How it works'}).focus()
    await press('Enter')
    await page.getByRole('dialog',{name:'How it works'}).waitFor()
    await press('Escape')
    await dialog.waitFor({state:'hidden'})
    await focused(menu,'Guide close')
    await game.fill('A sunlit forest.')
    await press('Enter')
    await page.getByRole('dialog',{name:'Create game'}).waitFor()
    await page.locator('.idea-revision').waitFor()
    await press('Escape')
    await dialog.waitFor({state:'hidden'})
    await focused(game,'Composer close')
    assert(await hasRing(page.locator('.composer')),'Missing game idea focus outline')
    await menu.focus()
    await press('Enter')
    await nav.waitFor()
    await zoom(320)
    await press('Escape')
    await focused(menu,'Escape from navigation')
    await press('Enter')
    await nav.waitFor()
    await page.setViewportSize({width:1440,height:750})
    await nav.waitFor({state:'hidden'})
    const play=page.getByRole('link',{name:'Play Frostveil',exact:true})
    const ink=await play.evaluate(el=>getComputedStyle(el).color)
    await play.hover()
    assert.equal(await play.evaluate(el=>getComputedStyle(el).color),ink,'Frostveil text must stay dark on hover')
    assert.equal(await play.locator('svg').evaluate(el=>getComputedStyle(el).fill),ink,'Frostveil icon must match its label')
    await page.mouse.move(0,0)
    await play.focus()
    assert.equal(await play.evaluate(el=>getComputedStyle(el).color),ink,'Frostveil text must stay dark on focus')
    await zoom(320)
    await zoom(768)
    assert.equal(await menu.getAttribute('aria-expanded'),'false')
    if(engine===chromium)await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'})
    await page.goto('/explore')
    await search.waitFor()
    const feed=button('Play feed')
    const filters=button('Filters')
    await feed.waitFor()
    await page.getByRole('link',{name:'Make your own version of Rooftop Rush',exact:true}).waitFor()
    await press('/')
    await focused(search,'Search shortcut')
    assert(await hasRing(page.locator('.browse-search')),'Missing search focus outline')
    await search.fill('Pearlbound')
    await press('Escape')
    assert.equal(await search.inputValue(),'')
    assert((await search.boundingBox()).height>=44)
    await filters.focus()
    await press('Enter')
    const active=page.locator('#browse-options button[aria-pressed=true]')
    await focused(active,'Filter menu')
    await press('Escape')
    await focused(filters,'Filter exit')
    assert.equal(await filters.getAttribute('aria-expanded'),'false')
    await page.locator('.gallery .card').first().focus()
    assert.equal(await page.locator('.card-art img').first().evaluate(e=>getComputedStyle(e).transform),'none')
    await feed.focus()
    await press('Enter')
    await page.getByRole('dialog',{name:'Play feed'}).waitFor()
    const cards=dialog.getByRole('region',{name:'Game previews'})
    const frame=title=>dialog.locator('iframe[title="'+title+'"]').waitFor()
    await frame('Rooftop Rush')
    await cards.focus()
    await press('ArrowDown')
    await frame('Pulse Patrol')
    assert(await hasRing(cards),'Missing keyboard focus outline on previews')
    await press('End')
    await frame('Pearlbound')
    await dialog.locator('button[aria-disabled=true]').waitFor()
    await press('ArrowDown')
    await frame('Pearlbound')
    await press('Home')
    await frame('Rooftop Rush')
    assert.equal(await cards.getByRole('link').count(),1)
    await cards.getByRole('link').focus()
    await tab()
    await focused(dialog.locator('.feed-steps button').first(),'No tab to a hidden game')
    await frame('Rooftop Rush')
    await press('/')
    assert(!await target(search),'Search shortcut should not leave the dialog')
    await zoom(320)
    await press('Escape')
    await dialog.waitFor({state:'hidden'})
    await focused(feed,'Feed close')
    await zoom(390)
    await zoom(768)
    await press('Enter')
    await dialog.waitFor()
    await button('Close').click()
    await focused(feed,'Explicit feed close')
    assert.deepEqual(issues,[])
    console.log(engine.name(),'passed keyboard, focus, motion, narrow layout and zoom checks.')
  }finally{await browser.close()}
}

try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  for(const engine of [chromium,firefox,webkit])await verify(engine,origin)
}finally{await server.close()}
