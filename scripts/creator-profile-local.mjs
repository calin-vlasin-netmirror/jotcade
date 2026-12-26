// Run after the staging frontend build and both local Worker dry-runs.
// Ephemeral Workers only. No public listing, external sign-in or models.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const errors=[]
const {local,origin,login}=await creativeLocal(()=>assert.fail('Unexpected generation'),errors,{
  siteBundle:process.env.JOTCADE_LOCAL_SITE_BUNDLE,
  assetDirectory:process.env.JOTCADE_LOCAL_SITE_ASSETS,
})
const dir='local-report/collections'
mkdirSync(dir,{recursive:true})
let browser
try{
  browser=await chromium.launch()
  const owner=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,httpCredentials:{...login,origin,send:'always'}})
  const issue=async(path,data)=>{
    const result=await owner.request.post('/api/'+path,{headers:{Origin:origin},data})
    assert.equal(result.status(),200,path)
    return result.json()
  }
  await issue('signup',{username:'river_warden',password:randomUUID()})
  const config={player:'fox',scene:'rooftops',lighting:'sunset',jumpCount:1,speed:'normal',obstacles:'normal',
    collectible:'coin',pointsPerItem:10,durationSeconds:60,seed:42}
  const draft={config,kit:{family:'fox',atmosphere:'native',grade:'original'},title:'Lantern Race',
    description:'Reach the rooftops before nightfall.',prompt:'internal planning notes'}
  const publish=async(title,visibility)=>{
    const {game:{id}}=await issue('games',{draft:{...draft,title}})
    const {game:{live}}=await issue('games/'+id+'/publish',{version:1,visibility})
    return {id,path:live.path}
  }
  const live=await publish('Lantern Race','public')
  const secret=await publish('Studio rehearsal','unlisted')
  const update=await issue('games/'+live.id,{version:1,draft:{...draft,title:'Unreleased update'}})
  assert.equal(update.game.version,2)
  const guest=await browser.newPage({baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',viewport:{width:320,height:820}})
  guest.setDefaultTimeout(16000)
  const paths=[]
  guest.on('pageerror',e=>errors.push(e.message))
  guest.on('request',req=>{
    const path=new URL(req.url()).pathname
    if(path.startsWith('/api/explore'))paths.push(path)
  })
  await guest.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>window.shared=url}}))
  const card=async path=>{
    const res=await guest.request.get(path,{headers:{'User-Agent':'JotcadeCardCheck'}})
    assert.equal(res.status(),200)
    assert.match(res.headers()['x-robots-tag'],/noindex/)
    assert.match(res.headers()['cache-control'],/no-store/)
    const text=await res.text()
    assert.doesNotMatch(text,/private-room|internal planning|Studio rehearsal|Unreleased update/)
    return text
  }
  const frost=await card('/play/frostveil?room=private-room')
  assert(frost.includes(origin+'/brand/frostveil-hd.webp'))
  assert.equal((await guest.request.get('/brand/frostveil-hd.webp')).status(),200)
  const playable=await card(live.path)
  assert.match(playable,/Lantern Race · Jotcade/)
  assert(playable.includes(origin+'/brand/rooftop-rush-hd.webp'))
  assert(!(await card(secret.path)).includes(secret.path))

  await guest.goto('/explore?creator=RIVER_WARDEN&view=following&filter=2d&q=lantern&ref=unused#private')
  await guest.getByRole('heading',{name:'@river_warden'}).waitFor()
  await guest.getByText('0 followers · 1 public game',{exact:true}).waitFor()
  await guest.getByRole('link',{name:'Lantern Race',exact:true}).waitFor()
  await guest.locator('.kit-cover').waitFor()
  assert.deepEqual(paths,['/api/explore/river_warden'])
  const content=await guest.locator('main').innerText()
  assert.doesNotMatch(content,/Studio rehearsal|Unreleased update|Daily challenge|Frostveil/)
  const link=guest.getByRole('button',{name:'Copy link',exact:true})
  await guest.waitForURL(url=>url.searchParams.get('creator')==='river_warden'&&!url.searchParams.has('view'))
  await link.click()
  await guest.waitForFunction(()=>typeof window.shared==='string')
  assert.equal(await guest.evaluate(()=>window.shared),origin+'/explore?creator=river_warden&q=lantern&filter=2d')
  for(const width of [320,390,1280]){
    await guest.setViewportSize({width,height:840})
    assert(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Profile overflow at '+width)
    assert(await guest.locator('.dc-feature h2').evaluate(h=>h.offsetHeight<parseFloat(getComputedStyle(h).lineHeight)*1.5),'Creator handle wrapped at '+width)
    await guest.screenshot({path:dir+'/profile-'+width+'.png'})
  }
  await issue('games/'+live.id+'/unpublish',{version:2})
  assert.doesNotMatch(await card(live.path),/Lantern Race/)
  await guest.goto('/explore?creator=river_warden')
  await guest.getByText('This creator has no public games here.',{exact:true}).waitFor()
  assert.equal(await guest.getByText('Log in to follow',{exact:true}).count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS public game cards, listing scope, shared filters, guest profile widths and withdrawal')
}finally{
  await browser?.close()
  await local.dispose()
}
