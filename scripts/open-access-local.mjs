// Local only. The site without a staging login, as a stranger sees it:
// open the homepage, create a creator account and publish a contest.
// Ephemeral SQLite workers. No generation, external hosts or real accounts.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const from=process.argv.find(a=>a.startsWith('--build='))?.slice(8)
const issues=[],shots='.tmp/open-access/'
mkdirSync(shots,{recursive:true})
const {local,origin}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues,
  {site:{STAGING_ACCESS:'public'},...(from?{siteBundle:from+'/worker/site.js',assetDirectory:from+'/dist'}:{})})
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)
const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader']}).catch(async e=>{await local.dispose();throw e})
let phase='setup',p
try{
  const c=await browser.newContext({baseURL:origin,viewport:{width:1280,height:900},ignoreHTTPSErrors:true,serviceWorkers:'block'})
  p=await c.newPage();p.setDefaultTimeout(9000)
  p.on('pageerror',e=>issues.push(e.message))
  const snap=name=>p.screenshot({path:shots+name+'.png'})

  phase='a stranger opens every creator page'
  for(const path of ['/my-games','/studio/new','/campaigns/new','/campaigns/mine','/admin','/']){
    const answer=await p.goto(path)
    assert.equal(answer.status(),200,path)
    await p.locator('h1,h2').first().waitFor()
    assert.equal(await p.getByText('We couldn’t open this view').count(),0,path)
    await snap('guest'+path.replaceAll('/','-'))
  }

  phase='sign up'
  const me={username:'open_visitor',password:'a long test phrase for the visitor'}
  await p.goto('/campaigns/new')
  await snap('before-sign-up')
  const made=await c.request.post('/api/signup',{data:me,headers:{origin}})
  assert.equal(made.status(),200)
  const allowance=await (await c.request.get('/api/preview')).json()
  assert.equal(allowance.unlimited,undefined);assert.equal(allowance.personalRemaining,5)
  await p.goto('/');await p.locator('h1').first().waitFor();await p.waitForTimeout(800);await snap('creator-home')
  await p.goto('/my-games');await p.getByRole('heading',{name:'My Games'}).waitFor();await snap('creator-games')
  await p.goto('/campaigns/new');await p.getByRole('button',{name:/Publish contest/}).waitFor();await snap('creator-contest')
  assert.deepEqual(issues,[])
  console.log('Open access passed: every creator page opens without a login, a new account gets the AI limits.')
}catch(e){
  console.error('Failed: '+phase);console.error(e);if(issues.length)console.error(issues)
  await p?.screenshot({path:shots+'failure.png'}).catch(()=>{})
  process.exitCode=1
}finally{await browser.close();await local.dispose()}
