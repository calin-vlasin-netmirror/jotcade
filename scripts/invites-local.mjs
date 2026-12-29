// Local only. Studio by invitation, as in the closed pilot: the sign-up form asks
// for a code, a wrong one is refused, a good one works once, players need none.
// Ephemeral SQLite workers. No generation, external hosts or real accounts.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const issues=[],shots='.tmp/invites/',activation='local-activation-code-0123456789'
assert.equal(activation.length,32)
mkdirSync(shots,{recursive:true})
const {local,origin}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues,{site:{STAGING_ACCESS:'public',CREATOR_ACCESS:'invite',
  ADMIN_BOOTSTRAP:JSON.stringify({digest:createHash('sha256').update(activation).digest('hex'),expiresAt:Date.now()+600000})}})
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)
const browser=await chromium.launch({executablePath}).catch(async e=>{await local.dispose();throw e})
let phase='setup',p
try{
  for(const [name,viewport] of [['desktop',{width:1280,height:900}],['phone',{width:390,height:844}]]){
    const c=await browser.newContext({baseURL:origin,viewport,ignoreHTTPSErrors:true,serviceWorkers:'block'})
    p=await c.newPage();p.setDefaultTimeout(9000)
    p.on('pageerror',e=>issues.push(e.message))
    phase=name+': sign-up asks for the code'
    await p.goto('/studio')
    await p.getByRole('button',{name:/sign up|create (an )?account/i}).first().click()
    const code=p.getByLabel('Invitation code')
    await code.waitFor()
    await p.getByLabel('Username').fill('pilot_'+name)
    await p.getByLabel('Password',{exact:true}).fill('a long test phrase for the pilot')
    await code.fill('ABCD-EFGH-JKLM')
    await p.screenshot({path:shots+name+'-form.png'})
    await p.locator('form button.primary').click()
    await p.getByText('This invitation code is not valid any more. Ask for a new one.').waitFor()
    await p.screenshot({path:shots+name+'-refused.png'})
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'sideways scroll')
    phase=name+': a good code opens Studio'
    await code.fill(activation)
    await p.locator('form button.primary').click()
    await code.waitFor({state:'detached'})
    assert.equal((await (await c.request.get('/api/session')).json()).username,'pilot_'+name)
    await p.screenshot({path:shots+name+'-inside.png'})
    await c.close()
  }
  assert.deepEqual(issues,[])
  console.log('Invitations passed on desktop and phone.')
}catch(e){
  console.error('Failed: '+phase);console.error(e);if(issues.length)console.error(issues)
  await p?.screenshot({path:shots+'failure.png'}).catch(()=>{})
  process.exitCode=1
}finally{await browser.close();await local.dispose()}
