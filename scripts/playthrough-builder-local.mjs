// Local frontend only. The builder never sends the prompt or starts an AI request.
import {strict as assert} from 'node:assert'
import {mkdirSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import react from '@vitejs/plugin-react'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const server=await createServer({configFile:false,envDir:false,plugins:[react()],mode:'staging',logLevel:'error',
  cacheDir:'.tmp/pt-builder-vite',server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
  define:{'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00')},
})
const dir='local-report/playthrough'
mkdirSync(dir,{recursive:true})
let browser
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {creativeWorld}=await server.ssrLoadModule('/src/creative/project.ts')
  const {lighthouse}=await server.ssrLoadModule('/src/creative/free/lighthouse.ts')
  const config=creativeWorld(lighthouse)
  const game={id:randomUUID(),title:config.title,description:config.description,config,version:1,live:null,prompt:'',updated:Date.now(),plays:0}
  const {authorChecks}=await server.ssrLoadModule('/src/creative/authorChecks.ts')
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  for(const [width,height] of [[1440,980],[390,844],[320,640]]){
    const touch=width<600
    const page=await browser.newPage({baseURL:origin,viewport:{width,height},hasTouch:touch,serviceWorkers:'block'})
    page.setDefaultTimeout(12000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',route=>{
      const r=route.request(),u=new URL(r.url())
      if(u.origin!==origin||r.method()!=='GET'){
        errors.push('Unexpected request '+u.pathname)
        return route.abort()
      }
      if(!u.pathname.startsWith('/api/'))return route.continue()
      const json={
        '/api/session':{username:'game_maker'},
        '/api/preview':{enabled:true,remaining:4,personalRemaining:3,unlimited:true},
        ['/api/games/'+game.id]:{game},
      }[u.pathname]??(u.pathname.startsWith('/api/studio-chat/')?{messages:[],cursor:0}:{})
      return route.fulfill({json})
    })
    const prompt=page.getByRole('textbox',{name:'Message Jotcade AI'})
    const btn=name=>page.getByRole('button',{name,exact:true})
    const action=target=>touch?target.tap():target.click()
    const click=name=>action(btn(name))
    const summary=page.locator('.play-through summary')
    const field=name=>page.getByLabel(name,{exact:true})
    const open=async()=>{
      await click('Prompt builder')
      await action(summary)
      await page.locator('.pt-format').waitFor()
    }
    const snapshot=async label=>{
      await page.evaluate(()=>document.fonts.ready)
      const nodes=page.locator('html,dialog,.dialog-body,.builder-body,.play-through,.pt-controls,.pt-tabs,.pt-route,.pt-time,.pt-outcome,.prompt-footer')
      assert.deepEqual(await nodes.evaluateAll(items=>items.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className||n.tagName)),[])
      const body=await page.locator('.prompt-footer').boundingBox()
      assert(body.y>0&&body.y+body.height<=height)
      await page.screenshot({path:dir+'/'+label+'-'+width+'.png',animations:'disabled'})
    }
    await page.goto('/studio')
    const idea='Un puzzle despre o seră. Ține ambele săgeți simultan, apoi Space și E.'
    await prompt.fill(idea)
    await open()
    await click('2D')
    await click('Left')
    await click('Right')
    await field('Duration unit').selectOption('seconds')
    await field('Move duration').fill('0.5')
    assert(await page.locator('.prompt-footer button').isDisabled())
    await click('Add move')
    await click('Space')
    await click('Add move')
    await click('E')
    await click('Add move')
    await snapshot('first')
    await click('Check 2')
    await click('Left')
    await field('Move duration').fill('601')
    assert(await btn('Add move').isDisabled())
    await field('Move duration').fill('15')
    await click('Add move')
    for(const key of ['Space','E']){await click(key);await click('Add move')}
    await field('Expected result').selectOption('points')
    await field('Points').fill('1000000000')
    assert(await btn('Use in Creative').isDisabled())
    await field('Points').fill('0')
    await snapshot('second')
    await click('Use in Creative')
    const expected=idea+'\nPlay check 2D: left+right 15; a; b = win\nPlay check 2D: left 15; a; b = 0 points'
    assert.equal(await prompt.inputValue(),expected)
    assert.equal(authorChecks(expected).tests.length,2)
    assert.equal(await page.getByTestId('game-type').getAttribute('data-format'),'2d')
    await prompt.fill(expected.replace('0 points','12 points'))
    await open()
    await click('Check 2')
    assert.equal(await field('Points').inputValue(),'12')
    await click('Edit move 1, Left · 15 ticks')
    await click('Wait')
    await field('Move duration').fill('60')
    await click('Save move')
    await field('Expected result').selectOption('running')
    await click('3D')
    await click('Use in Creative')
    const edited=await prompt.inputValue()
    assert.equal(edited,expected.replaceAll('2D:','3D:').replace('left 15; a; b = 0 points','wait 60; a; b = running'))
    assert.equal(await page.getByTestId('game-type').getAttribute('data-format'),'3d')
    await prompt.fill('')
    for(const type of ['FPS','MOBA']){
      await action(page.getByTestId('game-type'))
      await click(type)
      await click('Prompt builder')
      assert.equal(await summary.count(),0)
      await page.keyboard.press('Escape')
    }
    await page.goto('/studio/'+game.id)
    await click('Prompt builder')
    await field('What should change?').waitFor()
    assert.equal(await summary.count(),0)
    assert.deepEqual(errors,[])
    console.log('Playthrough checks passed',width)
    await page.close()
  }
}finally{
  await browser?.close()
  await server.close()
}
