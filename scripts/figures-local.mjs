// The window for 3D models in the real Studio on a local site: makes a model
// from words and one from a drawing, changes it, gives it to a figure of the
// game, saves the game and opens it again. A 3D game, an arena and an older 3D
// adventure, in English and Romanian, on a computer and on a phone.
// Never invokes a paid endpoint: the AI is a fixture with the worked examples.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import sharp from 'sharp'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const fixture=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:[
  "export {creativeWorld} from './src/creative/project'",
  "export {allBaseGames} from './server/staging/baseGames.fixture'",
  "export {arenaWorld} from './src/arena/project'",
  "export {moonlitAdventure} from './src/game3d/adventure'",
  "export {figureExamples} from './server/staging/figureGuide'",
].join('\n')}})
const {creativeWorld,allBaseGames,arenaWorld,moonlitAdventure,figureExamples}=await import('data:text/javascript;base64,'+Buffer.from(fixture.outputFiles[0].contents).toString('base64'))
const samples=Object.fromEntries(allBaseGames().map(([name,text])=>[name,JSON.parse(text)])),issues=[],asked=[]
const {origin,local,login}=await creativeLocal(()=>{throw Error('No paid requests expected')},issues,{site:{STUDIO_COINS:'on'},
  screen:()=>({violence:.01,sexual:.0001}),
  claude(body){
    const {content}=body.messages[0],text=typeof content==='string'?content:content.find(part=>part.type==='text').text
    asked.push({text,picture:Array.isArray(content)?content.find(part=>part.type==='image')?.source:undefined,model:body.model})
    if(text.includes('photo of my uncle'))return {look:'A person.',problem:'Photos of people cannot be used. Try a drawing.',name:'',lines:['ball body #ffffff at 0,0,0 size 1']}
    const one=/knight|cavaler/i.test(text)?figureExamples.knight:/chest/i.test(text)?figureExamples.chest:figureExamples.fox
    return {look:one.look,problem:'',name:text.startsWith('MODEL NOW')?one.name+' 2':one.name,lines:text.startsWith('MODEL NOW')?[...one.lines,'cone head #3aa655 at 0,92,20 size 18,16,18']:one.lines}
  }})
const browser=await chromium.launch({args:process.argv.includes('--gpu')?['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']:['--enable-unsafe-swiftshader']})
const words={
  en:{open:'3D models',title:'3D models',make:'Make the model',use:'Preview changes',apply:'Apply changes',review:'Review in Chat',tools:/^Tools$/,play:/^Play preview$/,words:'Make from words or a drawing'},
  ro:{open:'Modele 3D',title:'Modele 3D',make:'Fă modelul',use:'Previzualizează modificările',apply:'Aplică modificările',review:'Verifică în Chat',tools:/^Instrumente$/,play:/^Joacă previzualizarea$/,words:'Fă din cuvinte sau dintr-un desen'},
}
const drawing=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1300"><rect width="1800" height="1300" fill="#fbf8ee"/><circle cx="820" cy="480" r="210" fill="#e8842c" stroke="#222" stroke-width="16"/><ellipse cx="860" cy="860" rx="300" ry="190" fill="#e8842c" stroke="#222" stroke-width="16"/><circle cx="740" cy="440" r="28"/><circle cx="900" cy="440" r="28"/></svg>')).jpeg().toBuffer()
const rounds=[
  {name:'action 0 3d',language:'en',size:[1360,900]},{name:'platform 0 3d',language:'ro',size:[390,844],touch:true},
  {name:'race 0 3d',language:'en',size:[1360,900]},{name:'story 0 3d',language:'ro',size:[1360,900]},{name:'arena',language:'ro',size:[1360,900]},{name:'adventure',language:'en',size:[1024,768]},
]
const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7)
let step='',page
try{
  for(const {name,language,size:[width,height]} of rounds)if(!only||name.startsWith(only)){
    const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',httpCredentials:login&&{...login,origin,send:'always'}})
    const post=async(path,data)=>{const r=await context.request.post(path,{data,headers:{Origin:origin},maxRedirects:0});assert.equal(r.status(),200,path+' '+(await r.text()).slice(0,200));return r.json()}
    await post('/api/signup',{username:'fig_'+randomUUID().slice(0,7),password:randomUUID()})
    // One account pays with coins, the others are invited testers.
    const t=words[language],shot=part=>page.screenshot({path:'.tmp/figures-'+name.replaceAll(' ','-')+'-'+part+'.png'})
    step=name+' create'
    const config=name==='arena'?arenaWorld():name==='adventure'?moonlitAdventure():creativeWorld(samples[name])
    const {game}=await post('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Temporary private model test'}})
    page=await context.newPage();await page.setViewportSize({width,height});page.setDefaultTimeout(25000)
    page.on('pageerror',err=>issues.push(name+': '+err.message.slice(0,160)))
    await page.addInitScript(language=>localStorage.setItem('jotcade.language',language),language)
    step=name+' open';await page.goto('/studio/'+game.id)
    const preview=async()=>{if(width<900)await page.locator('.studio-mobile-tabs button, [role=tab]').filter({hasText:/Preview|Previzualizare|Joc/}).first().click().catch(()=>{})}
    await preview()
    const dialog=page.getByRole('dialog',{name:t.title,exact:true})
    if(name==='adventure'){
      await page.locator('summary,button').filter({hasText:t.tools}).first().click();await page.getByTestId('art-open').click();await shot('art')
      const models=page.getByRole('button',{name:t.words,exact:true})
      if(!await models.isVisible()){await page.getByRole('button',{name:/Hero 3D|Enemy 3D/}).first().click()}
      await models.click()
    }else await page.getByRole('button',{name:t.open,exact:true}).first().click()
    await dialog.locator('.figure-studio').waitFor();await page.waitForTimeout(500);await shot(1)
    const make=dialog.getByRole('button',{name:t.make,exact:true});assert(await make.isDisabled(),'nothing to make yet')
    step=name+' words';await dialog.locator('#figure-words').fill(language==='ro'?'Un cavaler copil cu pelerină roșie':'A young knight with a red cape');await make.click()
    await dialog.locator('.figure-view canvas').waitFor();await page.waitForTimeout(900);await shot(2)
    assert.equal(asked.at(-1).picture,undefined);assert.equal(asked.at(-1).model,'claude-sonnet-5-6')
    assert.equal(await dialog.locator('.figure-shelf button').count(),1)
    // The canvas shows the model and it moves.
    const image=()=>dialog.locator('.figure-view canvas').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0,sum=0;for(let i=3;i<d.length;i+=4)if(d[i]>200){n++;sum+=d[i-3]*(i%977)}return [n/(d.length/4),sum]})
    await dialog.locator('.figure-moves button').nth(2).click();await page.waitForTimeout(300)
    const [seen,first]=await image();await page.waitForTimeout(350);const [,second]=await image()
    assert(seen>.04&&seen<.7,'model fills '+seen);assert.notEqual(first,second,'the model stands still');await shot(3)
    step=name+' a photo of a person';await dialog.locator('#figure-words').fill('A photo of my uncle');await make.click()
    await dialog.locator('p[role=alert]').waitFor();assert.match(await dialog.locator('p[role=alert]').innerText(),/Photos of people/)
    step=name+' drawing';await dialog.locator('#figure-words').fill('');await dialog.locator('input[type=file]').setInputFiles({name:'fox.jpg',mimeType:'image/jpeg',buffer:drawing})
    await dialog.locator('.figure-drawing img').waitFor()
    if(name.startsWith('action')||name==='arena')await dialog.locator('.figure-tiers button').nth(1).click()
    await shot(4);await make.click();await page.waitForFunction(()=>document.querySelectorAll('.figure-shelf button').length===2);await page.waitForTimeout(700)
    const {picture}=asked.at(-1);assert.equal(picture?.media_type,'image/jpeg');const sent=await sharp(Buffer.from(picture.data,'base64')).metadata();assert.equal(sent.width,1120)
    assert.equal(asked.at(-1).model,name.startsWith('action')||name==='arena'?'claude-opus-5-6':'claude-sonnet-5-6')
    step=name+' choose';const targets=dialog.locator('.figure-targets button'),count=await targets.count();assert(count>0);await targets.first().click()
    const label=await targets.first().innerText();assert.equal(await targets.first().getAttribute('aria-pressed'),'true')
    step=name+' change';await dialog.locator('#figure-change').fill('Add a green hat');await dialog.locator('.figure-change button').click()
    await page.waitForFunction(()=>document.querySelectorAll('.figure-shelf button').length===3);await page.waitForTimeout(600)
    assert.match(asked.at(-1).text,/^MODEL NOW/);assert.equal(await targets.first().getAttribute('aria-pressed'),'true','the changed model takes the place')
    await targets.first().scrollIntoViewIfNeeded();await shot(5)
    const wide=await dialog.locator('.figure-studio').evaluate(e=>e.scrollWidth-e.clientWidth);assert(wide<=1,'too wide by '+wide)
    step=name+' use';await dialog.getByRole('button',{name:t.use,exact:true}).click();await dialog.waitFor({state:'detached'})
    const review=page.getByRole('button',{name:t.review,exact:true});await page.waitForTimeout(500);if(await review.isVisible())await review.click()
    if(name==='arena'){
      // The list of changes says which hero it is, in the words of the creator.
      const told=await page.locator('.change-summary').evaluate(list=>[...list.querySelectorAll('p')].map(line=>line.textContent));assert.equal(told.length,1,told.join(' | '));assert.match(told[0],/^Model 3D · \S.* Implicit → Propriu$/)
    }
    step=name+' apply';await page.getByRole('button',{name:t.apply}).first().click()
    let saved
    for(let k=0;k<40&&!saved;k++){await page.waitForTimeout(250);const now=(await (await context.request.get('/api/games/'+game.id)).json()).game;if(now.version===2)saved=now}
    assert(saved?.artwork&&Object.keys(saved.artwork).length===1,'not saved')
    if(name==='arena')assert.equal(Object.values(saved.config.arena.modelSlots).length,1)
    step=name+' again';await page.reload();await preview();await page.waitForTimeout(3500);await shot(6)
    // The own model is what the game shows.
    const [slot]=Object.keys(saved.artwork);console.log('ok',name,language,width+'x'+height,'targets',count,JSON.stringify(label),slot)
    if(name!=='adventure'){
      await page.getByRole('button',{name:t.open,exact:true}).first().click();await dialog.locator('.figure-view canvas').waitFor();await page.waitForTimeout(500)
      assert.equal(await targets.first().getAttribute('aria-pressed'),'true');await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'})
    }
    step=name+' play';await page.getByRole('button',{name:t.play}).first().click();await page.waitForTimeout(3500);await page.keyboard.press('Space');await page.waitForTimeout(900)
    await page.keyboard.down('ArrowRight');await page.waitForTimeout(1300);await shot(7);await page.keyboard.up('ArrowRight')
    if(name==='arena'){
      step='arena match';await page.getByRole('button',{name:/^(Play in 3D|Joacă în 3D)$/}).first().click();await page.waitForTimeout(3000);await shot(8)
      await page.waitForTimeout(16000);await shot(9)
    }
    await context.close()
  }
  assert.deepEqual(issues,[])
  console.log('PASS',asked.length,'fixture requests')
}catch(error){
  console.error('FAILED at',step,error,issues)
  await page?.screenshot({path:'.tmp/figures-failed.png'}).catch(()=>{})
  process.exitCode=1
}finally{await browser.close();await local.dispose()}
