// Run with PLAYWRIGHT_BROWSERS_PATH=0. Every account, API response and save is local.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false, envDir: false, plugins: [react()], cacheDir: '.tmp/workbench-vite',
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
  const { creativeWorld } = await server.ssrLoadModule('/src/creative/project.ts')
  const {tideFoundry}=await server.ssrLoadModule('/src/creative/free/tideFoundry.ts')
  const project=structuredClone(tideFoundry)
  const config=creativeWorld(project)
  const game={id:randomUUID(),title:project.title,config,prompt:'',description:project.objective,updated:Date.now(),plays:25,version:2,
    live:{number:1,version:2,path:'/play/sample',visibility:'public',compatibility:'sample'}}
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',viewport:{width:1366,height:820}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(16000)
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin)return route.abort()
    const path=url.pathname
    const reply=json=>route.fulfill({json})
    if(!path.startsWith('/api/'))return route.continue()
    if(path==='/api/session')return reply({username:'tester'})
    if(path==='/api/builds'&&req.postDataJSON().action==='history')return reply({recent:[]})
    if(path==='/api/games/insights'&&req.postDataJSON().project===game.id&&req.postDataJSON().action==='lab')return reply({
      release:1,mode:'off',groups:[{release:1,starts:25,verified:21,wins:6,arm:'A',device:'touch',seconds:800}],
      spots:[{stage:1,cell:23,losses:9}],channels:[],retention:{guests:0,eligible1:0,returned1:0,eligible7:0,returned7:0}})
    if(path.startsWith('/api/studio-chat/'))return reply({messages:[],cursor:0})
    if(path==='/api/preview'&&req.method()==='GET')return reply({enabled:true,remaining:12,personalRemaining:4,unlimited:true})
    if(req.method()!=='GET')errors.push('Unexpected post '+path)
    if(path==='/api/games/'+game.id)return reply({game})
    return reply({})
  })
  await page.goto('/studio/'+game.id)
  const button=name=>page.getByRole('button',{name,exact:true})
  const box=page.getByRole('textbox',{name:'Message Jotcade AI'})
  const snap=async name=>{
    assert(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open],.studio-bench')].every(el=>el.scrollWidth<=el.clientWidth+1)))
    await page.screenshot({path:'.tmp/bench-'+name+'.png'})
  }
  await button('Edit scene').waitFor()
  await snap('wide')
  await button('Edit scene').click()
  await button('Polar night').click()
  await button('Undo canvas edit').click()
  await button('Redo canvas edit').click()
  await snap('canvas')
  await button('Review in Studio').click()
  await button('Discard').click()
  await button('Audio').click()
  await page.getByLabel('Describe your sound').fill('Adaugă ambianță de ploaie.')
  await button('Try mix').click()
  await snap('audio')
  await button('Preview changes').click()
  await button('Discard').click()
  await button('Improve').click()
  await button('Use results in chat').click()
  assert((await box.inputValue()).includes('21 verified results'))
  await box.fill('Adaugă ambianță de ploaie.')
  await button('Preview audio').click()
  await button('Discard').click()
  assert.equal(await box.inputValue(),'Adaugă ambianță de ploaie.')
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('tab',{name:'Preview'}).click()
  await snap('phone')
  await page.getByRole('tab',{name:'Chat'}).click()
  await box.fill('Verifică FPS')
  await page.locator('.chat-buttons').getByRole('button',{name:'Performance'}).click()
  await button('Review in chat').waitFor()
  await snap('performance')
  await button('Review in chat').click()
  await box.waitFor()
  assert((await box.inputValue()).includes(' FPS'))
  assert.deepEqual(errors,[])
  console.log('Workbench verified across desktop and mobile. Scene edit, undo/redo, audio preview and discard, live data to chat, browser performance sample to chat. No AI or writes.')
}finally{await browser?.close();await server.close()}
