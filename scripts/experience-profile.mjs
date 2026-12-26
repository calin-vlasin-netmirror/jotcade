// Capture repeatable, read-only lab samples and bundle cost for the deployed
// version of Jotcade. This does not claim to measure field UX percentiles.
import {chromium} from 'playwright'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {strict as assert} from 'node:assert'

const origin='https://staging.jotcade.com'
const base='local-report/experience'
const id=process.argv[2]
if(!id||!/^[a-z0-9-]{1,30}$/.test(id))throw Error('Give the sample a short name.')
const httpCredentials={...JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8')),origin,send:'always'}
const shell=readFileSync('dist-staging/index.html','utf8').match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1]
assert(shell)
mkdirSync(base,{recursive:true})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const samples=[]
try{
  for(const [route,path] of [['home','/'],['discover','/explore'],['studio','/studio'],['play','/play/rooftop-rush'],['playground','/try'],['pearl','/try#pearl']]){
    for(const width of [390,1440]){
      const context=await browser.newContext({viewport:{width,height:width<800?844:920},baseURL:origin,httpCredentials,serviceWorkers:'block'})
      const page=await context.newPage()
      await page.addInitScript(()=>{
        window.samples={lcp:0,shift:0,blocking:0}
        for(const type of ['largest-contentful-paint','layout-shift','longtask']){
          if(!PerformanceObserver.supportedEntryTypes.includes(type))continue
          new PerformanceObserver(entries=>{
            for(const entry of entries.getEntries()){
              if(type==='layout-shift'&&!entry.hadRecentInput)window.samples.shift+=entry.value
              if(type==='largest-contentful-paint')window.samples.lcp=entry.startTime
              if(type==='longtask')window.samples.blocking+=Math.max(0,entry.duration-50)
            }
          }).observe({type,buffered:true})
        }
      })
      const errors=[]
      page.on('response',res=>{
        const url=new URL(res.url())
        if(url.origin===origin&&res.status()>=400&&url.pathname.startsWith('/assets/'))
          errors.push(url.pathname+' '+res.status())
      })
      page.on('pageerror',()=>errors.push('pageerror'))
      await page.route('**/*',request=>{
        const r=request.request()
        const url=new URL(r.url())
        const feed=url.pathname==='/api/player/discover'&&r.method()==='POST'&&r.postData()===JSON.stringify({action:'feed'})
        if(url.origin!==origin||(r.method()!=='GET'&&!feed))return request.abort()
        return request.continue()
      })
      const doc=await page.goto(path,{timeout:55000})
      assert.equal(doc.status(),200)
      if(route==='playground'||route==='pearl')await page.getByRole('button',{name:'Play your version'}).waitFor()
      await page.waitForFunction(()=>document.querySelector('#root')?.childElementCount>0)
      await page.evaluate(()=>document.fonts.ready)
      await page.waitForLoadState('networkidle',{timeout:9000}).catch(()=>{})
      await page.waitForTimeout(350)
      const broken=await page.evaluate(()=>Array.from(document.images).filter(i=>i.complete&&i.currentSrc&&!i.naturalWidth).map(i=>new URL(i.currentSrc).pathname))
      errors.push(...broken)
      if((await page.locator('body').innerText()).includes('Connection lost.'))errors.push('Connection lost')
      if(errors.length)console.warn('Page check errors',route,width,errors)
      const stats=await page.evaluate(()=>{
        const resources=performance.getEntriesByType('resource')
        const assets=resources.map(r=>new URL(r.name).pathname).filter(p=>p.startsWith('/assets/'))
        return {overflow:Math.max(0,document.documentElement.scrollWidth-window.innerWidth),
          lcpMs:Math.round(window.samples.lcp),layoutShift:+window.samples.shift.toFixed(4),
          longTaskExcessMs:Math.round(window.samples.blocking),resources:resources.length,
          transferred:resources.reduce((n,r)=>n+r.transferSize,0),assets:[...new Set(assets)]}
      })
      if(process.argv.includes('--resources')){
        const files=await page.evaluate(()=>performance.getEntriesByType('resource')
          .map(r=>[new URL(r.name).pathname,r.transferSize]).filter(([p])=>/^\/(assets|brand|art)\//.test(p))
          .sort((a,b)=>b[1]-a[1]))
        writeFileSync(base+'/'+id+'-'+route+'-'+width+'-files.json',JSON.stringify(files,null,2))
      }
      const {assets,...metrics}=stats
      assert(assets.includes(shell),'Report must match the deployed bundle')
      const scripts=assets.filter(a=>/^\/assets\/[\w.-]+\.js$/.test(a)).map(a=>readFileSync('dist-staging'+a))
      const result={route,width,...metrics,errors:errors.length,scripts:scripts.length,
        jsBytes:scripts.reduce((n,s)=>n+s.length,0),jsGzip:scripts.reduce((n,s)=>n+gzipSync(s).length,0)}
      samples.push(result)
      console.log(route,width,JSON.stringify(result))
      await page.screenshot({path:base+'/'+id+'-'+route+'-'+width+'.png'})
      await context.close()
    }
  }
}finally{
  await browser.close()
  writeFileSync(base+'/'+id+'.json',JSON.stringify({shell,samples},null,2))
}
assert(samples.every(s=>!s.errors&&s.overflow<=1),'Page errors or overflow found. See the report.')
if(process.argv.includes('--budget')){
  assert(samples.filter(s=>['playground','pearl'].includes(s.route)).every(s=>s.jsGzip<200000),'Remix view exceeds 200 kB gzip script budget.')
  assert(samples.filter(s=>['home','discover'].includes(s.route)).every(s=>s.jsGzip<180000),'Public route exceeds 180 kB gzip script budget.')
  assert(samples.filter(s=>s.route==='studio').every(s=>s.layoutShift<.1&&s.jsGzip<180000),'Sign-in view shifts or exceeds its script budget.')
  assert(samples.filter(s=>['home','discover'].includes(s.route)).every(s=>s.transferred<1100000),'Public discovery transfer exceeds 1.1 MB.')
}
