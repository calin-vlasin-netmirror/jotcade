// No external services, real sign-ins, published games or changes to a release.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import react from '@vitejs/plugin-react'
import {createServer} from 'vite'

const server=await createServer({
  configFile:false,envDir:false,mode:'staging',plugins:[react()],logLevel:'error',
  define:{
    'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),
    'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00'),
  },
  cacheDir:'.tmp/insights-vite',server:{host:'127.0.0.1',hmr:false,port:0,watch:null},
})
let browser
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {demo}=await server.ssrLoadModule('/src/catalog.ts')
  const id=randomUUID()
  const game={
    id,token:randomUUID(),archivedAt:null,title:'Nightfall · A curious escape',description:'Local analytics check',config:demo.config,
    prompt:'',updated:Date.now(),plays:765,version:4,live:{number:3,version:4,path:'/play/hidden-grove',visibility:'public',compatibility:'abc'},
  }
  browser=await chromium.launch()
  const output='.tmp/insights50'
  await mkdir(output,{recursive:true})
  const page=await browser.newPage({baseURL:origin,viewport:{width:1366,height:850},serviceWorkers:'block'})
  page.setDefaultTimeout(16000)
  const audience={eligible1:78,returned1:22,eligible7:32,returned7:4}
  const data={starts:765,finishes:390,wins:196,players:139,...audience,releases:[
    {number:3,starts:190,finishes:100,wins:33},{number:2,starts:435,finishes:200,wins:100},{number:1,starts:140,finishes:90,wins:63},
  ]}
  const lab={release:3,mode:'off',retention:{...audience,guests:18},
    groups:[
      {release:3,device:'touch',arm:'off',starts:120,verified:35,wins:2,seconds:2100},
      {release:3,device:'desktop',arm:'off',starts:70,verified:65,wins:31,seconds:3978},
    ],
    spots:[{stage:1,cell:28,losses:4},{stage:1,cell:58,losses:3},{stage:1,cell:-1,losses:1},{stage:2,cell:-1,losses:16}],
    channels:[{channel:'discord',starts:66,verified:52}],
  }
  let fail=true,cold=false,labError=false,delayed=false
  const changes=[],issues=[]
  page.on('pageerror',e=>issues.push(e.message))
  page.on('console',e=>{if(e.type()==='error'&&!e.text().includes('Failed to load resource'))issues.push(e.text().slice(0,180))})
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.origin!==origin)return route.abort()
    if(url.pathname.startsWith('/api/')&&request.method()==='GET'){
      const send=json=>route.fulfill({json})
      if(url.pathname==='/api/session')return send({username:'insights_creator'})
      if(url.pathname==='/api/games/manage')return send({games:[game],trash:[]})
      if(url.pathname==='/api/games/'+id)return send({game})
      if(url.pathname.startsWith('/api/studio-chat/'))return send({messages:[],cursor:0})
      if(url.pathname==='/api/preview')return send({enabled:true,unlimited:true,remaining:5,personalRemaining:5})
      return send({})
    }
    if(!url.pathname.startsWith('/api/'))return route.continue()
    // My Games reads the coins of the account with a status request.
    if(url.pathname==='/api/creator/plans'&&request.postDataJSON()?.action==='status')return route.fulfill({json:{}})
    if(url.pathname!=='/api/games/insights'||request.method()!=='POST'){issues.push(url.pathname);return route.abort()}
    const body=request.postDataJSON(),send=json=>route.fulfill({json})
    assert.equal(body.project,id)
    if(fail){fail=false;return send({starts:1})}
    if(delayed){delayed=false;await new Promise(r=>setTimeout(r,500));return send({...data,starts:999})}
    if(body.action==='lab'){
      if(labError){labError=false;return route.fulfill({status:409,json:{error:'Reload this release.'}})}
      if(body.mode){
        assert.equal(body.release,3)
        changes.push(body.mode)
        lab.mode=body.mode
      }
      return send(cold?{...lab,groups:[],spots:[],channels:[]}:lab)
    }
    return send(cold?{starts:0,finishes:0,wins:0,players:0,eligible1:0,eligible7:0,returned1:0,returned7:0,
      releases:[{number:1,starts:0,finishes:0,wins:0}]}:data)
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const click=async name=>button(name).click()
  const text=async value=>page.getByText(value,{exact:false}).first().waitFor()
  const snapshot=async(name,width,height=850)=>{
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready)
    await page.screenshot({path:output+'/'+name+'-'+width+'.png'})
    const overflow=await page.locator('dialog,.dialog-body,.insight-panel,.insight-block,.insight-loss,.creator-insights table,.insight-panel .insight-copy')
      .evaluateAll(nodes=>nodes.filter(e=>e.clientWidth&&e.clientWidth<e.scrollWidth-1).map(e=>[e.className,e.clientWidth,e.scrollWidth]))
    assert.deepEqual(overflow,[],name+' at '+width)
  }
  try{
    await page.goto('/my-games')
    await click('Player insights')
    await text('Some round totals are unavailable')
    await click('Retry')
    await text('Verified finishes')
    await text('17 percentage points lower')
    await page.getByLabel('Compare with').selectOption('1')
    await text('37 percentage points lower')
    await snapshot('overview',1366)
    await snapshot('overview',390)
    await snapshot('overview',320,640)
    labError=true
    await click('Open playtest lab')
    await text('Reload this release.')
    await click('Retry')
    await text('35 of 120 touch starts')
    const editor=page.getByLabel('Edit the test prompt')
    assert.match(await editor.inputValue(),/opening on touch/)
    await editor.fill('Keep the original art and add one initial hint.')
    await snapshot('lab',320,640)
    await page.getByLabel('Inspect a zone').selectOption('58')
    await text('3 of 8 losses')
    await page.locator('.insight-loss').evaluate(el=>el.scrollIntoView({block:'center'}))
    await snapshot('loss',320,640)
    const close=await button('Close').boundingBox()
    assert(close.y>0&&close.y<100,'close button stays in reach in a long report')
    await page.getByLabel('Loss map stage').selectOption('2')
    await text('Position unavailable for this stage.')
    await page.getByLabel('Loss map stage').selectOption('1')
    await text('4 of 8 losses')
    await click('Run A/B')
    await page.locator('button[aria-pressed=true]').filter({hasText:'Run A/B'}).waitFor()
    await click('Use hint')
    await page.locator('button[aria-pressed=true]').filter({hasText:'Use hint'}).waitFor()
    const link=page.getByLabel('Campaign link')
    assert.equal(await link.inputValue(),origin+'/play/hidden-grove?via=discord')
    await page.getByLabel('Share on').selectOption('youtube')
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:async s=>{window.lastCopied=s},readText:async()=>window.lastCopied,
    }}))
    await click('Copy campaign link')
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),origin+'/play/hidden-grove?via=youtube')
    await snapshot('traffic',320,640)
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>Promise.reject(Error('blocked'))}}))
    await click('Copy campaign link')
    await text('copy this link manually')
    labError=true
    await click('Refresh playtest lab')
    await text('Reload this release.')
    assert.equal(await button('Run A/B').isDisabled(),true)
    assert.equal(await button('Review prompt in Studio').isDisabled(),true)
    await click('Retry')
    await page.getByText('Reload this release.',{exact:false}).waitFor({state:'hidden'})
    await page.locator('.insight-panel[aria-busy=false]').waitFor()
    assert.equal(await button('Review prompt in Studio').isEnabled(),true)
    await page.getByRole('rowheader',{name:'discord'}).waitFor()
    assert.equal(await editor.inputValue(),'Keep the original art and add one initial hint.')
    await page.locator('dialog[open]').evaluate(el=>{el.scrollTop=0})
    await snapshot('lab',1366)
    await snapshot('lab',390)
    await click('Close')
    cold=true
    delayed=true
    await click('Player insights')
    await text('Checking verified rounds')
    await click('Close')
    await click('Player insights')
    await text('No starts on this release')
    await page.waitForTimeout(600)
    await text('No starts on this release')
    await snapshot('cold',320,640)
    await click('Open playtest lab')
    await text('No tracked starts yet')
    assert.equal(await editor.count(),0)
    await click('Close')
    cold=false
    await click('Player insights')
    await click('Open playtest lab')
    await editor.fill('Verify touch control spacing.')
    await click('Review prompt in Studio')
    await page.waitForURL('**/studio/'+id)
    assert.equal(await page.getByRole('textbox',{name:'Message Jotcade AI'}).inputValue(),'Verify touch control spacing.')
    assert.deepEqual(changes,['test','hint'])
    assert.deepEqual(issues,[])
    console.log('Insights passed. Release comparison, low data, recovery, lab, campaign copy, A/B and Studio handoff at 320, 390 and 1366 px.')
  }catch(e){
    await page.screenshot({path:output+'/failure.png'})
    console.log(issues,(await page.locator('body').innerText()).slice(0,240))
    throw e
  }
}finally{
  await browser?.close()
  await server.close()
}
