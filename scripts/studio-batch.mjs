// Staging only. Bounded parallelism, fresh tab and thread per game, one private
// temporary account per worker. One request per prompt. The ledger refuses to
// repeat a billable attempt, even if the browser or the process dies mid-run.
import assert from 'node:assert/strict'
import {chooseQuickBuild} from './studio-controls.mjs'
import {randomUUID,createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {matrix as baseline} from './studio-prompts.mjs'
import {editTrack,inspectFrame,summarize} from './studio-benchmark.mjs'

const [consent,tag,amount,workers='4',selection]=process.argv.slice(2)
const fresh=consent==='--first76-staging'
assert((fresh||consent==='--metered-staging')&&/^[a-z0-9-]{1,12}$/.test(tag))
if(fresh)assert(tag==='first76'&&amount==='100'&&!selection,'One fixed cohort. No cherry-picking or retry tags.')
else assert(tag!=='first76')
const matrix=fresh?(await import('./studio-prompts76.mjs')).matrix:baseline
const count=Number(amount),parallel=Number(workers)
assert(Number.isInteger(count)&&count>0&&count<=100&&Number.isInteger(parallel)&&parallel>=1&&parallel<=5)
const origin='https://staging.jotcade.com'
const dir='local-report/quality/'
mkdirSync(dir,{recursive:true})
const keys=Object.keys(matrix)
const ids=selection?selection.split(','):keys.slice(0,count)
assert(ids.length===count&&ids.every(id=>Object.hasOwn(matrix,id))&&new Set(ids).size===count)
const prefix=dir+'matrix-'+tag,ledger=prefix+'-trials.json'
const file=(name)=>dir+name+'-'+tag
const digest=name=>createHash('sha256').update(JSON.stringify(matrix[name])).digest('hex')
function write(path,data){
  writeFileSync(path+'.tmp',JSON.stringify(data,null,2))
  renameSync(path+'.tmp',path)
}
const signature=ids.map(id=>[id,digest(id)])
const manifest=prefix+'-manifest.json'
if(existsSync(manifest))assert.deepEqual(JSON.parse(readFileSync(manifest)),signature)
else writeFileSync(manifest,JSON.stringify(signature),{flag:'wx'})
const trials=[],queue=[]
for(const name of ids){
  if(existsSync(file(name)+'.json')){
    const row=JSON.parse(readFileSync(file(name)+'.json','utf8'))
    assert(row.hash===digest(name)&&row.removed&&row.submitted,'Review incomplete trial '+name)
    trials.push(row)
  }else{
    assert(!existsSync(file(name)+'.attempt'),'Unconfirmed metering for '+name)
    queue.push(name)
  }
}
const session=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const server=await createServer({configFile:false,envDir:false,cacheDir:'.tmp/batch-'+tag,optimizeDeps:{noDiscovery:true,include:[]},logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null}})
let browser,halt=false,consecutiveUpstream=0,pauseUntil=0
const metrics=n=>Number.isSafeInteger(n)&&n>=0?n:null
const save=()=>write(ledger,{trials,...summarize(trials),planned:ids.length,
  removed:trials.filter(r=>r.removed).length,
  ...(fresh?{firstAttempt:true,byDifficulty:Object.fromEntries(['regular','complex'].map(type=>[type,summarize(trials.filter(t=>t.id.startsWith(type+'-')))]))}:{}),
  byLanguage:Object.fromEntries(['ro','en'].map(lang=>[lang,summarize(trials.filter(t=>t.language===lang))])),
  byFormat:Object.fromEntries(['2d','3d'].map(fmt=>[fmt,summarize(trials.filter(t=>t.format===fmt))]))})
process.on('SIGINT',()=>{halt=true})
try{
  const {playScenarios}=await server.ssrLoadModule('/server/creativeScenarios.ts')
  const {createFree}=await server.ssrLoadModule('/src/creative/free/game.ts')
  const {runLab}=await server.ssrLoadModule('/src/creative/lab.ts')
  const {turnBody}=await server.ssrLoadModule('/src/studioChat.ts')
  const {prepareCreative}=await server.ssrLoadModule('/server/creative.ts')
  const {inputs}=await server.ssrLoadModule('/src/creative/interactions.ts')
  assert.equal(keys.length,100)
  assert.equal(new Set(keys.map(id=>matrix[id].prompt)).size,100)
  for(const id of queue){
    const {prompt,format,tests}=matrix[id]
    const body=turnBody(randomUUID(),0,'build',prompt)
    assert(body.dimension==='creative'&&body.format===format&&tests.every(([actions])=>inputs(actions)?.length))
    assert(prepareCreative(prompt,undefined,[],format).body.length)
  }
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  async function worker(slot){
    await sleep(1250*slot)
    if(halt||!queue.length)return
    const account={username:'lab_'+randomUUID().replaceAll('-','').slice(0,12),password:randomUUID()}
    const context=await browser.newContext({baseURL:origin,httpCredentials:{...session,origin,send:'always'},serviceWorkers:'block',viewport:{width:1366,height:930}})
    const owned=[]
    let created=false
    async function api(path,data){
      const r=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
      assert(r.ok(),'HTTP '+r.status()+' '+path.split('/').slice(0,3).join('/'))
      if(path==='/api/signup')created=true
      return r.json()
    }
    try{
      await api('/api/signup',account)
      assert.equal((await api('/api/session')).username,account.username)
      const balance=await api('/api/preview')
      assert(balance.enabled&&balance.unlimited,'Staging test mode required')
      while(!halt&&queue.length&&owned.length<45){
        while(pauseUntil>Date.now()&&!halt)await sleep(pauseUntil-Date.now())
        if(halt||!queue.length)break
        const name=queue.shift()
        const {format,tests,prompt}=matrix[name]
        const path=file(name),language=matrix[name].language??(prompt.startsWith('Creează')?'ro':'en')
        const row={id:name,name,tag,format,language,hash:digest(name),submitted:false,removed:false,ok:false,created:true,pageErrors:0,stage:'routing'}
        const page=await context.newPage()
        let saving=false
        page.setDefaultTimeout(40000)
        page.on('pageerror',()=>row.pageErrors++)
        await page.route('**/*',route=>{
          const req=route.request(),url=new URL(req.url())
          if(url.origin!==origin)return route.abort()
          if(req.method()==='GET')return route.continue()
          if(req.method()==='POST'&&url.pathname==='/api/preview'&&!row.submitted){
            const body=req.postDataJSON()
            if(body.prompt===prompt&&body.dimension==='creative'&&body.format===format&&!body.projectId&&body.chat?.action==='build'&&body.chat.after===0){
              writeFileSync(path+'.attempt',String(Date.now()),{flag:'wx'})
              row.submitted=true
              return route.continue()
            }
          }
          if(req.method()==='POST'&&url.pathname==='/api/games'&&!saving&&row.submitted){saving=true;return route.continue()}
          return route.abort()
        })
        try{
          await page.goto('/studio',{waitUntil:'domcontentloaded'})
          await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(prompt)
          await chooseQuickBuild(page)
          const btn=name=>page.getByRole('button',{name,exact:true})
          const began=Date.now()
          const [res]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:170000}),btn('Generate game').click()])
          row.stage='generation'
          row.generationMs=Date.now()-began
          row.status=res.status()
          const body=await res.json()
          Object.assign(row,{costMicros:metrics(body.receipt?.costMicros),tokens:metrics(body.receipt?.tokens),repaired:typeof body.playtest?.repaired==='boolean'?body.playtest.repaired:null,
            ...(fresh&&body.playtest?{repairCount:metrics(body.playtest.repairCount),repairReason:['validation','prompt','simulation'].includes(body.playtest.repairReason)?body.playtest.repairReason:null}:{})})
          if(res.ok()||row.status===422)consecutiveUpstream=0
          if(!res.ok()){
            for(const k of ['code','diagnostic'])if(/^[a-z_]{1,60}$/.test(body[k]??''))row[k]=body[k]
            if(typeof body.error==='string')row.detail=body.error.slice(0,320)
            // The immutable first-attempt cohort counts upstream failures.
            // Never repeat that prompt. Back off on isolated failures, then
            // stop dispatch on a persistent outage or other unknown charges.
            if(fresh&&row.status===502&&(row.code==='provider'||(row.code==='incomplete'&&row.costMicros!==null))){
              pauseUntil=Date.now()+10000
              if(++consecutiveUpstream>=3)halt=true
            }else if(row.status!==422||row.costMicros===null)halt=true
            throw Error('Rejected')
          }
          if(row.costMicros===null)halt=true
          row.stage='save'
          const p=body.config?.creative
          assert(p?.format===format)
          write(path+'-game.json',p)
          await page.waitForURL(/\/studio\/[a-f0-9-]{36}$/, {waitUntil:'commit'})
          const own='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
          const {game}=await api(own)
          assert(!game.live&&game.version===1)
          assert.deepEqual(game.config.creative,p)
          row.saved=true
          row.stage='scenario replay'
          const mine=runLab({project:p,summary:true})
          row.local={source:mine.source,passed:mine.rows.filter(t=>t.passed).length,total:mine.rows.length,notes:mine.notes}
          row.systems=body.playtest?.combination?.mechanics?.length
          row.draws=createFree(p).frame().commands.length
          const evaluate=(project,[actions,expect,score])=>playScenarios(project,[{name,actions,expect,score:0,finalScore:score}])[0]
          row.trials=row.checks=tests.map(test=>{
            const [actions,expect,score]=test,run=evaluate(p,test)
            return {actions,expect,score,actual:run.status,observed:run.finalPoints,tick:run.ticks,pass:run.result==='matched'}
          })
          row.stage='render'
          await btn('Play preview').click()
          const canvas=page.getByTestId('free-play')
          await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>3)
          row.playableMs=Date.now()-began
          assert(Number(await canvas.getAttribute('data-draw-calls'))>0)
          row.frame=await inspectFrame(page,await canvas.screenshot({path:path+'.png'}))
          row.stage='independent checks'
          assert(row.frame.nonFlat&&row.pageErrors===0&&row.checks.every(c=>c.pass)&&mine.rows.every(r=>r.passed))
          row.stage='serial edits'
          row.track=await editTrack(server,p,next=>tests.every(t=>evaluate(next,t).result==='matched'))
          assert.equal(row.track.passed,10)
          row.stage='complete'
          row.ok=true
        }catch(e){
          row.failure=e.name
          row.line=e.stack?.split('\n').find(l=>l.includes('studio-batch.mjs:'))?.match(/mjs:(\d+)/)?.[1]
          if(!row.submitted||!row.status||(row.costMicros==null&&!(fresh&&row.status===502&&row.code==='provider'))||row.status===429||row.status===401)halt=true
        }finally{
          await page.close().catch(()=>{})
          trials.push(row);owned.push(row)
          write(path+'.json',row);save()
          console.log(trials.length,name,row.status,row.stage,row.costMicros??'unknown',row.diagnostic??'',row.line??'')
        }
      }
    }catch(e){halt=true;console.log('Paused worker',slot,e.name,e.message.slice(0,64))}
    finally{
      try{
        if(created){
          assert.equal((await api('/api/session')).username,account.username)
          await api('/api/account/delete',{password:account.password})
          for(const row of owned){row.removed=true;write(file(row.id)+'.json',row)}
          save()
          console.log('Removed test account',slot,owned.length)
        }
      }finally{await context.close()}
    }
  }
  const results=await Promise.allSettled(Array.from({length:Math.min(parallel,queue.length)},(_,i)=>worker(i)))
  save()
  console.log(JSON.stringify(summarize(trials)))
  if(halt||queue.length||results.some(r=>r.status==='rejected')||trials.some(t=>!t.removed))process.exitCode=2
  else if(trials.some(t=>!t.ok))process.exitCode=1
}finally{await browser?.close();await server.close()}
