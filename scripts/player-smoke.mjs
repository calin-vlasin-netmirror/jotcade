import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { checkDashboard } from './dashboard-check.mjs'
import { restingTick } from './studio-controls.mjs'

const staging = 'https://staging.jotcade.com'
const button=(page,name)=>page.getByRole('button',{name,exact:true})
const fits=async page=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
const status=(page,text)=>page.getByText(text,{exact:false}).first().waitFor()
const tick=async page=>Number(await page.getByTestId('game').getAttribute('data-tick'))
const signIn=async (page,user,signup)=>{
  await button(page,signup?'Sign up to sync':'Log in').click()
  const form=page.getByRole('dialog')
  await form.getByLabel('Username',{exact:true}).fill(user.username)
  await form.getByLabel('Password',{exact:true}).fill(user.password)
  const response=page.waitForResponse(r=>r.url().endsWith('/api/player/'+(signup?'signup':'login')))
  await button(form,signup?'Create account':'Log in').click()
  assert((await response).ok())
}
export async function runPlayers(origin=staging,path='/play/rooftop-rush') {
  assert(origin===staging || /^https:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin))
  assert(/^\/play\/[a-z0-9-]{1,64}$/.test(path))
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  }
  const {chromium}=await import('playwright')
  const browser=await chromium.launch({args:origin===staging && process.env.JOTCADE_TEST_RESOLVED
    ? ['--host-resolver-rules=MAP staging.jotcade.com '+process.env.JOTCADE_TEST_RESOLVED] : []})
  const options={baseURL:origin,ignoreHTTPSErrors:origin!==staging,serviceWorkers:'block'}
  const user={username:'player_'+randomBytes(6).toString('hex'), password:randomBytes(24).toString('base64url')}
  let created=false,errors=0,phase='setup'
  try{
    const a=await browser.newContext({...options,viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const b=await browser.newContext({...options,viewport:{width:820,height:1180},hasTouch:true,isMobile:true})
    for(const device of [a,b]){
      device.setDefaultTimeout(15000)
      device.on('weberror',()=>errors++)
      await device.route('**/*',route=>{
        const u=new URL(route.request().url())
        if(u.origin!==origin||u.pathname==='/api/preview'){errors++;return route.abort()}
        return route.continue()
      })
    }
    const phone=await a.newPage()
    const tablet=await b.newPage()
    phase='guest save'
    await phone.goto(path)
    await button(phone,'Play now').tap()
    await phone.getByLabel('Score').filter({hasText:/^[1-9]/}).waitFor()
    await button(phone,'Jump').tap()
    await button(phone,'Pause').tap()
    await status(phone,'Saved on this device')
    const saved=await restingTick(phone)
    const score=await phone.getByLabel('Score').textContent()
    assert(saved>0)
    phase='guest refresh and resume'
    await phone.reload()
    await button(phone,'Continue game').waitFor()
    await fits(phone)
    if(origin!==staging && path==='/play/rooftop-rush') await phone.screenshot({path:'.tmp/player-mobile.png',fullPage:true,animations:'disabled'})
    await button(phone,'Continue game').tap()
    await button(phone,'Resume').waitFor()
    assert.equal(await tick(phone),saved)
    assert.equal(await phone.getByLabel('Score').textContent(),score)
    await button(phone,'Save & exit').tap()
    phase='registration and explicit import'
    await signIn(phone,user,true)
    created=true
    await button(phone,'Import guest save').waitFor()
    const before=await a.request.get('/api/player/progress/'+path.slice('/play/'.length))
    assert.equal((await before.json()).save,null)
    await button(phone,'Import guest save').tap()
    await status(phone,'Saved to cloud')
    await fits(phone)
    phase='dashboard, profile, cloud library and favorites'
    await checkDashboard(phone,path,score,fits)
    phase='second device'
    await tablet.goto(path)
    await signIn(tablet,user,false)
    await button(tablet,'Continue game').waitFor()
    await fits(tablet)
    if(origin!==staging && path==='/play/rooftop-rush')await tablet.screenshot({path:'.tmp/player-tablet.png',fullPage:true,animations:'disabled'})
    await button(tablet,'Continue game').tap()
    await button(tablet,'Resume').waitFor()
    assert.equal(await tick(tablet),saved)
    assert.equal(await tablet.getByLabel('Score').textContent(),score)
    await button(tablet,'Resume').tap()
    await tablet.waitForFunction(t=>Number(document.querySelector('[data-testid=game]').dataset.tick)>=t,saved+54)
    // Another move than on the phone, after the first jump of 52 ticks. A run
    // that only goes on from the same moves is no conflict.
    await button(tablet,'Jump').tap()
    await tablet.waitForTimeout(120)
    await button(tablet,'Pause').tap()
    await status(tablet,'Saved to cloud')
    const next=await restingTick(tablet)
    assert(next>saved)
    phase='stale write and conflict resolution'
    await button(phone,'Continue game').tap()
    await button(phone,'Resume').tap()
    await phone.waitForFunction(t=>Number(document.querySelector('[data-testid=game]').dataset.tick)>=t,tickLimit(saved,next))
    await button(phone,'Pause').tap()
    await status(phone,'Save conflict')
    await button(phone,'Save & exit').tap()
    await fits(phone)
    await button(phone,'Use cloud save').tap()
    await button(phone,'Continue game').tap()
    await button(phone,'Resume').waitFor()
    assert.equal(await tick(phone),next)
    await button(phone,'Save & exit').tap()
    phase='sign-out and guest isolation'
    await button(phone,'Player account').tap()
    await button(phone,'Log out').tap()
    await button(phone,'Log in').waitFor()
    await button(phone,'Continue game').tap()
    await button(phone,'Resume').waitFor()
    assert.equal(await tick(phone),saved)
    assert.equal(errors,0)
  } catch(e) {
    const line=[...(e.stack||'').matchAll(/(player-smoke|dashboard-check)\.mjs:(\d+):/g)].map(match=>match[1]+' '+match[2]).join('/')||'?'
    throw Error('Player smoke failed during '+phase+' at line '+line+' ('+e.name+').')
  } finally {
    try{
      if(created){
        const cleanup=await browser.newContext(options)
        const post=(path,data)=>cleanup.request.post('/api/player/'+path,{data,headers:{Origin:origin},maxRedirects:0})
        assert((await post('login',user)).ok())
        assert((await post('account/delete',{password:user.password})).ok())
      }
    }catch{throw Error('Player smoke cleanup failed.')}
    finally{await browser.close()}
  }
  console.log('Passed player smoke. Local recovery, consent, cloud library, profile, favorites, exact resume on second device, conflict, sign-out, deletion.')
}
function tickLimit(start,other){return Math.min(136,Math.max(start+3,other+1))}
