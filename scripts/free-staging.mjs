// Metered smoke. Each explicit format flag enables at most one Studio Build
// and its normal single server repair. Private disposable creator only.
import assert from 'node:assert/strict'
import {chooseQuickBuild,assertCreativeFormat} from './studio-controls.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import {buildSync} from 'esbuild'

const prompts={
  '2d':'Creează un puzzle 2D numit Crystal Switchboard într-o seră cu flori și lumini. O tablă de 3 pe 3 cristale. La click pe un cristal, el și vecinii de sus, jos, stânga și dreapta își inversează lumina. Pornește cu toate aprinse apoi inversează în cruce colțul stânga sus și colțul dreapta jos. Câștig când le aprind pe toate. Afișează numărul de mutări și dă puncte la victorie. Cu Space pot reseta puzzle-ul. Vreau un stil elegant, cu nuanțe de jad, auriu și indigo.',
  '3d':'Creează un joc 3D de schi numit Alpine Drift. Cameră care urmărește schiorul din spate, brazi pe margini, munți, zăpadă și cer la apus. Cobor la vale ținând săgeata sus, stânga și dreapta virează. Trec prin 4 porți de slalom late, la distanțe egale. Prima poartă e pe centru, apoi stânga, dreapta și centru. Puncte și sunet pentru fiecare poartă trecută, fără puncte pentru cele ratate. Vreau un banner de sosire la final și câștig la sosire dacă am trecut prin minimum două porți. Afișează progresul. Fără sărituri sau arme.',
}
const origin='https://staging.jotcade.com'
const imports=process.argv.includes('--imports')
const fixing=process.argv.includes('--fix')
const cinematic=process.argv.includes('--cinematic')
if(cinematic)prompts['3d']="Creează un joc 3D original cu numele Solar Harbor. Conduc o navă turcoaz printre turnuri de cristal și poduri luminoase la apus. Camera urmărește nava din spate. Cu Sus sau apăsare continuă pe ecran avansez, stânga și dreapta virează. Trebuie să trec prin trei porți aurii aliniate pe centru. Dacă țin Sus și nu virez, traversez toate porțile și câștig în 10 secunde. Fiecare poartă dă 100 puncte o singură dată. La 300 de puncte câștig. Fără obstacole pe centru. Vreau o introducere cinematică de 2 secunde cu titlu (folosește cinematic) și muzică adaptivă (folosește music cu stilul drive și intensitate care crește după fiecare poartă)."
if(fixing)prompts['2d']='Repară vizibilitatea tablei. Păstrează pozițiile cristalelor, s.ox=207 s.oy=102 s.tile=122, nivelul, paleta și scorul. Mută cele două dreptunghiuri opace de ramă ÎNAINTEA buclei care desenează celulele. Centrează câte o piatră prețioasă vizibilă de 60px, aurie dacă e aprinsă, indigo dacă e stinsă, în fiecare dintre cele 9 celule. Nu acoperi tabla cu alte obiecte sau text. Repară vecinii orizontali la marginea grilei, fără trecerea pe alt rând. Click în stânga sus, apoi dreapta jos trebuie să câștige 1000 puncte. Space resetează partida. Nu schimba titlul.'
const formats=Object.keys(prompts).filter(k=>process.argv.includes('--'+k))
if(fixing)assert.deepEqual(formats,['2d'])
if(cinematic)assert.deepEqual(formats,['3d'])
assert(imports?!formats.length:formats.length,'Choose --imports alone for offline examples or --2d and/or --3d for paid builds')
const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const mod=buildSync({stdin:{resolveDir:process.cwd(),contents:"export {createFree,packFree} from './src/creative/free/game';export {checkProject} from './src/creative/project'"},bundle:true,write:false,format:'esm'})
const {createFree,packFree,checkProject}=await import('data:text/javascript;base64,'+Buffer.from(mod.outputFiles[0].contents).toString('base64'))
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const ctx=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:960},serviceWorkers:'block'})
const creator={username:'free_'+randomUUID().slice(0,8),password:randomUUID()}
const page=await ctx.newPage()
page.setDefaultTimeout(30000)
const btn=name=>page.getByRole('button',{name,exact:true})
const api=async(path,data)=>{
  const r=await ctx.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(r.status(),200,'Staging API '+r.status())
  return r.json()
}
let created=false,phase='start',allowed='',total=0,baseId=''
const errors=[]
page.on('pageerror',e=>errors.push(e.name))
await page.route('**/api/preview',route=>{
  const request=route.request()
  if(request.method()==='GET')return route.continue()
  const b=request.postDataJSON()
  if(allowed&&request.url()===origin+'/api/preview'&&request.method()==='POST'&&b.prompt===prompts[allowed]&&
    b.dimension==='creative'&&b.chat?.action==='build'&&
    (fixing?baseId&&b.projectId===baseId&&b.chat.thread===baseId&&b.version===1:b.mode==='world'&&!b.projectId)&&
    b.format===(fixing?'2d':allowed==='3d'?'3d':undefined)){
    allowed=''
    return route.continue()
  }
  errors.push('Unexpected generation')
  return route.abort()
})
async function turn(format){
  phase='Studio '+format
  await page.goto('/studio?mode=creative'+(format==='3d'?'&format=3d':''))
  await assertCreativeFormat(page,format==='3d'?'3d':'auto')
  assert.equal((await api('/api/session')).username,creator.username)
  if(fixing){
    phase='Import generated game'
    await page.locator('.project-import input').setInputFiles('.tmp/free-live-2d.json')
    await btn('Save private copy').click()
    await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
    baseId=new URL(page.url()).pathname.split('/').at(-1)
    const {game}=await api('/api/games/'+baseId)
    assert(!game.live&&game.version===1)
    assert.deepEqual(game.config.creative,JSON.parse(readFileSync('.tmp/free-live-2d.json','utf8')))
  }
  await page.getByLabel('Message Jotcade AI').fill(prompts[format])
  await chooseQuickBuild(page)
  allowed=format
  phase='Build '+format
  const [r]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:155000}),btn('Build').click()])
  const data=await r.json()
  total+=data.receipt?.costMicros??0
  console.log(format,r.status(),data.code??'ok',data.diagnostic??'',data.receipt?.costMicros,'micro USD',data.receipt?.tokens,'tokens','repair',data.messages?.at(-1)?.text.includes('automatic repair'))
  assert(r.ok())
  const p=data.config.creative
  assert.equal(p.format,format)
  const artifact='.tmp/free-live-'+(cinematic?'solar-harbor':format)+(fixing?'-edited':'')
  writeFileSync(artifact+'.json',JSON.stringify(p,null,2)+'\n')
  assert.deepEqual(checkProject(p),[])
  if(fixing){
    await btn('Apply changes').click()
    await btn('Apply changes').waitFor({state:'hidden'})
  }
  phase='Private draft '+format
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const {game}=await api('/api/games/'+new URL(page.url()).pathname.split('/').at(-1))
  assert(!game.live)
  assert.deepEqual(game.config.creative,p)
  const sim=createFree(p)
  const frame=sim.frame()
  writeFileSync('.tmp/free-frame-'+(cinematic?'solar-harbor':format)+'.json',JSON.stringify(frame))
  console.log(p.title,frame.commands.length,'draw commands',p.scripts.map(s=>s.source.length))
  phase='Play '+format
  await btn('Play preview').click()
  const canvas=page.getByTestId('free-play')
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>4)
  assert.equal(await canvas.getAttribute('data-renderer'),format==='2d'?'canvas':'three')
  if(format==='3d')assert(Number(await canvas.getAttribute('data-triangles'))>0)
  await page.screenshot({path:artifact+'.png'})
  if(format==='2d'){
    const rect=await canvas.boundingBox()
    await canvas.click({position:{x:rect.width*0.5,y:rect.height*0.5}})
    await page.waitForTimeout(250)
    await page.keyboard.press('Space')
    if(fixing){
      assert.equal(game.version,2)
      await page.waitForTimeout(400)
      for(const [x,y] of [[268,163],[512,407]]){
        await canvas.click({position:{x:rect.width*x/960,y:rect.height*y/540}})
        await page.waitForTimeout(250)
      }
      await page.locator('.free-player[data-phase=won]').waitFor({timeout:5000})
      assert.equal(await page.getByTestId('free-score').innerText(),'1000')
    }
  }else{
    await page.keyboard.down('ArrowUp')
    try{await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>90)}
    finally{await page.keyboard.up('ArrowUp')}
  }
  await page.screenshot({path:artifact+'-played.png'})
  assert(!await page.locator('.free-player[data-phase=error]').count())
  await btn('Stop preview').click()
  for(let j=0;j<1800&&sim.state.status==='running';j++){
    sim.step(format==='3d'?packFree(4):packFree(j===2?128:j===20?16:0))
    if(j%12===0)sim.frame()
  }
  console.log('Simulation',sim.state)
  if(cinematic){
    const code=p.scripts.map(s=>s.source).join('\n')
    console.log('Cinematic intro',/\bcinematic\s*\(/.test(code),'adaptive music',/\bmusic\s*\(/.test(code))
    assert.match(code,/\bcinematic\s*\(/)
    assert.match(code,/\bmusic\s*\(/)
    assert.equal(sim.state.status,'won')
    assert.equal(sim.state.score,300)
  }
}
async function testExample(name){
  phase='Import and complete '+name
  const path='docs/examples/'+name+'.json'
  await page.goto('/studio?mode=creative')
  await page.locator('.project-import input').setInputFiles(path)
  await btn('Save private copy').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const {game}=await api('/api/games/'+new URL(page.url()).pathname.split('/').at(-1))
  assert(!game.live)
  assert.deepEqual(game.config.creative,JSON.parse(readFileSync(path,'utf8')))
  await btn('Play preview').click()
  const canvas=page.getByTestId('free-play')
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>4)
  await page.screenshot({path:'.tmp/verified-'+name+'.png'})
  if(name==='crystal-switchboard'){
    const r=await canvas.boundingBox()
    for(const [x,y] of [[268,163],[512,407]]){
      await canvas.click({position:{x:r.width*x/960,y:r.height*y/540}})
      await page.waitForTimeout(200)
    }
  }else await page.keyboard.down('ArrowUp')
  await page.locator('.free-player[data-phase=won]').waitFor()
  await page.keyboard.up('ArrowUp')
  const points=await page.getByTestId('free-score').innerText()
  assert.equal(points,name==='crystal-switchboard'?'1000':'500')
  console.log(name,'won with',points,'points, private copy')
  await btn('Stop preview').click()
}
try{
  phase='register'
  await api('/api/signup',creator);created=true
  if(imports){
    await testExample('crystal-switchboard')
    await testExample('alpine-drift')
  }
  for(const format of formats){
    try{await turn(format)}
    catch(e){
      process.exitCode=1
      console.error('Failed',phase,e.name,e.stack?.match(/free-staging.mjs:(\d+)/)?.[1])
      await page.screenshot({path:'.tmp/free-live-'+format+'-error.png'}).catch(()=>{})
    }
    allowed=''
  }
  assert.equal(errors.length,0)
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
