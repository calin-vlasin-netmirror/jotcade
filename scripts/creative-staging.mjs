// One disposable private creator on staging. --build requests one paid project
// and --edit requests one paid edit to a new Iron Bunker copy. Each Creative
// request may include a single repair. Never publish or edit a personal draft.
import assert from 'node:assert/strict'
import {chooseQuickBuild,chooseGameType} from './studio-controls.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import {buildSync} from 'esbuild'
const origin='https://staging.jotcade.com'
const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const ctx=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:960},serviceWorkers:'block'})
const creator={username:'creative_'+randomUUID().slice(0,8),password:randomUUID()}
const page=await ctx.newPage()
page.setDefaultTimeout(28000)
const btn=name=>page.getByRole('button',{name,exact:true})
const api=async(path,data)=>{
  const r=await ctx.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(r.status(),200,'Staging API '+r.status())
  return r.json()
}
let created=false,phase='start',target='',allowed='',total=0
const errors=[]
page.on('pageerror',e=>errors.push(e.name))
const mod=buildSync({stdin:{resolveDir:process.cwd(),contents:"export {createCreative} from './src/creative/physics';export {layoutFailure} from './server/creativeLayout'"},bundle:true,write:false,format:'esm'})
const {createCreative,layoutFailure}=await import('data:text/javascript;base64,'+Buffer.from(mod.outputFiles[0].contents).toString('base64'))
await page.route('**/api/preview',route=>{
  const request=route.request()
  if(request.method()==='GET')return route.continue()
  const body=request.postDataJSON()
  if(allowed&&request.url()===origin+'/api/preview'&&request.method()==='POST'&&body.prompt===allowed&&
     body.dimension==='creative'&&body.chat?.action==='build'&&
     (target?body.projectId===target&&body.chat.thread===target&&body.version===1:body.mode==='world'&&!body.projectId)){
    allowed=''
    return route.continue()
  }
  errors.push('Unexpected generation')
  return route.abort()
})
const privateGame=async()=>{
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  target=new URL(page.url()).pathname.split('/').at(-1)
  const {game}=await api('/api/games/'+target)
  assert(!game.live)
  return game
}
async function play(name){
  await btn('Play preview').click()
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=creative-play]')?.dataset.tick)>5)
  await page.screenshot({path:'.tmp/live-creative-'+name+'.png'})
  await btn('Stop preview').click()
}
async function generate(prompt){
  assert((await api('/api/session')).username===creator.username)
  allowed=prompt
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(prompt)
  await chooseQuickBuild(page)
  const [res]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:155000}),btn('Build').click()])
  const data=await res.json()
  total+=data.receipt?.costMicros??0
  console.log('Build status',res.status(),data.code??'ok','tokens',data.receipt?.tokens,'micro USD',data.receipt?.costMicros)
  if(!res.ok())console.log('Validation category',data.diagnostic??'none')
  assert(res.ok())
  assert(data.playtest.runs>=2&&data.playtest.checks.length>0)
  console.log('FPS playtest',data.playtest.status,data.playtest.runs,'runs',data.playtest.won?'observed win':'no win',data.playtest.repairReason??'first pass')
  await page.getByTestId('playtest-report').waitFor()
  const game=data.config.creative
  writeFileSync('.tmp/creative-test-'+(target?'edit':'new')+'.json',JSON.stringify(game,null,2))
  console.log('Project',game.scenes.length,'scenes',game.scenes.reduce((n,s)=>n+s.entities.length,0),'entities',game.scripts.length,'scripts')
  return game
}
try{
  phase='register'
  await api('/api/signup',creator)
  created=true
  phase='open Studio'
  await page.goto('/studio')
  await chooseGameType(page,'Creative')
  await page.getByRole('button',{name:/Try Blackout/i}).click()
  const free=await privateGame()
  assert.equal(free.config.creative.scenes.length,2)
  await play('blackout')
  if(process.argv.includes('--build')){
    phase='Creative from a prompt'
    target=''
    await page.goto('/studio')
    await chooseGameType(page,'Creative')
    const generated=await generate('Creează un joc original FPS numit Aurora Relay. Un laborator de gheață cu două camere, despărțite de o ușă. Trebuie să găsesc o baterie aurie, apoi să folosesc consola cu E ca să alimentez ușa și să pot ieși. La activare schimbă o lumină roșie în verde. Include un indiciu dacă încerc fără baterie. Fără inamici.')
    const saved=await privateGame()
    assert.deepEqual(saved.config.creative,generated)
    assert.equal(layoutFailure(generated,'Two rooms separated by a door.'),undefined)
    const code=generated.scripts.map(f=>f.source).join('\n')
    assert(/on use /.test(code)&&/open /.test(code)&&/color /.test(code))
    await play('prompt')
  }
  if(process.argv.includes('--edit')){
    phase='maze conversion and new ability'
    await page.goto('/studio')
    await chooseGameType(page,'3D Game')
    await page.getByRole('button',{name:/Try Iron Bunker Maze/}).click()
    const game=await privateGame()
    assert(game.config.scene3d.maze&&game.version===1)
    await btn('Creative').click()
    const updated=await generate('Convertește Iron Bunker Maze în Creative. Păstrează harta, obiectele și misiunea. Adaugă o abilitate nouă folosind un script separat. La prima săritură primesc exact 7 gloanțe bonus, un sunet și un mesaj. A doua săritură nu mai dă nimic.')
    assert.equal(updated.scenes[0].map.length,game.config.scene3d.maze.size)
    const sim=createCreative(updated)
    const initial=sim.state.reserve
    sim.step({jump:true})
    assert.equal(sim.state.reserve,initial+7)
    for(let i=0;i<30;i++)sim.step()
    sim.step({jump:true})
    assert.equal(sim.state.reserve,initial+7)
    await play('edit')
    await btn('Apply changes').click()
    await btn('Apply changes').waitFor({state:'hidden'})
    assert.equal((await privateGame()).version,2)
  }
  assert.equal(errors.length,0)
  console.log('Verified private Creative Studio')
}catch(e){
  process.exitCode=1
  console.error('Failed',phase,e.name,e.stack?.match(/creative-staging.mjs:(\d+)/)?.[1])
  if(created)await page.screenshot({path:'.tmp/creative-live-error.png'}).catch(()=>{})
}finally{
  console.log('Total estimated micro USD',total)
  try{
    if(created){
      assert.equal((await api('/api/session')).username,creator.username)
      await api('/api/account/delete',{password:creator.password})
      console.log('Temporary creator removed')
    }
  }finally{await browser.close()}
}
