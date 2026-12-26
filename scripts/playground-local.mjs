// Run with PLAYWRIGHT_BROWSERS_PATH=0. Every account, API response and save is local.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, mkdir } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false, envDir: false, plugins: [react()], cacheDir: '.tmp/playground-vite',
  mode: 'staging', logLevel: 'error',
  define: {
    'import.meta.env.JOTCADE_VERSION': JSON.stringify('0.0.0-local'),
    'import.meta.env.JOTCADE_BUILT_AT': JSON.stringify('2026-01-01 00:00:00'),
  },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
})
let browser
try {
  await server.listen()
  const origin = new URL(server.resolvedUrls.local[0]).origin
  const { checkProject } = await server.ssrLoadModule('/src/creative/project.ts')

  browser = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  const dir='local-report/playground'
  await mkdir(dir,{recursive:true})
  const id=randomUUID()
  for(const width of [1440,390,320]){
    const page=await browser.newPage({baseURL:origin,viewport:{width,height:width>600?940:820},hasTouch:width<600,serviceWorkers:'block'})
    const errors=[],posts=[]
    let owner=null,game
    const snap=async name=>{
      await page.screenshot({path:dir+'/'+name+'-'+width+'.png',fullPage:true})
      const offenders=await page.locator('html,main,aside,.try-stage,header,.creative-screen,.try-panel fieldset').evaluateAll(els=>
        els.filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.className||x.tagName))
      assert.deepEqual(offenders,[])
    }
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),p=url.pathname
      if(url.origin!==origin)return route.abort()
      if(!p.startsWith('/api/'))return route.continue()
      const respond=json=>route.fulfill({json})
      if(req.method()!=='GET')posts.push(p)
      if(p==='/api/session')return respond({username:owner})
      if(p==='/api/auth/options')return respond({google:true})
      if(p==='/api/login'){
        owner='test_player'
        return respond({username:owner})
      }
      if(p==='/api/games'){
        game={...req.postDataJSON().draft,id,live:null,updated:Date.now(),plays:0,version:1}
        return respond({game})
      }
      if(p==='/api/games/'+id)return respond({game})
      if(p==='/api/preview')return respond({enabled:true,unlimited:true,remaining:80})
      return respond({messages:[],cursor:0})
    })
    const btn=name=>page.getByRole('button',{name,exact:true})
    page.setDefaultTimeout(18000)
    try{
      await page.goto('/')
      await page.getByRole('link',{name:/Remix a 3D game/}).click()
      const frame=page.locator('.try-poster canvas[data-renderer]')
      await frame.waitFor()
      await snap('start')
      const original=await frame.evaluate(c=>c.toDataURL())
      await btn('Orbit').click()
      await btn('Lagoon').click()
      await btn('90s').click()
      await btn('2s').click()
      await snap('remixed')
      assert.equal(new URL(page.url()).hash,'#orbit.Lagoon.90.2')
      if(width===320)await page.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{get(){throw Error('No storage')}}))
      assert.notEqual(await frame.evaluate(c=>c.toDataURL()),original)
      await page.reload()
      await frame.waitFor()
      for(const k of ['Orbit','Lagoon','90s','2s'])assert.equal(await btn(k).getAttribute('aria-pressed'),'true')
      const dl=page.waitForEvent('download')
      await btn('Download project').click()
      const exported=JSON.parse(await readFile(await (await dl).path(),'utf8'))
      assert.deepEqual(checkProject(exported),[])
      assert(exported.scripts[0].source.includes('s.duration=2700'))
      assert(exported.scripts[0].source.includes('s.recharge=60'))
      assert(exported.scripts[2].source.includes("backdrop('orbit')"))
      if(width<600){
        if(width===320)await page.getByText(/Storage is off/).waitFor()
        await btn('Sign in to save').scrollIntoViewIfNeeded()
        await page.screenshot({path:dir+'/settings-'+width+'.png'})
        const poster=await btn('Play your version').boundingBox()
        assert(poster.y>=-1&&poster.y+poster.height<450)
      }
      await page.goto('/try#reef.Pearl.45.6')
      await page.locator('button[aria-pressed="true"]').filter({hasText:'Reef'}).waitFor()
      await frame.waitFor()
      assert.equal(await btn('Reef').getAttribute('aria-pressed'),'true')
      await btn('Play your version').click()
      await page.locator('.free-player[data-phase=running]').waitFor()
      const board=page.getByTestId('free-play')
      const bounds=await board.boundingBox()
      const pos=[bounds.x+bounds.width*.806,bounds.y+bounds.height*.73]
      if(width<600)await page.touchscreen.tap(...pos)
      else await page.mouse.click(...pos)
      await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-score]')?.innerText.trim())>=50)
      await snap('flying')
      await btn('Stop & edit').click()
      await frame.waitFor()
      assert.deepEqual(posts,[])
      await btn('Sign in to save').click()
      const dialog=page.getByRole('dialog')
      assert.equal(await dialog.getByRole('link',{name:'Continue with Google'}).getAttribute('href'),'/api/creator/google?return=%2Ftry')
      if(width===1440){
        await dialog.locator('input[name=username]').fill('test_player')
        await dialog.locator('input[name=password]').fill(randomUUID())
        await dialog.getByRole('button',{name:'Log in',exact:true}).click()
        await btn('Save to My Games').waitFor()
        assert.deepEqual(posts,['/api/login'])
        await btn('Save to My Games').click()
        await page.waitForURL('**/studio/'+id)
        assert.deepEqual(posts,['/api/login','/api/games'])
        assert.equal(game.live,null)
        assert.deepEqual(checkProject(game.config.creative),[])
        assert(game.config.creative.scripts[2].source.includes("backdrop('reef')"))
      }
      assert.deepEqual(errors,[])
      console.log('Playground passed',width,posts.length,'controlled writes')
    }catch(e){
      console.log('Page errors',errors,posts)
      await page.screenshot({path:dir+'/failure-'+width+'.png'})
      throw e
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  await server.close()
}
