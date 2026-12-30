// Ephemeral creator. No directory listing, no public account data, no invitations sent.
// Staging uses the free starter unless --generate is specified for one fixed request.
import assert from 'node:assert/strict'
import {chooseQuickBuild,checkStudioTool,openStudioTool} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const live=process.argv.includes('--staging'),generate=(!live||process.argv.includes('--generate'))&&!process.argv.includes('--starter')
const full=process.argv.includes('--full-room')
assert(!full||!generate,'Use --starter for a full 5v5 test')
const issues=[]
const creator={username:'rift_'+randomUUID().slice(0,8),password:randomUUID()}
const prompt='Creează un MOBA original numit Aurora Bastion, 3v3, pe o hartă de gheață cu 3 culoare, 600 aur inițial, ceață de război și meciuri de 8 minute. Vreau valuri la fiecare 18 secunde, câte 5 unități pe culoar.'
let count=0,billed=0,phase='setup',registered=false,clients=[]
const change='Set starting gold to 750. Keep everything else.'
const fake=body=>{
  assert.equal(body.text.format.name,'jotcade_arena_v1')
  if(JSON.parse(body.input).request===change){
    assert.equal(JSON.parse(body.input).current.teamSize,3)
    return {supported:true,heroes:[],items:[],terrain:[],startingGold:750}
  }
  assert.equal(JSON.parse(body.input).request,prompt)
  assert.equal(body.store,false)
  assert(!body.input.includes(creator.username))
  return {supported:true,title:'Aurora Bastion',lanes:3,teamSize:3,theme:'ice',minutes:8,startingGold:600,waveSeconds:18,
    fog:true,rules:{creeps:5},terrain:[],heroes:[],items:[],roster:null,clearTerrain:false}
}
const {local,origin,login}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:await creativeLocal(fake,issues)
// Ten players on one computer are too much for drawing without a graphics card: --gpu uses the real one.
const browser=await chromium.launch(process.argv.includes('--gpu')?{args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']}:{})
const options={baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block'}
const context=await browser.newContext({...options,viewport:{width:1440,height:970},httpCredentials:{...login,origin,send:'always'}})
async function watch(ctx){
  const p=await ctx.newPage()
  p.setDefaultTimeout(18000)
  p.on('pageerror',e=>issues.push(e.message.slice(0,160)))
  p.on('response',r=>{
    const path=new URL(r.url()).pathname
    if(r.status()>=400&&['/api/arena','/api/preview','/api/games'].includes(path))console.log(path,r.status())
  })
  await p.route('**/*',route=>{
    const r=route.request(),url=new URL(r.url())
    if(url.origin!==origin)return route.abort()
    if(url.pathname==='/api/preview'&&r.method()==='POST'){
      const body=r.postDataJSON()
      if(!generate||ctx!==context||body.format!=='arena'||body.chat?.action!=='build'||
        !(count===0&&body.prompt===prompt||!live&&count===1&&body.prompt===change)){
        issues.push('Unexpected AI request')
        return route.abort()
      }
      count++
    }
    return route.continue()
  })
  return p
}
const page=await watch(context)
const image=name=>'.tmp/arena-'+(live?'staging-':'local-')+(full?'5v5-':'')+name+'.png'
const id=(n,p=page)=>p.getByTestId('arena-'+n)
const btn=(name,p=page)=>p.getByRole('button',{name,exact:true})
async function api(path,data){
  const r=await context.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(r.status(),200,'Request failed '+r.status()+' '+phase)
  return r.json()
}
async function guest(path,mobile=false){
  const ctx=await browser.newContext({...options,viewport:mobile?{width:390,height:844}:{width:1320,height:908}})
  const p=await watch(ctx)
  clients.push(p)
  await p.goto(path)
  await id('practice',p).waitFor()
  return p
}
try{
  await api('/api/signup',creator)
  registered=true
  phase='start'
  await page.goto('/studio?mode=creative&format=arena')
  await btn('Try Riftbound').waitFor()
  if(generate){
    phase='director generation'
    await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(prompt)
    await chooseQuickBuild(page)
    const [response]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:125000}),btn('Build').click()])
    const result=await response.json()
    assert.equal(response.status(),200,'Build '+response.status()+' '+(result.error??''))
    assert(result.receipt.costMicros>0)
    billed=result.receipt.costMicros
    console.log('AI generation',billed,'micros',result.playtest?.ticks,'simulated ticks')
    assert(result.playtest?.ticks>0)
    const s=result.config.arena
    assert.deepEqual([s.lanes,s.teamSize,s.theme,s.startingGold,s.minutes,s.waveSeconds,s.rules?.creeps,s.fog],[3,3,'ice',600,8,18,5,true])
  }else await btn('Try Riftbound').click()
  phase='draft'
  await page.waitForURL(/\/studio\/[0-9a-f-]{36}/)
  const path='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  if(!live&&generate){
    phase='AI edit'
    await checkStudioTool(page,id('director'))
    await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(change)
    await chooseQuickBuild(page)
    const [r]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST'),btn('Build').click()])
    const edit=await r.json()
    assert.equal(r.status(),200,edit.error)
    assert.equal(edit.config.arena.startingGold,750)
    await btn('Discard').click()
    assert.equal((await api(path)).game.config.arena.startingGold,600)
    phase='local simulation via chat'
    await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill('Simulează 1 meci')
    await btn('Discuss').click()
    await page.getByTestId('balance-results').waitFor()
    await btn('Use results in chat').click()
    assert((await page.getByRole('textbox',{name:'Message Jotcade AI'}).inputValue()).includes('Blue wins'))
  }
  await openStudioTool(page,id('director'))
  phase='map'
  await btn('Map').click()
  const map=id('map')
  await map.waitFor()
  await page.screenshot({path:image('editor')})
  const board=await map.boundingBox()
  assert(board.width>250&&Math.abs(board.height-board.width)<2,'Map must fill a square editing area')
  await map.click({position:{x:.48*board.width,y:.18*board.height}})
  await page.getByText(/1 added/).waitFor()
  await page.getByTestId('director').getByRole('button',{name:'Balance',exact:true}).click()
  phase='bot preview'
  await page.getByTestId('balance-1').click()
  await page.getByTestId('balance-results').waitFor()
  await page.screenshot({path:image('balance')})
  await page.getByTestId('director-preview').click()
  phase='practice'
  await btn('Play preview').click()
  await id('practice').click()
  await id('board').waitFor()
  await btn('Stop preview').click()
  phase='apply edit'
  await Promise.all([page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==='POST'),btn('Apply changes').click()])
  const {game}=await api(path)
  assert.equal(game.version,2)
  assert.equal(game.config.arena.terrain.length,1)
  phase='release'
  const {game:{live:published}}=await api(path+'/publish',{version:2,visibility:'unlisted',expectedRelease:null})
  assert(published.path.startsWith('/play/u/'))
  const publicGame=(await api('/api'+published.path)).game
  assert(!JSON.stringify(publicGame).includes(prompt))
  assert.deepEqual(publicGame.config.arena,game.config.arena)
  phase='host'
  const host=await guest(published.path)
  await host.screenshot({path:image('selection')})
  await id('private',host).click()
  const code=await id('room',host).innerText()
  assert.match(code,/^[0-9A-F]{12}$/)
  phase='join'
  const join=published.path+'?room='+code
  const phone=await guest(join,true)
  if(full)await btn('Sable',phone).click()
  await id('join',phone).click()
  await id('room',phone).waitFor()
  if(full){
    phase='ten guests'
    for(const hero of ['Lumen','Vireo','Razorfin','Silica','Pip','Rime','Dawn','Umbra']){
      const p=await guest(join)
      await btn(hero,p).click()
      await id('join',p).click()
      await id('room',p).waitFor()
    }
    await host.getByText('Umbra',{exact:true}).waitFor()
    await host.screenshot({path:image('lobby')})
  }
  await id('start',host).click()
  phase='match'
  await Promise.all([host,phone].map(p=>id('board',p).waitFor()))
  await id('board',host).click()
  if(full){
    await Promise.all(clients.slice(1).map(p=>id('board',p).click()))
    await Promise.all(clients.map(p=>p.waitForFunction(()=>Number(document.querySelector('.rf-match')?.dataset.tick)>40)))
    console.log('All',clients.length,'players connected and receiving updates, 10 distinct heroes.')
  }
  const watchPage=await guest(join)
  await id('watch',watchPage).click()
  // The feed starts after 15 seconds. Software rendering needs a while for three battles.
  await id('board',watchPage).waitFor({timeout:90000})
  if(full){
    phase='rejoin on mobile'
    await phone.reload()
    await id('join',phone).click()
    await id('board',phone).waitFor()
    await phone.waitForFunction(()=>Number(document.querySelector('.rf-match')?.dataset.tick)>140)
    console.log('Mid-match guest reconnect passed.')
  }
  await phone.screenshot({path:image('phone')})
  await host.screenshot({path:image('match')})
  for(const p of clients){
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    assert.equal(await p.getByTestId('arena').getAttribute('data-phase'),'playing')
  }
  assert.equal(count,generate?(live?1:2):0)
  assert.deepEqual(issues,[])
  console.log('Passed Studio → map → simulation → practice → saved revision → unlisted release → host + mobile player + spectator.',billed,'micros')
}catch(error){
  console.error('Failed at',phase,issues.slice(0,3))
  await (clients.at(-1)??page).screenshot({path:image('error')}).catch(()=>{})
  throw error
}finally{
  try{
    await Promise.all(clients.map(p=>p.context().close().catch(()=>{})))
    if(registered){await api('/api/account/delete',{password:creator.password});console.log('Temporary creator removed.')}
  }finally{await browser.close();await local?.dispose()}
}
