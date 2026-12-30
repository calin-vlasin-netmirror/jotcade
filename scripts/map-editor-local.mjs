// The map editor and Balance in the real Studio on a local site: opens a game,
// moves and adds things, waits for the test player, applies and saves the new
// version, opens it again. Then test players look for settings that make the
// game hard, and the first offer is applied. In English and Romanian, on a computer and on a phone.
// Never invokes a paid endpoint.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const fixture=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:[
  "export {creativeWorld} from './src/creative/project'",
  "export {allBaseGames} from './server/staging/baseGames.fixture'",
  "export {arenaWorld} from './src/arena/project'",
].join('\n')}})
const {creativeWorld,allBaseGames,arenaWorld}=await import('data:text/javascript;base64,'+Buffer.from(fixture.outputFiles[0].contents).toString('base64'))
const samples=Object.fromEntries(allBaseGames().map(([name,text])=>[name,JSON.parse(text)])),issues=[]
const {origin,local,login}=await creativeLocal(()=>{throw Error('No paid requests expected')},issues)
const browser=await chromium.launch({args:process.argv.includes('--gpu')?['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']:['--enable-unsafe-swiftshader']})
const words={
  en:{open:'Edit map',title:'Edit the map',added:/ added\.$/,moved:/ moved\.$/,done:/The test player finished the game in \d+:\d\d\./,use:'Review in Studio',apply:'Apply changes',review:'Review in Chat',changed:/ · changed$/,balance:'Balance',level:'Balance the game',hard:/^Hard/,start:'Start the test games',more:'Play again',take:'Preview changes'},
  ro:{open:'Modifică harta',title:'Modifică harta',added:/^Ai adăugat: /,moved:/^Ai mutat: /,done:/Jucătorul de test a terminat jocul în \d+:\d\d\./,use:'Verifică în Studio',apply:'Aplică modificările',review:'Verifică în Chat',changed:/ · modificat$/,balance:'Echilibru',level:'Echilibrează jocul',hard:/^Greu/,start:'Pornește partidele de test',more:'Joacă din nou',take:'Previzualizează modificările'},
}
const rounds=[['platform 0 2d','en',1360,900],['story 0 3d','ro',1360,900],['race 0 3d','en',390,844],['aim 0 2d','ro',390,844],['action 1 2d','en',844,390],['build 4 2d','en',1360,900],['race 5 2d','ro',1024,768],['puzzle 1','ro',390,844]]
const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7)
let step='',page
try{
  const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',httpCredentials:login&&{...login,origin,send:'always'}})
  const post=async(path,data)=>{const r=await context.request.post(path,{data,headers:{Origin:origin},maxRedirects:0});assert.equal(r.status(),200,path+' '+(await r.text()).slice(0,200));return r.json()}
  await post('/api/signup',{username:'map_'+randomUUID().slice(0,7),password:randomUUID()})
  for(const [name,language,width,height] of rounds)if(!only||name.startsWith(only)){
    const t=words[language],shot=part=>page.screenshot({path:'.tmp/map-'+name.replaceAll(' ','-')+'-'+part+'.png'})
    step=name+' create'
    const config=creativeWorld(samples[name]),{game}=await post('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Temporary private map test'}})
    page=await context.newPage();await page.setViewportSize({width,height});page.setDefaultTimeout(20000)
    page.on('pageerror',err=>issues.push(name+': '+err.message.slice(0,160)))
    await page.addInitScript(language=>localStorage.setItem('jotcade.language',language),language)
    step=name+' open';await page.goto('/studio/'+game.id)
    if(width<900)await page.locator('.studio-mobile-tabs button, [role=tab]').filter({hasText:/Preview|Previzualizare|Joc/}).first().click().catch(()=>{})
    let version=1
    if(!name.startsWith('puzzle')){
    await page.getByRole('button',{name:t.open,exact:true}).first().click()
    const dialog=page.getByRole('dialog',{name:t.title});await dialog.locator('.hand-map').waitFor()
    await dialog.locator('.me-view p[role=status]').waitFor({state:'detached'});await page.waitForTimeout(700);await shot(1)
    const surface=dialog.locator('.me-view svg'),say=dialog.locator('.me-say'),box=await surface.boundingBox()
    step=name+' add'
    const kinds=dialog.locator('.me-add').first().getByRole('button'),spots=[[.6,.45],[.35,.6],[.7,.7],[.5,.3],[.45,.8],[.8,.55]]
    let added=false
    for(let k=0;k<await kinds.count()&&!added;k++){
      await kinds.nth(k).click()
      for(const [u,v] of spots){await surface.click({position:{x:box.width*u,y:box.height*v}});await page.waitForTimeout(120);if(t.added.test(await say.innerText())){added=true;break}}
      if(!added)await kinds.nth(k).click()
    }
    assert(added,'nothing could be added: '+await say.innerText())
    step=name+' put down the tool';await dialog.locator('.me-add button[aria-pressed=true]').click()
    step=name+' drag'
    let moved=false
    for(const thing of (await surface.locator('.me-thing').evaluateAll(all=>all.map(r=>[+r.getAttribute('x')+r.getAttribute('width')/2,+r.getAttribute('y')+r.getAttribute('height')/2]))).filter(([x,y])=>x>60&&x<900&&y>60&&y<480)){
      const k=box.width/960,x=box.x+thing[0]*k,y=box.y+thing[1]*k
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+30*k,y-6,{steps:4});await page.mouse.move(x+70*k,y-10,{steps:4});await page.mouse.up();await page.waitForTimeout(150)
      if(t.moved.test(await say.innerText())){moved=true;break}
    }
    assert(moved,'nothing could be moved: '+await say.innerText())
    step=name+' test player';for(let k=0;k<120&&(k<8||/…/.test(await dialog.locator('.me-check').innerText()));k++)await page.waitForTimeout(500)
    await shot(2);const verdict=await dialog.locator('.me-check').innerText();console.log(' ',await say.innerText(),'|',verdict.trim());assert.match(verdict,t.done)
    assert.match(await dialog.locator('.me-bar option').first().innerText(),t.changed)
    const count=await dialog.locator('.me-overview rect, .me-view rect.me-thing').count()
    step=name+' use';await dialog.getByRole('button',{name:t.use}).click();await dialog.waitFor({state:'detached'})
    step=name+' apply';const review=page.getByRole('button',{name:t.review,exact:true});await page.waitForTimeout(400);if(await review.isVisible())await review.click()
    await page.getByRole('button',{name:t.apply}).first().click()
    let saved
    for(let k=0;k<40&&!saved;k++){await page.waitForTimeout(250);const now=(await (await context.request.get('/api/games/'+game.id)).json()).game;if(now.version===2)saved=now}
    assert(saved,'not saved')
    const spec=JSON.parse(saved.config.creative.scripts[0].source.split('\n')[0].slice('// @jotcade-base '.length))
    assert.equal(spec.maps?.length,1);await shot(3)
    step=name+' reopen';await page.reload()
    if(width<900)await page.locator('.studio-mobile-tabs button, [role=tab]').filter({hasText:/Preview|Previzualizare|Joc/}).first().click().catch(()=>{})
    await page.getByRole('button',{name:t.open,exact:true}).first().click();await dialog.locator('.hand-map').waitFor()
    assert.match(await dialog.locator('.me-bar option').first().innerText(),t.changed)
    assert(count>0)
    // Closing after a change asks first, closing without one does not.
    step=name+' close';await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'})
    version=2;console.log('ok',name,language,width+'x'+height,'things',count)
    }
    step=name+' balance';await page.getByRole('button',{name:t.balance,exact:true}).first().click()
    const level=page.getByRole('dialog',{name:t.level});await level.getByRole('button',{name:t.hard}).click();await shot(4)
    await level.getByRole('button',{name:t.start}).click();const began=Date.now()
    await level.getByRole('button',{name:t.more}).waitFor({timeout:150_000})
    console.log('  ',(await level.locator('.ab-busy,.ab-good,.ab-bad').allInnerTexts()).join(' '),'offers',await level.locator('.ab-way').count(),Math.round((Date.now()-began)/1000)+'s')
    await shot(5)
    if(await level.locator('.ab-way').count()){
      step=name+' take an offer';await level.locator('.ab-way').first().scrollIntoViewIfNeeded();await shot(6)
      await level.locator('.ab-way').first().getByRole('button',{name:t.take}).click();await level.waitFor({state:'detached'})
      const review=page.getByRole('button',{name:t.review,exact:true});await page.waitForTimeout(400);if(await review.isVisible())await review.click()
      await page.getByRole('button',{name:t.apply}).first().click()
      const now=async()=>(await (await context.request.get('/api/games/'+game.id)).json()).game
      for(let k=0;k<40&&(await now()).version===version;k++)await page.waitForTimeout(250)
      const saved=await now(),line=saved.config.creative.scripts[0].source.split('\n')[0],spec=JSON.parse(line.slice('// @jotcade-base '.length))
      assert.equal(saved.version,version+1);assert.equal(spec.maps?.length??0,version-1,'the map stays');console.log('   applied',JSON.stringify(spec.tune))
    }else await page.keyboard.press('Escape')
    await page.close()
  }
  // The arena has its own search: match length and heroes.
  for(const [language,width,height] of [['en',1360,900],['ro',390,844]])if(!only||only==='arena'){
    step='arena '+language+' create';const config=arenaWorld(),t=words[language],r=language==='ro',shot=part=>page.screenshot({path:'.tmp/map-arena-'+language+'-'+part+'.png'})
    config.arena={...config.arena,teamSize:3,lanes:1,minutes:6,heroes:config.arena.heroes.slice(0,6),rules:{...config.arena.rules,towerHp:5000,coreHp:8000}}
    const {game}=await post('/api/games',{draft:{config,title:'Bot arena',description:'A small arena for tests.',prompt:'Temporary private arena test'}})
    page=await context.newPage();await page.setViewportSize({width,height});page.setDefaultTimeout(20000)
    page.on('pageerror',err=>issues.push('arena: '+err.message.slice(0,160)))
    await page.addInitScript(language=>localStorage.setItem('jotcade.language',language),language)
    step='arena '+language+' open';await page.goto('/studio/'+game.id)
    if(width<900)await page.locator('.studio-mobile-tabs button, [role=tab]').filter({hasText:/Preview|Previzualizare|Joc/}).first().click().catch(()=>{})
    await page.getByRole('button',{name:t.balance,exact:true}).first().click();const editor=page.getByTestId('director')
    await editor.getByTestId('balance-suggest').waitFor();await shot(1)
    step='arena '+language+' search';await editor.getByTestId('balance-suggest').click();const began=Date.now()
    await editor.getByTestId('balance-suggest').waitFor({timeout:240_000})
    console.log('  ',Math.round((Date.now()-began)/1000)+'s',(await editor.locator('.rs-now p').allInnerTexts()).join(' | '),'offers',await editor.locator('.rs-box article').count())
    await shot(2);const offer=editor.locator('.rs-box article').first();await offer.scrollIntoViewIfNeeded();await shot(3)
    await editor.locator('.rs-box article').last().scrollIntoViewIfNeeded();await shot(4)
    step='arena '+language+' use';await offer.locator('button').click();await editor.locator('p.rs-good[role=status]').waitFor();await shot(5)
    await editor.getByTestId('director-preview').click();await editor.waitFor({state:'detached'})
    step='arena '+language+' apply';const review=page.getByRole('button',{name:t.review,exact:true});await page.waitForTimeout(400);if(await review.isVisible())await review.click()
    await page.getByRole('button',{name:t.apply}).first().click()
    let saved
    for(let k=0;k<40&&!saved;k++){await page.waitForTimeout(250);const now=(await (await context.request.get('/api/games/'+game.id)).json()).game;if(now.version===2)saved=now}
    assert(saved,'not saved');assert(saved.config.arena.rules.towerHp<5000);console.log('ok arena',language,JSON.stringify(saved.config.arena.rules))
    await page.close()
  }
  assert.deepEqual(issues,[])
  console.log('Maps and balance: all passed.')
}catch(error){
  console.error('Failed at',step,error.message);await page?.screenshot({path:'.tmp/map-failed.png'}).catch(()=>{});process.exitCode=1
}finally{await browser.close();await local?.dispose?.()}
process.exit()
