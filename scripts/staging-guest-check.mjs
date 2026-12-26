// Public Playground smoke test. Run sequentially with PLAYWRIGHT_BROWSERS_PATH=0.
// Optional staging protection is scoped to this origin. No creator login or writes.
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium,firefox,webkit} from 'playwright'

const local=process.argv.includes('--local')
const requested=process.argv.slice(2).filter(n=>n!=='--local')
assert(requested.every(n=>['chromium','webkit','firefox'].includes(n)))
const dir=local?'local-report/guest-local':'local-report/guest-staging'
let origin='https://staging.jotcade.com',server
if(local){
  const {createServer}=await import('vite')
  const {default:react}=await import('@vitejs/plugin-react')
  server=await createServer({
    configFile:false,envDir:false,plugins:[react()],cacheDir:'.tmp/guest-check-vite',
    mode:'staging',logLevel:'error',server:{host:'127.0.0.1',port:52973,strictPort:true,hmr:false,watch:null},
    define:{'import.meta.env.JOTCADE_VERSION':'"0.0.0-local"','import.meta.env.JOTCADE_BUILT_AT':'"2026-01-01 00:00:00"'},
  })
  await server.listen()
  origin=new URL(server.resolvedUrls.local[0]).origin
}
const gate='.dev.vars.staging-login.txt'
const httpCredentials=!local&&existsSync(gate)?{...JSON.parse(readFileSync(gate,'utf8')),origin,send:'always'}:undefined
const guestReads=new Set(['/api/session','/api/app-releases'])
const options=[
  {id:'pearl',hash:'#pearl.Strong.36.100',title:'2D Pearlbound',buttons:['Strong','1.2s','100 pts']},
  {id:'orbit',hash:'#orbit.Lagoon.90.2',title:'3D Northlight Keeper',buttons:['Orbit','Lagoon','90s','2s']},
]
const report=[]
await mkdir(dir,{recursive:true})
const summarize=async row=>{
  console.log(JSON.stringify(row))
  await writeFile(dir+'/results.json',JSON.stringify(report,null,2)+'\n')
}
try{
for(const engine of [chromium,webkit,firefox]){
  const name=engine.name()
  if(requested.length&&!requested.includes(name))continue
  const row={name,checks:[],gets:0,blocked:[],errors:[]}
  report.push(row)
  let browser,page,phase='launch'
  try{
    if(!existsSync(engine.executablePath())){
      row.status='not installed'
      continue
    }
    browser=await engine.launch({args:engine===chromium?['--enable-unsafe-swiftshader']:[],timeout:20000})
    row.version=browser.version()
    const context=await browser.newContext({baseURL:origin,httpCredentials,serviceWorkers:'block',
      viewport:{width:1366,height:900},hasTouch:true,reducedMotion:'reduce'})
    await context.route('**/*',route=>{
      const r=route.request(),url=new URL(r.url())
      if(url.origin!==origin||r.method()!=='GET'||(url.pathname.startsWith('/api/')&&!guestReads.has(url.pathname))){
        row.blocked.push(r.method()+' '+url.pathname)
        return route.abort()
      }
      row.gets++
      if(local&&guestReads.has(url.pathname))return route.fulfill({json:url.pathname==='/api/session'?{username:null}:{releases:[]}})
      return route.continue()
    })
    page=await context.newPage()
    page.setDefaultTimeout(local?30000:12000)
    page.on('pageerror',e=>row.errors.push(e.message.slice(0,150)))
    page.on('response',r=>{
      if(r.status()>=400&&r.status()!==401)row.errors.push(r.status()+' '+new URL(r.url()).pathname)
    })
    const btn=name=>page.getByRole('button',{name,exact:true})
    async function footer(){
      await page.getByTestId('app-version').waitFor()
      await page.evaluate(async()=>{
        const badge=document.querySelector('.app-version')
        const main=document.querySelector('.try-main')
        const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        for(const fraction of [0,.5,1]){
          scrollTo(0,Math.ceil((document.documentElement.scrollHeight-innerHeight)*fraction))
          await frame()
          const b=badge.getBoundingClientRect()
          if(b.top<main.getBoundingClientRect().bottom-1)throw Error('Version overlaps Playground at '+innerWidth)
          if(fraction===1&&(b.top<0||b.bottom>innerHeight+1||!badge.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))))
            throw Error('Version is not accessible at '+innerWidth)
        }
        scrollTo(0,0)
        await frame()
      })
    }
    async function capture(tag){
      await page.evaluate(async()=>{await document.fonts.ready})
      const over=await page.locator('html,main,aside,.try-stage,header,.creative-screen,.try-panel fieldset,.try-switch')
        .evaluateAll(nodes=>nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className||n.tagName))
      await page.screenshot({path:dir+'/'+name+'-'+tag+'.png',fullPage:true,animations:'disabled'})
      assert.deepEqual(over,[],'Horizontal overflow in '+over.join(', '))
    }
    async function edition(game){
      const canvas=page.locator('.try-poster canvas[data-renderer]'+(game.id==='pearl'?'[data-renderer=reef]':':not([data-renderer=reef])'))
      await canvas.waitFor()
      assert.equal(new URL(page.url()).hash,game.hash)
      for(const option of [game.title,...game.buttons])assert.equal(await btn(option).getAttribute('aria-pressed'),'true',option)
      await btn('Sign in to save').waitFor()
      const poster=await canvas.evaluate(el=>{
        const ctx=el.getContext('2d')
        const pixels=ctx.getImageData(0,0,el.width,el.height).data
        return {renderer:el.dataset.renderer,colors:new Set(new Uint32Array(pixels.buffer)).size}
      })
      assert(poster.colors>1024,'Blank preview')
      return poster
    }
    for(const game of options){
      phase='open '+game.id
      const check={game:game.id}
      row.checks.push(check)
      const response=await page.goto('/try'+game.hash,{waitUntil:'domcontentloaded',timeout:25000})
      if(response)assert.equal(response.status(),200,'Playground HTTP '+response.status())
      check.navigation=response?'direct':'hashchange'
      check.poster=await edition(game)
      phase='responsive '+game.id
      const mobile=game.id==='pearl'
      const widths=[320,768,900,1366]
      for(const width of mobile?[...widths].reverse():widths){
        await page.setViewportSize({width,height:width===320?760:900})
        if(width<=900)await footer()
        await capture(game.id+'-'+width)
      }
      check.widths=widths
      phase='start '+game.id
      await btn('Play your version').click()
      const player=page.locator('.free-player[data-phase=running],.free-player[data-phase=error]')
      await player.waitFor()
      const board=page.getByTestId('free-play')
      if(!mobile){
        row.gpu=await board.evaluate(c=>{
          const gl=c.getContext('webgl2')
          if(!gl)return {webgl2:false}
          const info=gl.getExtension('WEBGL_debug_renderer_info')
          return {webgl2:true,renderer:gl.getParameter(info?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)}
        })
      }
      if(await player.getAttribute('data-phase')==='error'){
        check.error=await player.locator('[role=status] strong').innerText()
        assert(!mobile&&!row.gpu.webgl2&&/WebGL 2/.test(check.error),check.error)
        row.status='3D unavailable'
      }else{
        phase='interaction '+game.id
        await board.scrollIntoViewIfNeeded()
        const b=await board.boundingBox()
        if(mobile)await page.touchscreen.tap(b.x+b.width*.5,b.y+b.height*401/540)
        else await page.mouse.click(b.x+b.width*.806,b.y+b.height*.73)
        await page.waitForFunction(min=>Number(document.querySelector('[data-testid=free-score]')?.textContent)>=min,mobile?100:50)
        check.score=Number(await page.getByTestId('free-score').innerText())
        if(mobile)assert.equal(check.score,100)
      }
      await capture(game.id+'-play')
      await btn('Stop & edit').click()
      await edition(game)
    }
    phase='switch back and forth'
    for(const game of options){
      await btn(game.title).click()
      await edition(game)
    }
    row.switched=true
    phase='reload shared 3D link'
    const response=await page.reload({waitUntil:'domcontentloaded',timeout:25000})
    assert.equal(response.status(),200)
    await edition(options[1])
    row.reloaded=true
    phase='network and page errors'
    assert.deepEqual(row.blocked,[])
    assert.deepEqual(row.errors,[])
    row.status??='passed'
  }catch(e){
    row.status='failed';row.phase=phase
    row.failure=String(e.message).split('\n')[0].slice(0,200)
    process.exitCode=1
    await page?.screenshot({path:dir+'/'+name+'-failure.png',timeout:4000}).catch(()=>{})
  }finally{
    await browser?.close()
    await summarize(row)
  }
}
}finally{await server?.close()}
