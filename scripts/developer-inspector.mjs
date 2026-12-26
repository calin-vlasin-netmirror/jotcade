import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {chooseGameType,openStudioTool} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {creativeLocal} from './creative-local.mjs'

const live=process.argv.includes('--staging')
const issues=[]
const {origin,login,local}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:
  await creativeLocal(()=>{throw Error('Unexpected generation')},issues)
const user={username:'view_'+randomUUID().slice(0,8),password:randomUUID()}
let browser,page,created=false
const button=name=>page.getByRole('button',{name,exact:true})
async function api(path,data){
  const result=await page.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRedirects:0,maxRetries:0})
  assert.equal(result.status(),200,path)
  return result.json()
}
try{
  browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM,args:['--enable-unsafe-swiftshader']})
  page=await browser.newPage({baseURL:origin,httpCredentials:{...login,origin,send:'always'},ignoreHTTPSErrors:!live,
    viewport:{width:1340,height:875},serviceWorkers:'block'})
  page.setDefaultTimeout(18000)
  page.on('pageerror',e=>issues.push(e.message))
  await page.route('**/api/preview',r=>{
    if(r.request().method()==='GET')return r.continue()
    issues.push('Unexpected generation request')
    return r.abort()
  })
  await api('/api/signup',user);created=true
  await page.goto('/studio')
  await chooseGameType(page,'Creative')
  await button('Try Skyforge Station').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const original=new URL(page.url()).pathname.split('/').at(-1)
  const path='/api/games/'+original
  const files=page.locator('.project-browser')
  await files.waitFor()
  if(!await files.evaluate(el=>el.open))await files.locator('summary').first().click()
  const panel=files.locator('.game-inspector')
  await panel.locator('summary').click()
  await panel.getByLabel('Find a setting').fill('speed')
  const speed=panel.locator('input[type=number]').first()
  assert.equal(await speed.inputValue(),'300')
  await speed.fill('325')
  await button('Preview settings').click()
  await button('Apply changes').waitFor()
  assert.equal((await api(path)).game.version,1)
  await button('Apply changes').click()
  await button('Apply changes').waitFor({state:'hidden'})
  const updated=(await api(path)).game
  assert.equal(updated.version,2)
  assert.match(updated.config.creative.scripts[0].source,/speed:325/)
  assert.equal(updated.live,null)
  await openStudioTool(page,button('Manual steps'))
  const dialog=page.getByRole('dialog',{name:'Manual steps'})
  await dialog.getByText('Convert a private copy').click()
  await button('Adapt view to 3D · no AI').click()
  await page.waitForURL(url=>url.pathname.startsWith('/studio/')&&!url.pathname.endsWith(original))
  const id=new URL(page.url()).pathname.split('/').at(-1)
  const copy=(await api('/api/games/'+id)).game
  assert.equal(copy.version,1)
  assert.equal(copy.live,null)
  assert.equal(copy.config.creative.format,'3d')
  assert.match(copy.config.creative.scripts[0].source,/speed:325/)
  assert.equal((await api(path)).game.config.creative.format,'2d')
  await button('Play preview').click()
  await page.waitForFunction(()=>Number(document.querySelector('.creative-board')?.dataset.tick)>5)
  await button('Stop preview').click()
  assert.deepEqual(issues,[])
  console.log('Skyforge Station speed 300 to 325, private v2, separate 3D copy played, no AI calls.')
}catch(e){
  if(page)await page.screenshot({path:'.tmp/dev-inspector-error.png'}).catch(()=>{})
  throw e
}finally{
  try{if(created){await api('/api/account/delete',{password:user.password});console.log('Temporary creator removed')}}
  finally{await browser?.close();await local?.dispose()}
}
