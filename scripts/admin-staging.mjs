// Verify the deployed boundary without claiming the real owner's invitation or generating a game.
import { existsSync, readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

const origin = 'https://staging.jotcade.com'
const login = JSON.parse(readFileSync('.dev.vars.staging-login.txt', 'utf8'))
const auth = 'Basic ' + Buffer.from(login.username + ':' + login.password).toString('base64')
const member = {username:'qa_'+randomBytes(8).toString('hex'), password:randomBytes(24).toString('base64url')}
let cookie = ''
async function checkScreens(step) {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  }
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ args:process.env.JOTCADE_TEST_RESOLVED
    ? ['--host-resolver-rules=MAP staging.jotcade.com '+process.env.JOTCADE_TEST_RESOLVED] : [] })
  let phase='sign-in'
  try {
    const context = await browser.newContext({
      httpCredentials:{username:login.username,password:login.password,origin},
      viewport:{width:390,height:844}, isMobile:true, hasTouch:true,
    })
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    await page.route('**/*',route => {
      const req = route.request()
      if(req.method()!=='GET' || new URL(req.url()).origin!==origin) return route.abort()
      return route.continue()
    })
    const screen=async name=>{
      await page.goto(origin+'/admin')
      await page.getByRole('heading',{name,exact:true}).waitFor()
      if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)) throw Error('overflow')
    }
    await screen('Sign in to continue')
    phase='creator'
    await context.addCookies([{name:'__Host-jotcade',value:cookie.split('=')[1],url:origin+'/',httpOnly:true,secure:true,sameSite:'Lax'}])
    await screen(step==='activate'?'Activate owner access':'Owner access required')
    if(step==='activate') await page.getByLabel('Activation code').waitFor()
    console.log('Staging admin sign-in and creator access screens verified on mobile.')
  } catch {
    // Playwright errors can include raw HTTP credentials.
    throw Error('Staging admin browser check failed during '+phase+'.')
  } finally {
    await browser.close()
  }
}
async function request(path, status, data, guest=false) {
  const headers = guest ? {} : {Authorization:auth, ...(cookie && {Cookie:cookie})}
  if(data) Object.assign(headers, {'Content-Type':'application/json',Origin:origin})
  const response = await fetch(origin+path, {
    headers, redirect:'error', signal:AbortSignal.timeout(20000),
    ...(data && {method:'POST', body:JSON.stringify(data)}),
  })
  if (response.status!==status) throw Error('Unexpected response from '+path+' ('+response.status+').')
  if (path==='/api/signup') {
    cookie=response.headers.get('set-cookie')?.split(';')[0]
    if (!/^__Host-jotcade=[a-f0-9]{64}$/.test(cookie??'')) throw Error('Missing test session.')
  }
  if (path==='/api/admin/session' || path==='/api/session') return response.json()
  if (path==='/admin' && status===200) {
    const entry=readFileSync('dist-staging/index.html','utf8').match(/\/assets\/index-[\w-]+\.js/)?.[0]
    if (!entry || !(await response.text()).includes(entry)) throw Error('Different staging build.')
  } else await response.body?.cancel()
}

await request('/admin',401,null,true)
await request('/api/admin',401,null,true)
await request('/admin',200)
await request('/.dev.vars.admin-invite.txt',404)
await request('/api/admin',401)
if ((await request('/api/admin/session',200)).step!=='login') throw Error('Missing login gate.')
try {
  await request('/api/signup',200,member)
  const step=(await request('/api/admin/session',200)).step
  if (!['activate','denied'].includes(step)) throw Error('Unexpected role for test creator.')
  if ((await request('/api/session',200)).owner) throw Error('Unexpected creator privilege.')
  await request('/api/admin',403)
  await request('/api/admin',403,{action:'probe'})
  if (step==='activate') await request('/api/admin/activate',403,{code:'invalid',password:member.password})
  await checkScreens(step)
  console.log('Verified staging access controls, matching admin build and creator denial. Owner setup state = '+step)
} finally {
  if (cookie) await request('/api/account/delete',200,{password:member.password})
}
console.log('Removed temporary staging account. No OpenAI generation requested.')
