// Local only. Coins and the model choice as a new creator meets them: earn the
// welcome coins, see the model and the price, build a game and run low.
// Ephemeral SQLite workers and local answers for OpenAI and Claude. No real AI, payments or accounts.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
import {chooseGameType,chooseQuickBuild} from './studio-controls.mjs'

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
  await p.goto('/studio/new')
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
  await p.goto('/studio/new')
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
  await phone.page.goto('/studio/new')
  await phone.page.getByLabel('Message Jotcade AI').fill('Build this game. '+sizes[0][0])
  await quote(phone.page).getByText('Needs 20 coins to start').waitFor()
  await snap('studio-phone',phone.page)

  phase='the server repeats the price'
  await setBalance(400)
  const refused=await c.request.post('/api/builds',{headers:{origin},data:{action:'start',mode:'autonomous',prompt:sizes[2][0],
    format:'2d',engine:'creative',chatThread:crypto.randomUUID(),chatCursor:0,coins:40}})
  assert.equal(refused.status(),409)
  assert.match((await refused.json()).error,/price changed/)
  assert.deepEqual(issues,[])
  console.log('Coins passed: welcome coins, price, model, receipt, smaller model and Get coins.')
}catch(e){
  console.error('Failed: '+phase);console.error(e);if(issues.length)console.error(issues)
  await p?.screenshot({path:shots+'failure.png'}).catch(()=>{})
  process.exitCode=1
}finally{await browser.close();await local.dispose()}
