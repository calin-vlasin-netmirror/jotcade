// Test synthetic projects from the QA package only. No generated or public
// releases. Run after building the gallery. Staging sign-in is host-scoped.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'

assert.equal(process.argv[2],'--staging')
const dir='local-report/quality/showcase/'
const origin='https://staging.jotcade.com'
const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const creator={username:'archive_'+randomUUID().slice(0,7),password:randomUUID()}
const games=JSON.parse(readFileSync(dir+'games.json','utf8'))
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const context=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1420,height:910}})
const page=await context.newPage()
const report={created:false,removed:false,imports:[],copies:[],unexpected:0,errors:0}
let allow
async function api(path,data){
  const r=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  assert.equal(r.status(),200)
  if(path==='/api/signup')report.created=true
  return r.json()
}
page.on('pageerror',()=>report.errors++)
await page.route('**/*',route=>{
  const r=route.request(),url=new URL(r.url())
  if(url.origin===origin){
    if(r.method()==='GET')return route.continue()
    if(allow&&r.method()==='POST'&&url.pathname==='/api/games'){
      const draft=r.postDataJSON()?.draft
      if(!draft?.prompt&&JSON.stringify(draft?.config?.creative)===allow){
        allow=undefined
        return route.continue()
      }
    }
  }
  report.unexpected++
  return route.abort()
})
try{
  await api('/api/signup',creator)
  assert.equal((await api('/api/session')).username,creator.username)
  for(const game of games){
    assert(/^[a-z]+$/.test(game.name))
    const file=dir+game.name+'.jotcade.json'
    const project=JSON.parse(readFileSync(file,'utf8'))
    assert.equal(project.memory,'')
    assert.equal(project.title,game.title)
    const save=game.tag!=='starter'&&!report.copies.includes(game.format)
    if(!new URL(page.url()).searchParams.has('mode'))await page.goto('/studio?mode=creative')
    await page.locator('.project-import button').first().waitFor()
    await page.locator('.project-import input[type=file]').first().setInputFiles(file)
    const dialog=page.getByRole('dialog',{name:'Import project'})
    await dialog.waitFor({timeout:9000})
    assert((await dialog.textContent()).includes(game.title))
    report.imports.push(game.name)
    if(!save){
      await dialog.getByRole('button',{name:'Cancel'}).click()
      await dialog.waitFor({state:'hidden'})
      continue
    }
    allow=JSON.stringify(project)
    await dialog.getByRole('button',{name:/Save private/}).click()
    await page.waitForURL(/\/studio\/[a-f0-9-]{36}$/)
    const {game:copy}=await api('/api/games/'+new URL(page.url()).pathname.split('/').at(-1))
    assert.equal(copy.version,1)
    assert(!copy.live)
    assert.deepEqual(copy.config.creative,project)
    await page.getByRole('button',{name:'Play preview'}).click()
    await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>3)
    assert(Number(await page.getByTestId('free-play').getAttribute('data-draw-calls'))>0)
    report.copies.push(game.format)
  }
  assert.equal(report.unexpected,0)
  assert.equal(report.errors,0)
  assert.equal(report.copies.length,2)
}finally{
  try{
    if(report.created){
      assert.equal((await api('/api/session')).username,creator.username)
      await api('/api/account/delete',{password:creator.password})
      report.removed=true
    }
  }finally{
    writeFileSync('local-report/quality/import-check.json',JSON.stringify(report,null,2))
    console.log(JSON.stringify(report))
    await browser.close()
  }
}
