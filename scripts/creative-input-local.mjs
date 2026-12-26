// Real Studio keyboard events and a real simulation worker, with a local-only account.
// PLAYWRIGHT_BROWSERS_PATH=0 node scripts/creative-input-local.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server=await createServer({
  configFile:false,envDir:false,plugins:[react()],cacheDir:'.tmp/creative-input-vite',
  mode:'staging',logLevel:'error',
  define:{'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),
    'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00')},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
let browser
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {creativeWorld,checkProject}=await server.ssrLoadModule('/src/creative/project.ts')
  // A non-accumulating score exposes the current input in the actual player HUD.
  const project={
    title:'Keyboard check',version:1,format:'2d',audio:'silent',memory:'',scenes:[],
    objective:'Hold Left, Right and Space for half a second, then press E.',
    scripts:[
      {id:'init',source:'s.mask=0;s.held=0;'},
      {id:'update',source:[
        's.mask=(i.left?1:0)+(i.right?2:0)+(i.a?16:0);score(s.mask);',
        'if(i.pressB&&s.held===15&&s.mask===0){score(100);win();}',
        's.held=s.mask===19?s.held+1:0;',
      ].join('\n')},
      {id:'draw',source:"clear('#04142e');circle(320+s.mask,270,50,'#44ffee');"},
    ],
  }
  assert.deepEqual(checkProject(project),[])
  const config=creativeWorld(project)
  const game={config,id:randomUUID(),title:config.title,description:config.description,prompt:'',
    live:null,version:1,updated:Date.now(),plays:0}
  browser=await chromium.launch()
  const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',hasTouch:true,viewport:{width:1366,height:820}})
  page.setDefaultTimeout(15000)
  const issues=[]
  page.on('pageerror',e=>issues.push(e.message))
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin)return route.abort()
    if(!url.pathname.startsWith('/api/'))return route.continue()
    if(req.method()!=='GET')issues.push('Unexpected write to '+url.pathname)
    const send=json=>route.fulfill({json})
    if(url.pathname==='/api/session')return send({username:'keyboard_tester'})
    if(url.pathname.startsWith('/api/studio-chat/'))return send({messages:[],cursor:0})
    if(url.pathname==='/api/preview')return send({enabled:true,unlimited:true,remaining:99})
    if(url.pathname==='/api/games/'+game.id)return send({game})
    return send({})
  })
  await page.goto('/studio/'+game.id)
  const btn=name=>page.getByRole('button',{name,exact:true})
  const canvas=page.getByTestId('free-play')
  const chat=page.getByRole('textbox',{name:'Message Jotcade AI',exact:true})
  const keys=page.keyboard
  await btn('Play preview').click()
  await page.locator('.free-player[data-phase=running]').waitFor()
  async function expectMask(value,reason){
    // Wait for multiple fresh ticks. One queued tap should still register even
    // if its key is released before the next worker message.
    const now=Number(await canvas.getAttribute('data-tick'))
    await page.waitForFunction(n=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>n+4,now)
    assert.equal(await page.getByTestId('free-score').textContent(),String(value),reason)
  }
  await canvas.focus()
  await keys.down('ArrowRight')
  await expectMask(2,'movement starts')
  await chat.focus()
  await keys.up('ArrowRight')
  await expectMask(0,'releasing in the chat box must stop movement')
  await keys.type('a d p')
  assert.equal(await chat.inputValue(),'a d p')
  await expectMask(0,'typed letters must stay in Chat')
  await canvas.focus()
  await keys.down('ArrowLeft')
  await keys.down('Control')
  await keys.up('ArrowLeft')
  await keys.up('Control')
  await expectMask(0,'a modifier must not swallow keyup')
  await keys.down('Space')
  await expectMask(16,'fire starts')
  await btn('Stop preview').focus()
  await keys.up('Space')
  await expectMask(0,'releasing Space on a button must stop firing')
  await canvas.focus()
  await keys.down('ArrowRight')
  await keys.down('d')
  await chat.focus()
  await keys.up('ArrowRight')
  await expectMask(2,'a second binding for the same command remains held')
  await keys.up('d')
  await expectMask(0,'both movement bindings have been released')
  assert.deepEqual(issues,[])
  console.log('Studio keyboard passed: Chat focus, modifiers, Space on buttons, overlapping bindings, no writes.')
  await mkdir('local-report/creative-input',{recursive:true})
  await btn('Stop preview').click()
  for(const width of [1366,320]){
    await page.setViewportSize({width,height:width>500?820:680})
    const activate=locator=>width>500?locator.click():locator.tap()
    const press=name=>activate(btn(name))
    const lab=page.getByTestId('play-lab')
    if(width<500)await activate(page.getByRole('tab',{name:'Preview'}))
    await press('Test game')
    await activate(lab.locator('.lab-custom summary'))
    const duration=lab.getByLabel('Hold duration')
    await lab.getByLabel('Expected outcome').selectOption('won')
    for(const key of ['left','right','Space','E'])await press('Add '+key)
    await press('Run test')
    await lab.getByText('0 of 1 checks passed').waitFor()
    await press('Combine keys')
    assert(await btn('Run test').isDisabled())
    await press('Select left')
    assert(await btn('Add combination').isDisabled())
    await press('Cancel')
    assert(await btn('Run test').isEnabled())
    await press('Clear')
    await duration.selectOption('15')
    await press('Combine keys')
    assert.equal(await btn('Add wait').count(),0)
    for(const key of ['left','right','up','down','Space','E','Q'])await press('Select '+key)
    const checkWidth=async()=>{
      const overflow=await page.locator('html,dialog[open],.dialog-body,.lab,.lab-custom,.lab-inputs,.lab-inputs button').evaluateAll(nodes=>
        nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className||n.tagName))
      assert.deepEqual(overflow,[])
    }
    await checkWidth()
    for(const key of ['up','down','E','Q'])await press('Select '+key)
    assert.equal(await btn('Select left').getAttribute('aria-pressed'),'true')
    assert.equal(await btn('Select up').getAttribute('aria-pressed'),'false')
    await lab.locator('.lab-custom').scrollIntoViewIfNeeded()
    await page.screenshot({path:'local-report/creative-input/keys-'+width+'.png'})
    await press('Add combination')
    await duration.selectOption('1')
    await press('Add E')
    await press('Run test')
    await lab.getByText('1 of 1 checks passed').waitFor()
    assert.match(await lab.locator('.lab-verdict').innerText(),/16 ticks/)
    assert.match(await lab.locator('.lab-track').innerText(),/← \+ → \+ Space 0.50s · E/)
    await press('Next sample')
    assert.equal(await lab.locator('.lab-data b').innerText(),'← + → + Space')
    assert.equal(await btn('Export clip').count(),0)
    await checkWidth()
    await press('Pin check')
    await press('Pinned (1)')
    await btn('Unpin check').waitFor()
    assert.match(await lab.locator('.lab-verdict').innerText(),/Passed · 16 ticks/)
    await press('Unpin check')
    await btn('Pinned (1)').waitFor({state:'detached'})
    await keys.press('Escape')
    assert.deepEqual(issues,[])
    console.log('Passed simultaneous inputs, sequential negative control, replay, pin and layout at',width)
  }
}finally{
  await browser?.close()
  await server.close()
}
