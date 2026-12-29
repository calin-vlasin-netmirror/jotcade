// The legal pages, the links to them and the date of birth, in a real browser
// against the built files. Contacts no outside service.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {creativeLocal} from './creative-local.mjs'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const issues=[]
const {local,origin}=await creativeLocal(()=>new Response(null,{status:500}),issues,{site:{STAGING_ACCESS:'public',MODERATION:'on',MINIMUM_AGE:'16'}})
const browser=await chromium.launch()
try{
  const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,locale:'ro-RO',viewport:{width:390,height:844}})
  await context.addInitScript(()=>{localStorage['jotcade.language']??='ro'})
  const page=await context.newPage()
  page.on('pageerror',e=>issues.push(e))
  const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow at '+page.url())
  const shot=name=>process.argv.includes('--screenshots')?page.screenshot({path:'.tmp/'+name+'.png'}):null
  await page.goto('/terms')
  await page.getByRole('heading',{name:'Termeni de utilizare'}).waitFor()
  await page.getByText('Ciornă.').waitFor()
  await fits()
  await shot('legal-terms-phone')
  await page.getByRole('button',{name:'Read in English'}).click()
  await page.getByRole('heading',{name:'Terms of use'}).waitFor()
  await page.goto('/privacy?lang=en')
  await page.getByRole('heading',{name:'Privacy',exact:true}).waitFor()
  await page.setViewportSize({width:1440,height:900})
  await fits()
  await shot('legal-privacy')
  await page.goto('/')
  await page.locator('.home-footer').getByRole('link',{name:'Termeni'}).waitFor()

  // Sign-up asks for the date once and explains a refusal. In English from here.
  await page.getByRole('button',{name:'English'}).click()
  await page.getByRole('button',{name:'Română'}).waitFor()
  await page.goto('/my-games')
  const dialog=page.getByRole('dialog')
  await dialog.getByRole('button',{name:/Need an account/}).click()
  const born=dialog.getByLabel('Date of birth')
  await born.waitFor()
  await dialog.getByRole('link',{name:'terms of use'}).waitFor()
  await shot('sign-up-age')
  await dialog.getByLabel('Username').fill('young_one')
  await dialog.getByLabel('Password',{exact:true}).fill('a long test phrase here')
  await born.fill(new Date(Date.now()-10*365*86400000).toISOString().slice(0,10))
  await dialog.getByRole('button',{name:'Create account'}).click()
  await dialog.getByRole('alert').filter({hasText:'at least 16'}).waitFor()
  await born.fill('2000-01-01')
  await dialog.getByRole('button',{name:'Create account'}).click()
  await dialog.getByRole('alert').filter({hasText:'at least 16'}).waitFor()
  await context.clearCookies()
  await dialog.getByRole('button',{name:'Create account'}).click()
  await dialog.waitFor({state:'hidden'})
  assert.equal((await (await context.request.get('/api/session')).json()).username,'young_one')
  assert.deepEqual(issues,[])
  console.log('Legal pages passed: both languages, links, phone width and the age question.')
}finally{
  await browser.close()
  await local.dispose()
}
