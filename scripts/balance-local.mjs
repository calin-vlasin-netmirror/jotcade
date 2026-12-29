// Run with PLAYWRIGHT_BROWSERS_PATH=0. Every account, API response and save is local.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false, envDir: false, plugins: [react()], cacheDir: '.tmp/balance-vite',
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
  await mkdir('local-report/balance',{recursive:true})
  for(const example of ['pearlbound','lighthouse']){
    const source=(await server.ssrLoadModule('/src/creative/free/'+example+'.ts'))[example]
    const config=creativeWorld(source)
    const game={config,id:randomUUID(),title:config.title,description:config.description,art:1,prompt:'',live:null,version:1,updated:Date.now(),plays:0}
    const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',viewport:{width:1366,height:820}})
    const issues=[],writes=[]
    page.setDefaultTimeout(35000)
    page.on('pageerror',e=>issues.push(e.message))
    await page.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname
      if(url.origin!==origin)return route.abort()
      if(!path.startsWith('/api/'))return route.continue()
      if(request.method()!=='GET'){
        writes.push(path)
        if(path==='/api/games/'+game.id){
          const {draft,version}=request.postDataJSON()
          if(version!==1||!draft?.config)return route.abort()
          game.config=draft.config
          game.version=2
          return route.fulfill({json:{game}})
        }
        return route.abort()
      }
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
      await page.screenshot({path:'local-report/balance/'+example+'-'+id+'.png'})
      const wide=await page.locator('html,dialog[open],.dialog-body,.lab,.lab-film,.lab-timeline,.screen-tools,.balance-panel,.balance-dial,.balance-results,.look-editor,.look-pane').evaluateAll(nodes=>
        nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(e=>e.className||e.tagName))
      assert.deepEqual(wide,[])
    }
    try{
      const diver=example==='pearlbound'
      const key=diver?'deliveryPoints':'heartPoints'
      const from=diver?150:100,to=diver?200:170
      const input=page.locator('#tune-'+key)
      await page.goto('/studio/'+game.id)
      await btn('Test game').click()
      await btn('Balance').click()
      assert.equal(await input.inputValue(),String(from))
      const compare=btn('Compare runs')
      assert(await compare.isDisabled())
      await input.fill('123456')
      assert.equal(await input.getAttribute('aria-invalid'),'true')
      assert(await compare.isDisabled())
      await input.fill(String(to))
      await btn('Reset all').click()
      assert.equal(await input.inputValue(),String(from))
      await input.fill(String(to))
      await compare.click()
      const results=lab.locator('.balance-results')
      await results.getByText('4 of 4 checks passed',{exact:false}).waitFor()
      const final=results.locator('.balance-run').last()
      const deltas=await final.locator('.balance-delta>span').allTextContents()
      const [a,b]=deltas.map(t=>Number(t.match(/won · (\d+) pts/)[1]))
      assert.equal(b-a,diver?250:210)
      assert.deepEqual(writes,[])
      await snap('tune')
      for (const width of [390,320]){
        await page.setViewportSize({width,height:750})
        await input.scrollIntoViewIfNeeded()
        await snap('input-'+width)
        await btn('Preview changes').scrollIntoViewIfNeeded()
        await snap('result-'+width)
      }
      await page.setViewportSize({width:1366,height:860})
      await btn('Preview changes').click()
      await btn('Apply changes').waitFor()
      assert.deepEqual(writes,[])
      await btn('Discard').click()
      assert.deepEqual(writes,[])
      await btn('Test game').click()
      await btn('Balance').click()
      assert.equal(await input.inputValue(),String(from))
      await input.fill(String(to))
      await compare.click()
      await btn('Preview changes').click()
      await btn('Apply changes').click()
      await page.getByText('Changes saved to your private draft.').waitFor()
      assert.deepEqual(writes,['/api/games/'+game.id])
      assert.equal(game.config.creative.scripts[0].source,source.scripts[0].source.replace('s.'+key+'='+from+';','s.'+key+'='+to+';'))
      assert.deepEqual(game.config.creative.scripts.slice(1),source.scripts.slice(1))
      assert.deepEqual(issues,[])
      console.log(example,{a,b,saveCount:writes.length})
    }catch(e){
      await page.screenshot({path:'local-report/balance/'+example+'-failure.png'}).catch(()=>{})
      throw e
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  await server.close()
}
