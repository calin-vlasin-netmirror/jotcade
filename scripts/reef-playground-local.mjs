// PLAYWRIGHT_BROWSERS_PATH=0 node scripts/reef-playground-local.mjs
// All API responses, including the sign-in redirect, are local fixtures.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir,readFile} from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const server=await createServer({
  configFile:false,envDir:false,plugins:[react()],cacheDir:'.tmp/reef-playground-vite',
  mode:'staging',logLevel:'error',
  define:{
    'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),
    'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00'),
  },
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
let browser
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {checkProject}=await server.ssrLoadModule('/src/creative/project.ts')
  const {diveProject}=await server.ssrLoadModule('/src/tryReef.ts')
  const expected=diveProject({tide:'Strong',boost:36,points:100})
  const dir='local-report/reef-playground'
  await mkdir(dir,{recursive:true})
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  for(const width of [1440,390,320]){
    const page=await browser.newPage({baseURL:origin,viewport:{width,height:width===1440?920:width===390?844:640},
      hasTouch:width<600,serviceWorkers:'block'})
    page.setDefaultTimeout(25000)
    const posts=[],errors=[],scripts=[],id=randomUUID()
    let owner=null,game
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(noStorage=>{
      Object.defineProperty(navigator,'clipboard',{value:{writeText(){throw Error('Clipboard blocked')}}})
      if(noStorage)Object.defineProperty(window,'sessionStorage',{get(){throw Error('No storage')}})
    },width===320)
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url()),p=url.pathname
      if(url.origin!==origin)return route.abort()
      if(req.resourceType()==='script')scripts.push(p)
      if(!p.startsWith('/api/'))return route.continue()
      if(req.method()!=='GET')posts.push(p)
      const send=json=>route.fulfill({json})
      if(p==='/api/session')return send({username:owner})
      if(p==='/api/auth/options')return send({google:true})
      if(p==='/api/creator/google'){
        assert.equal(url.searchParams.get('return'),'/try')
        owner='reef_tester'
        return route.fulfill({status:302,headers:{location:'/try'}})
      }
      if(p==='/api/login'){
        owner='reef_tester'
        return send({username:owner})
      }
      if(p==='/api/games'){
        game={...req.postDataJSON().draft,id,live:null,updated:Date.now(),plays:0,version:1}
        return send({game})
      }
      if(p==='/api/games/'+id)return send({game})
      if(p==='/api/preview')return send({enabled:true,unlimited:true,remaining:12})
      return send({messages:[],cursor:0})
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const hash=()=>new URL(page.url()).hash
    const poster=page.locator('.try-poster canvas[data-renderer=reef]')
    const flight=page.locator('.try-poster canvas[data-renderer]:not([data-renderer=reef])')
    const stamp='#pearl.Strong.36.100'
    const snapshot=async label=>{
      await page.evaluate(()=>document.fonts.ready)
      const over=await page.locator('html,main,aside,.try-stage,header,.creative-screen,.try-panel fieldset,.try-switch')
        .evaluateAll(nodes=>nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className||n.tagName))
      assert.deepEqual(over,[])
      await page.screenshot({path:dir+'/'+label+'-'+width+'.png',fullPage:true,animations:'disabled'})
    }
    try{
      await page.goto('/try#orbit.Lagoon.90.2')
      await flight.waitFor()
      // The game itself is one of the ready games of the catalog, its settings are not.
      assert.deepEqual(scripts.filter(s=>/tryReef|free\/tuning/.test(s)),[])
      await button('2D Pearlbound').click()
      await poster.waitFor()
      assert.equal(hash(),'#pearl')
      const colors=await poster.evaluate(c=>new Set(new Uint32Array(c.getContext('2d').getImageData(0,0,c.width,c.height).data.buffer)).size)
      assert(colors>1024)
      await snapshot('start')
      for(const option of ['Strong','1.2s','100 pts'])await button(option).click()
      assert.equal(hash(),stamp)
      await button('Copy remix link').click()
      assert.equal(await page.getByRole('textbox',{name:'Remix link'}).inputValue(),origin+'/try'+stamp)
      const download=page.waitForEvent('download')
      await button('Download project').click()
      const file=JSON.parse(await readFile(await (await download).path(),'utf8'))
      assert.deepEqual(checkProject(file),[])
      assert.deepEqual(file,expected)
      await button('Reset').click()
      assert.equal(hash(),'#pearl')
      await page.goto('/try'+stamp)
      await button('3D Northlight Keeper').click()
      await flight.waitFor()
      assert.equal(hash(),'#orbit.Lagoon.90.2')
      await button('2D Pearlbound').click()
      await poster.waitFor()
      assert.equal(hash(),stamp)
      await page.reload()
      await poster.waitFor()
      for(const option of ['Strong','1.2s','100 pts'])assert.equal(await button(option).getAttribute('aria-pressed'),'true')
      await snapshot('custom')
      await button('Play your version').click()
      await page.locator('.free-player[data-phase=running]').waitFor()
      const board=page.getByTestId('free-play')
      const go=async y=>{
        const b=await board.boundingBox()
        const pos=[b.x+b.width*.5,b.y+b.height*y/540]
        if(width<600)await page.touchscreen.tap(...pos)
        else await page.mouse.click(...pos)
      }
      await go(401)
      await page.getByTestId('free-score').filter({hasText:/^100$/}).waitFor()
      await go(100)
      await page.getByTestId('free-score').filter({hasText:/^250$/}).waitFor()
      await snapshot('playing')
      await button('Stop & edit').click()
      await poster.waitFor()
      assert.deepEqual(posts,[])
      await button('Sign in to save').click()
      const dialog=page.getByRole('dialog')
      const google=dialog.getByRole('link',{name:'Continue with Google'})
      await google.waitFor()
      if(width===320){
        await page.getByText(/Storage is off/).waitFor()
        await dialog.locator('input[name=username]').fill('reef_tester')
        await dialog.locator('input[name=password]').fill(randomUUID())
        await dialog.getByRole('button',{name:'Log in',exact:true}).click()
      }else{
        await google.click()
        // The redirect loads a fresh development module graph in Vite.
        await button('Save to My Games').waitFor({timeout:60000})
        await poster.waitFor()
      }
      await button('Save to My Games').waitFor()
      assert.equal(hash(),stamp)
      const authWrites=width===320?['/api/login']:[]
      assert.deepEqual(posts,authWrites)
      if(width===1440){
        owner='other_account'
        await button('Save to My Games').click()
        await page.getByText(/Your account changed/).waitFor()
        assert.deepEqual(posts,authWrites)
      }
      await button('Save to My Games').click()
      await page.waitForURL('**/studio/'+id)
      assert.deepEqual(posts,[...authWrites,'/api/games'])
      assert.equal(game.live,null)
      assert.equal(game.prompt,'')
      assert.deepEqual(game.config.creative,expected)
      assert.deepEqual(errors,[])
      console.log('PASS Pearlbound',width,'guest play, exact export, link, reload, account and explicit draft')
    }catch(error){
      console.error(width,page.url(),errors,posts)
      await page.screenshot({path:dir+'/error-'+width+'.png',fullPage:true})
      throw error
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  await server.close()
}
