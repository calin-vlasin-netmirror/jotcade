// Ephemeral local Workers, two creator accounts and an anonymous browser.
// No external sign-in, payments or model requests.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const issues=[]
const {local,origin,login}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues)
let browser
try{
  browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM,args:['--enable-unsafe-swiftshader']})
  async function pageFor(name,width){
    const page=await browser.newPage({baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',viewport:{width,height:940},
      ...name?{httpCredentials:{...login,origin,send:'always'}}:{}})
    page.setDefaultTimeout(13000)
    page.on('pageerror',e=>issues.push(e.message))
    if(name){
      const r=await page.request.post('/api/signup',{headers:{Origin:origin},data:{username:name,password:randomUUID()}})
      assert.equal(r.status(),200)
    }
    return page
  }
  const owner=await pageFor('ember_creator',1380),fan=await pageFor('mint_creator',390),guest=await pageFor('',820)
  const click=async(page,name)=>page.getByRole('button',{name,exact:true}).click()
  const noOverflow=async page=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow')
  await owner.goto('/studio?template=rooftop-rush')
  await owner.getByLabel('Game title').fill('Jade Run')
  await owner.getByRole('button',{name:/create private draft|create my version|save private draft|make my version/i}).click()
  await owner.waitForURL(/studio\/[a-f0-9-]{36}/)
  const id=new URL(owner.url()).pathname.split('/').at(-1)
  const pub=await owner.request.post('/api/games/'+id+'/publish',{headers:{Origin:origin},data:{version:1,visibility:'public'}})
  assert.equal(pub.status(),200,pub.ok()?'':await pub.text())
  const path=(await pub.json()).game.live.path
  await owner.goto('/my-games')
  await click(owner,'Remix & weekly jam')
  await owner.getByLabel('Allow remix with credit').check()
  await owner.getByLabel("Enter this week's game jam").check()
  await click(owner,'Save settings')
  await click(owner,'Player insights')
  await owner.getByText('Verified finishes',{exact:true}).waitFor()
  await owner.getByRole('button',{name:'Close',exact:true}).click()
  await click(owner,'Creator plans')
  await click(owner,'Simulate Pro')
  await owner.getByText('60 simulated extra credits').waitFor()
  await click(owner,'Simulate Extra credits')
  await owner.getByText('70 simulated extra credits').waitFor()
  await click(owner,'Reset preview')
  await owner.getByText('0 simulated extra credits',{exact:true}).waitFor()
  await fan.goto('/explore')
  await click(fan,'Weekly jam')
  await fan.getByText('Jade Run',{exact:true}).waitFor()
  await noOverflow(fan)
  await fan.getByRole('link',{name:'@ember_creator',exact:true}).click()
  await click(fan,'Follow creator')
  await fan.getByRole('button',{name:'Unfollow'}).waitFor()
  await fan.goto('/explore')
  await click(fan,'Following')
  await click(fan,'Remix')
  await fan.waitForURL(/studio\/[a-f0-9-]{36}/)
  assert(!fan.url().includes(id))
  await guest.goto('/explore')
  const card=await guest.request.get(path,{headers:{'User-Agent':'JotcadeCardCheck'}})
  assert((await card.text()).includes('Jade Run · Jotcade'))
  await guest.getByText('Daily challenge',{exact:true}).waitFor()
  await noOverflow(guest)
  await guest.screenshot({path:'.tmp/discovery-tablet.png'})
  await guest.setViewportSize({width:390,height:840})
  await noOverflow(guest)
  await guest.screenshot({path:'.tmp/discovery-phone.png'})
  await guest.getByRole('button',{name:'Filters',exact:true}).click()
  await guest.getByRole('combobox',{name:'Sort games'}).waitFor()
  await noOverflow(guest)
  await guest.goto(path)
  await click(guest,'Leaderboard & embed')
  const code=await guest.getByLabel('Embed code').inputValue()
  assert(code.includes('/embed/'))
  await guest.goto(path.replace('/play/','/embed/'))
  await click(guest,'Play here')
  await guest.locator('canvas').first().waitFor()
  await noOverflow(guest)
  assert.deepEqual(issues,[])
  console.log('PASS: release opt-in, plan preview / top-up / reset, jam, profiles, follows, private remix, guest leaderboard and playable embed.')
}finally{await browser?.close();await local.dispose()}
