// Run with PLAYWRIGHT_BROWSERS_PATH=0. Every account, API response and save is local.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false, envDir: false, plugins: [react()], cacheDir: '.tmp/tap-picker-vite',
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
  await mkdir('local-report/tap-picker',{recursive:true})
  for(const example of ['pearlbound','lighthouse']){
    const source=(await server.ssrLoadModule('/src/creative/free/'+example+'.ts'))[example]
    const config=creativeWorld(source)
    const game={config,id:randomUUID(),title:config.title,description:config.description,art:1,prompt:'',live:null,version:1,updated:Date.now(),plays:0}
    const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',hasTouch:true,viewport:{width:example==='pearlbound'?390:1366,height:850}})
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
      await page.screenshot({path:'local-report/tap-picker/'+example+'-'+id+'.png'})
      const wide=await page.locator('html,dialog[open],.dialog-body,.lab,.lab-film,.lab-timeline,.screen-tools,.tap-picker-panel,.tap-picker-dial,.tap-picker-results,.look-editor,.look-pane').evaluateAll(nodes=>
        nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(e=>e.className||e.tagName))
      assert.deepEqual(wide,[])
    }
    try{

      const diver=example==='pearlbound'
      await page.goto('/studio/'+game.id)
      if(diver)await page.getByRole('tab',{name:'Preview'}).tap()
      await btn('Test game').click()
      await lab.locator('.lab-sample canvas[data-renderer]').waitFor()
      await lab.locator('.lab-custom summary').click()
      await btn('Place tap').click()
      const board=lab.getByRole('button',{name:'Place the tap target'})
      const target=page.locator('.tap-picker [role=status]')
      await board.focus()
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('Shift+ArrowUp')
      await target.filter({hasText:'470, 269'}).waitFor()
      await board.scrollIntoViewIfNeeded()
      const {x,y,width,height}=await board.boundingBox()
      const [a,b]=diver?[160,155]:[775,396]
      await page.touchscreen.tap(x+width*a/960,y+height*b/540)
      const placed=(await target.textContent()).match(/Target (\d+), (\d+)/)
      assert(placed&&Math.abs(Number(placed[1])-a)<5&&Math.abs(Number(placed[2])-b)<5)
      await snap('place')
      await btn('Add tap').click()
      await lab.locator('.lab-chips button').first().filter({hasText:/Tap \(\d+, \d+\)/}).waitFor()
      await target.filter({hasText:'0.07s'}).waitFor()
      await lab.getByLabel('Hold duration').selectOption('60')
      await btn('Add wait').click()
      await target.filter({hasText:'2.07s'}).waitFor()
      await snap('result')
      await btn('Done').click()
      await lab.getByLabel('Expected outcome').selectOption('score')
      await lab.getByLabel('Score target').fill('50')
      await btn('Run test').click()
      await lab.getByText('1 of 1 checks passed').waitFor()
      await btn('Next sample').click()
      await lab.locator('.lab-sample .tap-mark').waitFor()
      const mark=await lab.locator('.lab-sample .tap-mark').evaluate(e=>{
        const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect()
        return [(r.x+r.width/2-p.x)/p.width*960,(r.y+r.height/2-p.y)/p.height*540]
      })
      assert(Math.abs(mark[0]-a)<7&&Math.abs(mark[1]-b)<7)
      await snap('mark')
      await btn('Pin check').click()
      await btn('Pinned (1)').click()
      await lab.getByText('1 of 1 checks passed').waitFor()
      await btn('Balance').click()
      await page.locator(diver?'#tune-pearlPoints':'#tune-heartPoints').fill(diver?'0':'200')
      await btn('Compare runs').click()
      const after=lab.locator('.balance-results')
      await after.getByText((diver?'0':'1')+' of 1 checks passed',{exact:false}).waitFor()
      if(diver)await after.getByText(/one or more targets were missed/i).waitFor()
      await snap('pinned')
      assert.deepEqual(writes,[])
      assert.deepEqual(issues,[])
      console.log(example, 'touch, keyboard, replay, pin, compare OK')
    }catch(e){
      await page.screenshot({path:'local-report/tap-picker/'+example+'-failure.png'}).catch(()=>{})
      throw e
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  await server.close()
}
