// Run with PLAYWRIGHT_BROWSERS_PATH=0. Every account, API response and save is local.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, mkdir } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false, envDir: false, plugins: [react()], cacheDir: '.tmp/playlab-vite',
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

  browser = await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  await mkdir('local-report/playlab',{recursive:true})
  for(const example of ['arhiva-zorilor','cloud-circuit']){
    const config = creativeWorld(JSON.parse(await readFile('docs/examples/'+example+'.json','utf8')))
    const game={config,id:randomUUID(),title:config.title,description:config.description,art:1,prompt:'',live:null,version:1,updated:Date.now(),plays:0}
    const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',viewport:{width:1366,height:820}})
    const issues=[],writes=[]
    page.setDefaultTimeout(16000)
    page.on('pageerror',e=>issues.push(e.message))
    await page.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname
      if(url.origin!==origin)return route.abort()
      if(!path.startsWith('/api/'))return route.continue()
      if(request.method()!=='GET')writes.push(path)
      const send=json=>route.fulfill({json})
      if(path==='/api/session')return send({username:'game_tester'})
      if(path.startsWith('/api/studio-chat/'))return send({messages:[],cursor:0})
      if(path==='/api/preview')return send({enabled:true,unlimited:true,remaining:99,personalRemaining:9})
      if(path==='/api/games/'+game.id)return send({game})
      return send({})
    })
    const btn=name=>page.getByRole('button',{name,exact:true})
    const lab=page.getByTestId('play-lab')
    const snap=async id=>{
      await page.screenshot({path:'local-report/playlab/'+example+'-'+id+'.png'})
      const wide=await page.locator('html,dialog[open],.dialog-body,.lab,.lab-film,.lab-timeline,.screen-tools,.look-editor,.look-pane').evaluateAll(nodes=>
        nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(e=>e.className||e.tagName))
      assert.deepEqual(wide,[])
    }
    try{
      await page.goto('/studio/'+game.id)
      await btn('Art direction').click()
      const style=page.getByRole('dialog',{name:'Art direction'})
      const scene=style.locator('canvas[data-renderer]')
      await scene.waitFor()
      const original=await scene.evaluate(c=>c.toDataURL())
      await btn('Aurora').click()
      if(config.creative.format==='3d')await style.getByLabel('Material').selectOption('water')
      await snap('art')
      assert.notEqual(await scene.evaluate(c=>c.toDataURL()),original)
      await btn('Compare').click()
      await btn('Show edits').waitFor()
      assert.equal(await scene.evaluate(c=>c.toDataURL()),original)
      await btn('Show edits').click()
      await btn('Reset').click()
      assert(await btn('Preview changes').isDisabled())
      await btn('Dunes').click()
      await page.setViewportSize({width:320,height:660})
      await snap('art-phone')
      await btn('Preview changes').click()
      await page.setViewportSize({width:1366,height:820})
      await btn('Discard').click()
      await btn('Art direction').waitFor()
      assert.deepEqual(writes,[])
      await btn('Test game').click()
      await lab.locator('canvas[data-renderer]').waitFor()
      assert.match(await lab.innerText(),/checks passed/i)
      assert.equal(await lab.locator('canvas').getAttribute('data-renderer'),config.creative.format==='2d'?'canvas':'three')
      await btn('Next sample').click()
      await lab.locator('.lab-data time').filter({hasNotText:'0.00 s'}).waitFor()
      await btn('Previous sample').click()
      await btn('Play replay').click()
      await lab.locator('.lab-data time').filter({hasNotText:'0.00 s'}).waitFor()
      await btn('Play replay').waitFor()
      await snap('desktop')
      const saved=page.waitForEvent('download')
      await btn('Save frame').click()
      assert.match((await saved).suggestedFilename(),/^jotcade-frame-\d+.png$/)
      await page.setViewportSize({width:320,height:660})
      if(!await lab.isVisible()){
        await page.getByRole('tab',{name:'Preview'}).click()
        await btn('Test game').click()
      }
      await lab.locator('canvas[data-renderer]').waitFor()
      await snap('mobile')
      await lab.locator('.lab-custom summary').click()
      await btn('Add Space').click()
      await lab.getByLabel('Expected outcome').selectOption('won')
      await btn('Run test').click()
      await lab.getByText('0 of 1 checks passed').waitFor()
      await btn('Add Space').click()
      await btn('Add E').click()
      if(config.creative.format==='2d')await btn('Add Q').click()
      else{
        await lab.getByLabel('Hold duration').selectOption('30')
        await btn('Add up').click()
      }
      await btn('Run test').click()
      await lab.getByText('1 of 1 checks passed').waitFor()
      await btn('Run test').scrollIntoViewIfNeeded()
      await snap('custom')
      await btn('Pin check').click()
      await btn('Pinned (1)').click()
      await btn('Unpin check').waitFor()
      await btn('Automatic').click()
      await lab.locator('canvas[data-renderer]').waitFor()
      await lab.getByText('0 of 1 checks passed').waitFor({state:'hidden'})
      await btn('Clear').click()
      await lab.getByLabel('Hold duration').selectOption('1')
      await btn('Add E').click()
      await btn('Run test').click()
      await btn('Add this issue to Chat').click()
      const box=page.getByRole('textbox',{name:'Message Jotcade AI',exact:true})
      await box.waitFor()
      assert.match(await box.inputValue(),/Inputs in order: b\. Expected Reach victory/)
      await box.fill('')
      await lab.waitFor({state:'hidden'})
      await page.setViewportSize({width:1366,height:820})
      game.version=2
      await page.reload()
      await btn('Publish').click()
      await page.locator('.lab-pinned summary').filter({hasText:'1 of 1 checks passed'}).waitFor()
      await page.locator('.lab-release:not(.lab-pinned) summary').click()
      await snap('publish')
      assert.match(await page.locator('.lab-release:not(.lab-pinned) summary').innerText(),/[1-4] of [1-4] checks passed/)
      await btn('Keep as draft').click()
      await btn('Test game').click()
      await btn('Pinned (1)').click()
      await btn('Unpin check').click()
      await btn('Pinned (1)').waitFor({state:'detached'})
      await page.keyboard.press('Escape')
      await btn('Play preview').click()
      await page.locator('.free-player[data-phase=running]').waitFor()
      const board=page.getByTestId('free-play')
      const waitForSteps=async()=>{
        const current=Number(await board.getAttribute('data-tick'))
        await page.waitForFunction(n=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>n+3,current)
      }
      await board.focus()
      for(const key of ['Space','Space','e']){await page.keyboard.press(key);await waitForSteps()}
      if(config.creative.format==='2d')await page.keyboard.press('q')
      else await page.keyboard.down('ArrowUp')
      await page.locator('.free-player[data-phase=won]').waitFor()
      await page.keyboard.up('ArrowUp')
      await btn('Stop preview').click()
      await btn('Test game').click()
      await btn('Last run').click()
      await lab.getByText('1 of 1 checks passed').waitFor()
      await lab.getByText('Replay · won · 100 pts').waitFor()
      await btn('Pin check').click()
      await btn('Pinned (1)').click()
      await btn('Unpin check').waitFor()
      await snap('recording')
      await page.reload()
      await btn('Test game').click()
      await btn('Pinned (1)').click()
      await lab.getByText('Replay · won · 100 pts').waitFor()
      assert.equal(await btn('Last run').count(),0)
      await btn('Unpin check').click()
      assert.deepEqual(issues,[])
      assert.deepEqual(writes,[])
      console.log('Passed',example,'replay, PNG, mobile, failing and successful input tests, non-publishing review.')
    }catch(e){
      await page.screenshot({path:'local-report/playlab/'+example+'-failure.png'})
      console.log(issues, writes, (await page.locator('body').innerText()).slice(0,180))
      throw e
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  await server.close()
}
