// Paid smoke test. Only the first explicit --generate request builds a game.
// Disposable account, no publish, no outbound requests to the cited pages.
import {chromium} from 'playwright'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const generate=process.argv.includes('--generate')
const creative=process.argv.includes('--creative')
assert(process.argv.includes('--search')||generate,'Choose --search or --generate to enable paid calls')
const origin='https://staging.jotcade.com'
const magnet=process.argv.includes('--magnet')
if(magnet)assert(generate&&!creative,'Use --magnet with --generate in Auto')
const idea='Vreau sa facem un joc gen Mario. Fa un research pe net si fa-mi un stagiu gen Mario. Zi-i Gianni.'+
  (magnet?' Vreau un singur nivel de platformer 2D cu scrolling si magnet de monede ca power-up. Pastreaza cerintele in fiecare varianta.':'')
const creator={username:'ideas_'+randomUUID().slice(0,8),password:randomUUID()}
const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
mkdirSync('.tmp',{recursive:true})
const browser=await chromium.launch()
const ctx=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:1000},serviceWorkers:'block'})
const page=await ctx.newPage()
page.setDefaultTimeout(25000)
async function api(path,data){
  const res=await ctx.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(res.status(),200,'Staging error '+res.status())
  return res.json()
}
let created=false,phase='signup',allow=1+Number(generate),total=0,thread
const problems=[]
page.on('pageerror',e=>problems.push(e.name))
await page.route('**/api/preview',async route=>{
  const r=route.request()
  if(r.method()==='GET')return route.continue()
  const body=r.postDataJSON()
  if(r.url()===origin+'/api/preview'&&r.method()==='POST'&&allow>0&&!body.projectId&&
    body.dimension===(creative?'creative':undefined)){
    if(!thread&&body.chat?.after===0&&body.chat.action==='discuss'&&body.chat.search&&body.prompt===idea){
      thread=body.chat.thread
      allow--
      return route.continue()
    }
    if(generate&&thread&&body.chat?.thread===thread&&body.chat.after===2&&body.chat.action==='build'&&body.mode==='world'&&
      /gianni/i.test(body.prompt)&&!body.chat.search){
      allow--
      const chat=await api('/api/studio-chat/'+thread).catch(()=>null)
      if(chat?.messages?.[1]?.citations?.length&&chat.messages[1].suggestions?.[0]?.prompt===body.prompt){
        return route.continue()
      }
    }
  }
  problems.push('Unexpected operation')
  return route.abort()
})
const next=action=>page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST'&&
  r.request().postDataJSON().chat?.action===action,{timeout:creative?205000:145000}).then(async r=>{
  const data=await r.json()
  total+=data.receipt?.costMicros??0
  console.log(action,r.status(),data.code??'ok',data.diagnostic??'',data.receipt?.tokens,'tokens',data.receipt?.costMicros,'micro USD')
  return {ok:r.ok(),data}
}).catch(e=>{
  problems.push(action+' response: '+e.name)
  return {ok:false}
})
const title=name=>page.getByRole('button',{name,exact:true})
const suffix=creative?'creative':magnet?'magnet':'auto'
function singleStage(config,source){
  assert(config.kind==='world'&&!config.scene3d&&!config.creative,source+' must be a 2D world')
  // A classic single-screen platformer has no stages array.
  const count=config.stages===undefined?1:Array.isArray(config.stages)?config.stages.length:0
  assert.equal(count,1,source+' has '+count+' stages, expected one')
  if(magnet){
    const level=config.stages?.[0]
    assert(level?.mapWidth>800&&level.required>0&&['magnet','both'].includes(level.powerups),
      source+' missing scrolling, coin target or magnet')
    console.log(source,'map width',level.mapWidth,'coin target',level.required,'power-up',level.powerups)
  }
}
async function watchHero(config){
  const control=config.rules.find(rule=>/\b(?:press)?(?:action|up)\b/i.test(rule))
  const actor=config.stages?'hero':control?.trim().split(/\s+/)[0]
  assert(actor,'No jump control in the saved game')
  // Observe frame messages only. Keyboard input, timing and simulation are unmodified.
  await page.evaluate(actor=>{
    const NativeWorker=window.Worker
    window.Worker=class extends NativeWorker {
      constructor(...args){
        super(...args)
        this.addEventListener('message',({data})=>{
          const frame=data?.frame
          const hero=frame?.objects?.find(o=>o.id===actor)
          if(hero&&frame.status==='running'){
            window.gianni={tick:frame.tick,y:hero.y,vy:hero.vy,count:frame.stageCount??1}
          }
        })
      }
    }
  },actor)
  return config.stages||/\b(?:press)?action\b/i.test(control)?'Space':'ArrowUp'
}
async function play(config){
  phase='start preview'
  const key=creative?null:await watchHero(config)
  await title('Play preview').click()
  await title('Stop preview').waitFor()
  const selector=creative?'.creative-player[data-phase="running"] canvas':'canvas[data-testid="game"]'
  await page.locator(selector).waitFor()
  await page.waitForFunction(s=>Number(document.querySelector(s)?.dataset.tick)>=8,selector)
  if(!creative){
    phase='jump'
    await title('Pause').waitFor()
    if(config.stages)assert.equal(await page.getByTestId('stage-number').innerText(),'Stage 1/1')
    const start=await page.evaluate(()=>window.gianni)
    assert.equal(start?.count,1,'Expected one running stage')
    await page.keyboard.press(key)
    await page.waitForFunction(start=>{
      const hero=window.gianni
      return hero.tick>start.tick&&hero.vy<0&&hero.y<start.y-16
    },start,{timeout:4000})
    console.log('Single playable stage verified. Jump with',key)
  }
  phase='active gameplay capture'
  await page.screenshot({path:'.tmp/ideas-game-'+suffix+'.png'})
  await title('Stop preview').click()
  await title('Play preview').waitFor()
}
try{
  await api('/api/signup',creator)
  created=true
  phase='search'
  await page.goto(creative?'/studio?mode=creative&format=2d':'/studio')
  await page.getByLabel('Message Jotcade AI').fill(idea)
  assert.equal(await page.getByTestId('studio-search').getAttribute('aria-pressed'),'true')
  const lookup=next('discuss')
  const build=generate?next('build'):null
  await title(generate?(creative?'Search & build':'Search & generate'):creative?'Discuss':'Send').click()
  const {ok,data}=await lookup
  assert(ok)
  const msg=data.messages.at(-1)
  writeFileSync('.tmp/search-'+suffix+'.json',JSON.stringify(msg,null,2))
  console.log('Sources',msg.citations?.map(c=>new URL(c.url).hostname),'options',msg.suggestions?.map(s=>s.label))
  assert(data.receipt?.costMicros>=10000)
  assert(msg.citations?.length&&msg.suggestions?.length>=2)
  for(const c of msg.citations)assert.equal(new URL(c.url).protocol,'https:')
  assert(msg.suggestions.every(s=>/gianni/i.test(s.prompt)))
  await page.getByTestId('studio-citation').first().waitFor()
  assert.equal(await page.getByTestId('studio-suggestion').count(),msg.suggestions.length)
  await page.screenshot({path:'.tmp/ideas-live-'+suffix+'.png'})
  if(build){
    phase='build'
    const response=await build
    assert(response.ok)
    assert.match(response.data.config.title,/gianni/i)
    phase='private draft'
    await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
    const id=new URL(page.url()).pathname.split('/').at(-1)
    const {game}=await api('/api/games/'+id)
    assert(!game.live&&game.version===1)
    assert.deepEqual((await api('/api/studio-chat/'+id)).messages[1],msg)
    if(!creative){
      phase='single stage'
      singleStage(response.data.config,'Generated game')
      singleStage(game.config,'Saved draft')
    }
    await play(game.config)
    console.log('Private draft verified',game.config.title)
  }else{
    phase='choose'
    await page.reload()
    const button=page.getByTestId('studio-suggestion').nth(1)
    await button.click()
    assert.equal(await page.getByLabel('Message Jotcade AI').inputValue(),msg.suggestions[1].prompt)
  }
  assert.equal(allow,0)
  assert.equal(problems.length,0)
}catch(e){
  process.exitCode=1
  const detail=e instanceof assert.AssertionError||e.name==='TimeoutError'?e.message.split('\n')[0]:''
  console.error('Failed',phase,e.name,e.stack?.match(/inspiration-staging.mjs:(\d+)/)?.[1],detail,problems)
  await page.screenshot({path:'.tmp/ideas-failure-'+suffix+'.png'}).catch(()=>{})
}finally{
  console.log('Total estimated micro USD',total)
  try{
    if(created){
      assert.equal((await api('/api/session')).username,creator.username,'Temporary session mismatch')
      await api('/api/account/delete',{password:creator.password})
      assert.equal((await api('/api/session')).username,null,'Temporary session still active')
      console.log('Temporary creator removed')
    }
  }catch(e){
    process.exitCode=1
    console.error('Temporary account cleanup failed',creator.username,e.name)
  }finally{await browser.close()}
}
