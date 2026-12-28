// node --test scripts/studio-benchmark.test.mjs
// Run the two CLI entry points without importing either into the test process.
// Browser, server, login, ledger and all mutating I/O are in-memory fixtures.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as crypto from 'node:crypto'
import {matrix} from './studio-prompts.mjs'
import {matrix as fresh} from './studio-prompts76.mjs'
import {summarize} from './studio-benchmark.mjs'
import {chooseQuickBuild} from './studio-controls.mjs'

const ids=Object.keys(matrix)
const hash=id=>crypto.createHash('sha256').update(JSON.stringify(matrix[id])).digest('hex')
const dir='local-report/quality/'
const ledger=tag=>dir+'matrix-'+tag+'-trials.json'
const origin='https://staging.jotcade.com'
const prefix=['--metered-staging','trial']
const runArgs=(n=1)=>[...prefix,String(n),'1']
const report=dir+'benchmark75.html'

function memory(){
  const files=new Map(),reads=[],writes=[]
  const path=x=>x instanceof URL?x.pathname.slice(1):x
  const fs={
    existsSync:x=>files.has(path(x)),
    mkdirSync:x=>assert.equal(x,dir),
    readFileSync(x){
      reads.push(path(x))
      assert(files.has(path(x)),'Unexpected read '+path(x))
      return files.get(path(x))
    },
    writeFileSync(x,data,opt){
      const file=path(x)
      assert(file.startsWith(dir))
      if(opt?.flag==='wx')assert(!files.has(file),'Exclusive file exists')
      writes.push([file,opt?.flag])
      files.set(file,data)
    },
    renameSync(from,to){
      assert.equal(from,to+'.tmp')
      files.set(to,files.get(from))
      files.delete(from)
    }
  }
  return {files,reads,writes,fs,put:(k,v)=>files.set(k,JSON.stringify(v)),get:k=>JSON.parse(files.get(k))}
}

// Bind the CLI's static imports to an allowlist. Unexpected imports, globals or
// file reads must fail rather than reaching live credentials or a network client.
async function run(script,args,mem,mocks={}){
  const imports={'node:assert/strict':assert,'node:crypto':crypto,'node:fs':mem.fs,playwright:{},vite:{},
    './studio-controls.mjs':{chooseQuickBuild},
    './studio-prompts.mjs':{matrix},'./studio-prompts76.mjs':{matrix:fresh},'./studio-benchmark.mjs':{summarize},...mocks}
  const source=readFileSync(new URL('./'+script,import.meta.url),'utf8')
    .replace(/^import ([\w,{} ]+) from ('[^']+')$/gm,(_,bindings,id)=>'const '+bindings.replace(/ +as +/g,':')+'=load('+id+')')
    .replace("import('./studio-prompts76.mjs')","load('./studio-prompts76.mjs')")
    .replaceAll('import.meta.url','moduleURL')
  const process={argv:['node',script,...args],on:event=>assert.equal(event,'SIGINT'),exitCode:0}
  await runInNewContext('(async()=>{\n'+source+'\n})()',{
    process,URL,moduleURL:'file:///scripts/'+script,console:{log(){}},setTimeout:fn=>fn(),
    load:name=>{if(!Object.hasOwn(imports,name))throw Error('Unexpected import '+name);return imports[name]},
  },{filename:script})
  return process.exitCode
}

test('batch rejects missing consent, unsafe tags, out-of-range budgets and invalid selections before reading a login',async()=>{
  for(const args of [
    ['--first76-staging','custom','100'],['--first76-staging','first76','99'],
    ['--first76-staging','first76','100','1','regular-01'],['--metered-staging','first76','100'],
    [],['--staging','trial','1'],['--metered-staging','../live','1'],['--metered-staging','abcdefghijklm','1'],
    ...['0','-1','1.25','101','NaN'].map(n=>runArgs(n)),...[0,6,1.3].map(n=>[...prefix,'1',String(n)]),
    [...runArgs(2),ids[0]],[...runArgs(2),ids[0]+','+ids[0]],[...runArgs(),'loop-0-0']
  ]){
    const mem=memory()
    await assert.rejects(run('studio-batch.mjs',args,mem),{code:'ERR_ASSERTION'})
    assert.deepEqual(mem.reads,[])
    assert.deepEqual(mem.writes,[])
  }
})

test('the fresh cohort can resume a completed run without sending a single extra request',async()=>{
  const mem=memory()
  mem.put('.dev.vars.staging-login.txt',{})
  for(const [id,g] of Object.entries(fresh)){
    const hash=crypto.createHash('sha256').update(JSON.stringify(g)).digest('hex')
    mem.put(dir+id+'-first76.json',{id,tag:'first76',submitted:true,removed:true,ok:false,hash,status:422,stage:'generation'})
    mem.put(dir+id+'-first76.attempt',123)
  }
  const {mocks,builds}=batch({mem})
  assert.equal(await run('studio-batch.mjs',['--first76-staging','first76','100'],mem,mocks),1)
  const r=mem.get(dir+'matrix-first76-trials.json')
  assert.equal(r.total,100)
  assert.equal(r.byDifficulty.complex.total,50)
  assert.equal(r.byDifficulty.regular.total,50)
  assert.equal(r.passed,0)
  assert.equal(builds.length,0)
})

test('a changed manifest, an unresolved attempt or incomplete cleanup prevents replay before login',async()=>{
  const id=ids[0],file=dir+id+'-trial',manifest=dir+'matrix-trial-manifest.json'
  for(const [key,value,pattern] of [
    [manifest,[[id,'stale']],/equal/],[file+'.attempt','1',/Unconfirmed metering/],
    ...[{hash:'stale'},{removed:false},{submitted:false}].map(patch=>[file+'.json',{hash:hash(id),removed:true,submitted:true,...patch},/incomplete trial/])
  ]){
    const mem=memory()
    mem.put(manifest,[[id,hash(id)]])
    mem.put(key,value)
    await assert.rejects(run('studio-batch.mjs',runArgs(),mem),pattern)
    assert(mem.reads.every(x=>x.startsWith(dir)))
    assert.deepEqual(mem.writes,[])
  }
})

// A stub browser probes the registered route handler before and after the
// permitted request. It cannot make requests, even if a route is continued.
function batch({statuses=[422],costMicros=125,unlimited=true,wrongOwner=false,mem=memory(),game={},nonFlat=true,edits=10}={}){
  let username,route,index=0
  const calls=[],routes=[],builds=[]
  const gameId='00000000-0000-0000-0000-000000000001'
  mem.put('.dev.vars.staging-login.txt',{})
  const request={
    async fetch(path,opt){
      calls.push(path)
      assert.equal(opt.maxRetries,0)
      assert.equal(opt.maxRedirects,0)
      assert.equal(opt.headers.Origin,origin)
      if(path==='/api/signup')username=opt.data.username
      if(path==='/api/games/'+gameId){
        const config={creative:{format:matrix[builds.at(-1)].format}}
        return {ok:()=>true,status:()=>200,json:()=>({game:{live:false,version:1,config,...game}})}
      }
      const owner=wrongOwner&&index>0?'changed':username
      return {ok:()=>true,status:()=>200,json:()=>({username:owner,enabled:true,unlimited})}
    }
  }
  async function probe(url,body,method='POST'){
    let verdict
    await route({request:()=>({url:()=>url,method:()=>method,postDataJSON:()=>body}),
      continue:()=>{verdict='allowed'},abort:()=>{verdict='denied'}})
    routes.push(verdict)
  }
  const context={request,close:async()=>{},newPage:async()=>({
    setDefaultTimeout(){},on(){},route:async(_,cb)=>{route=cb},goto:async()=>{},close:async()=>{},
    getByRole:()=>({fill:async()=>{},click:async()=>{}}),
    url:()=>origin+'/studio/'+gameId,waitForURL:async()=>{},waitForFunction:async()=>{},
    getByTestId:id=>id==='quick-build'?{isVisible:async()=>true,click:async()=>{}}:
      id==='use-developer'?{waitFor:async()=>{}}:{getAttribute:async()=>'1',screenshot:async()=>null},
    async waitForResponse(){
      const id=ids[index],{prompt,format}=matrix[id],url=origin+'/api/preview'
      const body={dimension:'creative',prompt,format,chat:{action:'build',after:0}}
      await probe('https://other.invalid/api/preview',body)
      await probe(origin+'/api/games',body)
      for(const patch of [{prompt:'other'},{format:'none'},{dimension:'other'},{projectId:'existing'},{chat:{action:'build',after:1}},{chat:{action:'chat',after:0}}])await probe(url,{...body,...patch})
      await probe(url,body)
      builds.push(id)
      await probe(url,body)
      await probe(origin+'/api/games',body)
      await probe(origin+'/api/games',body)
      await probe(origin+'/api/publish',body)
      const status=statuses[index++%statuses.length]
      if(!status)throw Error('Interrupted')
      const result=status===200?{config:{creative:{format}}}:{code:'rules',diagnostic:'playtest_trigger'}
      return {status:()=>status,ok:()=>status===200,json:()=>({receipt:{costMicros,tokens:17},...result})}
    },
  })}
  const browser={close:async()=>{},newContext:async opt=>{
    assert.equal(opt.baseURL,origin)
    assert.equal(opt.httpCredentials.origin,origin)
    assert.equal(opt.serviceWorkers,'block')
    return context
  }}
  const server={close:async()=>{},ssrLoadModule:async()=>({
    inputs:()=>[1],prepareCreative:()=>({body:'valid'}),
    runLab:()=>({rows:[{passed:true}]}),createFree:()=>({frame:()=>({commands:[1]})}),
    playScenarios:(_project,tests)=>tests.map(t=>({status:t.expect,finalPoints:t.finalScore,result:'matched'})),
    turnBody:(_id,_after,_action,prompt)=>({dimension:'creative',format:Object.values(matrix).find(x=>x.prompt===prompt).format}),
  })}
  const benchmark={summarize,inspectFrame:async()=>({nonFlat}),editTrack:async()=>({passed:edits})}
  const mocks={playwright:{chromium:{launch:async()=>browser}},vite:{createServer:async()=>server},'./studio-benchmark.mjs':benchmark}
  return {mem,calls,builds,routes,mocks,execute:n=>run('studio-batch.mjs',runArgs(n),mem,mocks)}
}

test('only one exact build and one private save can pass each route, and a completed ledger is not charged on resume',async()=>{
  const b=batch({statuses:[422,422,422,429]})
  assert.equal(await b.execute(5),2)
  assert.deepEqual(b.builds,ids.slice(0,4))
  assert.deepEqual(b.routes,Array(4).fill([...Array(8).fill('denied'),'allowed','denied','allowed','denied','denied']).flat())
  assert.deepEqual(b.mem.writes.filter(([p])=>p.endsWith('.attempt')),b.builds.map(id=>[dir+id+'-trial.attempt','wx']))
  const result=b.mem.get(ledger('trial'))
  assert.equal(result.total,4)
  assert.equal(result.removed,4)
  assert.equal(result.payable.estimatedCostMicros,500)
  assert.equal(b.calls.at(-1),'/api/account/delete')

  const complete=batch()
  assert.equal(await complete.execute(2),1)
  const resume=batch({mem:complete.mem})
  assert.equal(await resume.execute(2),1)
  assert.deepEqual(resume.calls,[])
  assert.deepEqual(resume.builds,[])
  assert.equal(resume.mem.get(ledger('trial')).total,2)
})

test('workers require the staging test mode, stop on uncertain delivery and refuse deletion after a session change',async()=>{
  const locked=batch({unlimited:false})
  assert.equal(await locked.execute(2),2)
  assert.deepEqual(locked.builds,[])
  assert.equal(locked.calls.at(-1),'/api/account/delete')
  for(const status of [null,401,500,502,504]){
    const b=batch({statuses:[status]})
    assert.equal(await b.execute(2),2)
    assert.deepEqual(b.builds,[ids[0]])
    if(!status)assert.equal(b.mem.get(ledger('trial')).payable.unknown,1)
  }
  const unknown=batch({costMicros:null})
  assert.equal(await unknown.execute(2),2)
  assert.deepEqual(unknown.builds,[ids[0]])
  assert.equal(unknown.mem.get(ledger('trial')).payable.unknown,1)
  const changed=batch({wrongOwner:true})
  assert.equal(await changed.execute(),2)
  assert(!changed.calls.includes('/api/account/delete'))
  assert.equal(changed.mem.get(ledger('trial')).removed,0)
})

test('a worker is bounded at 45 attempts and exposes the unfinished queue',async()=>{
  const b=batch()
  assert.equal(await b.execute(100),2)
  assert.equal(b.builds.length,45)
  assert.equal(new Set(b.builds).size,45)
  assert.equal(b.mem.get(ledger('trial')).planned,100)
})

test('a 200 response requires the exact private draft, a visible frame and all ten edits',async()=>{
  for(const [options,expected] of [
    [{},'complete'],[{game:{live:true}},'save'],[{game:{version:2}},'save'],
    [{game:{config:{creative:{format:'modified'}}}},'save'],
    [{nonFlat:false},'independent checks'],[{edits:9},'serial edits']
  ]){
    const b=batch({statuses:[200],...options})
    const exit=await b.execute()
    const [row]=b.mem.get(ledger('trial')).trials
    assert.equal(row.stage,expected)
    assert.equal(row.ok,expected==='complete')
    assert.equal(exit,row.ok?0:1)
    assert(row.removed)
    assert.equal(b.calls.at(-1),'/api/account/delete')
    if(row.ok)assert.equal(row.checks.length,4)
  }
})

function trial(tag,id,ok=true,patch={}){
  const {tests,format,prompt}=matrix[id]
  const outcome=ok?{stage:'complete',status:200,saved:true,playableMs:1500,frame:{nonFlat:true,contrast:40,bins:180},
    local:{passed:2,total:2},track:{passed:10,expected:10},
    checks:tests.map(([actions,expect,score])=>({actions,expect,score,actual:expect,observed:score,pass:true})),
  }:{stage:'generation',status:422,diagnostic:'playtest_trigger'}
  return {tag,id,ok,hash:hash(id),format,language:prompt.startsWith('Creează')?'ro':'en',pageErrors:0,
    submitted:true,removed:true,costMicros:10000,tokens:100,...outcome,...patch}
}

// Execute the generated inline code as well as the generator. Only the DOM
// fields used by the filters, totals and case dialog are needed here.
async function snapshot(groups,png){
  const mem=memory()
  for(const [tag,trials] of Object.entries(groups))mem.put(ledger(tag),{trials})
  if(png)mem.files.set(dir+png,'fixture')
  await run('studio-results.mjs',Object.keys(groups),mem)
  assert.deepEqual(mem.writes,[[report,undefined]])
  const html=mem.files.get(report),fields={}
  const document={querySelectorAll:()=>[],getElementById:id=>fields[id]??={
    value:'',innerHTML:'',showModal(){},insertAdjacentHTML(_,text){this.innerHTML+=text},
  }}
  const code=html.match(/<script>([\s\S]*?)<\/script>/)[1]
  const state=runInNewContext(code+'\n;({batches,render,showById:id=>show(cases.find(c=>c.id===id))})',{document})
  return {...state,fields,html}
}

test('report rejects repeated tags and out-of-scope paths before reading any ledger',async()=>{
  for(const args of [['trial','trial'],['trial','../other'],[''],['abc/def']]){
    const mem=memory()
    await assert.rejects(run('studio-results.mjs',args,mem),/unique batch tags/)
    assert.deepEqual(mem.reads,[])
    assert.deepEqual(mem.writes,[])
  }
})

test('100 prompts stay bounded to 100 results after two retests, with separate spend and exact baseline deltas',async()=>{
  const base=ids.map((id,i)=>trial('base',id,i!==0,{playableMs:i?i*1000:null}))
  const retry=[trial('retry',ids[0]),trial('retry',ids[1],false)]
  const last=[trial('last',ids[0]),trial('last',ids[1])]
  const {fields,batches,render}=await snapshot({base,retry,last})
  assert.equal(batches[0].summary.passed,99)
  assert.equal(batches[0].summary.requirements.matched,396)
  assert.equal(batches[0].summary.timeToPlayableMs.p50,50000)
  assert.equal(batches[0].summary.timeToPlayableMs.p95,95000)
  assert.equal(batches[0].summary.privateEditTracks.verifiedTen,99)
  assert.equal(batches[0].summary.frames.nonFlat,99)
  const summary=fields.totals.innerHTML
  assert.match(summary,/>99 \/ 100</)
  assert.match(summary,/Retestare 1 · retry.*Reușite 1\/2.*1 recuperare.*1 regresie/)
  assert.match(summary,/Retestare 2 · last.*Reușite 2\/2.*1 recuperare.*0 regresii.*1 fără schimbări/)
  assert.match(fields.budget.innerHTML,/1,040000 USD.*104 prompturi trimise/)
  assert.equal((fields.matrix.innerHTML.match(/data-id=/g)||[]).length,100)
  for(const [value,count] of [['fail',1],['pass',99],['retested',2],['Recuperat',1],['Regresie',1]]){
    fields.status.value=value
    render()
    assert.equal(fields.count.textContent,count+' din 100')
  }
})

test('partial and unmatched receipts cannot manufacture wins, free calls or false retest pairs',async()=>{
  const base=[
    trial('base',ids[0],false,{costMicros:null,tokens:null}),
    trial('base',ids[1],true,{submitted:false}),
    trial('base',ids[2],true,{hash:'old'}),
    trial('base',ids[3],true,{tag:'other'}),
    trial('base',ids[4]),trial('base',ids[4]),
    trial('base',ids[5],true,{checks:[]}),
    trial('base',ids[6],true,{format:'other'}),
    trial('base',ids[7],true,{track:{passed:9}}),
  ]
  const retry=[trial('retry',ids[1],true,{costMicros:-1}),trial('retry',ids[2],true,{costMicros:1.2})]
  const {fields,batches}=await snapshot({base,retry})
  assert.equal(batches[0].summary.total,1)
  assert.equal(batches[0].summary.passed,0)
  assert.equal(batches[0].unknown,7)
  assert.equal(batches[0].unsent,1)
  assert.match(fields.totals.innerHTML,/0 recuperări.*0 regresii.*2 fără pereche/)
  assert.match(fields.budget.innerHTML,/0,070000 USD · 3 fără estimare/)
  assert.equal((fields.matrix.innerHTML.match(/class="cell unknown"/g)||[]).length,99)
  const missing=await snapshot({empty:[trial('empty',ids[0],false,{costMicros:null})]})
  assert.match(missing.fields.budget.innerHTML,/Cost necunoscut/)
  assert.doesNotMatch(missing.html,/NaN|Infinity|0,000000 USD/)
})

test('report exports canonical prompts and local frame links but no free text, session details or provider payloads',async()=>{
  const privateText='private-fixture</script><script>private-fixture'
  const base=[trial('base',ids[0],true,{username:privateText,detail:privateText,diagnostic:privateText,code:privateText,
    local:{total:1,passed:1,notes:[privateText]},screenshot:'https://other.invalid/frame.png',prompt:privateText})]
  const image=ids[0]+'-base.png'
  const {html,fields,showById}=await snapshot({base},image)
  assert.doesNotMatch(html,/private-fixture|other\.invalid|https?:\/\//)
  showById(ids[0])
  assert.equal(fields.prompt.textContent,matrix[ids[0]].prompt)
  assert(fields.runs.innerHTML.includes('href="'+image+'"'))
  assert.equal((fields.runs.innerHTML.match(/class="check"/g)||[]).length,4)
  showById(ids[1])
  assert.match(fields.runs.innerHTML,/Rezultat necunoscut/)
  assert.doesNotMatch(fields.runs.innerHTML,/href=/)
})
