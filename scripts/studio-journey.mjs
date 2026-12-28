// Run with PLAYWRIGHT_BROWSERS_PATH=0. Every account, API response and save is local.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { chooseQuickBuild,openCreateOptions } from './studio-controls.mjs'

const server = await createServer({
  configFile: false, envDir: false, plugins: [react()], cacheDir: '.tmp/studio-journey-vite',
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
  const config = creativeWorld(JSON.parse(await readFile('docs/examples/arhiva-zorilor.json', 'utf8')))
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const page = await browser.newPage({ baseURL: origin, serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(20000)
  const issues = [], turns = [], saves = []
  const balance = { enabled: true, remaining: 12, personalRemaining: 4, unlimited: true }
  const history = { messages: [], cursor: 0 }
  const builds=[]
  let username = 'studio_tester', game, background, dropStatus=false
  page.on('pageerror', e => issues.push(e.message))
  await page.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    const path = url.pathname
    if (!path.startsWith('/api/')) return route.continue()
    const reply = (json, status = 200) => route.fulfill({ status, json })
    if (path === '/api/session') return reply({ username })
    if (path==='/api/builds'){
      const body=req.postDataJSON()
      if(body.action==='history')return reply({recent:[]})
      builds.push(body)
      const done=body.action==='status'
      if(done&&dropStatus){dropStatus=false;return reply({error:'Temporary connection failure.'},503)}
      if(body.action==='start'&&body.projectId&&background?.id==='arrow-edit')return reply({build:background})
      if(done&&background)return reply({build:background})
      if(done&&game?.reviewPending)return reply({build:{id:'sample',seq:2,mode:'autonomous',
        projectId:game.id,phase:'review',status:'running',index:0,playableVersion:1,version:1,currentVersion:1,
        prompt:'Review this game',milestones:[],calls:2,repairs:0,unknown:0,costMicros:1}})
      return reply({build:{id:'sample',seq:done?2:1,mode:'autonomous',phase:done?'review':'design',
        status:done?'complete':'running',index:done?1:0,version:1,prompt:builds.findLast(entry=>entry.action==='start').prompt,
        milestones:[],calls:1,repairs:0,unknown:0,costMicros:0}})
    }
    if (path.startsWith('/api/studio-chat/')) return reply(history)
    if (path === '/api/preview') {
      if (req.method() === 'GET') return reply(balance)
      const body = req.postDataJSON()
      turns.push(body)
      if (turns.length === 1) return reply({
        error: 'The lift opened before the key was collected. Check the order of these actions.',
        diagnostic: 'playtest_behavior',
      }, 422)
      history.messages.push({ role: 'user', text: body.prompt, action: 'build' },
        { role: 'assistant', text: 'Test the lift in the preview.', action: 'build' })
      history.cursor += 2
      return reply({ ...balance, ...history, version: game?.version,
        config: game ? { ...config, title: 'Dawn Vault' } : config })
    }
    if (path === '/api/games' || path === '/api/games/' + game?.id) {
      if (req.method() === 'POST') {
        const { draft } = req.postDataJSON()
        game = { ...draft, id: game?.id ?? randomUUID(), version: (game?.version ?? 0) + 1,
          live: null, updated: Date.now(), plays: 0 }
        saves.push(game)
      }
      return reply({ game })
    }
    if (req.method() !== 'GET') issues.push('Unexpected write to ' + path)
    return reply({})
  })

  const button = name => page.getByRole('button', { name, exact: true })
  const tab = name => page.getByRole('tab', { name, exact: true })
  const box = page.getByRole('textbox', { name: 'Message Jotcade AI', exact: true })
  const ready = () => page.locator('.chat-budget').filter({ hasText: 'Test mode' }).waitFor()
  const snap = async (label, width, height) => {
    await page.setViewportSize({ width, height })
    await page.locator('.studio-tabs').waitFor({ state: width <= 760 ? 'visible' : 'hidden' })
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.locator('html,.studio-nav,.chat-heading,.studio-conversation,.chat-feed,.chat-compose,.creative-starters,.composer-tools,.chat-buttons,.dialog-body,.builder-body,.studio-playpane').evaluateAll(
      nodes => nodes.filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 2).map(n => n.className || n.tagName))
    assert.deepEqual(overflow, [], label + ': ' + overflow)
    await page.screenshot({ path: '.tmp/studio50-' + label + '.png', animations: 'disabled' })
  }
  const expectInput = async value => {
    await page.waitForFunction(v => document.querySelector('.chat-compose textarea')?.value === v, value)
  }

  await page.goto('/studio')
  await ready()
  await button('Surprise me').click()
  assert((await box.inputValue()).length>50)
  await button('Give me ideas').click()
  await page.locator('.chat-buttons[data-intent="chat"]').waitFor()
  assert.equal(turns.length,0)
  await box.fill('')
  await snap('desktop', 1440, 900)
  await snap('tablet', 780, 940)
  await snap('phone', 390, 844)
  await snap('small', 320, 640)
  for(const [engine,question] of Object.entries({
    fps:'Construiește un FPS 3D cu labirint, 2 cartele și gardieni.',
    arena:'Creează un MOBA 3D 2v2 cu două culoare și turnuri.',
    runner:'Fă un Runner cu o vulpe pe acoperișuri și săritură dublă.',
  })){
    await box.fill(question)
    await button('Review build').click()
    const choice=page.getByLabel('Build engine',{exact:true})
    assert.equal(await choice.inputValue(),engine)
    if(engine==='fps')await snap('native-compact',320,640)
    await choice.selectOption('creative')
    assert.equal(await page.locator('#cloud-prompt').inputValue(),question)
    await page.keyboard.press('Escape')
    assert.equal(builds.length,0)
    assert.equal(turns.length,0)
  }
  await box.fill('')
  await button('Browse examples').click()
  await button('Try Iron Bunker Maze').waitFor()
  await button('Back to Chat').click()
  await tab('Chat').focus()
  await page.keyboard.press('ArrowRight')
  assert.equal(await tab('Preview').getAttribute('aria-selected'), 'true')
  await button('Back to Chat').click()
  await page.getByTestId('game-type').click()
  await button('2D Game').click()
  await box.fill('A lantern puzzle.')
  await button('Prompt builder').click()
  await page.getByText('Link game rules', { exact: false }).first().click()
  await button('Use the spark example').click()
  await button('Use in Creative').click()
  assert.equal(await page.getByTestId('game-type').getAttribute('data-format'), '2d')
  await snap('creative', 320, 640)
  await page.getByTestId('studio-tools').click()
  await snap('tools', 390, 844)
  await page.keyboard.press('Escape')
  await box.fill('')
  await page.getByTestId('game-type').click()
  await button('Auto').click()
  await button('Linked rules').click()
  await button('Dawn Archive').click()
  const start = await box.inputValue()
  assert.match(start, /Combine light/)
  await button('Expand message').click()
  await page.getByLabel('Full message').fill('Cancel this change.')
  await button('Cancel').click()
  await expectInput(start)
  await button('Expand message').click()
  const idea = start + '\nPăstrează poarta închisă fără cheie.'
  await page.getByLabel('Full message').fill(idea)
  await snap('editor', 390, 844)
  await button('Keep changes').click()
  await expectInput(idea)
  await button('Prompt builder').click()
  await page.getByText('Link game rules', { exact: false }).first().click()
  const dependencies = page.getByLabel('Which actions depend on each other?')
  const limit = page.getByLabel('What should happen at the limit?')
  await dependencies.fill('B only works after two presses of A.')
  await limit.fill('Ignore C until the key is held.')
  await snap('builder', 390, 844)
  await button('Use this prompt').click()
  const composed = await box.inputValue()
  assert.equal(composed, idea + '\nB only works after two presses of A.\nIgnore C until the key is held.')
  await button('Prompt builder').click()
  assert.equal(await limit.inputValue(), 'Ignore C until the key is held.')
  await page.keyboard.press('Escape')
  await snap('linked', 390, 844)
  assert.equal(turns.length, 0)

  username = 'different_user'
  await page.reload()
  await ready()
  await expectInput('')
  username = 'studio_tester'
  await page.reload()
  await ready()
  await expectInput(composed)
  await page.getByText('Unsent message restored in this tab.').waitFor()
  assert.equal(turns.length, 0, 'Never auto-submit restored text')
  await button('Review build').click()
  assert.equal(await page.locator('#cloud-prompt').inputValue(),composed)
  assert.equal(builds.length,0,'Review is free until explicit start')
  await button('Quick Build in chat').click()
  await expectInput(composed)
  await page.getByTestId('use-developer').click()
  await page.getByTestId('quick-build').click()
  await button('Generate game').click()
  await button('Fix & retry').waitFor()
  await ready()
  await page.getByRole('alert').filter({ hasText: 'The lift opened before' }).waitFor()
  await expectInput(composed)
  await snap('retry', 390, 844)
  await snap('retry-small', 320, 640)
  await snap('retry-desktop', 1366, 768)
  await button('Refine prompt').click()
  await page.keyboard.press('Escape')
  assert.equal(turns.length, 1, 'No hidden paid retries')
  assert.equal(saves.length, 0, 'Failed builds must not save')
  await page.setViewportSize({ width: 390, height: 844 })
  await button('Fix & retry').click()
  await page.waitForURL(/\/studio\/[\da-f-]{36}/)
  await button('Play preview').waitFor()
  assert.equal(turns.length, 2)
  assert.equal(turns[1].prompt, composed)
  assert.equal(turns[1].chat.repair, 'playtest_behavior')
  assert.equal(saves.length, 1)
  assert.equal(game.live, null)
  assert.equal(await tab('Preview').getAttribute('aria-selected'), 'true')
  await snap('saved-phone', 390, 844)
  const overlap = await page.locator('.screen-poster').evaluate(n => {
    const art = n.querySelector('div').getBoundingClientRect()
    const play = n.querySelector('.primary').getBoundingClientRect()
    return art.height < 100 || play.top < art.bottom
  })
  assert.equal(overlap, false, 'The mobile play action must not obscure the game')
  await button('Play preview').click()
  await button('Stop preview').click()
  await tab('Chat').click()
  await ready()
  await expectInput('')
  await box.fill('Rename this game Dawn Vault.')
  await chooseQuickBuild(page)
  await button('Build').click()
  await button('Review in Chat').waitFor()
  await snap('proposed', 390, 844)
  assert.equal(saves.length, 1, 'Proposed edits require approval')
  await button('Review in Chat').click()
  await button('Apply changes').click()
  await page.getByText('Changes saved to your private draft.').waitFor()
  assert.equal(saves.length, 2)
  assert.equal(game.title, 'Dawn Vault')
  assert.equal(game.live, null)
  await snap('saved-desktop', 1440, 900)
  history.messages=[
    {role:'user',action:'discuss',text:'Într-un oraș plutitor vreau trei poduri.'},
    {role:'assistant',action:'discuss',text:'Alege cum se deschid.',suggestions:[
      {label:'Key',prompt:'Use keys'}, {label:'Light',prompt:'Each bridge consumes a light.'}]},
  ]
  history.cursor=2
  await page.goto('/studio')
  await ready()
  await box.fill('')
  await box.press('Enter')
  await box.fill('Vreau doar să discutăm, nu genera jocul')
  await page.locator('.chat-buttons[data-intent=chat]').waitFor()
  assert.equal(turns.length,3)
  await box.fill('Aleg varianta 2. Construiește jocul 3D în cloud.')
  await button('Review build').click()
  const brief=page.locator('#cloud-prompt')
  await brief.waitFor()
  const proposal=await brief.inputValue()
  assert(proposal.includes('trei poduri')&&proposal.includes('consumes a light')&&!proposal.includes('Use keys'))
  assert.equal(builds.length,0)
  assert.equal(turns.length,3)
  await snap('cloud-review',390,844)
  await page.keyboard.press('Escape')
  const long='Fă un joc 3D în fundal. '+'Cu trei insule. '.repeat(165)+' Finalul la apus.'
  await box.fill(long)
  await page.reload()
  await ready()
  await expectInput(long)
  await button('Review build').click()
  assert((await brief.inputValue()).endsWith(long))
  await button('Start cloud build').click()
  await page.getByRole('dialog').waitFor({state:'hidden'})
  await tab('Chat').click()
  await page.locator('.flow-background').filter({hasText:'Draft ready'}).waitFor()
  assert.equal(builds.filter(b=>b.action==='start').length,1)
  assert.equal(builds[0].format,'3d')
  assert(builds[0].prompt.endsWith(long))
  await snap('cloud-notice',320,640)
  history.messages=[
    {role:'user',action:'discuss',text:'Un iepure pe asfaltul încins din deșert fuge de o haită de lupi. Dă-mi trei variante.'},
    {role:'assistant',action:'discuss',
      text:'1) cursă cu tensiune și viteză;\n2) mai arcade, cu power-up-uri pe șosea;\n3) mai strategic, asfaltul schimbă culoarea.\nRecomand: format 3D, cameră third-person. Iepurele schimbă banda și sare. Scapă de lupi prin poarta oazei.',
      suggestions:[{label:'O idee',prompt:'Distruge un castel de nisip.'}]},
  ]
  await page.goto('/studio?mode=creative&format=auto')
  await ready()
  await box.fill('Varianta 7. Implementam')
  await page.getByText(/couldn’t match this number/).waitFor()
  assert(await button('Review build').isDisabled())
  await box.fill('Varianta 1. Implementam')
  await button('Build game').waitFor()
  assert.equal(await page.locator('.flow-background').count(),0,'A different chat cannot claim the previous draft')
  await snap('choice-small',320,640)
  await snap('choice-desktop',1440,900)
  game={...game,id:randomUUID(),version:1,reviewPending:true}
  background={id:'sample',seq:2,mode:'autonomous',projectId:game.id,phase:'verify',status:'running',
    index:0,playableVersion:1,version:1,currentVersion:1,prompt:'Review this game',
    milestones:[],calls:2,repairs:0,unknown:0,costMicros:1}
  const threadURL=page.url()
  await button('Build game').dblclick()
  await button('Play preview').waitFor()
  assert.equal(await page.getByRole('dialog').count(),0,'No modal blocks the first playable draft')
  await page.waitForURL(url=>url.pathname==='/studio/'+game.id)
  const ribbon=page.locator('.build-preview-status')
  await ribbon.filter({hasText:'Private v1 · Checks pending'}).waitFor()
  await snap('inline-desktop',1440,900)
  const started=builds.filter(b=>b.action==='start')
  assert.equal(started.length,2,'One start per explicit build, even with a double click')
  const selected=started.at(-1)
  assert.equal(selected.chatThread,new URLSearchParams(new URL(threadURL).hash.slice(1)).get('thread'))
  assert.equal(selected.chatCursor,history.cursor)
  assert.equal(selected.mode,'autonomous')
  assert.equal(selected.engine,'creative')
  assert.match(selected.prompt,/asfaltul încins/)
  assert.match(selected.prompt,/tensiune și viteză/)
  assert.match(selected.prompt,/format 3D/)
  assert.match(selected.prompt,/poarta oazei/)
  assert.doesNotMatch(selected.prompt,/power-up|strategic|castel/)
  assert.equal(turns.length,3,'No Quick generation for a short Creative reply')
  await button('Play preview').click()
  await button('Stop preview').waitFor()
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid="free-play"]')?.dataset.tick)>0)
  const canvas=await page.getByTestId('free-play').elementHandle()
  const playing=await button('Stop preview').elementHandle()
  game={...game,version:2,title:'Second draft',config:{...game.config,title:'Second draft'}}
  background={...background,seq:3,phase:'repair',version:2,currentVersion:2,playableVersion:2}
  await ribbon.filter({hasText:'v2 ready when you finish'}).waitFor()
  assert(await playing.evaluate(n=>n.isConnected),'Do not remount the running game for a repair')
  assert(await canvas.evaluate(n=>n.isConnected),'The original playable canvas stays mounted')
  assert.equal(await page.locator('.preview-metadata h3').innerText(),'Dawn Vault')
  await button('Stop preview').click()
  await ribbon.filter({hasText:'Private v2 · Repairing'}).waitFor()
  assert.equal(await page.locator('.preview-metadata h3').innerText(),'Second draft')
  game={...game,reviewPending:undefined,verifiedVersion:2}
  background={...background,seq:4,index:1,status:'complete',playableVersion:undefined,verifiedVersion:2}
  await ribbon.filter({hasText:'Private v2 · Verified'}).waitFor()
  await box.fill('Schimbă culoarea cerului în verde.')
  await button('Review build').click()
  await page.getByText('Changes to Second draft · v2').waitFor()
  assert.equal(await brief.inputValue(),'Schimbă culoarea cerului în verde.')
  await page.keyboard.press('Escape')
  await box.fill('')
  await page.reload()
  await ready()
  await page.locator('.flow-background').filter({hasText:'Draft ready'}).waitFor()
  await button('Play preview').waitFor()
  assert.equal(builds.filter(b=>b.action==='start').length,2,'Reload only checks status')
  // Restore an in-flight review on a small screen and play before the browser reports back.
  background=undefined
  game={...game,id:randomUUID(),version:1,reviewPending:true,verifiedVersion:undefined}
  await page.setViewportSize({width:320,height:640})
  await page.goto(threadURL+'&preview=1')
  await button('Play preview').waitFor()
  await snap('inline-phone',320,640)
  await tab('Chat').click()
  const notice=page.locator('.flow-background')
  const playDraft=notice.getByRole('link',{name:'Play draft'})
  await playDraft.waitFor()
  assert.equal(await playDraft.getAttribute('href'),'/studio/'+game.id+'#preview')
  await snap('early-draft',320,640)
  await playDraft.click()
  await page.waitForURL(url=>url.pathname==='/studio/'+game.id)
  await button('Play preview').waitFor()
  await button('Play preview').click()
  await button('Stop preview').click()
  await page.setViewportSize({width:1366,height:768})
  await button('Publish').click()
  await page.getByText('You can play v1 privately.',{exact:false}).waitFor()
  assert.equal(await button('Publish game').count(),0)
  await button('Return to draft').click()
  game={...game,reviewPending:undefined,verifiedVersion:1}
  await button('Publish').click()
  await button('Publish game').waitFor()
  await button('Keep as draft').click()
  assert.equal(builds.filter(b=>b.action==='start').length,2)
  // Home starts exactly one job. Studio only reads its status, even on reload.
  history.messages=[];history.cursor=0
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  const ideaBox=page.getByRole('textbox',{name:'Game idea'})
  await ideaBox.fill('How should the controls work?')
  await button('Open in Studio').waitFor()
  const homePrompt='A small fox catches fireflies in a forest at dusk.'
  await ideaBox.fill(homePrompt)
  await button('Build game').waitFor()
  await page.screenshot({path:'.tmp/studio50-home.png',animations:'disabled'})
  await openCreateOptions(page)
  await page.keyboard.press('Escape')
  assert.equal(builds.filter(b=>b.action==='start').length,2,'The manual creation dialog is still a free opt-in')
  game={...game,id:randomUUID(),reviewPending:true,verifiedVersion:undefined}
  dropStatus=true
  await button('Build game').click()
  await button('Play preview').waitFor()
  assert.equal(dropStatus,false,'The failed initial status read was retried')
  assert.equal(await tab('Preview').getAttribute('aria-selected'),'true')
  assert.equal(await page.getByRole('dialog').count(),0)
  await page.waitForURL(url=>url.pathname==='/studio/'+game.id)
  await page.reload()
  await tab('Preview').click()
  await button('Play preview').waitFor()
  const homeStarts=builds.filter(b=>b.action==='start')
  assert.equal(homeStarts.length,3)
  const {chatThread,chatCursor,...homeStart}=homeStarts.at(-1)
  assert.match(chatThread,/^[a-f0-9-]{36}$/)
  assert.equal(chatCursor,0)
  assert.deepEqual(homeStart,{action:'start',mode:'autonomous',prompt:homePrompt,engine:'creative',format:'auto',autoRoute:true})
  await page.waitForURL(url=>url.pathname==='/studio/'+game.id)
  await page.setViewportSize({width:1366,height:768})
  await ready()
  await ribbon.filter({hasText:'Private v1 · Checks pending'}).waitFor()
  const unsent='Keep my notes for the next revision.'
  await box.fill(unsent)
  game={...game,version:2,title:'Next revision',verifiedVersion:2,reviewPending:false}
  background={id:'sample',seq:3,mode:'autonomous',projectId:game.id,phase:'build',status:'running',
    index:1,version:2,currentVersion:2,verifiedVersion:2,prompt:homePrompt,
    milestones:[],calls:3,repairs:0,unknown:0,costMicros:1}
  await ribbon.filter({hasText:'v2 ready when you finish'}).waitFor()
  await expectInput(unsent)
  assert.equal(await page.locator('.preview-metadata h3').innerText(),'Second draft')
  await button('Load v2 and keep text').click()
  await ribbon.filter({hasText:'Private v2 · Verified'}).waitFor()
  assert.equal(await page.locator('.preview-metadata h3').innerText(),'Next revision')
  await expectInput(unsent)
  await box.fill('')
  // A different save from another tab must not be adopted as the job's new revision.
  game={...game,version:3,title:'Unrelated manual edit'}
  background={...background,seq:4,status:'stopped',currentVersion:3}
  await page.locator('.flow-background').filter({hasText:'Draft changed'}).waitFor()
  assert.equal(await page.locator('.preview-metadata h3').innerText(),'Next revision')
  assert.equal(await ribbon.count(),0,'Unrelated manual edits cannot inherit the verified label')
  assert.equal(builds.filter(b=>b.action==='start').length,3)
  assert.equal(saves.length,2,'Following a cloud revision must never trigger an autosave')
  // A direct correction uses the exact project and chat revision. No real
  // build or model is invoked, and the second read may only update status.
  const prompt='Ai inversat săgețile. Corectează-le.'
  game={...game,id:randomUUID(),title:'Dawn Vault',version:6,verifiedVersion:6,reviewPending:false}
  history.messages=[{role:'user',text:'Build a game',action:'build'},
    {role:'assistant',text:'Saved private draft v6.',action:'build'}]
  history.cursor=2
  background={id:'arrow-edit',seq:1,mode:'autonomous',projectId:game.id,phase:'design',status:'running',
    index:0,version:6,currentVersion:6,verifiedVersion:6,prompt,
    milestones:[],calls:0,repairs:0,unknown:0,costMicros:0}
  await page.goto('/studio/'+game.id)
  await ready()
  await box.fill(prompt)
  await button('Update game').click()
  await page.locator('.turn.user').filter({hasText:prompt}).waitFor()
  assert.equal(await page.getByRole('dialog').count(),0)
  const edit=builds.findLast(b=>b.action==='start')
  assert.equal(edit.projectId,game.id)
  assert.equal(edit.version,6)
  assert.equal(edit.chatThread,game.id)
  assert.equal(edit.chatCursor,2)
  assert.equal(edit.prompt,prompt)
  assert.equal(edit.engine,'creative')
  assert.equal(edit.autoRoute,undefined)
  game={...game,version:7,reviewPending:true}
  history.buildId=background.id
  history.messages.push({role:'user',action:'build',version:6,text:prompt},
    {role:'assistant',action:'build',version:6,text:'Saved private draft v7.'})
  history.cursor=4
  background={...background,seq:2,version:7,currentVersion:7,playableVersion:7,phase:'review',
    directionFix:{baseVersion:6,file:'steer',revisedTests:1}}
  await ribbon.filter({hasText:'Private v7 · Checks pending'}).waitFor()
  const answer=page.locator('.build-turn')
  await answer.filter({hasText:'Private preview v7'}).waitFor()
  await answer.filter({hasText:'No OpenAI charge'}).waitFor()
  assert.equal(await page.locator('.turn.user').filter({hasText:prompt}).count(),1)
  await page.getByRole('link',{name:'Tested v6'}).waitFor()
  await snap('arrow-pending',1366,768)
  game={...game,reviewPending:false,verifiedVersion:7}
  background={...background,seq:3,status:'complete',verifiedVersion:7,index:1,playableVersion:undefined}
  await ribbon.filter({hasText:'Private v7 · Verified'}).waitFor()
  await answer.filter({hasText:'Tested v7'}).waitFor()
  await snap('arrow-verified',390,844)
  assert.equal(builds.filter(b=>b.action==='start').length,4)
  assert.equal(saves.length,2)
  assert.deepEqual(issues, [])
  console.log('Studio passed. Editable linked prompts, isolated recovery, explicit retry, private save, play and approval at four widths.')
} finally {
  await browser?.close()
  await server.close()
}
