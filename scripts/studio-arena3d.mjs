// Studio -> two bounded prompt requests -> unlisted link -> clean guest browser.
// Default is a local pair of Workers and a fixture. Only --staging --generate uses the provider.
import assert from 'node:assert/strict'
import {chooseQuickBuild,openStudioTool} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const live=process.argv.includes('--staging')
const review=process.argv.includes('--review')
let reviews=0
const full=process.argv.includes('--full-team'),team=full?5:4,seats=2*team,lanes=full?3:2
const requests=full?1:2
if(live)assert(process.argv.includes('--generate'),'Explicit --generate required for real OpenAI requests')
const prompts=[
  'Generează un MOBA 3D original ca Frostveil, numit Ember Crown. Vreau 4v4, două culoare, decor vulcanic, ploaie la apus, ceață de război, boți normali și 8 minute. Creează exact opt eroi originali. Primul este dragonul de foc Azur (cu aspect de dragon și meteor), al doilea este Orin, un automat de apărare. Dă-le tuturor câte patru abilități. Adaugă în magazin un scut numit Ember Guard, cu armură, de 650 aur.',
  'Schimbă doar decorul în pădure, ora în noapte, vremea în ninsoare și aurul inițial la 850. Păstrează titlul, echipele, culoarele, toți eroii, abilitățile și obiectele.'
]
if(full)prompts[0]=prompts[0].replace('4v4, două culoare','5v5, trei culoare').replace('opt eroi','zece eroi')
prompts[0]+=' Stil cinematic fantasy, relief highlands, arhitectură citadel, animale, poduri destructibile, vreme care încetinește deplasarea și un boss neutru. Vreau ca Orin să poarte armură de plăci, o mantie și un ciocan. Fiecare erou trebuie să aibă un costum distinct.'
prompts[1]+=' Menține direcția artistică, arhitectura, relieful, boss-ul și costumele identice.'
const colors=['#ffc346','#609ace','#ee6633','#66ccaa','#df65ac','#a04acf','#c7e45b','#bbd7ff','#2d6bff','#556611']
const names=['Azur','Orin','Bark','Reef','Nia','Voss','Lore','Sol']
const roles=['mage','warden','ranger','support','assassin','ranger','mage','support']
const shapes=['dragon','automaton','hunter','druid','rogue','archer','oracle','priest']
if(full){
  names.push('Flare','Aegis')
  roles.push('assassin','warden')
  shapes.push('witch','knight')
}
const items=[{id:'guard',name:'Ember Guard',color:'#eecc67',cost:650,recipe:[],stat:'armor',amount:22,active:'shield'}]
function fixture(body){
  if(body.text.format.name==='jotcade_director_v1'){
    assert(review&&body.text.format.schema.required.includes('visualFix'))
    assert.equal(body.input[0].content[1].type,'input_image')
    return {brief:'Keep the battle.',observations:'The opening runs.',visual:'Increase contrast.',
      visualFix:{palette:'#aa44dd',intensity:68,timeOfDay:'dawn'},
      steps:['Light','Clarity'].map(title=>({title,prompt:'Change the light.',test:'Start a battle.'}))}
  }
  assert.equal(body.text.format.name,'jotcade_arena_v1')
  const input=JSON.parse(body.input)
  if(input.request===prompts[1]){
    assert.equal(input.current.teamSize,4)
    return {supported:true,startingGold:850,theme:'forest',weather:'snow',timeOfDay:'night',heroes:[],terrain:[],items:[]}
  }
  assert.equal(input.request,prompts[0])
  return {supported:true,title:'Ember Crown',teamSize:team,lanes,theme:'volcanic',weather:'rain',timeOfDay:'dusk',minutes:8,
    art:{style:'cinematic',landscape:'highlands',settlement:'citadel',wildlife:true,bridges:true,boss:true,weatherEffects:true,palette:'#ae5312',intensity:75},
    fog:true,difficulty:'normal',terrain:[],items,heroes:names.map((name,i)=>({
      design:{armor:i===1?'plate':'robes',weapon:i===1?'hammer':'staff',cape:true,accent:colors[i],scale:1},
      name,id:name.toLowerCase(),role:roles[i],appearance:shapes[i],color:colors[i],abilities:['stun','frost','dash','meteor']
    }))}
}
const issues=[],creator={username:'arena_'+randomUUID().slice(0,8),password:randomUUID()}
const {local,origin,login}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:await creativeLocal(fixture,issues)
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const options={baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block'}
const auth=await browser.newContext({...options,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:960}})
let count=0,registered=false,phase='signup',page,billed=0
const prefix='.tmp/arena3d-'+(live?'live-':'local-')+(full?'5v5-':'')
const snap=async(name,p=page)=>p.screenshot({path:prefix+name+'.jpg',quality:88,timeout:20000})
async function open(ctx){
  const p=await ctx.newPage()
  p.setDefaultTimeout(23000)
  p.on('requestfailed',r=>{
    const path=new URL(r.url()).pathname
    if(path.startsWith('/assets/'))console.warn(path,r.failure()?.errorText)
  })
  p.on('response',r=>{
    const path=new URL(r.url()).pathname
    if(path.startsWith('/assets/')&&r.status()>=400)console.warn(path,r.status())
  })
  p.on('pageerror',err=>issues.push(err.message.slice(0,200)))
  p.on('console',msg=>{if(/shader error|GL_INVALID|WebGL context lost/i.test(msg.text()))issues.push(msg.text().slice(0,150))})
  await p.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url())
    if(u.origin!==origin)return route.abort()
    if(u.pathname==='/api/director'&&req.method()==='POST'){
      if(ctx!==auth||!review||reviews||!req.postDataJSON().frame?.startsWith('data:image/jpeg;base64,')){
        issues.push('Unapproved review request')
        return route.abort()
      }
      reviews++
    }
    if(u.pathname==='/api/preview'&&req.method()==='POST'){
      const b=req.postDataJSON()
      if(ctx!==auth||count>=requests||b.format!=='arena'||b.chat?.action!=='build'||b.prompt!==prompts[count]){
        issues.push('Unexpected generation request '+String(b.format))
        return route.abort()
      }
      count++
    }
    return route.continue()
  })
  return p
}
const btn=(name,p=page)=>p.getByRole('button',{name,exact:true})
async function api(path,data){
  const r=await auth.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(r.status(),200,'Request failed '+r.status()+' '+phase)
  return r.json()
}
async function build(i){
  phase=i?'edit':'create'
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(prompts[i])
  await chooseQuickBuild(page)
  const [r]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:155000}),btn(i?'Build':'Generate game').click()])
  const result=await r.json()
  if(result.receipt)billed+=result.receipt.costMicros
  console.log(phase,r.status(),'cost in micros',result.receipt?.costMicros,'simulated ticks',result.playtest?.ticks)
  assert.equal(r.status(),200,String(result.error??'generation failure').slice(0,160))
  assert(result.playtest?.ticks>0&&result.receipt.costMicros>0)
  const a=result.config.arena
  console.log(result.config.title,a.teamSize+'v'+a.teamSize,a.lanes,'lanes',a.theme,a.weather,a.timeOfDay,a.heroes.length,'heroes',a.customItems?.length,'items')
  assert.equal(result.config.title,'Ember Crown')
  assert.deepEqual([a.teamSize,a.lanes,a.fog,a.minutes,a.heroes.length],[team,lanes,true,8,seats])
  assert.equal(a.customHeroes.length,seats)
  assert.deepEqual([a.art?.style,a.art?.landscape,a.art?.settlement,a.art?.wildlife,a.art?.bridges,a.art?.boss,a.art?.weatherEffects],
    ['cinematic','highlands','citadel',true,true,true,true])
  const orin=a.customHeroes.find(h=>h.name==='Orin')?.design
  assert.deepEqual([orin?.armor,orin?.weapon,orin?.cape],['plate','hammer',true])
  assert(a.customHeroes.every(h=>h.abilities.length===4&&a.heroes.includes(h.id)))
  assert(a.customHeroes.some(h=>h.name==='Azur'&&h.appearance==='dragon'&&h.abilities.some(v=>v.kind==='meteor')))
  assert(a.customHeroes.some(h=>h.name==='Orin'&&h.appearance==='automaton'))
  assert(a.customItems.some(x=>x.name==='Ember Guard'&&x.cost===650&&x.stat==='armor'))
  return a
}
try{
  await api('/api/signup',creator)
  registered=true
  page=await open(auth)
  phase='studio'
  await page.goto('/studio')
  const first=await build(0)
  assert.deepEqual([first.theme,first.weather,first.timeOfDay],['volcanic','rain','dusk'])
  await page.waitForURL(/\/studio\/[0-9a-f-]{36}/)
  const path='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  phase='editor'
  await openStudioTool(page,page.getByTestId('arena-director'))
  const editor=page.getByTestId('director')
  assert.equal(await editor.getByLabel('3D weather').inputValue(),'rain')
  await btn('Art direction',editor).click()
  assert.equal(await editor.getByLabel('Art style').inputValue(),'cinematic')
  assert.equal(await editor.getByLabel('Landscape').inputValue(),'highlands')
  await editor.getByLabel('Character').selectOption({label:'Orin'})
  assert.equal(await editor.getByLabel('Weapon').inputValue(),'hammer')
  await snap('workshop')
  await btn('Heroes',editor).click()
  assert.equal(await editor.getByLabel('Azur model').inputValue(),'dragon')
  await btn('Files',editor).click()
  const [download]=await Promise.all([page.waitForEvent('download'),btn('Export all',editor).click()])
  const exported=prefix+'Ember-Crown.arena-modules.json'
  await download.saveAs(exported)
  assert.deepEqual(JSON.parse(readFileSync(exported,'utf8'))['heroes.json'].customHeroes,first.customHeroes)
  await editor.locator('input[type="file"]').setInputFiles(exported)
  await editor.getByText(/Loaded into the editor/).waitFor()
  await btn('Close arena editor',editor).click()
  let expected=first
  if(!full){
    expected=await build(1)
    assert.deepEqual([expected.theme,expected.weather,expected.timeOfDay,expected.startingGold],['forest','snow','night',850])
    assert.deepEqual(expected.customHeroes,first.customHeroes)
    assert.deepEqual(expected.customItems,first.customItems)
    await btn('Apply changes').click()
    phase='save'
    await btn('Apply changes').waitFor({state:'hidden'})
  }
  const {game}=await api(path)
  assert.equal(game.version,requests)
  assert.deepEqual(game.config.arena,expected)
  if(review){
    phase='capture'
    await btn('Play preview').click()
    await page.getByTestId('arena-3d').click()
    await btn('Enter battle',page.locator('.fv-home')).click()
    await page.waitForSelector('.fv-match canvas:is([data-visual-check="sampled"],[data-visual-check="adjusted"])')
    await page.keyboard.press('p')
    await btn('Leave match').click()
    await btn('Return to hero selection').click()
    await btn('Exit',page.locator('.fv-home')).click()
    await openStudioTool(page,page.getByTestId('arena-director'))
    await btn('Art direction',editor).click()
    await btn('Open in Game Director',editor).click()
    phase='review'
    const consent=page.getByRole('checkbox',{name:/Send this frame/})
    assert(!await consent.isChecked())
    await consent.check()
    await page.getByLabel(/What should improve/).fill('Cum fac eroii mai vizibili? Păstrează toate regulile de luptă.')
    const [resp]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/director'&&r.request().method()==='POST',{timeout:85000}),btn('Review and plan').click()])
    const data=await resp.json()
    console.log('Visual review',resp.status(),data.review?.visualFix,'reported cost in micros',data.usage?.costMicros)
    billed+=data.usage?.costMicros??0
    assert(resp.ok()&&data.review?.visualFix)
    await btn('Preview visual fix').click()
    await btn('Apply changes').waitFor()
    await snap('visual-fix')
    assert.deepEqual((await api(path)).game.config.arena,expected)
    await btn('Discard').click()
    await btn('Apply changes').waitFor({state:'hidden'})
    assert.equal(reviews,1)
  }
  phase='publish'
  const {game:{live:release}}=await api(path+'/publish',{version:game.version,visibility:'unlisted',expectedRelease:null})
  assert(release.path.startsWith('/play/u/'))
  for(const mobile of [false,true]){
    phase=mobile?'mobile guest':'desktop guest'
    const guest=await browser.newContext({...options,viewport:mobile?{width:390,height:844}:{width:1366,height:768},hasTouch:mobile})
    page=await open(guest)
    await page.goto(release.path)
    await page.getByTestId('arena-3d').click()
    const home=page.locator('.fv-home')
    await home.waitFor()
    assert.equal(await home.locator('.fv-brand').textContent(),'Ember Crown')
    assert.equal(await home.locator('.fv-grid button').count(),seats)
    await btn('Azur',home).click()
    if(!mobile){
      await btn('Inspect 3D',home).click()
      await page.getByLabel('Rotate hero').waitFor()
      await btn('Try attack').click()
      await page.waitForTimeout(350)
      await snap('showcase')
      await btn('Back to draft').click()
    }
    await btn('Bottom',home).click()
    await snap(mobile?'mobile-picker':'draft')
    await btn('Enter battle',home).click()
    const match=page.locator('.fv-match[data-theme="'+expected.theme+'"][data-lanes="'+lanes+'"][data-weather="'+expected.weather+'"]')
    await match.waitFor()
    await page.waitForFunction(()=>Number(document.querySelector('.fv-match')?.dataset.tick)>=12)
    assert.match(await match.locator('canvas[aria-hidden]').first().getAttribute('data-visual-check')??'',/^(sampled|adjusted)$/)
    assert.equal(await match.locator('.fv-team>span').count(),seats)
    assert.equal(await match.locator('.fv-spells .fv-spell').count(),4)
    await snap(mobile?'mobile':'battle')
    if(!mobile){
      phase='shop and replay'
      await match.locator('.fv-shopkey').click()
      await btn('Relics').click()
      await page.getByText('Ember Guard',{exact:true}).first().waitFor()
      await btn('Back to battle').click()
      await page.keyboard.press('Tab')
      await page.locator('.fv-scoregrid').waitFor()
      assert.equal(await page.locator('.fv-stats:not(.header)').count(),seats)
      await page.keyboard.press('Escape')
      await page.keyboard.press('p')
      await btn('Watch replay').click()
      await page.locator('.fv-replay').waitFor()
      await btn('Cinema').click()
      await btn('Follow hero').click()
      await btn('Back to match').click()
    }
    await guest.close()
    console.log(mobile?'Mobile':'Desktop','unlisted 3D battle passed')
  }
  assert.equal(count,requests)
  assert.deepEqual(issues,[])
} catch(err){
  console.error('Failed in',phase,'issues',issues.slice(0,2))
  if(page&&!page.isClosed())await snap('failure').catch(()=>{})
  throw err
} finally {
  console.log('Requests',count,'Visual reviews',reviews,'Total reported cost in USD micros',billed)
  try{
    if(registered){await api('/api/account/delete',{password:creator.password});console.log('Temporary creator removed')}
  }finally{await browser.close();await local?.dispose()}
}
