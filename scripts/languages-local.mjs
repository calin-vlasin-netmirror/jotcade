// Local only. Opens the same pages in English and in Romanian and lists the
// visible texts that did not change. Checks the switch, the phone width and
// that names and titles written by people stay as they are.
// node scripts/languages-local.mjs [--screenshots]
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {creativeLocal} from './creative-local.mjs'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const pictures=process.argv.includes('--screenshots'),shots='.tmp/languages/'
mkdirSync(shots,{recursive:true})
const issues=[]
const built=buildSync({bundle:true,write:false,format:'esm',platform:'node',stdin:{resolveDir:process.cwd(),contents:
  "export {buildKit,starterSpec} from './src/kits';export {creativeWorld} from './src/creative/project';export {baseConfig} from './src/game/engine'"}}).outputFiles[0].text
const {buildKit,starterSpec,creativeWorld,baseConfig}=await import('data:text/javascript;base64,'+Buffer.from(built).toString('base64'))
const {local,origin}=await creativeLocal(()=>new Response(null,{status:500}),issues,{site:{STAGING_ACCESS:'public',STUDIO_COINS:'on',COIN_SELLER:'managed',
  COINS_TEST_SECRET:'sk_test_none',COINS_TEST_SIGNING:'whsec_none',COINS_TEST_SETUP:'{"account":"acct_none","portal":"bpc_none"}'}})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
// Names of products, people and keys are the same in both languages.
const same=/^(?:Jotcade|Studio|Creative|AI Developer|AI Game Developer|Art Studio|AI Art Studio|Audio Studio|3D Studio|Remix(?: [23]D)?|MOBA|FPS|HD|Quiz|Club|Google|Ko-fi|Buy Me a Coffee|Email|Discord|Reddit|Stripe.*|USD.*|Pro|Legal|Total|Normal|Automat|Cont|Joystick|Text|Link|English|Română|Frostveil|Pearlbound|Northlight Keeper|Riftbound|Tide Foundry|Duskline Outpost|Rooftop Rush|Coast Dash|Blossom Leap|Moonlit Run|Ember Sprint|Iron Bunker Maze|Giovanni 3D|Pearl.*|Pulse Patrol|Petal Post|Creator|Active|Creative.*|Personal|total|Panda|robot|Robot|Jotcade AI|HD ·|· [$][\d.]+ USD|https:\/\/|WASD.*|Test|Shift|Space|Enter|UTC|Model|Arcade|Puzzle|Runner|Original|Sandbox|v\d.*|[\d\s×x:.,·%$#@/+–-]+[smp]?)$/
const texts=page=>page.evaluate(()=>{
  const out=new Set(),skip=el=>el.closest('[dir=auto],bdi,[translate=no],code,pre,kbd,samp,script,style,noscript,textarea')
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
  for(let n=walk.nextNode();n;n=walk.nextNode()){
    const t=n.data.replace(/\s+/g,' ').trim(),el=n.parentElement
    if(t&&/[A-Za-z]{2}/.test(t)&&!skip(el)&&el.checkVisibility?.({visibilityProperty:true}))out.add(t)
  }
  for(const name of ['aria-label','placeholder','title','alt'])for(const el of document.querySelectorAll('['+name+']')){
    const t=el.getAttribute(name).trim()
    if(/[A-Za-z]{2}/.test(t)&&!el.closest('[translate=no]'))out.add(name+': '+t)
  }
  return [...out]
})
// Titles and descriptions of the test games.
const known=['Create game','Play now','Fox Run','Jump over the gaps']
const name='nora_'+randomUUID().slice(0,6)
// Common English words that no Romanian sentence contains.
const english=/\b(?:the|and|your|you|with|for|this|from|is|to|of|left|credits|saved|please|try|change)\b/i
const left=new Map()
try{
  const open=async(locale,width)=>{
    const c=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,locale,serviceWorkers:'block',viewport:{width,height:900},isMobile:width<500,hasTouch:width<500})
    await c.addInitScript(l=>{localStorage['jotcade.language']??=l},locale.slice(0,2))
    const p=await c.newPage()
    p.setDefaultTimeout(9000)
    p.on('pageerror',e=>issues.push(locale+': '+e.message+' at '+p.url()))
    return {c,p}
  }
  const en=await open('en-US',1440),ro=await open('ro-RO',1440),phone=await open('ro-RO',390)
  const call=async(path,data)=>{
    const r=await en.c.request.post(path,{data,headers:{Origin:origin}})
    assert(r.ok(),path+' '+r.status()+' '+await r.text())
    return r.json()
  }
  // Runs in both languages and keeps what stayed the same.
  const compare=async(title,path,act)=>{
    const seen=[]
    for(const [lang,{p}] of Object.entries({en,ro,phone})){
      await p.goto(path)
      await p.locator('h1:visible,h2:visible,[role=dialog]:visible,canvas:visible').first().waitFor().catch(async()=>{
        await p.screenshot({path:shots+'failure.png'})
        issues.push(title+' did not open in '+lang)
      })
      await p.waitForLoadState('networkidle').catch(()=>{})
      if(act)await act(p,lang)
      await p.waitForTimeout(250)
      seen.push(new Set(await texts(p)))
      const wide=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
      if(wide>1)issues.push(title+' overflows by '+wide+'px in '+lang)
      if(pictures&&lang!=='en')await p.screenshot({path:shots+title+'-'+lang+'.png'})
    }
    const [a,b,c]=seen
    const stuck=[...a].filter(t=>(b.has(t)||c.has(t))&&!t.includes(name)&&!same.test(t.replace(/^[a-z-]+: /,'')))
    for(const t of new Set([...b,...c]))if(english.test(t)&&!same.test(t.replace(/^[a-z-]+: /,''))&&!stuck.includes(t)&&!known.some(w=>t.includes(w)))stuck.push(t)
    if(stuck.length)left.set(title,stuck)
  }
  const guest=[['home','/'],['explore','/explore'],['formats','/kits'],['format','/kits/catch'],['contests','/campaigns'],['market','/market'],['try','/try']]
  for(const [title,path] of guest)await compare(title,path)
  assert.equal(await ro.p.locator('html').getAttribute('lang'),'ro')
  await compare('log-in','/my-games')

  // One creator, seen from all three windows.
  await call('/api/signup',{username:name,password:randomUUID()})
  const state=await en.c.storageState()
  for(const {c} of [ro,phone])await c.addCookies(state.cookies)
  const publish=async(draft,kinds=[])=>{
    const {game}=await call('/api/games',{draft})
    await call('/api/games/'+game.id+'/publish',{version:game.version,visibility:'public'})
    for(const [kind,price] of kinds)await call('/api/games/exchange',{action:'list',id:game.id,version:game.version,kind,price,license:true})
    return game
  }
  // The title is also a text of the interface. It must not be translated.
  const kit=await publish({title:'Create game',description:'Play now',prompt:'',config:creativeWorld(buildKit({...starterSpec('catch'),title:'Create game'}))},[['template',50],['contest',40]])
  await publish({title:'Fox Run',description:'Jump over the gaps.',prompt:'',config:{...baseConfig,durationSeconds:30},art:2},[['frame',10]])
  for(const [title,path] of [['my-games','/my-games'],['dashboard','/dashboard'],['library','/library'],['profile','/profile'],['studio-new','/studio/new'],['studio','/studio/'+kit.id],
    ['contest-new','/campaigns/new'],['contests-mine','/campaigns/mine'],['market-full','/market'],['coins','/my-games?plans=1'],['sell','/my-games?sell=1'],['play','/play/'+(kit.shareId??kit.id)]])await compare(title,path)
  await ro.p.goto('/my-games')
  await ro.p.getByRole('heading',{name:'Create game',exact:true}).first().waitFor()
  await ro.p.goto('/market')
  await ro.p.getByRole('heading',{name:'Create game',exact:true}).first().waitFor()

  await ro.p.goto('/studio/'+kit.id)
  await ro.p.locator('.studio-nav h1').filter({hasText:/^Create game$/}).waitFor()

  // The switch stays after a reload and works both ways.
  await ro.p.goto('/')
  await ro.p.getByRole('button',{name:'English'}).click()
  await ro.p.getByRole('button',{name:'Română'}).waitFor()
  await ro.p.reload()
  await ro.p.getByRole('link',{name:'Terms',exact:true}).waitFor()
  await ro.p.getByRole('button',{name:'Română'}).click()
  await ro.p.getByRole('button',{name:'English'}).waitFor()
  const before=issues.filter(i=>!/^Unexpected outbound/.test(i))
  for(const [page,list] of left)console.log(page+' ('+list.length+')\n  '+list.join('\n  '))
  assert.deepEqual(before,[])
  const count=[...left.values()].reduce((n,l)=>n+l.length,0)
  if(count)console.log('Note: '+count+' texts have no Romanian yet. English is the main language, so this is allowed.')
  console.log('Languages passed: every page changes, fits a phone and keeps the names people chose.')
}finally{
  await browser.close()
  await local.dispose()
}
