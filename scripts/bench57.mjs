// Paid opt-in only. One start per held-out brief. A write-ahead ticket
// prevents a second submission after a crash or a lost response.
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {request} from 'playwright'
import {matrix as prior} from './studio-prompts76.mjs'
import {matrix as baseline} from './studio-prompts.mjs'
import {verifiedSteps} from './verified-steps.mjs'

const [option]=process.argv.slice(2)
assert(process.argv.length===3&&['--validate','--metered-staging'].includes(option))
const origin='https://staging.jotcade.com'
import {benchmarkPaths} from './bench57-paths.mjs'
const {root,previousRoot,rerun}=benchmarkPaths()
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const canonical=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim()
const seen=new Set([...Object.values(prior),...Object.values(baseline)].map(t=>canonical(t.prompt)))
const pool=['2d','3d'].map(d=>{
  const list=read('scripts/bench57-'+d+'.json')
  assert.equal(list.length,50)
  for(const [i,t] of list.entries()){
    assert.equal(t.id,d+'-'+String(i+1).padStart(2,'0'))
    assert.equal(t.dimension,d)
    assert.equal(t.complex,i%2===1,t.id)
    assert.equal(t.lang,i<30?'ro':'en',t.id)
    assert(t.prompt.trim()===t.prompt&&t.prompt.toLowerCase().includes(d)&&t.genre&&t.prompt.length<2400,t.id)
    const unique=canonical(t.prompt)
    assert(!seen.has(unique),'Repeated prompt '+t.id)
    seen.add(unique)
  }
  return list
})
// Interleave language, dimension and difficulty using a fixed order.
const cases=[]
for(let n=0;n<25;n++){
  const i=2*((n*7)%25)
  cases.push(pool[0][i],pool[1][i+1],pool[1][i],pool[0][i+1])
}
const digest=createHash('sha256').update(JSON.stringify(cases)).digest('hex')
if(rerun){
  const previous=read(previousRoot+'/manifest.json')
  assert.equal(digest,'4467f11f8382dff6c38190e1c6628760d99e6a627dc0b2ddade9008d6572811d')
  assert.equal(previous.digest,digest)
  assert.deepEqual(previous.cases,cases)
}
console.log('Validated',cases.length,rerun?'identical briefs, SHA-256':'new briefs, SHA-256',digest)
if(option==='--validate')process.exit(0)

mkdirSync(root,{recursive:true})
const path=id=>root+'/'+id+'.json'
function write(file,value){
  writeFileSync(file+'.part',JSON.stringify(value,null,2))
  renameSync(file+'.part',file)
}
const auth=read('.dev.vars.staging-login.txt')
const context=()=>request.newContext({baseURL:origin,httpCredentials:{...auth,origin,send:'always'},
  extraHTTPHeaders:{Origin:origin},timeout:25000})
const lock=path('manifest')
if(!existsSync(lock))writeFileSync(lock,JSON.stringify({digest,started:new Date().toISOString(),origin,cases},null,2),{flag:'wx'})
assert.equal(read(lock).digest,digest,'Do not change this cohort during the run.')
const queue=cases.filter(t=>{
  if(!existsSync(path(t.id)))return true
  const row=read(path(t.id))
  assert(row.terminal&&row.removed&&row.prompt===t.prompt,'Reconcile the previous account and job before resuming '+t.id)
  return false
})
if(!queue.length){console.log('All prompts already tested');process.exit(0)}

async function api(ctx,url,data){
  const retryable=!data||['history','status'].includes(data.action)
  for(let n=0;;n++){
    let res
    try{
      res=await ctx.fetch(url,{method:data?'POST':'GET',data,maxRetries:0,maxRedirects:0})
      if(!res.ok())throw Object.assign(Error('HTTP '+res.status()),{status:res.status()})
      return await res.json()
    }catch(e){
      if(!retryable||n>=7||(e.status&&e.status!==429&&e.status<500))throw Error(e.status?'HTTP '+e.status:'Transport failure')
      await wait(Math.min(30000,2000*2**n))
    }finally{await res?.dispose()}
  }
}

let halt=false
async function run(slot){
  const ctx=await context()
  const account={username:'lab_'+randomUUID().replaceAll('-','').slice(0,12),password:randomUUID()}
  const owned=[]
  const act=(action,args)=>api(ctx,'/api/builds',{action,...args})
  let signed=false,active=false
  try{
    const preflight=await api(ctx,'/api/preview')
    assert(preflight.enabled&&preflight.unlimited,'Staging is not in open test mode.')
    const {releases}=await api(ctx,'/api/app-releases')
    const deployment=Object.fromEntries(['ai','site'].map(target=>[target,releases.find(r=>r.target===target)?.version]))
    console.log('Staging versions',slot,deployment)
    await api(ctx,'/api/signup',account)
    signed=true
    assert((await api(ctx,'/api/session')).username===account.username)
    assert.equal((await act('history')).recent.length,0)
    while(!halt&&queue.length&&owned.length<45){
      const t=queue.shift()
      const start=Date.now()
      const row={...t,slot,deployment,started:new Date(start).toISOString(),events:[],terminal:false,removed:false}
      const save=()=>write(path(t.id),row)
      writeFileSync(path(t.id),JSON.stringify(row),{flag:'wx'})
      owned.push(row)
      console.log('START',slot,t.id,row.started)
      active=true
      let job
      try{
        job=(await act('start',{mode:'autonomous',engine:'creative',format:'auto',autoRoute:true,prompt:t.prompt})).build
      }catch{
        // Resolve an ambiguous write by reading the account, never POST twice.
        await wait(6000)
        const recent=(await act('history')).recent
        if(recent[0])job=(await act('status',{id:recent[0].id})).build
      }
      assert(job?.id&&job.prompt===t.prompt&&job.mode==='autonomous','Missing or ambiguous job')
      for(;;){
        if(row.events.at(-1)?.seq!==job.seq){
          const {seq,status,index,phase,costMicros,automaticCostMicros,calls,unknown,version,verifiedVersion,playableVersion,
            repairs,progress,recovery,firstPlayable,verificationCalls=0}=job
          // These counts are cumulative. The cost at first play and the
          // verification calls already belong to the job's total receipt.
          row.events.push({seq,status,index,phase,calls,version,verifiedVersion,playableVersion,firstPlayable,
            verificationCalls,costMicros,automaticCostMicros,unknown,repairs,progress,recovery,ms:Date.now()-start})
          Object.assign(row,{status,index,phase,calls,version,verifiedVersion,costMicros,automaticCostMicros,unknown,repairs,
            mode:job.mode,firstPlayable,verificationCalls,
            engine:job.engine??job.design?.assembly??'creative',format:job.design?.format,steps:job.design?.steps.length,
            title:job.design?.title,goal:job.design?.steps?.at(-1)?.check,mechanics:job.design?.mechanics,
            milestones:job.milestones,error:job.error,review:job.review,elapsedMs:job.updated-job.created})
          save()
        }
        if(job.status!=='running')break
        await wait(2900)
        job=(await act('status',{id:job.id})).build
      }
      active=false
      row.terminal=true
      row.conflicts=job.design?.architecture?.conflicts
      row.finished=new Date().toISOString()
      row.starts=1
      save()
      if(job.projectId){
        const url='/api/games/'+job.projectId
        const {game}=await api(ctx,url)
        assert(!game.live&&game.version===job.version,'Unexpected release or version')
        row.saved=true
        row.savedFormat=game.config.creative?.format??(job.engine==='runner'?'2d':job.engine?'3d':undefined)
        write(path(t.id+'-game'),{title:game.title,config:game.config,art:game.art})
        if(job.status==='complete'){
          const history=await api(ctx,url+'/history')
          try{
            row.versions=verifiedSteps(job,game,history).map(v=>v.version)
            row.persisted=true
          }catch(e){row.historyIssue=e.code??'history'}
        }
      }
      if(job.status==='complete'&&!row.persisted)console.log('AUDIT',t.id,'Check saved history')
      save()
      console.log('END',slot,t.id,row.status,row.engine,row.costMicros,row.repairs,row.unknown,row.elapsedMs,(job.error??'').slice(0,110))
      // Simulation work is local to one candidate, unrelated to the spending limit.
      const failure=(job.error??'').replace(/(?:simulation|replay) budget/gi,'simulation work limit')
      if(/budget|quota|account is suspended|builds are paused|daily limit|too many requests/i.test(failure)){
        halt=true;throw Error('Check staging availability or budget before continuing.')
      }
    }
  }catch(e){
    halt=true
    console.error('Stop',slot,owned.at(-1)?.id,e.message.slice(0,130))
    process.exitCode=1
  }finally{
    try{
      if(signed&&!active){
        assert((await api(ctx,'/api/session')).username===account.username)
        await api(ctx,'/api/account/delete',{password:account.password})
        for(const row of owned){row.removed=true;write(path(row.id),row)}
        console.log('CLEANED',slot,owned.length)
      }else if(active)console.error('Active job needs reconciliation',slot,account.username)
    }finally{await ctx.dispose()}
  }
}
const workers=await Promise.allSettled([0,1,2].map(run))
if(workers.some(r=>r.status==='rejected')||queue.length||halt)process.exitCode=1
console.log('Finished',new Date().toISOString(),'unsubmitted',queue.length)
