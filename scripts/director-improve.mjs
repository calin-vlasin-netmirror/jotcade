// Local follow-up to the fixture run of director-live.mjs. The release and
// guest rounds exist only inside a disposable Miniflare database.
import assert from 'node:assert/strict'
import {openStudioTool} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const dir='.tmp/director-27'
assert(existsSync(dir+'/site.js'),'Run node scripts/director-live.mjs first to build the local fixtures.')
const bundle=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:`
  export {createRun,step,TICK_RATE} from './src/game/engine'
  export {checkpoint} from './src/game/checkpoint'
`}})
const {createRun,step,TICK_RATE,checkpoint}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const run=createRun()
while(run.status==='running')step(run)
assert.equal(run.status,'lost')
const issues=[]
let calls=0
const fake=body=>{
  calls++
  assert.equal(body.text.format.name,'jotcade_director_v1')
  const {request,context,automatedPlaytest}=JSON.parse(body.input)
  assert.match(request,/^Make it better/)
  assert.equal(automatedPlaytest.completed,true)
  assert.equal(automatedPlaytest.scope,'runner route')
  assert.equal(context.playerResults.starts,10)
  assert.equal(context.playerResults.verified,4)
  assert.equal(context.playerResults.wins,0)
  assert.equal(context.playerResults.frequentLoss.losses,4)
  assert.doesNotMatch(body.input,/desktop|ticket|playerId|guestId/)
  return {brief:'A gentle rooftop run with two jumps.',observations:'Release 1 has four verified losses near the start.',visual:'',
    steps:[{title:'Add a recovery jump',prompt:'Give the fox a second jump.',test:'Press Space twice before landing.'},
      {title:'Lower the speed',prompt:'Set the pace to slow.',test:'Compare time to the first gap.'}]}
}
const {local,origin,login}=await creativeLocal(fake,issues,{siteBundle:dir+'/site.js',aiBundle:dir+'/ai.js',assetDirectory:dir+'/assets'})
let browser
try{
  const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
  browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)})
  const settings={baseURL:origin,serviceWorkers:'block',ignoreHTTPSErrors:true}
  const page=await browser.newPage({...settings,httpCredentials:{origin,...login,send:'always'},viewport:{width:390,height:844}})
  const guest=await browser.newContext(settings)
  page.on('pageerror',e=>issues.push(e))
  const api=async(path,data,context=page)=>{
    const response=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRedirects:0})
    assert(response.ok(),path+' '+response.status())
    return response.json()
  }
  const password=randomUUID()
  await api('/api/signup',{username:'local_director',password})
  const {game}=await api('/api/games',{draft:{title:'Local rooftops',description:'Jump!',config:run.config,prompt:''}})
  const project='/api/games/'+game.id
  const {game:{live}}=await api(project+'/publish',{version:1,visibility:'public'})
  const {releases:[{gameId}]}=await api(project+'/releases')
  const route='/api/reviews/'+live.path.slice(6)
  const tickets=[]
  for(let i=0;i<10;i++){
    const input={gameId,release:1,device:'desktop',round:randomUUID()}
    const {ticket}=await api(route+'/start',input,guest)
    tickets.push({...input,ticket,checkpoint:checkpoint(run)})
  }
  await delay(Math.ceil(run.tick*1000/TICK_RATE))
  for(const ticket of tickets.slice(0,4))await api(route+'/finish',ticket,guest)
  await page.goto('/studio/'+game.id)
  await openStudioTool(page,page.getByTestId('game-director'))
  const dialog=page.getByRole('dialog',{name:'Game Director'})
  const button=name=>dialog.getByRole('button',{name,exact:true})
  await button('View playtest results').click()
  const consent=dialog.getByLabel(/Send updated totals/)
  assert.equal(await consent.isChecked(),false)
  assert.equal(calls,0)
  await consent.check()
  await button('Make it better').scrollIntoViewIfNeeded()
  await page.screenshot({path:'.tmp/director-local-insights.png'})
  await button('Make it better').click()
  await page.getByTestId('director-result').waitFor()
  assert.equal(await consent.isChecked(),false)
  assert.equal(calls,1)
  assert.equal((await api(project)).game.version,1)
  assert.equal((await api(project+'/director')).revision,0)
  assert.deepEqual(issues,[])
  await api('/api/account/delete',{password})
  console.log('Director · local guest rounds, aggregate consent, saved runner playtest and Make it better verified')
}catch(e){
  console.error(issues)
  throw e
}finally{await browser?.close();await local.dispose()}
