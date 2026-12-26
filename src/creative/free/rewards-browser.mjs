import {buildSync} from 'esbuild'
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
// Isolated FreePlayer fixture. Inline the same worker that Vite normally
// resolves. No real requests, credentials, account data or hosted drafts.
const worker=buildSync({entryPoints:['src/creative/free/free.worker.ts'],bundle:true,format:'esm',write:false}).outputFiles[0].text
const app=buildSync({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client'
  import FreePlayer from './src/creative/free/FreePlayer'
  import {relay} from './src/creative/free/relay'
  const account=location.pathname==='/account'?{slug:'pulse-relay',release:4,playerId:'fixture'}:undefined
  createRoot(document.querySelector('main')).render(<FreePlayer project={relay} account={account}/>)
`},jsx:'automatic',loader:{'.css':'empty'},format:'esm',bundle:true,write:false}).outputFiles[0].text
const source=app.replace(/new URL\(["']\.\/free\.worker\.ts["'],\s*import\.meta\.url\)/,'window.workerUrl')
assert.notEqual(source,app)
const browser=await chromium.launch()
try{
  const page=await browser.newPage({viewport:{width:740,height:880}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  let remote=2
  const requests=[]
  await page.route('https://creative.local/**',r=>{
    if(!r.request().url().endsWith('/api/player/achievements'))return r.fulfill({contentType:'text/html',body:'<main></main>'})
    const request=r.request().postDataJSON()
    requests.push(request)
    remote|=request.mask??0
    return r.fulfill({json:{mask:remote}})
  })
  await page.goto('https://creative.local/')
  await page.evaluate(js=>window.workerUrl=URL.createObjectURL(new Blob([js],{type:'text/javascript'})),worker)
  await page.addScriptTag({type:'module',content:source})
  const button=name=>page.getByRole('button',{name,exact:true})
  await page.locator('[data-phase=running]').waitFor()
  await button('Română').click()
  await button('Pauză').click()
  await button('Continuă').last().click()
  await page.getByTestId('free-play').focus()
  await page.keyboard.down('ArrowUp')
  await page.keyboard.down('f')
  await page.locator('[data-phase=won]').waitFor({timeout:40000})
  await page.keyboard.up('f')
  await page.keyboard.up('ArrowUp')
  assert.match(await page.locator('.free-extras summary').innerText(),/Realizări.*3\/3/)
  await button('Joacă din nou').click()
  await page.locator('[data-phase=running]').waitFor()
  await button('English').click()
  assert.match(await page.locator('.free-extras summary').innerText(),/Achievements.*3\/3/)
  assert.deepEqual(requests,[])
  await page.goto('https://creative.local/account')
  await page.evaluate(js=>window.workerUrl=URL.createObjectURL(new Blob([js],{type:'text/javascript'})),worker)
  await page.addScriptTag({type:'module',content:source})
  await page.locator('[data-phase=running]').waitFor()
  await page.locator('.free-extras summary').filter({hasText:'1/3'}).waitFor()
  assert.deepEqual(requests,[{slug:'pulse-relay',release:4}])
  await button('Español').click()
  await button('Pausa').click()
  await button('Français').click()
  await button('Reprendre').click()
  await button('Deutsch').click()
  await page.getByTestId('free-play').focus()
  await page.keyboard.down('ArrowUp')
  await page.keyboard.down('f')
  await page.locator('[data-phase=won]').waitFor({timeout:40000})
  await page.locator('.free-extras summary').click()
  await page.getByText('Für diese Version im Konto gespeichert').waitFor()
  assert.equal(remote,7)
  assert.ok(requests.length>1)
  assert.ok(requests.every(req=>req.slug==='pulse-relay'&&req.release===4&&!('playerId' in req)))
  assert.deepEqual(errors,[])
  console.log('FreePlayer passed five languages, pause, finish, guest persistence and simulated signed-in achievements.')
}finally{await browser.close()}
