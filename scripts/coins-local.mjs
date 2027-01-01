// Local only. Coins and the model choice as a new creator meets them: earn the
// welcome coins, see the model and the price, build a game, search first, run low,
// and wait for the coins that paintings in progress only hold.
// Ephemeral SQLite workers and local answers for OpenAI and Claude. No real AI, payments or accounts.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
import {chooseGameType,chooseQuickBuild,openStudioTool} from './studio-controls.mjs'

const issues=[],models=[],shots='.tmp/coins/'
mkdirSync(shots,{recursive:true})
const program={result:'project',format:'2d',title:'Courier',objective:'Press Space to deliver',memory:'',
  init:['s.reward=100;'],draw:["rect(0,0,960,540,'#182338');circle(480,270,80,'#e6a23c');"],update:[],modules:[],
  composition:{systems:[{id:'finish',label:'Delivery',dependsOn:[],update:{on:'pressA',when:'true',ticks:1,then:['score(s.reward);win();']}}],
    tests:[{actions:['a'],field:'won',op:'eq',value:1}],remove:[]}}
const {local,origin}=await creativeLocal(()=>({reply:'Sounds good. What should the courier deliver?'}),issues,{
  site:{STAGING_ACCESS:'public',STUDIO_COINS:'on'},
  claude:body=>{
    models.push(body.model)
    return body.output_config.format.schema.properties.checks?
      {checks:[{requirement:'Deliver with Space',status:'matched',evidence:'Space ends the game with a win.'}],problems:[],tests:[]}:program
  },
  store:`
    export class LocalStore extends StudioStore{
      constructor(ctx,env){super(ctx,env);this.db=ctx.storage.sql}
      async fetch(req){
        if(new URL(req.url).pathname!=='/fixture')return super.fetch(req)
        const {sql,args}=await req.json()
        return Response.json(this.db.exec(sql,...args).toArray())
      }
    }`,
})
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)
const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader']}).catch(async e=>{await local.dispose();throw e})
let phase='setup',p
try{
  const store=await local.getDurableObjectNamespace('STUDIO','site')
  const stub=store.get(store.idFromName('jotcade-staging-v1'))
  const sql=async(text,...args)=>(await stub.fetch('https://studio.internal/fixture',{method:'POST',body:JSON.stringify({sql:text,args})})).json()
  const context=async(viewport={width:1280,height:900})=>{
    const c=await browser.newContext({baseURL:origin,viewport,ignoreHTTPSErrors:true,serviceWorkers:'block'})
    const page=await c.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>issues.push(e.message))
    return {c,page}
  }
  const {c,page}=await context();p=page
  const snap=async(name,target=p)=>{
    assert(await target.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflows')
    await target.screenshot({path:shots+name+'.png'})
  }
  const me='coin_creator'
  assert.equal((await c.request.post('/api/signup',{data:{username:me,password:'a long test phrase for coins'},headers:{origin}})).status(),200)
  const balance=async()=>(await (await c.request.get('/api/preview')).json()).coins
  const setBalance=async n=>{
    const now=await balance()
    await sql("INSERT INTO coin_gifts VALUES(?,?,?,?)",me,'test-'+crypto.randomUUID(),n-now,Date.now())
    assert.equal(await balance(),n)
  }
  const quote=page=>page.locator('.coin-quote')
  const composer=()=>p.getByLabel('Message Jotcade AI')

  phase='no email yet'
  assert.equal(await balance(),0)
  await p.goto('/my-games')
  await p.getByRole('button',{name:'0 coins'}).click()
  const dialog=p.getByRole('dialog',{name:'Coins'})
  await dialog.getByText('Sign in with Google or confirm an email address.').waitFor()
  await snap('wallet-new')

  phase='welcome coins'
  await sql('INSERT INTO identities(username,email,subject,has_password) VALUES(?,?,NULL,1)',me,'coins@example.invalid')
  await p.goto('/my-games?plans=1')
  await dialog.getByText('400 coins',{exact:true}).waitFor()
  await dialog.getByText('Open Jotcade on a new day.').waitFor()
  for(const text of ['500 coins','$4.99','1,500 coins every month'])await dialog.getByText(text).first().waitFor()
  await snap('wallet-welcome')
  const phone=await context({width:390,height:844})
  await phone.c.addCookies(await c.cookies())
  await phone.page.goto('/my-games?plans=1')
  await phone.page.getByRole('dialog',{name:'Coins'}).getByText('400 coins',{exact:true}).waitFor()
  await snap('wallet-phone',phone.page)

  phase='price and model on the homepage'
  await p.goto('/')
  const idea=p.locator('textarea').first()
  await idea.fill('A simple 2D game about a courier who jumps over puddles')
  await quote(p).getByText('Small game · Claude Haiku 5.5 · up to 40 coins').waitFor()
  await snap('home-small')
  const size=(page,name)=>page.locator('.size-choice').getByRole('radio',{name:new RegExp('^'+name)})
  await size(p,'Complex game').check()
  await quote(p).getByText('Complex game · Claude Opus 5.6 · up to 600 coins').waitFor()
  await snap('home-complex')
  await phone.page.goto('/')
  await phone.page.locator('textarea').first().fill('A simple 2D game about a courier who jumps over puddles')
  await size(phone.page,'Complex game').check()
  await quote(phone.page).getByText('Complex game · Claude Opus 5.6').waitFor()
  await phone.page.locator('.size-choice').scrollIntoViewIfNeeded()
  await snap('home-complex-phone',phone.page)

  phase='sizes in the Studio'
  await p.goto('/studio')
  const sizes=[
    ['A simple 2D game about a courier who jumps over puddles','Small game · Claude Haiku 5.5 · up to 40 coins'],
    ['A 2D platformer with three levels, enemies that patrol and a shop','Medium game · Claude Sonnet 5.6 · up to 250 coins'],
    ['A 2D RPG with quests, an inventory, bosses, enemies, crafting and a shop','Large game · Claude Opus 5.6 · up to 600 coins'],
  ]
  for(const [text,label] of sizes){
    await composer().fill('Build this game. '+text)
    await quote(p).getByText(label).waitFor()
  }
  await p.getByText('You have 400, enough for the first playable version.').waitFor()
  await snap('studio-large')
  await composer().fill('Build this game. '+sizes[0][0])
  await quote(p).getByText(sizes[0][1]).waitFor()
  await size(p,'Complex game').check()
  await quote(p).getByText('Complex game · Claude Opus 5.6 · up to 600 coins').waitFor()
  await snap('studio-complex')
  await size(p,'Auto').check()
  await quote(p).getByText(sizes[0][1]).waitFor()

  await sql('UPDATE ai_policy SET daily=5000000,monthly=60000000 WHERE id=1')

  phase='a build uses coins'
  await composer().fill('Build this game. '+sizes[0][0])
  await chooseGameType(p,'Creative')
  await chooseQuickBuild(p)
  await quote(p).getByText('Small game · Claude Haiku 5.5 · up to 15 coins').waitFor()
  await snap('studio-quick')
  const answer=p.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST')
  await p.locator('.chat-buttons').getByRole('button',{name:/^Build/}).click()
  const built=await (await answer).json()
  assert.equal(built.error,undefined)
  assert.deepEqual([...new Set(models)],['claude-haiku-5-5'])
  assert(built.receipt.coins>=1&&built.receipt.coins<=15);assert.equal(built.coins,400-built.receipt.coins)
  await p.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  await p.locator('.chat-budget').getByText(built.coins+' coins').waitFor()
  await snap('studio-built')

  phase='a smaller model when the balance is low'
  await setBalance(60)
  await p.goto('/studio')
  await composer().fill('Build this game. '+sizes[2][0])
  await quote(p).getByText('Claude Opus 5.6 suits this idea better and needs 340 coins to start.').waitFor()
  await snap('studio-smaller')
  await size(p,'Complex game').check()
  await quote(p).getByText('Needs 340 coins to start. You have 60.').waitFor()
  await snap('studio-complex-short')

  phase='not enough coins'
  await setBalance(12)
  await p.reload()
  await quote(p).getByText('Needs 20 coins to start. You have 12.').waitFor()
  await snap('studio-short')
  await quote(p).getByRole('button',{name:'Get coins'}).click()
  await dialog.getByText('12 coins',{exact:true}).waitFor()
  await snap('studio-wallet')
  await dialog.getByRole('button',{name:/close/i}).first().click()
  await phone.page.goto('/studio')
  await phone.page.getByLabel('Message Jotcade AI').fill('Build this game. '+sizes[0][0])
  await quote(phone.page).getByText('Needs 20 coins to start').waitFor()
  await snap('studio-phone',phone.page)

  phase='the price follows the engine that gets a quick build'
  // From here on the chat gets made-up answers. Only what it asks for counts.
  const posts=[],answers=[],build=()=>p.locator('.chat-buttons button').nth(1)
  await p.route('**/api/preview',route=>{
    if(route.request().method()!=='POST')return route.fallback()
    posts.push(route.request().postDataJSON())
    return route.fulfill(answers.shift()??{status:409,json:{error:'That is enough.'}})
  })
  const asked=()=>{const {dimension,format,size,coins,chat}=posts.at(-1);return {dimension,format,size,coins,...(chat.repair?{repair:chat.repair}:{})}}
  await setBalance(400)
  for(const [text,label,choices,sent] of [
    ['An online RPG with quests, an inventory, bosses, enemies and a shop','Large game · Claude Opus 5.6 · up to 250 coins',1,{coins:250}],
    ['Race a hovercar through a 3D canyon','Small game · Claude Haiku 5.5 · up to 15 coins',1,{format:'3d',coins:15}],
    // A lane battle has one size.
    ['A MOBA with three lanes, towers and five heroes','Medium game · Claude Sonnet 5.6 · up to 100 coins',0,{format:'arena',coins:100}],
  ]){
    await p.goto('/studio')
    await composer().fill('Build this game. '+text)
    await chooseQuickBuild(p)
    await quote(p).getByText(label).waitFor()
    assert.equal(await p.locator('.size-choice').count(),choices,text)
    await build().click()
    await p.getByText('That is enough.').waitFor()
    assert.deepEqual(asked(),{dimension:'creative',format:undefined,size:undefined,...sent},text)
  }
  await composer().fill('Build this game. A ball.')
  await p.getByText('Private draft · Up to 12 coins').waitFor()
  await composer().fill('What is a good name for a game about a ball?')
  await p.getByText('Generate game uses up to 12 coins.').waitFor()

  phase='a web search is part of the price'
  const medium='Build this game. '+sizes[1][0],search=p.getByTestId('studio-search')
  const quick=async()=>{await p.goto('/studio?mode=creative&format=2d');await composer().fill(medium);await chooseQuickBuild(p)}
  await quick()
  await search.click()
  await quote(p).getByText('Medium game · Claude Sonnet 5.6 · up to 125 coins').waitFor()
  await p.getByText('Discuss gets ideas with sources for up to 25 coins. Search & build also builds the first idea, for up to 125 coins in all.').waitFor()
  await snap('studio-search')
  const reply={role:'assistant',action:'discuss',text:'Couriers like puddles [1].',suggestions:[{label:'First idea',prompt:sizes[2][0]}],citations:[{title:'Puddles',url:'https://example.com/a',start:22,end:25}]}
  answers.push({json:{messages:[{role:'user',action:'discuss',text:medium},reply],cursor:2,remaining:30,personalRemaining:20,coins:388}})
  await build().click()
  await p.getByText('That is enough.').waitFor()
  assert.deepEqual(posts.slice(-2).map(({chat,coins,prompt})=>[chat.action,chat.search,coins,prompt]),[['discuss',true,undefined,medium],['build',undefined,100,sizes[2][0]]])
  await setBalance(30)
  await quick()
  await search.click()
  await quote(p).getByText('Needs 40 coins to start. You have 30.').waitFor()
  assert.deepEqual([await build().isEnabled(),await p.locator('.chat-buttons button').first().isEnabled()],[false,true])
  await setBalance(20)
  await quick()
  await search.click()
  await p.getByText('A web search needs up to 25 coins and you have 20 coins.').waitFor()
  assert(await p.locator('.chat-buttons button').first().isDisabled())

  phase='Manual steps name their prices'
  // Only the message waits for more coins. The other tools have prices of their own.
  await openStudioTool(p,p.getByRole('button',{name:'Manual steps',exact:true}))
  const panel=p.getByRole('dialog',{name:'Manual steps'}),press=name=>panel.getByRole('button',{name,exact:true})
  await panel.getByLabel(/Project brief/).fill('A courier who jumps over puddles')
  await panel.getByText('Up to 10 coins',{exact:true}).waitFor()
  answers.push({json:{messages:[{role:'user',action:'plan',text:'A courier'},{role:'assistant',action:'plan',text:'1. A courier jumps over a puddle | draw\n2. A second street with more puddles | draw'}],cursor:2,remaining:30,personalRemaining:20,coins:388}})
  await press('Plan with AI').click()
  await panel.getByLabel('Step 2',{exact:true}).waitFor()
  await quote(panel).getByText('Small game · Claude Haiku 5.5 · up to 15 coins').waitFor()
  await panel.getByText('All 2 steps together: up to 30 coins.').waitFor()
  await snap('manual-steps')
  // Somebody else used the coins in the meantime. The refusal brings the new balance.
  await setBalance(12)
  await press('Build next step').click()
  await panel.getByRole('alert').getByText('That is enough.').waitFor()
  assert.equal(posts.at(-1).coins,15)
  await quote(panel).getByText('Needs 15 coins to start. You have 12.').waitFor()
  assert.deepEqual([await press('Build next step').isEnabled(),await press('Build all & save').isEnabled(),await press('Replan pending steps').isEnabled()],[false,false,true])
  await snap('manual-short')
  await p.keyboard.press('Escape')

  phase='a repair keeps its price'
  await setBalance(400)
  await quick()
  answers.push({status:422,json:{error:'The courier did not move.',diagnostic:'playtest_behavior'}})
  await build().click()
  await p.getByRole('button',{name:'Fix & retry'}).click()
  await p.getByText('That is enough.').waitFor()
  assert.deepEqual(asked(),{dimension:'creative',format:'2d',size:undefined,coins:100,repair:'playtest_behavior'})

  phase='paintings only hold the coins'
  await setBalance(112)
  for(let i=0;i<3;i++){
    const id=crypto.randomUUID()
    await sql("INSERT INTO ai_usage(id,username,started,model,rates,prompt_version,held,coins) VALUES(?,?,?,'gpt-image-2.6-sunburst','r','jotcade_splash_v1',70000,0)",id,me,Date.now())
    await sql("INSERT INTO coin_spend VALUES(?,'free',35)",id)
  }
  const [home,pictures,chat]=await Promise.all(['/','/studio/new','/studio'].map(async path=>{
    const tab=await c.newPage();tab.setDefaultTimeout(12000);tab.on('pageerror',e=>issues.push(e.message))
    await tab.clock.install();await tab.goto(path)
    return tab
  }))
  await home.locator('textarea').first().fill(sizes[0][0])
  await pictures.getByRole('button',{name:'Fight',exact:true}).click()
  await pictures.getByRole('button',{name:'Castle',exact:true}).click()
  await chat.getByLabel('Message Jotcade AI').fill(medium)
  const wait='Paintings in progress hold 105 coins for now.'
  const places=[[home,'.coin-quote','Needs 20 coins to start. You have 7. '+wait,'Build game'],[pictures,'.new-foot p','Needs 20 coins to start. You have 7. '+wait,'Create game'],
    [chat,'.chat-error','A chat message needs up to 10 coins and you have 7 coins. '+wait,'Send']]
  for(const [tab,where,text,name] of places){
    await tab.locator(where).getByText(text).waitFor()
    assert(await tab.getByRole('button',{name,exact:true}).isDisabled(),name)
    assert.equal(await tab.getByRole('button',{name:'Get coins'}).count(),tab===chat?1:0,name)
    await snap('held-'+name.split(' ')[0].toLowerCase(),tab)
  }
  // They are done, and the pages notice it by themselves.
  await sql('UPDATE coin_spend SET coins=20 WHERE request IN (SELECT id FROM ai_usage WHERE finished IS NULL)')
  await sql('UPDATE ai_usage SET finished=started,success=1,held=0,coins=20,cost=40000 WHERE finished IS NULL')
  for(const [tab,where,text,name] of places){
    await tab.clock.runFor(21000)
    await tab.locator(where).getByText(wait).waitFor({state:'detached'})
    assert(await tab.getByRole('button',{name,exact:true}).isEnabled(),name)
  }
  for(const [tab] of places)await tab.close()
  await p.unroute('**/api/preview')

  phase='the server repeats the price'
  await setBalance(400)
  const refused=await c.request.post('/api/builds',{headers:{origin},data:{action:'start',mode:'autonomous',prompt:sizes[2][0],
    format:'2d',engine:'creative',chatThread:crypto.randomUUID(),chatCursor:0,coins:40}})
  assert.equal(refused.status(),409)
  assert.match((await refused.json()).error,/price changed/)
  assert.deepEqual(issues,[])
  console.log('Coins passed: welcome coins, price, model, receipt, search, Manual steps, repair, smaller model, held coins and Get coins.')
}catch(e){
  console.error('Failed: '+phase);console.error(e);if(issues.length)console.error(issues)
  await p?.screenshot({path:shots+'failure.png'}).catch(()=>{})
  process.exitCode=1
}finally{await browser.close();await local.dispose()}
