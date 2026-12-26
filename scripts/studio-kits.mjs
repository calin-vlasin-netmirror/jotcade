// Run after the staging build and the two local Worker dry runs.
// No live requests, creator credentials or billing providers are used.
import assert from 'node:assert/strict'
import {openStudioTool} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const issues=[]
const {local,origin,login}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues,
  process.argv.includes('--isolated')?{siteBundle:'.tmp/kit-worker.js',assetDirectory:'.tmp/kit-site'}:{})
let browser
try{
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
  const newTab=async(creator)=>{
    const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',
      ...(creator?{httpCredentials:{...login,origin,send:'always'}}:{})})
    const page=await context.newPage()
    page.on('pageerror',error=>issues.push(error.message))
    page.setDefaultTimeout(12000)
    return page
  }
  const creator=await newTab(true),guest=await newTab(false)
  const api=async(path,data)=>{
    const response=await creator.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin}})
    assert.equal(response.status(),200,path)
    return response.json()
  }
  await api('/api/signup',{username:'kits_'+randomUUID().slice(0,8),password:randomUUID()})
  if(!process.argv.includes('--sprite')){
    await guest.goto('/explore')
    const link=guest.getByRole('link',{name:'Make your own version of Pearlbound',exact:true})
    const url=await link.getAttribute('href')
    assert.equal(url,'/studio?template=pearlbound')
    await creator.goto(url)
    await creator.getByLabel('Game title').fill('My reef dive')
    await creator.getByRole('button',{name:'Create private draft'}).click()
    await creator.waitForURL(/\/studio\/[a-f0-9-]{36}/)
    const path='/api/games/'+new URL(creator.url()).pathname.split('/').at(-1)
    const {game}=await api(path)
    assert.equal(game.title,'My reef dive')
    assert.equal(game.config.creative.format,'2d')
    assert.equal(game.live,null)
    await creator.getByRole('button',{name:'Play preview',exact:true}).click()
    await creator.getByTestId('free-play').waitFor()
    console.log('Passed Pearlbound · Explore, private Creative remix and playable preview')
  }
  for(const [slug,family,width] of [['pulse-patrol','patrol',1366],['petal-post','post',390],['moonlit-run','fox',820]]){
    if(process.argv.includes('--sprite') && family!=='fox')continue
    const viewport={width,height:width===390?844:960}
    await guest.setViewportSize(viewport)
    await creator.setViewportSize(viewport)
    await guest.goto('/play/'+slug)
    const url=await guest.getByRole('link',{name:'Make your own version'}).getAttribute('href')
    assert.equal(url,'/studio?template='+slug)
    await creator.goto(url)
    await creator.getByLabel('Game title').fill('My custom '+slug)
    await creator.getByRole('button',{name:/aurora/i}).click()
    await creator.getByLabel('Atmosphere').selectOption('snow')
    assert.equal(await creator.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    if(process.argv.includes('--screens'))await creator.screenshot({path:'.tmp/kit-'+family+'.png',fullPage:true})
    await creator.getByRole('button',{name:'Create private draft'}).click()
    await creator.waitForURL(/\/studio\/[a-f0-9-]{36}/)
    const path='/api/games/'+new URL(creator.url()).pathname.split('/').at(-1)
    const {game}=await api(path)
    assert.deepEqual(game.kit,{family,grade:'aurora',atmosphere:'snow'})
    assert.equal(game.live,null)
    await creator.getByRole('button',{name:'Play preview',exact:true}).click()
    const check=async(page)=>{
      const marker=page.locator('[data-testid="game"][data-kit="'+family+'"]')
      await marker.waitFor()
      await page.getByRole('button',{name:'Pause',exact:true}).waitFor()
      assert.match(await marker.evaluate(el=>getComputedStyle(el).filter),/hue-rotate/)
    }
    await check(creator)
    await creator.getByRole('button',{name:'Stop preview'}).click()
    if(width<=760)await creator.getByRole('tab',{name:'Chat'}).click()
    await creator.getByRole('button',{name:'Game settings'}).click()
    await creator.getByRole('button',{name:'Assets',exact:true}).click()
    const save=creator.waitForResponse(res=>res.url()===origin+path && res.request().method()==='POST')
    await creator.getByLabel('Atmosphere').selectOption('rain')
    assert.equal((await save).status(),200)
    await creator.reload()
    await creator.getByRole('button',{name:'Assets',exact:true}).click()
    assert.equal(await creator.getByLabel('Atmosphere').inputValue(),'rain')
    const {game:release}=await api(path+'/publish',{visibility:'unlisted',version:2})
    await guest.goto(release.live.path)
    await guest.getByRole('button',{name:'Play now'}).click()
    await check(guest)
    if(family==='fox'){
      await creator.goto('/studio/'+game.id)
      await openStudioTool(creator,creator.getByTestId('art-open'))
      await creator.locator('[data-art-slot="hero"]').click()
      await creator.getByText('Import a hero sprite sheet',{exact:true}).click()
      const strip=await creator.evaluate(()=>{
        const fixture=document.createElement('canvas')
        fixture.width=160;fixture.height=32
        const ctx=fixture.getContext('2d')
        for(let i=0;i<5;i++){
          ctx.fillStyle=['red','green','blue','yellow','purple'][i]
          ctx.fillRect(32*i+5,4,22,24)
        }
        return fixture.toDataURL().split(',')[1]
      })
      await creator.getByLabel('Hero sprite sheet').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(strip,'base64')})
      await creator.getByLabel('Frame count').selectOption('5')
      await creator.getByRole('button',{name:'Play strip'}).click()
      await creator.getByRole('button',{name:'Pause strip'}).click()
      await creator.getByRole('combobox',{name:'Attack'}).selectOption('4')
      const upload=creator.waitForResponse(res=>res.url()===origin+'/api/artwork' && res.request().method()==='POST')
      await creator.getByRole('button',{name:'Save poses to library'}).click()
      const response=await upload
      assert.equal(response.status(),200)
      const {asset}=await response.json()
      assert.equal(asset.slot,'hero')
      assert.equal((await guest.request.get('/api/artwork/'+asset.id)).status(),404)
      await creator.getByTestId('art-try').click()
      await creator.getByRole('button',{name:'Play preview',exact:true}).click()
      await creator.getByRole('button',{name:'Pause',exact:true}).waitFor()
      assert.equal(await creator.getByTestId('game').getAttribute('data-kit'),null)
      console.log('Passed five-frame strip, preview, pose map, private library and animated runner preview')
    }
    console.log('Passed',slug,width,'px · guest demo, private HD remix, preview, release and guest play')
  }
  assert.deepEqual(issues,[])
}finally{
  await browser?.close()
  await local.dispose()
}
