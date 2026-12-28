// Local only. What happens to a contest when things go wrong: lost answers,
// expired rounds, a second tab, closing time, takedowns and strict frames.
// Ephemeral SQLite workers. No generation, external hosts or real accounts.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const from=process.argv.find(a=>a.startsWith('--build='))?.slice(8)
const issues=[],shots='.tmp/contest-edges/'
mkdirSync(shots,{recursive:true})
const {local,origin,login}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues,
  from?{siteBundle:from+'/worker/site.js',assetDirectory:from+'/dist'}:{})
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)
const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader']}).catch(async e=>{await local.dispose();throw e})
async function visitor(name,{width=1280,height=900,credentials=false,...more}={}){
  const c=await browser.newContext({baseURL:origin,viewport:{width,height},isMobile:width<500,hasTouch:width<500,locale:'en-GB',
    ignoreHTTPSErrors:true,serviceWorkers:'block',...(credentials&&{httpCredentials:{...login,origin,send:'always'}}),...more})
  await c.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.fallback()
    issues.push(name+' blocked external request to '+url.hostname)
    return route.abort()
  })
  const p=await c.newPage()
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>issues.push(name+': '+e.message))
  p.on('console',m=>{if(m.type()==='error'&&!/status of 40[0-9]|status of 500|ERR_FAILED|ERR_CONNECTION/.test(m.text()))issues.push(name+' console: '+m.text())})
  return {c,p,name}
}
async function creator(name){
  const v=await visitor(name,{credentials:true})
  v.post=async(path,data)=>{
    const r=await v.c.request.post('/api/'+path,{data,headers:{Origin:origin}}),body=await r.json()
    assert(r.ok(),path+' '+JSON.stringify(body))
    return body
  }
  await v.post('signup',{username:name+'_'+randomUUID().slice(0,6),password:randomUUID()})
  // Lanes ends after five seconds when nobody steers.
  v.open=async(more={},game={kind:'kit',spec:lanes})=>{
    const settings={name:'Quick Race',organiser:'Corner Bakery',language:'en',intro:'',prize:'A mug',rules:'The best score wins when the contest closes. One entry per person.',
      contact:'hello@example.com',privacy:'',accent:'#c1fb55',opens:Date.now()-3600000,closes:Date.now()+86400000,email:'none',marketing:'',age:0,buttonLabel:'',buttonUrl:'',board:true,winners:1,...more}
    const {contest}=await v.post('campaigns',{action:'save',settings,game})
    return (await v.post('campaigns',{action:'publish',id:contest.id,updated:contest.updated})).contest
  }
  v.entries=async id=>(await v.post('campaigns',{action:'results',id})).entries
  return v
}
const lanes={kit:'lanes',title:'Quick Race',brand:'Corner Bakery',look:'sunset',accent:'',level:'normal',seconds:60,goal:0,same:false,hero:'car',good:'coin',bad:'rock',questions:[]}
async function round(p){
  await p.locator('.free-player[data-phase=running]').waitFor()
  await p.getByTestId('free-play').click({position:{x:60,y:60}})
  await p.keyboard.press('Space')
}
const action=route=>{try{return route.request().postDataJSON()?.action}catch{return undefined}}
/** Answers one request of the given kind in another way and lets the rest through. */
async function once(p,name,handle){
  let done=false
  await p.route('**/api/c/*',async route=>{
    if(done||action(route)!==name)return route.fallback()
    done=true
    return handle(route)
  })
}
// The server does the work, but its answer never reaches the page.
const lose=async route=>{await route.fetch();await route.abort()}
const flows={
  async 'lost answers'(){
    const owner=await creator('lost'),contest=await owner.open()
    const {p}=await visitor('lost player',{width:390,height:844})
    await p.goto('/c/'+contest.slug)
    await p.getByRole('button',{name:'Play',exact:true}).click()
    await once(p,'finish',lose)
    await round(p)
    await p.getByRole('button',{name:'Try again'}).click()
    await p.getByRole('heading',{name:/^Save your score/}).waitFor()
    await p.getByLabel('Name shown on the leaderboard').fill('Ana')
    // A refused new round keeps the form and the typed name.
    await once(p,'start',route=>route.abort())
    await p.locator('.free-player').getByRole('button',{name:/again/i}).first().click()
    await p.getByText('Connection lost.',{exact:false}).waitFor()
    assert.equal(await p.getByLabel('Name shown on the leaderboard').inputValue(),'Ana')
    await p.getByText('I accept the contest rules.').click()
    await once(p,'join',lose)
    await p.getByRole('button',{name:'Enter the contest'}).click()
    await p.locator('.contest-join').getByText('Connection lost.',{exact:false}).waitFor()
    await p.getByRole('button',{name:'Enter the contest'}).click()
    await p.locator('.contest-me').getByText('Ana').waitFor()
    assert.equal((await owner.entries(contest.id)).length,1)
    // Taken down later: the page is gone, but the player can still remove the entry.
    await p.route('**/api/c/*',route=>route.request().method()==='GET'?route.fulfill({status:404,json:{error:'This contest is not available.'}}):route.fallback())
    await p.reload()
    await p.getByText('You can still remove your name',{exact:false}).waitFor()
    await p.screenshot({path:shots+'taken-down.png'})
    await p.getByRole('button',{name:'Remove my entry'}).click()
    await p.getByRole('button',{name:'Yes, remove'}).click()
    await p.getByText('Your entry was removed.').waitFor()
    assert.deepEqual(await owner.entries(contest.id),[])
  },
  async 'an expired round'(){
    const owner=await creator('expired'),contest=await owner.open()
    const {p}=await visitor('late player')
    await p.goto('/c/'+contest.slug)
    await p.getByRole('button',{name:'Play',exact:true}).click()
    await round(p)
    const form=p.locator('.contest-join')
    await form.getByLabel('Name shown on the leaderboard').fill('Bob')
    await form.getByText('I accept the contest rules.').click()
    await once(p,'join',route=>route.fulfill({status:403,json:{error:'Play a round before you enter.'}}))
    await form.getByRole('button').click()
    await p.getByText('Play a round before you enter.').waitFor()
    assert.equal(await form.count(),0)
    // The next round counts, although its score is not higher.
    await p.locator('.free-player').getByRole('button',{name:/again/i}).first().click()
    await round(p)
    await form.getByLabel('Name shown on the leaderboard').fill('Bob')
    await form.getByText('I accept the contest rules.').click()
    await form.getByRole('button').click()
    await p.locator('.contest-me').getByText('Bob').waitFor()
  },
  async 'opening and closing on time'(){
    const owner=await creator('clock'),contest=await owner.open()
    const {p}=await visitor('early player')
    const real=await (await owner.c.request.get('/api/c/'+contest.slug)).json()
    let loads=0
    await p.route('**/api/c/*',route=>{
      if(route.request().method()!=='GET')return route.fallback()
      const now=Date.now(),view=(status,opens,closes,board,players)=>route.fulfill({json:{...real,status,now,board,players,settings:{...real.settings,opens,closes}}})
      const old={name:'Old',score:5}
      // Opens after two seconds, but the first reload fails. Then it closes with a new leader.
      switch(loads++){
        case 0:return view('scheduled',now+1200,now+86400000,[],0)
        case 1:return route.abort()
        case 2:return view('live',now-1,now+1500,[old],1)
        default:return view('ended',now-9,now-1,[{name:'Winner',score:999},old],2)
      }
    })
    await p.goto('/c/'+contest.slug)
    await p.getByText('This contest has not started yet').waitFor()
    await p.getByRole('button',{name:'Play',exact:true}).waitFor({timeout:20000})
    await p.getByText('Final results are below.',{exact:false}).waitFor()
    await p.locator('.contest-board').getByText('Winner').waitFor()
    await p.getByText('2 players').waitFor()
  },
  async 'sharing from a strict frame and the poster language'(){
    const owner=await creator('frames'),contest=await owner.open({language:'ro',name:'Cursa rapidă'})
    const {c,p}=await visitor('phone in a frame',{width:390,height:844,permissions:['clipboard-write','clipboard-read']})
    await c.addInitScript(()=>{
      const drawn=window.__drawn=[]
      const real=CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText=function(text,...rest){drawn.push(text);return real.call(this,text,...rest)}
      navigator.share=()=>Promise.reject(new DOMException('Permission denied','NotAllowedError'))
    })
    await p.goto('/c/'+contest.slug)
    await p.getByRole('button',{name:'Distribuie'}).click()
    await p.getByText('Link copiat').waitFor()
    assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),origin+'/c/'+contest.slug)
    await p.waitForFunction(()=>window.__drawn.some(t=>/începi/.test(t)))
    assert(!(await p.evaluate(()=>window.__drawn)).some(t=>/to start/.test(t)),'The poster mixes languages')
  },
  async 'the editor keeps work and never saves twice'(){
    const {p,post,name}=await creator('editor')
    const dialogs=[]
    p.on('dialog',d=>{dialogs.push(d.type());return d.accept()})
    // Unfinished options stay on the format page next to the message.
    await p.goto('/kits/quiz')
    await p.getByLabel('Question 1, answer 1',{exact:true}).fill('')
    await p.getByRole('alert').waitFor()
    assert(await p.getByRole('button',{name:'Use in a contest'}).isDisabled())
    await p.goto('/campaigns/new?kit=quiz')
    const first=p.getByRole('group',{name:'Question 1',exact:true}).getByRole('textbox').first()
    await first.fill('What is our bakery called?')
    await p.getByLabel('Game to play').selectOption('kit:lanes')
    await p.getByLabel('Game to play').selectOption('kit:quiz')
    assert.equal(await first.inputValue(),'What is our bakery called?')
    await p.getByLabel('Contest name',{exact:true}).fill('Bakery Quiz')
    await p.getByLabel('Organiser',{exact:true}).fill('Corner Bakery')
    await p.getByLabel('Contact for players').fill('hello@example.com')
    await p.getByRole('button',{name:'Fill in a template'}).click()
    // Publishing fails once. The draft exists after that, and only once.
    let refused=false
    await p.route('**/api/campaigns',route=>{
      if(refused||action(route)!=='publish')return route.fallback()
      refused=true
      return route.abort()
    })
    await p.getByRole('button',{name:'Publish contest'}).click()
    await p.getByText('Your draft is saved.',{exact:false}).waitFor()
    assert.match(p.url(),/\/campaigns\/[a-f0-9-]{36}$/)
    await p.screenshot({path:shots+'editor-refused.png',fullPage:true})
    // Another tab changes the prize. This one must not publish it unseen.
    const id=p.url().split('/').pop(),{contest}=await post('campaigns',{action:'get',id})
    await post('campaigns',{action:'save',id,updated:contest.updated,settings:{...contest.settings,prize:'A car'},game:contest.game})
    await p.getByRole('button',{name:'Publish contest'}).click()
    await p.getByText('changed in another tab',{exact:false}).waitFor()
    await p.reload()
    assert.equal(await p.getByLabel('Prize (optional)').inputValue(),'A car')
    await p.getByRole('button',{name:'Publish contest'}).click()
    await p.getByRole('link',{name:'Open contest page'}).waitFor()
    assert.equal((await post('campaigns',{action:'list'})).contests.length,1)
    // The copy has other dates, and the rules name them.
    await p.getByRole('button',{name:'End contest now'}).click()
    await p.getByText('The contest is closed.').waitFor()
    await p.getByRole('button',{name:'Duplicate'}).click()
    await p.getByRole('button',{name:'Publish contest'}).waitFor()
    assert.equal(await p.getByText('The dates in the rules differ',{exact:false}).count(),0)
    await p.getByLabel('Rules players must accept').fill('2. Dates: from 1 May 2020 to 2 May 2020 (UTC time). The best score wins.')
    await p.getByRole('button',{name:'Use the contest dates'}).click()
    assert.match(await p.getByLabel('Rules players must accept').inputValue(),/^2\. Dates: from .* 20(?!20)\d\d/)
    assert.deepEqual(dialogs.filter(t=>t==='beforeunload'),[],name+' met a warning although everything was saved')
  },
  async 'signing in returns to the same page'(){
    const {p}=await visitor('signed out',{credentials:true})
    await p.route('**/api/auth/options',route=>route.fulfill({json:{google:true,email:false}}))
    for(const path of ['/campaigns/new?kit=quiz','/campaigns/new?licence='+randomUUID()]){
      await p.goto(path)
      const href=await p.getByRole('link',{name:/Google/}).getAttribute('href')
      assert.equal(new URL(href,origin).searchParams.get('return'),path)
    }
  },
}
let failed=0
try{
  // Independent accounts and pages, so the slow rounds run side by side.
  const list=Object.entries(flows)
  const results=await Promise.allSettled(list.map(([,run])=>run()))
  for(const [i,r] of results.entries())if(r.status==='rejected'){failed++;console.error('Failed: '+list[i][0]+'\n'+(r.reason?.stack??r.reason))}
  if(failed){
    let n=0
    for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:shots+'failure-'+n+++'.png',fullPage:true}).catch(()=>{})
  }
  assert.deepEqual(issues,[])
  assert.equal(failed,0)
  console.log('Contest edge cases passed: '+list.map(([name])=>name).join(', ')+'.')
}finally{
  await browser.close()
  await local.dispose()
}
