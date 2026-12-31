// Local only. The two pictures of an arena in the real pages: the cover with the
// heroes on the start screen and in My Games, the map in the editor, the large
// copies to keep, and the main button that goes straight into the 3D battle.
// Needs a staging build. With --plain it checks a browser without graphics
// hardware, where the plan of the map stays. Never invokes a paid endpoint.
// node scripts/arena-cover-local.mjs [--plain] [--screenshots]
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {buildSync} from 'esbuild'
import sharp from 'sharp'
import {creativeLocal} from './creative-local.mjs'
import {hardwareLaunch} from './arena-hardware.mjs'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const plain=process.argv.includes('--plain'),pictures=process.argv.includes('--screenshots'),shots='.tmp/arena-cover/',issues=[]
mkdirSync(shots,{recursive:true})
const fixture=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:[
  "export {arenaWorld} from './src/arena/project'","export {defaultArena} from './src/arena/spec'","export {frostSpec} from './src/arena/frostveil/spec'",
].join('\n')}})
const {arenaWorld,defaultArena,frostSpec}=await import('data:text/javascript;base64,'+Buffer.from(fixture.outputFiles[0].contents).toString('base64'))
const {origin,local}=await creativeLocal(()=>{throw Error('No paid requests expected')},issues,{site:{STAGING_ACCESS:'public',STUDIO_COINS:'on'}})
const browser=await chromium.launch(plain?{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}:hardwareLaunch)
let step='',page
const cover=(scope=page)=>scope.getByTestId('arena-poster').first()
const settled=async(scope=page,limit=30000)=>{
  await cover(scope).scrollIntoViewIfNeeded()
  const from=Date.now()
  await page.waitForFunction(node=>['ready','plan'].includes(node.dataset.state),await cover(scope).elementHandle(),{timeout:limit})
  assert.equal(await cover(scope).getAttribute('data-state'),plain?'plan':'ready')
  return Date.now()-from
}
try{
  for(const phone of [false,true]){
    const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',acceptDownloads:true,
      viewport:phone?{width:390,height:844}:{width:1360,height:900},hasTouch:phone,isMobile:phone,deviceScaleFactor:pictures?2:1})
    await context.addInitScript(()=>{
      localStorage['jotcade.language']='en'
      window.slow=[]
      new PerformanceObserver(list=>window.slow.push(...list.getEntries().map(e=>Math.round(e.duration)))).observe({entryTypes:['longtask']})
    })
    const post=async(path,data)=>{const r=await context.request.post(path,{data,headers:{Origin:origin},maxRedirects:0});assert.equal(r.status(),200,path+' '+(await r.text()).slice(0,200));return r.json()}
    const name=phone?'phone':'desk',shot=async part=>{if(pictures)await page.screenshot({path:shots+name+'-'+part+'.png'})}
    await post('/api/signup',{username:'cover_'+randomUUID().slice(0,6),password:randomUUID()})
    const make=async config=>(await post('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Local picture check'}})).game
    const {customHeroes:_,...art}=frostSpec
    const first=await make(arenaWorld({...defaultArena(),theme:'forest',art:{...art.art,landscape:'valley',settlement:'ruins',palette:'#8dd06a'}},'Wildwood Crown'))
    await make(arenaWorld({...defaultArena(),theme:'volcanic',lanes:1,teamSize:1},'Ember Duel'))
    page=await context.newPage();page.setDefaultTimeout(25000)
    page.on('pageerror',err=>issues.push(name+': '+err.message.slice(0,200)))

    step=name+' list';await page.goto('/my-games')
    const ms=await settled();await page.waitForTimeout(plain?300:4000);await shot('list')
    console.log(name,'list picture',ms+' ms','longest page tasks',(await page.evaluate(()=>window.slow)).sort((a,b)=>b-a).slice(0,3).join(' '))

    step=name+' again';await page.reload()
    const again=await settled()
    if(!plain)assert(again<2500,'The stored picture took '+again+' ms')
    console.log(name,'stored picture',again+' ms')

    step=name+' studio';await page.goto('/studio/'+first.id)
    if(phone)await page.locator('.studio-mobile-tabs button, [role=tab]').filter({hasText:/Preview/}).first().click().catch(()=>{})
    const pick=page.locator('.rf-pick'),start=async()=>{await page.getByRole('button',{name:/^Play preview$/}).first().click();await pick.waitFor()}
    await settled();await page.waitForTimeout(700);await shot('studio');await start()
    await settled(pick);await page.waitForTimeout(700);await shot('start')
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'wider than the screen')
    step=name+' battle';await page.getByTestId('arena-3d').click()
    await page.locator('.arena-loading,.fv').first().waitFor()
    await page.waitForFunction(()=>+document.querySelector('.fv canvas')?.dataset.drawCalls>0,null,{timeout:60000})
    assert.equal(await page.locator('.fv-draft').count(),0,'The hero screen must not come first')
    await page.waitForTimeout(3500);await shot('battle')
    if(!phone){
      step='editor';await page.goto('/studio/'+first.id);await settled()
      await page.getByRole('button',{name:/^(Arena editor|Edit arena|Editor)$/}).first().click()
      const editor=page.getByTestId('director');await editor.waitFor()
      assert.equal(await editor.getByTestId('arena-poster').count(),2)
      for(const i of [0,1])await page.waitForFunction(([i,want])=>document.querySelectorAll('[data-testid=director] [data-testid=arena-poster]')[i]?.dataset.state===want,[i,plain?'plan':'ready'],{timeout:30000})
      await page.waitForTimeout(700);await shot('editor')
      if(!plain){
        const old=await editor.locator('img').last().getAttribute('src')
        await editor.getByLabel('Region').selectOption('ice')
        await page.waitForFunction(src=>[...document.querySelectorAll('[data-testid=director] img')].at(-1).src!==src&&
          [...document.querySelectorAll('[data-testid=director] [data-testid=arena-poster]')].every(n=>n.dataset.state==='ready'),old,{timeout:30000})
        await page.waitForTimeout(700);await shot('editor-ice')
        for(const kind of ['heroes','map']){
          const [file]=await Promise.all([page.waitForEvent('download'),editor.getByTestId('save-'+kind).click()])
          await file.saveAs(shots+file.suggestedFilename())
          const {width,height,format}=await sharp(shots+file.suggestedFilename()).metadata()
          assert.deepEqual([width,height,format],[1920,1080,'jpeg']);console.log('saved',file.suggestedFilename())
        }
      }
      step='flat map';await page.goto('/studio/'+first.id);await start()
      await page.getByTestId('arena-practice').click();await page.getByTestId('arena-board').waitFor()
    }
    await context.close()
  }
  assert.deepEqual(issues,[])
  console.log('PASS')
}catch(error){
  console.error('FAILED at',step,error,issues)
  await page?.screenshot({path:shots+'failed.png'}).catch(()=>{})
  process.exitCode=1
}finally{await browser.close();await local.dispose()}
