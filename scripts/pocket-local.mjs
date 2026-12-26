// Exercise the real export modal and the exact HTML it downloads. No server,
// credentials or external requests. Run after the staging assets are built.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'

const output='local-report/pocket'
mkdirSync(output,{recursive:true})
const runtime=readFileSync('dist-staging/pocket-runtime.zip')
const origin='https://pocket.invalid'
const ui=buildSync({
  stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client'
    import {flushSync} from 'react-dom'
    import {ExportGame} from './src/ExportGame'
    import {creativeWorld} from './src/creative/project'
    import {pearlbound} from './src/creative/free/pearlbound'
    import {lighthouse} from './src/creative/free/lighthouse'
    const root=createRoot(document.querySelector('main'))
    window.mount=(slug,visibility)=>{
      const creative=slug==='reef'?pearlbound:lighthouse
      const release={gameId:'private-project-id',number:17,compatibility:'bc'.repeat(32),engine:2,schema:1}
      const live=visibility?{...release,visibility,version:24,path:'/play/'+slug}:null
      // The draft and the inspected release intentionally have different engines.
      const project={id:release.gameId,live,title:'private-draft',token:'private-token',config:{kind:'runner'}}
      flushSync(()=>root.render(<ExportGame project={project}/>))
      return {
        title:creative.title+' · Și vânt',slug,creator:'private-creator',prompt:'private-prompt',release,
        config:creativeWorld({...creative,memory:'private-memory'}),
        origin:{owner:'coral',slug:'tidal',release:3}
      }
    }
  `},
  jsx:'automatic',loader:{'.css':'empty'},define:{'import.meta.env.MODE':'"staging"','process.env.NODE_ENV':'"production"'},
  bundle:true,format:'iife',write:false,
}).outputFiles[0].text

const button=(page,name)=>page.getByRole('button',{name,exact:true})
function monitor(page,errors){
  page.setDefaultTimeout(20000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
}
async function download(browser,slug,errors){
  const page=await browser.newPage({acceptDownloads:true,serviceWorkers:'block'})
  monitor(page,errors)
  const api=origin+'/api/play/'+slug
  let game,reads=0,archives=0,downloads=0
  let release
  const gate=new Promise(resolve=>{release=resolve})
  page.on('download',()=>downloads++)
  await page.route('**/*',async route=>{
    const req=route.request()
    if(req.method()==='GET'){
      if(req.url()===origin+'/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><main></main>'})
      if(req.url()===api){
        const current=game
        if(++reads===1)await gate
        return route.fulfill({json:{game:current}})
      }
      if(req.url()===origin+'/pocket-runtime.zip'){
        archives++
        return route.fulfill({contentType:'application/zip',body:runtime})
      }
    }
    errors.push(req.method()+' '+req.url())
    return route.abort()
  })
  try{
    await page.goto(origin)
    await page.addScriptTag({content:ui})
    const mount=visibility=>page.evaluate(([slug,v])=>window.mount(slug,v),[slug,visibility])
    const open=button(page,'Export game')
    for(const visibility of [null,'unlisted']){
      await mount(visibility)
      assert.equal(await open.count(),0)
    }
    const live=game=await mount('public')
    assert.equal(reads,0)
    const inspect=page.waitForRequest(api)
    await open.click()
    await inspect
    const html=button(page,'Download HTML')
    assert.equal(await html.count(),0,'HTML offered before checking the public release')
    release()
    await html.waitFor()
    assert(await html.isDisabled())
    assert(await button(page,'Download ZIP').isDisabled())
    await page.getByRole('checkbox',{name:/distribution rights/}).check()
    assert(await html.isEnabled())
    if(slug==='reef'){
      // Race a new release against the open dialog, changing one identifier
      // at a time. No stale response may cause an archive fetch or download.
      for(const delta of [{gameId:'changed'},{number:18},{compatibility:'ef'.repeat(32)},{slug:'moved'}]){
        game=delta.slug?{...live,...delta}:{...live,release:{...live.release,...delta}}
        const refreshed=page.waitForResponse(api)
        await html.click()
        await refreshed
        await page.getByRole('alert').filter({hasText:/release changed/i}).waitFor()
        assert.equal(archives,0)
        assert.equal(downloads,0)
      }
      game=live
    }
    const ready=page.waitForEvent('download')
    await html.click()
    const file=await ready
    assert.equal(reads,slug==='reef'?6:2)
    assert.equal(archives,1)
    assert.equal(downloads,1)
    assert.equal(file.suggestedFilename(),slug+'-v17.html')
    const path=output+'/'+file.suggestedFilename()
    await file.saveAs(path)
    const text=readFileSync(path,'utf8')
    const data=text.match(/<script id="game" type="application\/octet-stream">([A-Za-z0-9+/=]+)<\/script>/)?.[1]
    assert(data&&!text.includes('__JOTCADE_PROJECT_BASE64__'))
    const payload=Buffer.from(data,'base64').toString('utf8')
    assert(!payload.includes('private-'))
    const project=JSON.parse(payload)
    assert.equal(project.memory,'')
    assert.equal(project.title,live.title)
    assert.deepEqual(project.scripts,live.config.creative.scripts)
    assert.equal(project.attribution,'Remixed from @coral / tidal v3')
    return {project,path}
  }finally{release();await page.close()}
}

async function play(browser,{project,path},errors){
  const mobile=project.format==='2d'
  const page=await browser.newPage({
    offline:true,serviceWorkers:'block',isMobile:mobile,hasTouch:mobile,
    viewport:mobile?{width:390,height:844}:{width:880,height:560},
  })
  monitor(page,errors)
  const href=pathToFileURL(path).href
  page.on('request',r=>{if(r.url()!==href&&!r.url().startsWith('blob:'))errors.push(r.url())})
  await page.addInitScript(()=>{
    document.addEventListener('securitypolicyviolation',e=>console.error('CSP '+e.violatedDirective))
    window.fetch=async url=>{console.error('Unexpected fetch '+url);throw Error('Offline')}
  })
  try{
    await page.goto(href)
    await page.locator('.cover canvas[data-tick]').waitFor()
    assert.equal(await page.locator('h1').innerText(),project.title)
    assert.equal(await page.locator('.intro small').innerText(),project.attribution)
    await button(page,'Play game').click()
    const running=page.locator('[data-phase=running] .creative-board')
    await running.waitFor()
    assert.equal(await running.getAttribute('data-renderer'),mobile?'canvas':'three')
    await page.keyboard.down('ArrowRight')
    await page.locator('[data-pad-key=Right][data-pressed=true]').waitFor({state:'attached'})
    await page.keyboard.up('ArrowRight')
    await page.waitForFunction(()=>Number(document.querySelector('.creative-board')?.dataset.tick)>3)
    if(mobile)await page.locator('[data-pad-key=Up]').tap()
    await button(page,'How to play').click()
    await page.locator('dialog .primary').click()
    await running.waitFor()
    await button(page,'Back to menu').click()
    await page.locator('.cover canvas[data-tick]').waitFor()
  }finally{await page.close()}
}

const browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
  for(const slug of ['reef','beacon']){
    const errors=[]
    const file=await download(browser,slug,errors)
    await play(browser,file,errors)
    assert.deepEqual(errors,[])
    console.log(file.project.title,'passed release inspection, rights, HTML download and offline play')
  }
}finally{await browser.close()}
