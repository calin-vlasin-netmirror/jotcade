// Run against the built Studio and two local Workers. Only the OpenAI responses
// are fixtures. The source URL must never be fetched during the test.
import assert from 'node:assert/strict'
import {chooseQuickBuild} from './studio-controls.mjs'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { Response } from 'miniflare'
import { creativeLocal } from './creative-local.mjs'

const creator='maker_'+randomUUID().slice(0,8)
const question='Vreau sa facem un joc gen Mario. Fa un research pe net si fa-mi un stagiu original. Zi-i Gianni.'
const manual='Ce idei ai pentru a preda saltul într-un platformer cu Gianni?'
const source='https://example.org/design'
const excerpt='Teach one jump at a time. [source]'
const reply='Pentru Gianni aș introduce săriturile pe rând [1]. Începe cu o terasă sigură și adaugă o cheie pe traseu.'
const suggestions=[
  {label:'Terasele cu felinare',prompt:'Creează un platformer 2D original cu Gianni pe terase la apus. Adună monede, găsește cheia și ajungi la inimă.'},
  {label:'Cursa din canion',prompt:'Dă-i lui Gianni o provocare 2D de 60 de secunde. Sari peste spini în canion și ia cheia ca să ajungi la inimă.'},
  {label:'O rută pentru începători',prompt:'Fă un traseu pentru Gianni cu sărituri scurte, fără spini la început și două monede de ghidaj.'},
]
const issues=[],calls=[]
let omitCitations=false
function provider(body){
  assert.equal(body.store,false)
  assert(!JSON.stringify(body).includes(creator),'A creator identifier reached the provider.')
  if(body.tools?.some(t=>t.type==='web_search')){
    calls.push('web')
    const annotation={type:'url_citation',url:source,title:'Level Design',
      start_index:excerpt.indexOf('[source]'),end_index:excerpt.length}
    return Response.json({
      status:'completed',usage:{input_tokens:420,output_tokens:65},
      output:[
        {type:'web_search_call',status:'completed',action:{type:'search'}},
        {type:'message',content:[{type:'output_text',text:excerpt,annotations:omitCitations?[]:[annotation]}]},
      ],
    })
  }
  assert(!body.tools?.length)
  const name=body.text.format.name
  const {request,history,research}=JSON.parse(body.input)
  calls.push(name)
  if(name==='jotcade_discuss_v1'||name==='jotcade_creative_chat_v1'){
    assert([question,manual].includes(request))
    if(research&&!omitCitations){
      assert.match(JSON.stringify(research),/Teach one jump at a time/)
      return {reply,suggestions}
    }
    return {reply:'Putem începe cu două terase ușoare și un salt mai lung.',suggestions}
  }
  assert.equal(name,'jotcade_world_v1')
  const selection=suggestions.findIndex(s=>request.includes(s.prompt))
  assert(selection===0||selection===1,'Build must use the selected suggestion.')
  assert(history.some(turn=>turn.role==='user' && turn.text===question))
  assert(history.some(turn=>turn.role==='assistant' && turn.text.includes('Gianni')))
  assert(!body.input.includes(source),'Web links must stay out of the generation context.')
  return {
    game:{kind:'platformer',title:'Gianni',heroName:'Gianni',theme:'dusk',route:selection?'canyon':'terraces',
      heroColor:'cyan',goal:'rescue',pickup:'coin',hazard:'spikes',key:'required',lives:3,seconds:60},
    artStyle:'keep',audio:'keep',
  }
}

function binding(date,line,buildTime){
  const descriptor={ref:randomUUID(),date,notes:[line],buildTime}
  return {JOTCADE_DEPLOYMENT:Buffer.from(JSON.stringify(descriptor)).toString('base64')}
}
const {local,origin,login}=await creativeLocal(provider,issues,{
  site:binding('2026-12-24T12:00:00Z','Select a version to see recent changes.',readFileSync('dist-staging/build-time.txt','utf8')),
  ai:binding('2026-12-24T12:01:00Z','The generator now reports its own updates.'),
})
let browser,page,phase='startup'
const btn=(name,p=page)=>p.getByRole('button',{name,exact:true})
const composer=(p=page)=>p.getByRole('textbox',{name:'Message Jotcade AI',exact:true})
const search=(p=page)=>p.getByTestId('studio-search')
const choices=(p=page)=>p.getByTestId('studio-suggestion')
const reference=(p=page)=>p.getByTestId('studio-citation')
async function openPage(options={}){
  const ctx=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,
    httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',
    viewport:{width:1440,height:960},...options})
  ctx.setDefaultTimeout(18000)
  ctx.on('weberror',err=>issues.push(err.error()))
  await ctx.route('**/*',route=>{
    if(new URL(route.request().url()).origin===origin)return route.continue()
    issues.push('Unexpected outbound request')
    return route.abort()
  })
  return ctx.newPage()
}
async function signup(p,username){
  const res=await p.request.post('/api/signup',{headers:{Origin:origin},data:{username,password:randomUUID()},maxRedirects:0})
  assert.equal(res.status(),200)
}
async function post(label,p=page){
  const [res]=await Promise.all([
    p.waitForResponse(r=>r.url()===origin+'/api/preview' && r.request().method()==='POST'),
    btn(label,p).click(),
  ])
  const result=await res.json()
  assert.equal(res.status(),200,JSON.stringify([result.error,issues.map(String)]))
  assert(result.receipt.tokens>0 && result.receipt.costMicros>0)
  const sent=res.request().postDataJSON()
  assert.equal(sent.chat.history,undefined)
  return {sent,result}
}
async function assertLayout(p,name){
  await p.evaluate(()=>document.fonts.ready)
  const version=p.locator('[data-testid="app-version"][data-version]')
  // While someone types on a phone the version button stays away.
  await composer(p).blur()
  await version.waitFor()
  await p.waitForTimeout(150)
  const label=await version.textContent()
  assert.match(label,/Staging\s*v\d+\.\d+\.\d+\s*\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC/)
  assert(await version.evaluate(el=>{
    const r=el.getBoundingClientRect()
    // On a phone it moves to a free corner, so what counts is that no control is under it.
    const free=[...document.querySelectorAll('.chat-bottom :is(button,textarea,a,select)')].every(node=>{
      const c=node.getBoundingClientRect()
      return !c.width||r.left>=c.right||r.right<=c.left||r.top>=c.bottom||r.bottom<=c.top
    })
    return el instanceof HTMLButtonElement && r.width>0 && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && free
  }), 'Version button must not cover a chat control on '+name)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  const overflow=await p.locator('.chat-feed,.chat-compose,.chat-buttons,.reply-suggestions,.reply-sources').evaluateAll(
    nodes=>nodes.filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth+2).map(n=>n.className))
  assert.deepEqual(overflow,[],'Horizontal overflow at '+name)
  await p.screenshot({path:'.tmp/inspiration-'+name+'.png',animations:'disabled'})
  const pending=await composer(p).inputValue(),before=calls.length
  const history=p.getByTestId('release-history')
  assert(!await history.isVisible())
  if(name==='desktop')await version.click()
  else await version.tap()
  await history.waitFor()
  const current=history.getByTestId('release').first()
  const number=label.match(/v(\d+\.\d+\.\d+)/)[1]
  assert.equal(number,'0.1.2')
  assert.equal(await history.getByTestId('release').count(),3)
  const change=current.locator('ul li').first()
  await change.waitFor()
  assert.equal(await current.getAttribute('data-version'),number)
  assert((await current.innerText()).includes('v'+number))
  assert((await change.innerText()).trim(),'Missing release changes on '+name)
  assert(await history.evaluate(el=>{
    const r=el.getBoundingClientRect()
    return r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight && el.scrollWidth<=el.clientWidth+1
  }),'Release history must fit on '+name)
  await p.screenshot({path:'.tmp/release-history-'+name+'.png',animations:'disabled'})
  if(name==='desktop')await p.keyboard.press('Escape')
  else await btn('Close',history).tap()
  await history.waitFor({state:'hidden'})
  await p.waitForFunction(()=>document.activeElement===document.querySelector('[data-testid="app-version"]'))
  assert.equal(await composer(p).inputValue(),pending)
  assert.equal(calls.length,before,'Opening release history must not call the provider.')
}
async function checkIdeas(p){
  await reference(p).waitFor()
  assert.equal(await reference(p).getAttribute('href'),source)
  assert.equal(await reference(p).getAttribute('target'),'_blank')
  assert.match(await reference(p).getAttribute('rel'),/\bnoreferrer\b/)
  assert.equal(await choices(p).count(),3)
  for(const choice of suggestions)await btn(choice.label,p).waitFor()
}
async function saved(p){
  await p.waitForURL(/\/studio\/[a-f0-9-]{36}(?:#preview)?$/)
  const id=new URL(p.url()).pathname.split('/').at(-1)
  const {game}=await (await p.request.get('/api/games/'+id)).json()
  assert.equal(game.live,null)
  assert.equal(game.config.title,'Gianni')
  assert(!JSON.stringify(game.config).includes(source))
  return id
}

try{
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  const {chromium}=await import('playwright')
  browser=await chromium.launch()
  page=await openPage()
  await signup(page,creator)
  phase='A 2D idea in Romanian asks for a search on its own'
  await page.goto('/studio?mode=2d')
  await composer().fill(question)
  assert.equal(await search().getAttribute('aria-pressed'),'true')
  const {result}=await post('Send')
  assert.deepEqual(calls,['web','jotcade_discuss_v1'])
  assert(result.receipt.costMicros>=10000,'Search fee missing from the receipt.')
  assert.equal(result.config,undefined)
  const answer=result.messages.at(-1)
  assert.deepEqual(answer.suggestions,suggestions)
  assert.equal(answer.citations.length,1)
  const {start,end,url}=answer.citations[0]
  assert.equal(url,source)
  assert.equal(answer.text.slice(start,end),'[1]')
  await checkIdeas(page)
  assert.equal(await search().getAttribute('aria-pressed'),'false')
  await assertLayout(page,'desktop')

  phase='Reload keeps links and suggestions. Selecting one preserves text without submitting.'
  await page.reload()
  await checkIdeas(page)
  await page.locator('.reply-sources summary').click()
  await page.locator('.reply-sources a').first().waitFor()
  await composer().fill('Păstrează numele Gianni.')
  await btn(suggestions[1].label).click()
  assert.equal(await composer().inputValue(),'Păstrează numele Gianni.\n'+suggestions[1].prompt)
  assert.equal(calls.length,2)
  await chooseQuickBuild(page)
  const {sent}=await post('Generate game')
  assert(sent.prompt.includes(suggestions[1].prompt))
  const id=await saved(page)
  assert.deepEqual(calls,['web','jotcade_discuss_v1','jotcade_world_v1'])
  const thread='/api/studio-chat/'+id
  const history=await (await page.request.get(thread)).json()
  assert.deepEqual(history.messages[1],answer)

  phase='Version button stays out of gameplay'
  await btn('Play preview').click()
  await page.getByTestId('game').waitFor()
  await page.getByTestId('app-version').waitFor({state:'hidden'})
  await btn('Stop preview').click()
  await page.getByTestId('app-version').waitFor()

  phase='Private sources and ideas survive the first save on mobile'
  const phone=await openPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,storageState:await page.context().storageState()})
  await phone.goto('/studio/'+id)
  await phone.getByRole('tab',{name:'Chat'}).tap()
  await checkIdeas(phone)
  await btn(suggestions[0].label,phone).tap()
  assert.equal(await composer(phone).inputValue(),suggestions[0].prompt)
  await assertLayout(phone,'mobile')
  await phone.setViewportSize({width:320,height:640})
  await assertLayout(phone,'compact')
  await phone.context().close()
  const other=await openPage()
  await signup(other,'other_'+randomUUID().slice(0,8))
  const forbidden=await other.request.get(thread,{maxRedirects:0})
  assert.equal(forbidden.status(),404)
  const rejected=await forbidden.text()
  assert(!rejected.includes(source)&&!rejected.includes(suggestions[0].label))
  await other.context().close()

  phase='Switching off explicit web intent prevents a search and still gives ideas'
  await page.goto('/studio?mode=2d')
  await composer().fill(question)
  await search().click()
  assert.equal(await search().getAttribute('aria-pressed'),'false')
  const off=await post('Send')
  assert.equal(off.sent.chat.search,false)
  assert.equal(calls.filter(v=>v==='web').length,1)
  assert.deepEqual(off.result.messages.at(-1).suggestions,suggestions)
  assert(!off.result.messages.at(-1).citations?.length)
  assert.equal(await reference().count(),0)

  phase='Creative Discuss can opt in manually'
  await page.goto('/studio?mode=creative')
  await composer().fill(manual)
  assert.equal(await search().getAttribute('aria-pressed'),'false')
  await search().click()
  assert.equal(await search().getAttribute('aria-pressed'),'true')
  const optIn=await post('Discuss')
  assert.equal(optIn.sent.chat.search,true)
  await checkIdeas(page)
  assert.deepEqual(calls.slice(-2),['web','jotcade_creative_chat_v1'])

  phase='Search and generate uses the first proposed design once'
  await page.goto('/studio?mode=2d')
  await composer().fill(question)
  const previous=calls.length
  await btn('Search & generate').click()
  const next=await saved(page)
  const final=await (await page.request.get('/api/studio-chat/'+next)).json()
  assert.equal(final.messages.length,4)
  assert(final.messages[2].text.includes(suggestions[0].prompt))
  assert.deepEqual(calls.slice(previous),['web','jotcade_discuss_v1','jotcade_world_v1'])

  phase='An unsourced result never starts the second paid action'
  omitCitations=true
  await page.goto('/studio?mode=2d')
  await composer().fill(question)
  const before=calls.length
  const paused=await post('Search & generate')
  await page.locator('.chat-notice').waitFor()
  assert.equal(paused.result.messages.length,2)
  assert(!paused.result.messages.at(-1).citations?.length)
  assert.equal(await reference().count(),0)
  assert.equal(new URL(page.url()).pathname,'/studio')
  assert.equal(calls[before],'web')
  assert(!calls.slice(before).includes('jotcade_world_v1'))
  assert.deepEqual(issues,[])
  console.log('Studio inspiration passed. 2D, Creative, search controls, citations, editable suggestions, build, reload, privacy, mobile and release history.')
}catch(error){
  console.error('Studio inspiration failed at',phase,error,issues)
  if(page)await page.screenshot({path:'.tmp/inspiration-failed.png'}).catch(()=>{})
  process.exitCode=1
}finally{
  await browser?.close()
  await local.dispose()
}
