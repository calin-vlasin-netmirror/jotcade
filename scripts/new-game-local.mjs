// Local only. Walks through the three screens for a new game in the real page
// and the real Workers, in English and Romanian, on a computer and on a phone.
// Needs a staging build and dry-run bundles.
// node scripts/new-game-local.mjs [--screenshots]
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {Response} from 'miniflare'
import {creativeLocal} from './creative-local.mjs'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const pictures=process.argv.includes('--screenshots'),shots='.tmp/new-game/',issues=[]
mkdirSync(shots,{recursive:true})
const {local,origin}=await creativeLocal(()=>new Response(null,{status:500}),issues,{site:{STAGING_ACCESS:'public',STUDIO_COINS:'on'},store:`
    export class LocalStore extends StudioStore{
      constructor(ctx,env){super(ctx,env);this.db=ctx.storage.sql}
      async fetch(req){
        if(new URL(req.url).pathname!=='/fixture')return super.fetch(req)
        const {sql,args}=await req.json()
        return Response.json(this.db.exec(sql,...args).toArray())
      }
    }`})
const store=await local.getDurableObjectNamespace('STUDIO','site'),stub=store.get(store.idFromName('jotcade-staging-v1'))
/** A confirmed address brings the welcome coins. */
const welcome=name=>stub.fetch('https://studio.internal/fixture',{method:'POST',body:JSON.stringify({sql:'INSERT INTO identities(username,email,subject,has_password) VALUES(?,?,NULL,1)',args:[name,name+'@example.invalid']})})
const browser=await chromium.launch()
async function person(language,viewport,touch){
  const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,locale:language==='ro'?'ro-RO':'en-US',serviceWorkers:'block',viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:pictures?2:1})
  context.setDefaultTimeout(15000)
  await context.addInitScript(l=>{localStorage['jotcade.language']??=l},language)
  const username='maker_'+randomUUID().slice(0,6)
  assert((await context.request.post('/api/signup',{data:{username,password:randomUUID()},headers:{Origin:origin}})).ok())
  const page=await context.newPage(),orders=[]
  page.on('pageerror',e=>issues.push(e.message))
  await page.route('**/api/builds',async route=>{
    if(route.request().method()==='POST'&&route.request().postDataJSON().action==='start')orders.push(route.request().postDataJSON())
    await route.continue()
  })
  const name=(language+'-'+(touch?'phone':'desk'))
  const see=async step=>{
    await page.evaluate(()=>document.fonts.ready)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' '+step+' is wider than the screen')
    if(pictures)await page.screenshot({path:shots+name+'-'+step+'.png'})
  }
  return {page,context,orders,see,coins:()=>welcome(username),button:(text,scope=page)=>scope.getByRole('button',{name:text,exact:true})}
}
let phase=''
try{
  phase='English on a computer, only with the mouse'
  const a=await person('en',{width:1280,height:860})
  await a.page.goto('/studio/new')
  await a.page.getByRole('heading',{name:'What do you want to play?'}).waitFor()
  assert.equal(await a.page.locator('.new-cards button').count(),6)
  await a.see('1')
  await a.button('More kinds').click()
  assert.equal(await a.page.locator('.new-cards button').count(),8)
  await a.page.waitForFunction(()=>document.activeElement.textContent==='Shoot')
  await a.button('Fight').click()
  await a.page.getByRole('heading',{name:'Where does it happen?'}).waitFor()
  await a.see('2')
  await a.button('Castle').click()
  await a.page.getByRole('heading',{name:'Here’s your game'}).waitFor()
  const said=()=>a.page.locator('.new-sentence').textContent().then(t=>t.replace(/\s+/g,' '))
  assert.equal(await said(),'I am an archer and I fight orcs around a castle. I win if I survive 10 waves. I play alone in 3D.')

  phase='Without coins the button leads to them, and the choices stay'
  await a.page.getByText('Needs 20 coins to start. You have 0.').waitFor()
  await a.button('Get coins').click()
  await a.page.getByRole('dialog',{name:'Coins'}).waitFor()
  await a.coins()
  await a.page.getByRole('dialog',{name:'Coins'}).getByRole('button',{name:/close/i}).first().click()
  await a.page.getByText('Up to 250 coins',{exact:true}).waitFor()
  await a.see('3')

  phase='A word from the list, and one of their own'
  await a.button('Who are you? an archer').click()
  await a.see('word')
  await a.button('a wizard',a.page.getByRole('dialog')).click()
  await a.button('Who do you fight? orcs').click()
  await a.page.getByRole('dialog').getByRole('textbox').fill('angry garden gnomes')
  await a.button('Use',a.page.getByRole('dialog')).click()
  assert.match(await said(),/I am a wizard and I fight angry garden gnomes around a castle/)
  await a.page.getByLabel('Anything else?').fill('The gnomes throw flower pots.')

  phase='The back button of the browser keeps the choices'
  await a.page.goBack()
  await a.page.getByRole('heading',{name:'Where does it happen?'}).waitFor()
  assert.equal(await a.button('Castle').getAttribute('aria-pressed'),'true')
  await a.button('Castle').click()
  assert.match(await said(),/angry garden gnomes/)

  phase='The full text can be edited, and back leads to the pictures'
  await a.button('See the full text').click()
  const composer=a.page.getByRole('textbox',{name:'Message Jotcade AI',exact:true})
  await composer.waitFor()
  assert.match(await composer.inputValue(),/^Make a 3D action game\. I am a wizard and I fight angry garden gnomes[^]*After each wave[^]*The gnomes throw flower pots\.$/)
  assert.equal(new URL(a.page.url()).pathname,'/studio')
  await a.see('text')
  const whole=await composer.inputValue()
  await composer.fill(whole+' At dusk.')
  await a.page.goBack()
  await a.page.getByRole('heading',{name:'Here’s your game'}).waitFor()

  await a.page.goForward()
  await composer.waitFor()
  assert.equal(await composer.inputValue(),whole+' At dusk.')
  await a.page.goBack()

  phase='One press starts the build at the price shown'
  await a.button('Create game').click()
  await a.page.getByText('Build request').waitFor()
  assert.equal(a.orders.length,1)
  assert.equal(a.orders[0].coins,250)
  assert.equal(a.orders[0].size,undefined)
  assert.match(a.orders[0].prompt,/angry garden gnomes[^]*flower pots/)
  assert.equal(await a.page.locator('.new-game').count(),0)
  await a.see('started')
  await a.page.reload()
  await a.page.getByText('Build request').waitFor()
  await a.context.close()

  phase='A start that the server refuses keeps the words in the window'
  const d=await person('en',{width:1280,height:860})
  await d.coins()
  await d.page.goto('/studio/new')
  await d.page.waitForFunction(()=>location.hash.startsWith('#thread='))
  await d.page.reload()
  await d.button('Fight').click()
  await d.button('Castle').click()
  await d.page.route('**/api/builds',route=>route.request().postDataJSON()?.action==='start'?
    route.fulfill({status:409,json:{error:'The price changed. Check it and start again.'}}):route.fallback())
  await d.button('Create game').click()
  await d.page.getByRole('alert').getByText('The price changed.').waitFor()
  await d.button('Continue').click()
  const brief=d.page.getByRole('dialog').getByLabel('Your brief')
  await brief.fill('My own words. '+await brief.inputValue())
  await d.page.getByRole('dialog').getByRole('button',{name:'Start cloud build'}).click()
  await d.page.getByRole('dialog').getByText('The price changed.').waitFor()
  await d.page.waitForTimeout(400)
  assert.match(await brief.inputValue(),/^My own words\. Make a 3D action game/)
  await d.context.close()

  phase='Romanian on a phone, with touch and a surprise'
  const b=await person('ro',{width:390,height:844},true)
  await b.coins()
  await b.page.goto('/my-games')
  await b.page.locator('a.primary[href="/studio/new"]').first().tap()
  await b.page.getByRole('heading',{name:'Ce vrei să joci?'}).waitFor()
  await b.see('1')
  await b.button('Apără').tap()
  await b.page.getByRole('heading',{name:'Unde se întâmplă?'}).waitFor()
  await b.see('2')
  await b.button('Zăpadă').tap()
  await b.page.getByRole('heading',{name:'Uite jocul tău'}).waitFor()
  assert.equal((await b.page.locator('.new-sentence').textContent()).replace(/\s+/g,' '),'Construiesc turnuri cu arcași în munții înzăpeziți și opresc oameni ai zăpezii. Câștig dacă țin piept la 12 valuri. Joc în 3D.')
  await b.see('3')
  await b.button('Cine atacă? oameni ai zăpezii').tap()
  await b.see('word')
  await b.button('Close',b.page.getByRole('dialog')).or(b.button('Închide',b.page.getByRole('dialog'))).tap()
  await b.button('Înapoi').tap()
  await b.button('Surprinde-mă').tap()
  await b.page.getByRole('heading',{name:'Uite jocul tău'}).waitFor()
  assert(await b.button('Creează un joc').isEnabled())
  await b.button('Înapoi').tap()
  await b.button('Înapoi').tap()
  await b.page.getByRole('heading',{name:'Ce vrei să joci?'}).waitFor()

  phase='People who prefer to write get the page they know, and a way back'
  await b.button('Prefer să scriu eu').tap()
  await b.button('Alege cu imagini').tap()
  await b.page.getByRole('heading',{name:'Ce vrei să joci?'}).waitFor()
  await b.context.close()

  phase='A small phone'
  const c=await person('en',{width:320,height:568},true)
  await c.coins()
  await c.page.goto('/studio/new')
  await c.button('Team battle').or(c.button('More kinds')).first().tap()
  await c.button('Team battle').tap()
  await c.see('2')
  await c.button('Spooky night').tap()
  await c.page.getByRole('heading',{name:'Here’s your game'}).waitFor()
  await c.page.waitForFunction(()=>scrollY===0)
  await c.see('3')
  assert(await c.button('Create game').isEnabled())
  await c.context.close()
  assert.deepEqual(issues.map(String),[])
  console.log('New game passed. Pictures, words, own words, back, full text, one press to build, Romanian, phone and small phone.')
}catch(error){
  console.error('New game failed at',phase,error,issues.map(String))
  for(const context of browser.contexts())for(const page of context.pages())await page.screenshot({path:'.tmp/new-game-failed.png'}).catch(()=>{})
  process.exitCode=1
}finally{
  await browser.close()
  await local.dispose()
}
