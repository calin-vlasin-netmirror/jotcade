// Run with PLAYWRIGHT_BROWSERS_PATH=0. Every account, API response and save is local.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false, envDir: false, plugins: [react()], cacheDir: '.tmp/route-finder-vite',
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

  browser = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  await mkdir('local-report/route-finder',{recursive:true})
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
      await page.screenshot({path:'local-report/route-finder/'+example+'-'+id+'.png'})
      const wide=await page.locator('html,dialog[open],.dialog-body,.lab,.lab-film,.lab-timeline,.screen-tools,.route-finder-panel,.route-finder-dial,.route-finder-results,.look-editor,.look-pane').evaluateAll(nodes=>
        nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(e=>e.className||e.tagName))
      assert.deepEqual(wide,[])
    }
    try{
      await page.goto('/studio/'+game.id)
      await btn('Test game').click()
      const search=btn('Find a win')
      await search.click()
      await btn('Stop search').click()
      await lab.getByText('Search stopped.').waitFor()
      await search.click()
      const play=btn('Show replay')
      try{await play.waitFor({timeout:16000})}catch(err){
        console.error(await lab.locator('.lab-search').innerText())
        throw err
      }
      const result=await lab.locator('.lab-search').innerText()
      assert.match(result,/Victory in /)
      await play.scrollIntoViewIfNeeded()
      await snap('found')
      await page.setViewportSize({width:320,height:700})
      await play.scrollIntoViewIfNeeded()
      await snap('mobile')
      await play.click()
      await lab.getByText('1 of 1 checks passed',{exact:false}).waitFor()
      const verdict=await lab.locator('.lab-verdict').innerText()
      assert.match(verdict,/won/i)
      await btn('Pin check').click()
      await btn('Pinned (1)').click()
      await lab.getByRole('group',{name:'Pinned checks'}).waitFor()
      assert.equal(await lab.locator('.lab-verdict').innerText(),verdict)
      await btn('Unpin check').click()
      await lab.getByText('What if I skip a move?').click()
      const variation=lab.locator('.lab-omit button').first()
      const alternative=await variation.innerText()
      assert.match(alternative,/Skip move 1/)
      await variation.scrollIntoViewIfNeeded()
      await snap('without')
      await variation.click()
      await lab.getByRole('group',{name:'Your controls'}).waitFor()
      await lab.getByText('1 of 1 checks passed',{exact:false}).waitFor()
      assert.notEqual(await lab.locator('.lab-verdict').innerText(),verdict)
      assert.deepEqual(writes,[])
      assert.deepEqual(issues,[])
      console.log(example,result,verdict)
    }finally{await page.close()}
  }
}finally{await browser?.close();await server.close()}
