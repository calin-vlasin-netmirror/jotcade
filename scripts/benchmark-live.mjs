// The caller must enforce explicit live opt-in before entering this module.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {basename} from 'node:path'
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {request} from 'playwright'
import {verifiedSteps} from './verified-steps.mjs'

const origin='https://staging.jotcade.com'
const read=file=>JSON.parse(readFileSync(file,'utf8'))
export async function meteredBenchmark({root,cases,digest,slots=3,foreground=false}){
  assert(slots>=1&&slots<=20&&Number.isInteger(slots))
  mkdirSync(root,{recursive:true})
  if(foreground)mkdirSync('.tmp',{recursive:true})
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
  assert.deepEqual(read(lock).cases,JSON.parse(JSON.stringify(cases)),'Prompt or test mismatch. Do not mix cohorts.')
  const unfinished=new Map()
  const queue=cases.filter(t=>{
    if(!existsSync(path(t.id)))return true
    const row=read(path(t.id))
    assert(row.prompt===t.prompt&&row.id===t.id,'Input mismatch '+t.id)
    if(!row.removed){
      assert(foreground&&row.slot<slots,'Reconcile the previous account and job before resuming '+t.id)
      const prior=unfinished.get(row.slot)??[]
      prior.push(row)
      unfinished.set(row.slot,prior)
    }else assert(row.terminal)
    return false
  })
  if(!queue.length&&!unfinished.size){console.log('All prompts already tested');return}

  async function api(ctx,url,data){
    const retryable=!data||['history','status'].includes(data.action)
    for(let n=0;;n++){
      let res
      try{
        res=await ctx.fetch(url,{method:data?'POST':'GET',data,timeout:data?.waitForStep?190000:25000,maxRetries:0,maxRedirects:0})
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
    // Recovery secrets are for randomly generated, private staging lab accounts
    // only. Never store the site's HTTP credentials or creator session cookies.
    const credential='.tmp/'+basename(root)+'-'+digest.slice(0,12)+'-'+slot+'.temporary'
    const owned=unfinished.get(slot)??[]
    const resume=foreground&&existsSync(credential)
    assert(!owned.length||resume,'Missing recovery login. Do not resubmit this slot.')
    const account=resume?read(credential):{username:'lab_'+randomUUID().replaceAll('-','').slice(0,12),password:randomUUID()}
    assert(/^lab_[a-f0-9]{12}$/.test(account.username))
    const act=(action,args)=>api(ctx,'/api/builds',{action,...args})
    let signed=false,active=false
    try{
      const preflight=await api(ctx,'/api/preview')
      assert(preflight.enabled&&preflight.unlimited,'Staging is not in open test mode.')
      const {releases}=await api(ctx,'/api/app-releases')
      const deployment=Object.fromEntries(['ai','site'].map(target=>[target,releases.find(r=>r.target===target)?.version]))
      console.log('Staging versions',slot,deployment)
      if(foreground){
        const manifest=read(lock)
        if(!manifest.deployment)write(lock,{...manifest,deployment})
        else assert.deepEqual(deployment,manifest.deployment,'Do not mix builds in one benchmark')
        if(!resume)writeFileSync(credential,JSON.stringify(account),{flag:'wx',mode:0o600})
      }
      await api(ctx,resume?'/api/login':'/api/signup',account)
      signed=true
      assert((await api(ctx,'/api/session')).username===account.username)
      if(!resume)assert.equal((await act('history')).recent.length,0)
      const pending=owned.filter(r=>!r.terminal||!r.collected)
      while(pending.length||(!halt&&queue.length&&owned.length<45)){
        const old=pending.shift()
        const t=old??queue.shift()
        const start=old?Date.parse(old.started):Date.now()
        const row=old??{...t,slot,deployment,started:new Date(start).toISOString(),events:[],terminal:false,removed:false}
        const save=()=>write(path(t.id),row)
        if(!old){
          writeFileSync(path(t.id),JSON.stringify(row),{flag:'wx'})
          owned.push(row)
        }
        console.log(old?'RESUME':'START',slot,t.id,row.started)
        active=true
        let job
        try{
          if(old){
            if(!old.buildId)throw Error('Find the original job')
            job=(await act('status',{id:old.buildId})).build
          }else job=(await act('start',{mode:'autonomous',engine:'creative',format:'auto',autoRoute:true,prompt:t.prompt})).build
        }catch{
          // Resolve an ambiguous write by reading the account, never POST twice.
          await wait(6000)
          const recent=(await act('history')).recent
          if(recent[0])job=(await act('status',{id:recent[0].id})).build
        }
        assert(job?.id&&job.prompt===t.prompt&&job.mode==='autonomous','Missing or ambiguous job')
        if(foreground){row.buildId=job.id;save()}
        for(;;){
          if(row.events.at(-1)?.seq!==job.seq){
            const {seq,status,index,phase,costMicros,automaticCostMicros,calls,unknown,version,verifiedVersion,playableVersion,
              repairs,progress,recovery,firstPlayable,verificationCalls=0}=job
            // These counts are cumulative. The cost at first play and the
            // verification calls already belong to the job's total receipt.
            row.events.push({seq,status,index,phase,calls,version,verifiedVersion,playableVersion,firstPlayable,diagnosis:job.diagnosis,
              verificationCalls,costMicros,automaticCostMicros,unknown,repairs,progress,recovery,ms:Date.now()-start})
            Object.assign(row,{status,index,phase,calls,version,verifiedVersion,costMicros,automaticCostMicros,unknown,repairs,
              mode:job.mode,firstPlayable,verificationCalls,plannerModel:job.plannerModel,diagnosis:job.diagnosis,
              engine:job.engine??job.design?.assembly??'creative',format:job.design?.format,steps:job.design?.steps.length,
              title:job.design?.title,goal:job.design?.steps?.at(-1)?.check,mechanics:job.design?.mechanics,
              milestones:job.milestones,error:job.error,review:job.review,elapsedMs:job.updated-job.created})
            save()
          }
          if(job.status!=='running')break
          await wait(foreground?1200:2900)
          job=(await act('status',{id:job.id,waitForStep:foreground||undefined})).build
        }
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
        row.collected=true
        save()
        active=false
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
          if(foreground)unlinkSync(credential)
          console.log('CLEANED',slot,owned.length)
        }else if(active)console.error('Active job needs reconciliation',slot,account.username)
      }finally{await ctx.dispose()}
    }
  }
  const workers=await Promise.allSettled(Array.from({length:slots},(_,i)=>run(i)))
  for(const w of workers)if(w.status==='rejected')console.error('Worker needs attention',w.reason?.message?.slice(0,110))
  if(workers.some(r=>r.status==='rejected')||queue.length||halt)process.exitCode=1
  console.log('Finished',new Date().toISOString(),'unsubmitted',queue.length)
}
