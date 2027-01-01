// Local only. Paints the heroes of a lane battle in the real Studio with the real
// Workers and a painter that costs nothing: the offer in the chat, the window, a run
// that goes on without it, a lost answer, a page that closes too early, the preview,
// a saved version, a build beside it, the other ways in, the page for players and a battle.
// Needs a staging build and dry-run bundles. Never invokes a paid endpoint.
// `--software` draws without a graphics card, as on GitHub. Pictures go to .tmp/hero-art.
// node scripts/hero-art-local.mjs [--screenshots] [--software]
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {Response} from 'miniflare'
import sharp from 'sharp'
import {creativeLocal} from './creative-local.mjs'
import {hardwareLaunch} from './arena-hardware.mjs'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const pictures=process.argv.includes('--screenshots'),software=!!process.env.CI||process.argv.includes('--software'),shots='.tmp/hero-art/',issues=[],art='src/arena/frostveil/art/'
mkdirSync(shots,{recursive:true})
const fixture=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:"export {arenaWorld} from './src/arena/project'\nexport {defaultArena} from './src/arena/spec'"}})
const {arenaWorld,defaultArena}=await import('data:text/javascript;base64,'+Buffer.from(fixture.outputFiles[0].contents).toString('base64'))

// The painter. It answers with the pictures of Frostveil in another color each time.
const asked=[],written=[]
let refuse='',hold=0,under=0,most=0
async function images(body,kind){
  asked.push({...body,kind})
  const wide=body.size==='2048x1152',turn=asked.length*47
  assert(wide||body.size==='1520x512',body.size)
  assert.equal(kind,body.images?'edits':'generations')
  most=Math.max(most,++under)
  await new Promise(done=>setTimeout(done,wide?500+hold:150))
  under--
  if(refuse&&body.prompt.includes(refuse))return Response.json({error:{code:'moderation_blocked',message:'No'}},{status:400})
  const [width,height]=body.size.split('x').map(Number)
  const file=await sharp(art+(wide?'cover.webp':'skills.webp')).resize(width,height,{fit:'cover'}).modulate({hue:turn%360}).webp({quality:82}).toBuffer()
  return Response.json({usage:{input_tokens:900,output_tokens:wide?1413:535,...(body.images?{input_tokens_details:{image_tokens:800}}:{})},data:[{b64_json:file.toString('base64')}]})
}
/** The writer, and the small model that looks where the face is. */
function claude(body){
  const text=JSON.stringify(body)
  if(text.includes('Where is the head?'))return {x:33,top:14,chin:46}
  const {content}=body.messages[0],input=JSON.parse(typeof content==='string'?content:content.map(part=>part.text??'').join(''))
  written.push(input)
  return {heroes:input.HEROES.map(({id,name})=>({id,title:'The '+name+' of the Kiln',story:name+' held the bridge alone for one night. Stay close when the shield goes up.',
    brief:id+' is a broad woman in her sixties with bark brown skin, a square jaw and a calm look, in plate armor of oak and moss with a green cape.',icons:['a wall of roots','a falling oak','a ring of thorns','a glowing seed']}))}
}
const {local,origin}=await creativeLocal(()=>{throw Error('Only the painter and the writer are asked')},issues,{images,claude,screen:()=>({violence:.01,sexual:.0001}),r2:true,
  site:{STAGING_ACCESS:'public',STUDIO_COINS:'on'},store:`
    export class LocalStore extends StudioStore{
      constructor(ctx,env){super(ctx,env);this.db=ctx.storage.sql}
      async fetch(req){
        if(new URL(req.url).pathname!=='/fixture')return super.fetch(req)
        const {sql,args}=await req.json()
        return Response.json(this.db.exec(sql,...args).toArray())
      }
    }`})
const store=await local.getDurableObjectNamespace('STUDIO','site'),stub=store.get(store.idFromName('jotcade-staging-v1'))
const sql=(sql,...args)=>stub.fetch('https://studio.internal/fixture',{method:'POST',body:JSON.stringify({sql,args})}).then(r=>r.json())
const browser=await chromium.launch(software?{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}:hardwareLaunch)
let step='',page
async function creator(language,viewport,touch){
  const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:pictures&&!software?2:1})
  context.setDefaultTimeout(software?40000:12000)
  await context.addInitScript(l=>{localStorage['jotcade.language']??=l},language)
  const post=async(path,data)=>{const r=await context.request.post(path,{data,headers:{Origin:origin},maxRedirects:0});assert.equal(r.status(),200,path+' '+(await r.text()).slice(0,200));return r.json()}
  const username='painter_'+randomUUID().slice(0,6)
  await post('/api/signup',{username,password:randomUUID()})
  await sql('INSERT INTO identities(username,email,subject,has_password) VALUES(?,?,NULL,1)',username,username+'@example.invalid')
  await sql('UPDATE ai_policy SET daily=5000000,monthly=60000000 WHERE id=1')
  const config=arenaWorld({...defaultArena(),heroes:['flint','sable','lumen']},'Painted Test')
  const {game}=await post('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Local painting check'}})
  page=await context.newPage()
  page.on('pageerror',e=>issues.push(e.message.slice(0,300)))
  return {context,post,game,username}
}
const see=async name=>{
  await page.evaluate(()=>document.fonts.ready)
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&[...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)),name+' is wider than the screen')
  if(pictures)await page.screenshot({path:shots+name+'.jpg',type:'jpeg',quality:88})
}
const win=()=>page.locator('.paint-studio'),card=()=>page.getByTestId('paint-card')
const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true})
/** Not hidden behind the text box of the chat. */
const inside=async item=>{const box=await item.boundingBox(),feed=await page.locator('.chat-feed').boundingBox();return box.y>=feed.y-1&&box.y+box.height<=feed.y+feed.height+1}
const quiet=()=>page.waitForFunction(()=>!document.querySelector('.paint-progress'),null,{timeout:40000})
try{
  step='the offer in the chat'
  const {context,game,username,post}=await creator('en',{width:1440,height:900},false)
  await page.goto('/studio/'+game.id)
  await card().getByText('Paint your heroes').waitFor()
  await see('1-offer')

  step='the window from a typed command'
  await page.locator('.chat-compose textarea').fill('paint my heroes')
  await page.getByText('You see the price before anything is painted.').waitFor()
  await page.locator('.chat-buttons .primary').click()
  await win().waitFor()
  await button('Storybook',win()).click()
  await win().getByLabel('What do all heroes have in common?').fill('forest spirits with antlers')
  // Words about one hero stay with that hero, and one press uses them all.
  const about=win().getByLabel('What should this hero look like?'),tile=n=>win().locator('.paint-roster button').nth(n)
  await about.fill('An old blind man with a crow')
  await tile(2).click()
  assert.equal(await about.inputValue(),'','The words moved on to another hero')
  await about.fill('A girl made of glass')
  await tile(0).click()
  assert.equal(await about.inputValue(),'An old blind man with a crow')
  await win().getByText('Up to 190 coins. You pay only for what it uses.').waitFor()
  await see('2-window')

  step='a run that goes on without the window'
  hold=1500
  await button('Paint 3 heroes',win()).click()
  await win().getByText(/^Writing titles and stories|of 3 heroes ready/).first().waitFor()
  await page.waitForFunction(()=>document.querySelectorAll('.paint-roster [data-doing]').length>0)
  await see('3-running')
  // What the creator looks at and types stays there while the first pictures arrive.
  const chosen=tile(2),words=win().getByLabel('Title')
  await chosen.click()
  await words.fill('The Lamp of the Fen')
  await page.waitForFunction(()=>[...document.querySelectorAll('.paint-roster img')].some(i=>i.getAttribute('src').startsWith('/api/artwork/')))
  await words.press('End')
  await words.pressSequentially('s')
  assert.equal(await chosen.getAttribute('aria-pressed'),'true','Another hero opened while the creator was typing')
  assert.equal(await words.inputValue(),'The Lamp of the Fens')
  await button('Close',page.getByRole('dialog')).click().catch(()=>page.keyboard.press('Escape'))
  await card().getByText('Painting your heroes').waitFor()
  assert.match(await page.getByTestId('paint-open').textContent(),/of 3 heroes ready/)
  assert(await inside(card().locator('progress')),'The progress is out of sight')
  await see('4-card')
  await card().getByText('Your heroes are painted').waitFor({timeout:40000})
  hold=0
  assert(await inside(button('Preview changes',card())),'The next step is out of sight')
  await see('5-ready')
  assert.equal(written.length,1)
  assert.equal(written[0].WISH,'forest spirits with antlers')
  assert.deepEqual(written[0].HEROES.map(h=>h.WISH),['An old blind man with a crow',undefined,'A girl made of glass'])
  assert.deepEqual(asked.map(a=>a.size).sort(),['1520x512','1520x512','1520x512','2048x1152','2048x1152','2048x1152'])
  // The first painting sets the style. The other two see it.
  assert.equal(asked.filter(a=>a.images).length,2)
  assert(asked.every(a=>/Warm storybook|Soft gouache/.test(a.prompt)))
  assert(most<=3,most+' at once')
  const [paid]=await sql('SELECT count(*) n,sum(coins) coins,sum(finished IS NULL) open FROM ai_usage WHERE username=?',username)
  console.log('orders',asked.length,JSON.stringify(paid))
  assert.deepEqual([paid.n,paid.open],[7,0])

  step='the preview'
  await button('Preview changes',card()).click()
  await page.getByText('Titles and stories').waitFor()
  assert.equal(await page.locator('.change-summary p').filter({hasText:'Hero pictures · '}).count(),3)
  await page.getByRole('button',{name:/^Play preview$/}).first().click()
  await page.locator('.rf-painted').waitFor()
  await page.waitForTimeout(400)
  await see('6-preview')
  await button('Apply changes').click()
  await page.getByText('Changes saved to your private draft.').waitFor()
  assert.equal(await card().count(),0,'Nothing is left to offer')

  step='one hero changes'
  await button('Stop preview').click()
  await page.getByTestId('paint-open').click()
  await win().getByText('All heroes have a painting.').waitFor()
  for(const n of [0,2,1]){
    await tile(n).click()
    assert.equal(await win().getByLabel('Change this painting').inputValue(),'','Used words are still there')
  }
  const before=await win().locator('.paint-picture img').getAttribute('src'),face=()=>win().locator('.paint-roster button').nth(1).locator('img').getAttribute('src'),old=await face()
  await win().getByLabel('Change this painting').fill('A red scarf')
  asked.length=0
  await button('Make the change',win()).click()
  await page.waitForFunction(src=>document.querySelector('.paint-picture img')?.getAttribute('src')!==src,before)
  await quiet()
  assert.equal(asked.length,1)
  assert.equal(asked[0].images?.length,1)
  assert.match(asked[0].prompt,/Change only what the creator asks for: "A red scarf"/)
  assert.equal(written.length,1,'A change needs no new texts')
  await page.waitForFunction(src=>document.querySelectorAll('.paint-roster button')[1].querySelector('img')?.getAttribute('src')!==src,old)
  await see('7-change')

  step='an answer that never arrives'
  const paintings=()=>sql("SELECT count(*) n,sum(finished IS NULL) open FROM ai_usage WHERE username=? AND prompt_version='jotcade_splash_v1' AND (success=1 OR finished IS NULL)",username).then(rows=>rows[0])
  const shown=()=>win().locator('.paint-picture img').getAttribute('src'),second=await shown(),{n}=await paintings()
  // The server does its work, and the connection ends before the page hears about it.
  await page.route('**/api/artwork',async route=>{
    if(route.request().method()!=='POST')return route.fallback()
    await route.fetch()
    await route.abort('connectionreset')
  },{times:1})
  await win().getByLabel('Change this painting').fill('A gold crown')
  await button('Make the change',win()).click()
  await page.waitForFunction(src=>document.querySelector('.paint-picture img')?.getAttribute('src')!==src,second)
  await quiet()
  assert.deepEqual(await paintings(),{n:n+1,open:0},'A lost answer is not paid twice')
  assert.equal(await win().getByRole('alert').count(),0)

  step='a page that closes while it paints'
  const third=await shown()
  hold=3000
  await win().getByLabel('Change this painting').fill('A wooden bow')
  await button('Make the change',win()).click()
  await page.waitForFunction(()=>document.querySelector('.paint-busy'))
  while(!under)await page.waitForTimeout(50)
  page.once('dialog',dialog=>dialog.accept())
  await page.reload()
  await card().getByText('Painting your heroes').waitFor()
  hold=0
  await card().getByText('Your heroes are painted').waitFor({timeout:40000})
  assert.deepEqual(await paintings(),{n:n+2,open:0},'A closed page does not pay twice')
  await page.getByTestId('paint-open').click()
  await win().locator('.paint-roster button').nth(1).click()
  await win().locator('.paint-picture img').waitFor()
  assert.notEqual(await shown(),third)
  asked.length=0

  step='another face for the small picture'
  const cut=await face(),big=await win().locator('.paint-picture').boundingBox()
  await page.mouse.move(big.x+big.width*.6,big.y+big.height*.5)
  await see('8-face')
  await page.mouse.click(big.x+big.width*.6,big.y+big.height*.5)
  await page.waitForFunction(src=>document.querySelectorAll('.paint-roster button')[1].querySelector('img')?.getAttribute('src')!==src,cut)
  assert.equal(asked.length,0,'A new cut is free')

  step='back to the earlier painting, and to the figure'
  await win().locator('.paint-earlier button').last().click()
  await page.waitForFunction(src=>document.querySelector('.paint-picture img')?.getAttribute('src')===src,before)
  await button('Use the 3D figure instead',win()).click()
  await win().locator('.paint-empty').waitFor()
  await win().getByText('2 of 3 heroes painted.').waitFor()
  await see('9-figure')

  step='an order that is refused'
  refuse='sable'
  await win().getByLabel('What should this hero look like?').fill('An old blind man')
  await button('Paint only this hero',win()).click()
  await win().locator('.paint-card [role=alert]').getByText('The painter did not want to paint this.').waitFor()
  await quiet()
  refuse=''
  assert.equal(written.at(-1).WISH,'forest spirits with antlers')
  assert.deepEqual(written.at(-1).HEROES.map(h=>h.WISH),['An old blind man'])
  assert.equal(await about.inputValue(),'An old blind man','Words that brought no painting are gone')
  assert.equal(written.at(-1).OTHERS.length,2)
  await see('10-refused')

  step='saving what is left'
  await win().locator('.paint-earlier button').first().click()
  await button('Preview changes',win()).click()
  await button('Apply changes').click()
  await page.getByText('Changes saved to your private draft.').waitFor()

  step='too few coins for another painting'
  const coins=async()=>(await (await context.request.get('/api/preview')).json()).coins
  const give=amount=>sql('INSERT INTO coin_gifts VALUES(?,?,?,?)',username,'test-'+randomUUID(),amount,Date.now())
  const had=await coins()
  await give(30-had)
  await page.reload()
  await page.getByTestId('paint-open').click()
  await win().getByText('All heroes have a painting.').waitFor()
  await win().locator('.paint-card .paint-coins').getByText('You have 30 coins.').waitFor()
  assert.equal(await button('Get coins',win()).count(),1)
  assert.deepEqual([await button('Paint a new version',win()).isEnabled(),await button('New icons',win()).isEnabled()],[false,true])
  await see('10-coins')
  await give(had-30)

  step='a build in the background that saves a version'
  // The page follows its own build behind the window. Otherwise nothing could be painted until a reload.
  const draft=async()=>(await (await context.request.get('/api/games/'+game.id)).json()).game
  const first=await draft(),job={id:randomUUID(),seq:1,mode:'autonomous',status:'running',phase:'build',prompt:'A bigger map',format:'3d',projectId:game.id,index:1,milestones:[],
    created:Date.now(),updated:Date.now(),costMicros:0,calls:0,unknown:0,repairs:0,version:first.version,verifiedVersion:first.version,currentVersion:first.version}
  const builds=route=>route.request().postDataJSON()?.action==='status'&&route.request().postDataJSON().id===job.id?route.fulfill({json:{build:job}}):route.fallback()
  await page.route('**/api/builds',builds)
  // As on a new visit: the last build of the account is looked up once.
  await page.evaluate(([name,id])=>{sessionStorage.clear();localStorage['jotcade.developer.v1.'+name]=id},[username,job.id])
  await page.reload()
  await page.getByText('Private v'+first.version).waitFor()
  // A message that waits in the chat does not keep the version away, and it is not lost.
  const waiting=page.locator('.chat-compose textarea')
  await waiting.fill('Make the river wider')
  await page.getByTestId('paint-open').click()
  await win().locator('.paint-roster button').nth(2).click()
  const {config,title,description,prompt,artwork}=first
  await post('/api/games/'+game.id,{version:first.version,draft:{config,title,description:description+' It is bigger now.',prompt,artwork}})
  Object.assign(job,{seq:2,version:first.version+1,verifiedVersion:first.version+1,currentVersion:first.version+1})
  await page.getByText('Private v'+job.version).waitFor({state:'attached'})
  assert.equal(await waiting.inputValue(),'Make the river wider')
  const older=await shown()
  await win().getByLabel('Change this painting').fill('A blue lamp')
  await button('Make the change',win()).click()
  await page.waitForFunction(src=>document.querySelector('.paint-picture img')?.getAttribute('src')!==src,older)
  await quiet()
  assert.equal(await win().getByRole('alert').count(),0)
  await button('Preview changes',win()).click()
  await button('Apply changes').click()
  await page.getByText('Changes saved to your private draft.').waitFor()
  assert.match((await draft()).description,/It is bigger now\.$/,'The painting went on top of the older version')
  assert.equal(await waiting.inputValue(),'Make the river wider')
  await page.evaluate(name=>{localStorage.removeItem('jotcade.developer.v1.'+name)},username)
  await page.unroute('**/api/builds',builds)
  await page.reload()

  step='the other ways in'
  // The arena editor opens the window on the hero in its form, Art Studio on all of them.
  const editor=page.getByTestId('director')
  await page.locator('.studio-bench').getByRole('button',{name:'Arena editor'}).click()
  await button('Heroes',editor.locator('nav')).click()
  await editor.getByLabel('Hero to edit').selectOption('lumen')
  await button('Paint this hero',editor).click()
  await win().locator('.paint-roster [aria-pressed=true]').getByText('Lumen').waitFor()
  await page.keyboard.press('Escape')
  await button('Tools').first().click()
  await page.getByTestId('art-open').first().click()
  await page.locator('[data-art-slot=portrait]').click()
  await button('Paint all heroes in one style').click()
  await win().waitFor()
  await page.keyboard.press('Escape')
  await win().waitFor({state:'detached'})

  step='the page for players'
  const version=(await (await context.request.get('/api/games/'+game.id)).json()).game.version
  const {game:{live}}=await post('/api/games/'+game.id+'/publish',{version,visibility:'public',expectedRelease:null})
  await page.goto(live.path)
  await page.getByTestId('hero-painting').waitFor({timeout:30000})
  await page.waitForFunction(()=>document.querySelector('[data-testid=hero-painting]')?.dataset.ready==='true')
  await page.waitForTimeout(500)
  await see('11-players')
  // Exit leads to the page of the game, where the shop, the rankings and the flat map are.
  await page.getByRole('button',{name:'Exit',exact:true}).click()
  await page.getByTestId('arena-3d').waitFor()
  await page.waitForFunction(()=>!document.querySelector('.fv'))
  await see('11-players-card')
  await page.getByTestId('arena-3d').click()
  await page.getByTestId('hero-painting').waitFor()
  if(!software){
    step='a battle from the painted screen'
    await page.locator('.fv-draft .fv-gold.deploy:not(:disabled):not([data-testid="arena-quick"])').click()
    await page.waitForFunction(()=>!document.querySelector('.fv-draft')&&document.querySelectorAll('.fv-tile.own').length===4,null,{timeout:60000})
    await page.waitForTimeout(1500)
    await see('11-players-battle')
  }
  await context.close()

  step='a phone in Romanian'
  await creator('ro',{width:390,height:844},true)
  await page.goto('/studio/'+(await page.context().request.get('/api/games').then(r=>r.json())).games[0].id)
  await card().waitFor()
  await see('12-phone-offer')
  await card().getByRole('button').first().click()
  await win().waitFor()
  await see('13-phone-window')
  await win().locator('.paint-ask button').click()
  await page.waitForFunction(()=>document.querySelectorAll('.paint-roster img').length===3,null,{timeout:40000})
  await quiet()
  await page.waitForTimeout(400)
  await see('14-phone-done')
  await win().locator('.paint-stage').scrollIntoViewIfNeeded()
  await see('15-phone-hero')
  assert.deepEqual(issues,[])
  console.log('PASS')
}catch(error){
  console.error('FAILED at',step,error,issues)
  await page?.screenshot({path:shots+'failed.jpg',type:'jpeg',quality:80}).catch(()=>{})
  process.exitCode=1
}finally{await browser.close();await local.dispose()}
