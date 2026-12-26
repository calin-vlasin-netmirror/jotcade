// Exercise the hosted build offline. Browser requests never leave the test.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {gzipSync} from 'node:zlib'
import {chromium} from 'playwright'

const directory=resolve(process.argv[2]??'dist-staging')
const origin='https://login.jotcade.test'
const browser=await chromium.launch()
const enabled={google:true,email:true}
async function check(width,path,options,expected=path){
  const context=await browser.newContext({baseURL:origin,serviceWorkers:'block',viewport:{width,height:width<800?844:920}})
  const page=await context.newPage()
  page.setDefaultTimeout(6000)
  const errors=[],scripts=new Set()
  let release,attempts=0
  const hold=new Promise(done=>{release=done})
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(()=>{
    window.shifts=[]
    new PerformanceObserver(list=>{
      for(const e of list.getEntries())if(!e.hadRecentInput){
        window.shifts.push({value:e.value,nodes:e.sources.map(s=>s.node?.className?.toString())})
      }
    }).observe({type:'layout-shift',buffered:true})
  })
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.origin!==origin||request.method()!=='GET'){
      errors.push(request.method()+' '+url.pathname)
      return route.abort()
    }
    if(url.pathname==='/api/session')return route.fulfill({json:{username:null}})
    if(url.pathname==='/api/app-releases')return route.fulfill({json:{releases:[]}})
    if(url.pathname==='/api/play/u/login-local'){
      await hold
      return route.fulfill({json:{game:{title:'Guest route',slug:'u/login-local',description:'Offline fixture',
        config:{player:'fox',scene:'rooftops',lighting:'sunset',jumpCount:1,speed:'normal',
          obstacles:'normal',collectible:'coin',pointsPerItem:10,durationSeconds:60,seed:42}}}})
    }
    if(url.pathname==='/api/auth/options'){
      await hold
      attempts++
      return !options&&attempts===1?route.fulfill({status:503,json:{}}):route.fulfill({json:options??enabled})
    }
    if(request.isNavigationRequest())return route.fulfill({path:resolve(directory,'index.html')})
    if(/^\/((?:assets|art)\/[a-zA-Z0-9._-]+|jotcade\.svg)$/.test(url.pathname)){
      if(url.pathname.endsWith('.js'))scripts.add(url.pathname)
      return route.fulfill({path:directory+url.pathname})
    }
    errors.push(url.pathname)
    return route.abort()
  })
  try{
    const guest=path.startsWith('/play/')
    const playerRequest=guest&&page.waitForRequest(/\/assets\/Player-[\w-]+\.js$/)
    await page.goto(path)
    if(guest){
      await playerRequest
      release()
      await page.getByRole('heading',{name:'Guest route'}).waitFor()
      await page.getByRole('button',{name:'Log in',exact:true}).first().click()
      await page.getByRole('link',{name:'Continue with Google'}).waitFor()
      assert.equal(await page.locator('.auth-google').getAttribute('href'),'/api/auth/google?return=%2Fdashboard')
      assert.deepEqual(errors,[])
      console.log('Guest game preloads player during pending lookup and opens player login')
      return
    }
    if(path==='/try')await page.getByRole('button',{name:'Sign in to save'}).click()
    const field=page.getByRole('textbox',{name:'Username'})
    await field.waitFor()
    await page.getByText('Loading sign-in options…').waitFor()
    await field.focus()
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(100)
    const initial=(await field.boundingBox()).y
    release()
    await page.getByText('Loading sign-in options…').waitFor({state:'hidden'})
    await page.waitForTimeout(150)
    const shift=await page.evaluate(()=>window.shifts)
    const bytes=[...scripts].reduce((sum,file)=>sum+gzipSync(readFileSync(directory+file)).length,0)
    const displacement=(await field.boundingBox()).y-initial
    const total=shift.reduce((n,s)=>n+s.value,0)
    console.log({width,path,options,bytes,displacement,total})
    assert.ok(Math.abs(displacement)<=1,'Auth controls moved while waiting for providers')
    assert.ok(await field.evaluate(input=>input===document.activeElement),'Focus lost during request')
    assert.ok(await page.getByRole('dialog',{name:'Welcome back'}).evaluate(el=>el.scrollWidth===el.clientWidth),'Login overflows')
    if(path!=='/try'){
      assert.ok(total<.02,'Unexpected shift '+JSON.stringify(shift))
      assert.ok(bytes<150000,'Unexpected login bundle growth')
      assert.deepEqual([...scripts].filter(file=>/\/(Player|Exchange|ChatStudio|Studio|MyGames)-/.test(file)),[])
    }
    const google=page.getByRole('link',{name:'Continue with Google'})
    assert.equal(await google.count(),Number(!!options?.google))
    assert.equal(await page.getByRole('button',{name:'Forgot password?'}).count(),Number(!!options?.email))
    if(!options){
      await field.fill('local_test')
      await page.getByRole('button',{name:'Try again'}).click()
      await google.waitFor()
      assert.equal(await field.inputValue(),'local_test')
      assert.equal(attempts,2)
    }
    if(!options||options.google)assert.equal(await google.getAttribute('href'),'/api/creator/google?return='+encodeURIComponent(expected))
    if(options?.email){
      await field.fill('creator@example.test')
      await page.getByRole('button',{name:'Forgot password?'}).click()
      assert.equal(await page.getByLabel('Email',{exact:true}).inputValue(),'creator@example.test')
      await page.getByRole('button',{name:'Back to log in'}).click()
      await page.getByRole('button',{name:/Need an account/}).click()
      await page.getByRole('button',{name:'Sign up with email'}).click()
      await page.getByRole('button',{name:'Send verification email'}).waitFor()
    }
    assert.deepEqual(errors,[])
  }finally{
    release()
    await context.close()
  }
}
try{
  await check(390,'/studio',enabled)
  await check(1440,'/studio?remix=cinder&release=3',enabled)
  await check(768,'/studio?template=rooftop-rush',enabled)
  await check(390,'/studio?next=https://example.test/',enabled,'/studio')
  await check(320,'/studio',{google:false,email:false})
  await check(320,'/studio',{google:false,email:true})
  await check(390,'/my-games',{google:true,email:false})
  await check(390,'/studio/new',null)
  await check(390,'/try',enabled)
  await check(390,'/play/u/login-local',enabled)
}finally{await browser.close()}
