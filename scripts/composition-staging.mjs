// One metered staging build with --2d or --3d. Optional --2d --edit-release
// adds ONE edit, an unlisted release on a disposable creator and anonymous play.
import assert from 'node:assert/strict'
import {chooseQuickBuild} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'

const origin='https://staging.jotcade.com'
const creator={username:'combo_'+randomUUID().slice(0,8),password:randomUUID()}
const metric=n=>Number.isSafeInteger(n)&&n>=0?n:null
const category=value=>typeof value==='string'&&/^[a-z0-9_-]{1,48}$/.test(value)?value:null
let browser,ctx,created=false,armed=false,phase='setup',requests=0,blocked=0,pageErrors=0
const receipt={status:null,tokens:null,costMicros:null,diagnostic:null}
async function api(path,data){
  const r=await ctx.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(r.status(),200)
  if(path==='/api/signup')created=true
  return r.json()
}
async function verifyCreator(){
  assert.equal((await api('/api/session')).username,creator.username)
}

const prompts={
  "2d": "Creează un puzzle 2D numit Arhiva zorilor. O bibliotecară aprinde un lift într-o bibliotecă de sticlă. Leagă mecanicile între ele. Începi cu zero lumină și liftul oprit. Fiecare apăsare separată pe acțiunea A (Space) prinde o scânteie și adaugă exact 1 lumină. Acțiunea B (E) consumă exact 2 lumină pentru a crea cheia care activează liftul. Dacă ai mai puțin, nu se întâmplă nimic. Acțiunea C (Q) folosește liftul și câștigi imediat numai dacă este activat. Arată lumina, cheia, liftul și comenzile. Scorul rămâne zero până la victorie, apoi devine 100. Fără alte condiții sau mișcare obligatorie.",
  "3d": "Create a 3D isometric weather puzzle called Cloud Circuit. Link rain collection, battery power and a temporary ice bridge. A robot starts at a flooded river with an empty battery. Each distinct press of action A (Space) triggers a rain pulse that adds exactly 1 charge. Action B (E) consumes 2 charges to freeze the bridge for 5 seconds. Nothing happens with insufficient charge. Hold Up for one second on the frozen bridge to walk across and win. The robot cannot cross while flooded. Show the robot, water turning to ice, charge and controls. Score stays zero until victory, then becomes 100. No other conditions."
}
const mode=process.argv[2]?.slice(2)
const artifact='.tmp/'+mode+'-composition'
const extend=process.argv[3]==='--edit-release'
const edit='Păstrează toate regulile și grafica. Modifică doar recompensa de la final de la 100 la 175 de puncte. Actualizează și testele pentru scorul nou.'
let ownId,publishing=false,unlistPath
const editMeter={status:null,costMicros:null,tokens:null,diagnostic:null}
try{
  assert.deepEqual(process.argv.slice(2),extend?['--2d','--edit-release']:['--'+mode])
  assert(mode==='2d'||mode==='3d')
  const timedRO = mode==='3d'&&process.env.JOTCADE_ROMANIAN==='1'
  const prompt=timedRO ?
    'Creează un puzzle 3D izometric, Cloud Circuit. Un robot trebuie să traverseze pe gheață un râu. Regulile sunt legate. Pornește cu bateria la zero. La fiecare apăsare distinctă de Space, robotul captează din ploaie exact o unitate de energie. La apăsarea tastei E consumă două unități și îngheață apa pentru 5 secunde. Dacă nu are două unități, nu se consumă nimic. Cât timp apa e înghețată, ține săgeata sus o secundă întreagă ca să traversezi. Atunci câștigi cu 100 de puncte. În rest scorul e 0. Nu poți trece dacă apa e lichidă. Arată clar robotul, râul, gheața, comenzile și bateria.':
    prompts[mode]+(mode==='3d'&&process.env.JOTCADE_CHECK_EXAMPLES==='1'?
    ' Example playthroughs from the start. If I press Space once and E then hold Up for one second, the robot stays at the starting bank and I have one charge. If I press Space twice separately then E then hold Up for one second I win exactly 100 points. If I wait six seconds after freezing the bridge, I cannot cross.':'')
  assert(prompt.length>500&&prompt.length<=2400)
  mkdirSync('.tmp',{recursive:true})
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  ctx=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:960},serviceWorkers:'block'})
  const page=await ctx.newPage()
  page.setDefaultTimeout(30000)
  page.on('pageerror',()=>pageErrors++)
  const btn=name=>page.getByRole('button',{name,exact:true})
  await ctx.route('**/*',route=>{
    const request=route.request()
    const url=new URL(request.url())
    if(url.protocol==='data:'||url.protocol==='blob:')return route.continue()
    if(url.origin!==origin)return route.abort()
    if(request.method()==='GET')return route.continue()
    if(url.pathname.includes('/publish')){
      if(extend&&publishing&&ownId&&url.pathname==='/api/games/'+ownId+'/publish'&&request.method()==='POST'){
        const meta=request.postDataJSON()
        if(meta.visibility==='unlisted'&&meta.version===2&&meta.expectedRelease===null){
          publishing=false
          return route.continue()
        }
      }
      blocked++
      return route.abort()
    }
    if(url.pathname!=='/api/preview')return route.continue()
    const body=request.postDataJSON()
    if(extend&&armed&&requests===1&&request.method()==='POST'&&url.href===origin+'/api/preview'&&
       ownId&&body.projectId===ownId&&body.version===1&&body.chat?.action==='build'&&body.chat.after===2&&
       body.dimension==='creative'&&body.format==='2d'&&body.prompt===edit){
      armed=false
      requests++
      return route.continue()
    }
    if(armed&&requests===0&&request.method()==='POST'&&url.href===origin+'/api/preview'&&
       body?.prompt===prompt&&body.dimension==='creative'&&body.format===mode&&
       body.mode==='world'&&!body.projectId&&!body.version&&body.chat?.action==='build'&&body.chat.after===0){
      armed=false
      requests++
      return route.continue()
    }
    blocked++
    return route.abort()
  })
  phase='signup'
  await api('/api/signup',creator)
  await verifyCreator()
  phase='new Studio in Auto'
  await page.goto('/studio')
  const selector=page.getByTestId('game-type')
  await selector.waitFor()
  assert.equal(await selector.getAttribute('data-mode'),'auto')
  const input=page.getByRole('textbox',{name:'Message Jotcade AI'})
  await input.fill(prompt)
  await chooseQuickBuild(page)
  assert.equal(await input.inputValue(),prompt)
  phase='Generate game'
  armed=true
  const [res]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:155000}),
    btn('Generate game').click(),
  ])
  receipt.status=res.status()
  const data=await res.json()
  receipt.tokens=metric(data.receipt?.tokens)
  receipt.costMicros=metric(data.receipt?.costMicros)
  receipt.diagnostic=category(data.diagnostic)??category(data.code)
  if(!res.ok()&&receipt.diagnostic==='playtest_interaction'&&data.error?.startsWith('Playtest failed after ')){
    console.log(data.error.slice(0,230))
  }
  assert(res.ok())
  phase='creative game'
  const project=data.config?.creative
  assert(project&&project.format===mode)
  writeFileSync(artifact+'.json',JSON.stringify(project))
  writeFileSync(artifact+'-report.json',JSON.stringify(data.playtest??null))
  phase='private draft'
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}$/)
  const id=new URL(page.url()).pathname.split('/').at(-1)
  const {game}=await api('/api/games/'+id)
  assert(!game.live&&game.version===1)
  assert.deepEqual(game.config.creative,project)
  ownId=id
  phase='interaction checks'
  const {mechanics,tests}=data.playtest?.combination??{}
  console.log('Interaction report',{mode,mechanics:metric(mechanics?.length),tests:metric(tests?.length),
    checksPassed:tests?.filter(t=>t.passed).length,won:data.playtest?.won===true,repaired:data.playtest?.repaired===true})
  assert(mechanics?.length>=2&&mechanics.some(m=>m.dependsOn.length>0))
  assert(tests?.length>0&&tests.every(t=>t.passed&&t.ticks>0))
  const panel=page.getByTestId('playtest-report')
  await panel.locator('summary').click()
  const breakdown=page.getByTestId('playtest-combination')
  await breakdown.waitFor()
  assert.equal(await breakdown.getByRole('list',{name:'Planned mechanics'}).getByRole('listitem').count(),mechanics.length)
  assert.equal(await breakdown.getByRole('list',{name:'Simulated interactions'}).getByRole('listitem').count(),tests.length)
  await breakdown.scrollIntoViewIfNeeded()
  await page.screenshot({path:artifact+'-report.png'})
  await panel.locator('summary').click()
  const labCheck=async()=>{
    phase='reopen and replay saved tests'
    await page.reload()
    await btn('Test game').click()
    const lab=page.getByTestId('play-lab')
    await lab.locator('canvas[data-renderer]').waitFor()
    const total=await lab.locator('.lab-rows button').count()
    assert(total>0&&total<=4)
    assert.equal(await lab.locator('.lab-rows button[data-ok=true]').count(),total)
    await page.screenshot({path:artifact+'-lab.png'})
    await page.keyboard.press('Escape')
    await lab.waitFor({state:'hidden'})
  }
  await labCheck()
  phase='play preview'
  await btn('Play preview').click()
  const canvas=page.getByTestId('free-play')
  await canvas.waitFor()
  const ticks=async n=>{
    const after=Number(await canvas.getAttribute('data-tick'))+n
    await page.waitForFunction(target=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>=target,after)
  }
  await ticks(5)
  assert.equal(await canvas.getAttribute('data-renderer'),mode==='3d'?'three':'canvas')
  assert(Number(await canvas.getAttribute('data-draw-calls'))>0)
  if(mode==='3d')assert(Number(await canvas.getAttribute('data-triangles'))>0)
  await canvas.scrollIntoViewIfNeeded()
  await page.screenshot({path:artifact+'.png'})
  phase='blocked action'
  await canvas.focus()
  const press=async key=>{await page.keyboard.press(key);await ticks(5)}
  const score=page.getByTestId('free-score')
  await press('Space')
  await press('e')
  if(mode==='2d')await press('q')
  else{
    await page.keyboard.down('ArrowUp')
    try{await ticks(35)}finally{await page.keyboard.up('ArrowUp')}
  }
  assert(await page.locator('.free-player[data-phase=running]').isVisible())
  assert.equal((await score.innerText()).trim(),'0')
  phase='linked actions and victory'
  await press('Space')
  await press('e')
  if(mode==='2d')await page.keyboard.press('q')
  else await page.keyboard.down('ArrowUp')
  try{
    await page.locator('.free-player[data-phase=won]').waitFor({timeout:16000})
  }finally{
    if(mode==='3d')await page.keyboard.up('ArrowUp')
  }
  assert.equal((await score.innerText()).trim(),'100')
  await page.screenshot({path:artifact+'-won.png'})
  if(extend){
    phase='private edit'
    assert(receipt.costMicros!==null&&receipt.costMicros<100000)
    await btn('Stop preview').click()
    await input.fill(edit)
    await chooseQuickBuild(page)
    armed=true
    const [editRes]=await Promise.all([
      page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:155000}),
      btn('Build').click(),
    ])
    const result=await editRes.json()
    Object.assign(editMeter,{status:editRes.status(),costMicros:metric(result.receipt?.costMicros),tokens:metric(result.receipt?.tokens),
      diagnostic:category(result.diagnostic)??category(result.code)})
    assert(editRes.ok())
    assert(result.config?.creative?.format==='2d')
    assert.equal((await api('/api/games/'+id)).game.version,1)
    phase='accept edit'
    await btn('Apply changes').click()
    await page.getByText('Changes saved to your private draft.').waitFor()
    const revised=(await api('/api/games/'+id)).game
    assert(!revised.live&&revised.version===2)
    await labCheck()
    phase='unlisted publish'
    await btn('Publish').click()
    phase='pre-publish checks'
    await page.locator('.lab-release summary').filter({hasText:'checks passed'}).waitFor()
    await page.getByRole('radio',{name:'Unlisted'}).check()
    await verifyCreator()
    phase='confirm unlisted v2'
    publishing=true
    const [pub]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/games/'+id+'/publish'),btn('Publish game').click()])
    phase='publish status '+pub.status()
    assert(pub.ok())
    const {live}=(await api('/api/games/'+id)).game
    phase='validate unlisted release'
    assert(live?.visibility==='unlisted'&&live.version===2&&live.number===1)
    phase='validate anonymous URL'
    assert(/^\/play\/(?:u\/[a-f0-9]{32}|[a-z0-9-]{1,64})$/.test(live.path))
    unlistPath=live.path
    phase='new guest context'
    const guest=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1280,height:850}})
    try{
      const g=await guest.newPage()
      g.on('pageerror',()=>pageErrors++)
      const fresh=await guest.request.get('/api'+unlistPath,{maxRedirects:0})
      assert(fresh.ok())
      const {game:publicGame}=await fresh.json()
      assert(!publicGame.prompt&&!publicGame.config.creative.memory&&!publicGame.playtest)
      await g.goto(unlistPath)
      await g.getByRole('button',{name:'Play now',exact:true}).click()
      const board=g.getByTestId('free-play')
      await board.waitFor()
      await g.locator('.free-player[data-phase=running]').waitFor()
      await g.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>2)
      await board.focus()
      phase='victory with new reward'
      for(const key of ['Space','Space','e','q']){
        const tick=Number(await board.getAttribute('data-tick'))
        await g.keyboard.down(key)
        try{await g.waitForFunction(n=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>n||
          document.querySelector('.free-player')?.dataset.phase==='won',tick)}finally{await g.keyboard.up(key)}
        if(key!=='q'){
          const released=Number(await board.getAttribute('data-tick'))
          await g.waitForFunction(n=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>=n+4,released)
        }
      }
      await g.locator('.free-player[data-phase=won]').waitFor({timeout:14000})
      assert.equal((await g.getByTestId('free-score').innerText()).trim(),'175')
      await g.screenshot({path:artifact+'-guest-v2.png'})
    }finally{await guest.close()}
    phase='unpublish'
    await verifyCreator()
    const archived=(await api('/api/games/'+id+'/unpublish',{version:2,expectedRelease:1})).game
    assert(!archived.live)
    const withdrawn=await ctx.request.get('/api'+unlistPath,{maxRedirects:0})
    assert([404,410].includes(withdrawn.status()))
    console.log('Verified version 2, anonymous win with 175, and link withdrawn.')
  }
  phase='browser checks'
  assert.equal(requests,extend?2:1)
  assert.equal(blocked,0)
  assert.equal(pageErrors,0)
  console.log('Verified Auto',mode,'private save, review UI, blocked action and victory with score 100.')
}catch{
  process.exitCode=1
  console.error('Composition test failed',{phase,requests,blocked,pageErrors})
}finally{
  armed=false
  console.log('Build metering',receipt)
  if(extend)console.log('Edit metering',editMeter)
  try{
    if(created){
      await verifyCreator()
      try{if(extend&&ownId){
        const latest=(await api('/api/games/'+ownId)).game
        if(latest?.id===ownId&&latest.live?.visibility==='unlisted')
          await api('/api/games/'+ownId+'/unpublish',{version:latest.version,expectedRelease:latest.live.number})
      }}finally{await api('/api/account/delete',{password:creator.password})}
      console.log('Temporary creator removed.')
    }
  }catch{
    process.exitCode=1
    console.error('Temporary creator cleanup failed.')
  }
  await browser?.close().catch(()=>{process.exitCode=1})
}
