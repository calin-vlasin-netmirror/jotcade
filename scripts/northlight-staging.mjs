// No AI generation. Only this temporary creator can publish, and once,
// as an unlisted v2. Never print credentials, request payloads, or URLs.
// Run with PLAYWRIGHT_BROWSERS_PATH=0 if Chromium is installed locally.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright'
import sharp from 'sharp'

const origin='https://staging.jotcade.com'
const title='Northlight Keeper'
const creator={username:'lab_'+randomUUID().slice(0,8),password:randomUUID()}
const counters={created:0,saved:0,published:0,aiBlocked:0,otherBlocked:0,errors:0}
let stage='startup',browser,owner,account=false,path='',release='',armed='',status
const step=name=>{stage=name;status=undefined}
const button=(scope,name)=>scope.getByRole('button',{name,exact:true})
const okVersion=version=>{
  assert.match(version,/^\d+\.\d+\.\d+$/)
  const [major,minor,patch]=version.split('.').map(Number)
  // v0.1.108 shipped the site. v0.1.109 was an AI-only release.
  assert(major>0||minor>1||minor===1&&patch>=108)
}
const getLink=live=>{
  assert(live?.visibility==='unlisted'&&live.version===2&&live.number===1)
  assert.match(live.path,/^\/play\/u\/[a-f0-9]{32}$/)
  return live.path
}
async function api(endpoint,data){
  assert(/^\/api\/[a-z0-9/-]+$/.test(endpoint))
  const res=await owner.request.fetch(endpoint,{
    method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0,timeout:20000,
  })
  status=res.status()
  assert.equal(status,200)
  if(endpoint==='/api/signup')account=true
  return res.json()
}
async function verify(){
  assert.equal((await api('/api/session')).username,creator.username)
}
async function project(){
  assert(/^\/api\/games\/[0-9a-f-]{36}$/.test(path))
  const {game}=await api(path)
  assert.equal('/api/games/'+game.id,path)
  assert.equal(game.config.creative.title,title)
  return game
}
async function guard(ctx,guest=false){
  await ctx.routeWebSocket('**/*',ws=>ws.close())
  await ctx.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.protocol==='data:'||url.protocol==='blob:')return route.continue()
    if(url.origin!==origin)return route.abort()
    // Studio reads the current balance on startup. Generation requires POST.
    if(request.method()==='GET'&&url.pathname==='/api/preview'&&!url.search)return route.continue()
    if(/^\/api\/(?:preview|art|director|mail|email|ai)(\/|$)/.test(url.pathname)){
      counters.aiBlocked++
      return route.abort()
    }
    if(request.method()==='GET')return route.continue()
    if(request.method()==='POST'&&!url.search){
      let body
      try{body=request.postDataJSON()}catch{ /* Unrecognized requests stay blocked. */ }
      const game=body?.draft?.config?.creative
      if(!guest&&armed==='starter'&&!path&&url.pathname==='/api/games'&&
         game?.title===title&&game.format==='3d'&&game.scripts[2]?.source.startsWith("backdrop('aurora')")){
        armed='';counters.created++
        return route.continue()
      }
      if(!guest&&armed==='save'&&path&&url.pathname===path&&body?.version===1&&
         game?.title===title&&game.format==='3d'&&game.scripts[2]?.source.startsWith("backdrop('orbit')")){
        armed='';counters.saved++
        return route.continue()
      }
      if(!guest&&armed==='unlisted'&&path&&url.pathname===path+'/publish'&&
         body?.visibility==='unlisted'&&body.version===2&&body.expectedRelease===null){
        armed='';counters.published++
        return route.continue()
      }
      // A legitimate guest play count on the newly created release only.
      if(guest&&release&&url.pathname==='/api'+release&&body?.round&&body.release===1)return route.continue()
    }
    counters.otherBlocked++
    return route.abort()
  })
  ctx.on('page',page=>{
    page.setDefaultTimeout(22000)
    page.on('pageerror',()=>counters.errors++)
  })
}
async function submit(page,name,mode,endpoint){
  assert(!armed)
  armed=mode
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+endpoint&&r.request().method()==='POST'),
    button(page,name).click(),
  ])
  status=response.status()
  assert(response.ok()&&!armed)
}
async function lab(page,version){
  step('run v'+version+' tests')
  await button(page,'Test game').click()
  const panel=page.getByTestId('play-lab')
  await panel.locator('canvas[data-renderer]').waitFor()
  await panel.getByText('4 of 4 checks passed',{exact:true}).first().waitFor()
  assert.equal(await panel.locator('.lab-rows button').count(),4)
  assert.equal(await panel.locator('.lab-rows button[data-ok=true]').count(),4)
  await page.keyboard.press('Escape')
  await panel.waitFor({state:'hidden'})
  console.log('Studio v'+version+' passed 4/4 saved checks.')
}
async function edit(page){
  step('open art direction')
  await button(page,'Art direction').click()
  const look=page.locator('.look-editor')
  const sky=name=>button(look,name)
  const selected=async name=>assert.equal(await sky(name).getAttribute('aria-pressed'),'true')
  const preview=button(look,'Preview changes')
  const canvas=look.locator('canvas[data-renderer]')
  await canvas.waitFor()
  await selected('Aurora')
  assert(await preview.isDisabled())
  // Compare the actual art, tolerating subpixel layout and PNG differences.
  // Capture just this canvas in memory. Never record pages with private links.
  const capture=async()=>{
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    return sharp(await canvas.screenshot()).resize(80,45).removeAlpha().raw().toBuffer()
  }
  const current=await capture()
  const compare=async changed=>{
    let difference=0
    for(let attempt=0;attempt<3;attempt++){
      const pixels=await capture()
      difference=pixels.reduce((sum,v,i)=>sum+Math.abs(v-current[i]),0)/pixels.length
      if(changed?difference>6:difference<2.5)return
    }
    console.log('Unexpected visual difference',Math.round(difference*10)/10)
    assert.fail()
  }
  step('compare edited backdrop')
  await sky('Skyline').click()
  await look.getByText('Edited · Opening frame').waitFor()
  assert(await preview.isEnabled())
  await compare(true)
  await button(look,'Compare').click()
  await look.getByText('Original · Opening frame').waitFor()
  assert(await preview.isDisabled())
  await compare(false)
  step('reset backdrop')
  await button(look,'Show edits').click()
  await button(look,'Reset').click()
  await selected('Aurora')
  assert(await preview.isDisabled())
  await compare(false)
  step('choose orbit')
  await sky('Orbit').click()
  await selected('Orbit')
  await compare(true)
  await preview.click()
  await look.waitFor({state:'hidden'})
  await button(page,'Apply changes').waitFor()
  assert.equal((await project()).version,1)
  step('save revised draft')
  await submit(page,'Apply changes','save',path)
  await page.getByText('Changes saved to your private draft.').waitFor()
}
async function guestVictory(options,expected){
  const guest=await browser.newContext({...options,hasTouch:true,isMobile:true,viewport:{width:412,height:843}})
  try{
    await guard(guest,true)
    step('anonymous release')
    const fresh=await guest.request.get('/api'+release,{maxRedirects:0})
    assert(fresh.ok())
    const {game}=await fresh.json()
    assert(!game.prompt&&!game.config.creative.memory&&!game.playtest)
    assert.deepEqual(game.config.creative.scripts,expected)
    const page=await guest.newPage()
    await page.goto(release)
    step('guest launch')
    await button(page,'Play now').click()
    const canvas=page.getByTestId('free-play')
    const ticks=async n=>{
      const at=Number(await canvas.getAttribute('data-tick'))
      await page.waitForFunction(goal=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>=goal,at+n)
    }
    await canvas.waitFor()
    await canvas.scrollIntoViewIfNeeded()
    await ticks(4)
    assert.equal(await canvas.getAttribute('data-renderer'),'three')
    assert(Number(await canvas.getAttribute('data-triangles'))>0)
    const score=async()=>Number((await page.getByTestId('free-score').innerText()).trim())
    const tap=async (x,y,n)=>{
      const box=await canvas.boundingBox()
      assert(box&&box.width>0&&box.height>0)
      await canvas.tap({position:{x:box.width*x/960,y:box.height*y/540}})
      if(n)await ticks(n)
    }
    step('first island')
    await tap(775,396,50)
    assert.equal(await score(),50)
    step('second island')
    await tap(719,165,75)
    assert.equal(await score(),100)
    step('first delivery')
    await tap(480,270,16)
    await tap(860,490,63)
    assert([500,530].includes(await score()))
    step('third island')
    await tap(240,165,80)
    assert([550,580].includes(await score()))
    step('fourth island')
    await tap(185,390,75)
    assert([600,630].includes(await score()))
    step('guest victory')
    await tap(860,490,3)
    await tap(480,270)
    await page.locator('.free-player[data-phase=won]').waitFor()
    const points=await score()
    assert(points>=1100&&points<=1960)
    console.log('Anonymous touch win on v2',{points})
  }finally{await guest.close()}
}

async function cleanup(){
  if(!account)return
  await verify()
  try{
    if(path){
      const {live}=await project()
      if(live){
        const link=getLink(live)
        if(release)assert.equal(release,link)
        const result=await api(path+'/unpublish',{version:2,expectedRelease:1})
        assert(!result.game.live)
        const withdrawn=await owner.request.get('/api'+link,{maxRedirects:0})
        assert.equal(withdrawn.status(),404)
        console.log('Unlisted link withdrawn and verified 404.')
      }else assert(!release)
    }
  }finally{
    await verify()
    await api('/api/account/delete',{password:creator.password})
    account=false
    console.log('Temporary creator removed.')
  }
}

try{
  assert.equal(process.argv.length,2)
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  const options={baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block'}
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  owner=await browser.newContext({...options,viewport:{width:1440,height:960}})
  await guard(owner)
  step('staging release')
  const {releases}=await api('/api/app-releases')
  const version=releases.find(r=>r.target==='site')?.version
  okVersion(version)
  console.log('Staging site',version)
  step('temporary signup')
  await api('/api/signup',creator)
  await verify()
  const page=await owner.newPage()
  step('Studio Auto mode')
  await page.goto('/studio')
  const selector=page.getByTestId('game-type')
  await selector.waitFor()
  assert.equal(await selector.getAttribute('data-mode'),'auto')
  step('starter copy')
  await submit(page,'Try Northlight Keeper','starter','/api/games')
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}$/)
  path='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  const v1=await project()
  assert(!v1.live&&v1.version===1)
  const expected=structuredClone(v1.config.creative.scripts)
  assert.equal(expected[2].id,'draw')
  expected[2].source=expected[2].source.replace("backdrop('aurora')","backdrop('orbit')")
  assert.notDeepEqual(expected,v1.config.creative.scripts)
  await lab(page,1)
  await edit(page)
  step('reload Orbit')
  await page.reload()
  const v2=await project()
  assert(!v2.live&&v2.version===2)
  assert.deepEqual(v2.config.creative.scripts,expected)
  await button(page,'Art direction').click()
  const editor=page.locator('.look-editor')
  await editor.waitFor()
  assert.equal(await button(editor,'Orbit').getAttribute('aria-pressed'),'true')
  await page.keyboard.press('Escape')
  await editor.waitFor({state:'hidden'})
  console.log('Art comparison, reset and Orbit persisted. Only backdrop changed.')
  await lab(page,2)
  step('pre-publish checks')
  await button(page,'Publish').click()
  await page.locator('.lab-release summary').filter({hasText:'4 of 4 checks passed'}).waitFor()
  await page.getByRole('radio',{name:'Unlisted'}).check()
  await verify()
  step('publish unlisted v2')
  await submit(page,'Publish game','unlisted',path+'/publish')
  release=getLink((await project()).live)
  await guestVictory(options,expected)
  step('final checks')
  assert(counters.created===1&&counters.saved===1&&counters.published===1)
  assert(counters.aiBlocked===0&&counters.errors===0)
}catch(error){
  process.exitCode=1
  const line=String(error?.stack).match(/northlight-staging\.mjs:(\d+)/)?.[1]
  console.error('Staging check stopped',{stage,status,line,timeout:error?.name==='TimeoutError'})
}finally{
  armed=''
  try{await cleanup()}catch{
    process.exitCode=1
    console.error('Staging cleanup check failed',{account,status})
  }
  await browser?.close().catch(()=>{process.exitCode=1})
  console.log('Staging browser requests',counters)
}
