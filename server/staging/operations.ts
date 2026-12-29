import type {DurableObjectState, R2Bucket} from '@cloudflare/workers-types'
import {policy} from './usage'

type Binding={fetch(request:Request):Promise<Response>}
type Bindings={STUDIO:{getByName(name:string):Binding};GENERATOR:Binding;ASSETS:Binding;ART_BUCKET?:R2Bucket}
export const checkpointURL='https://studio.internal/internal/checkpoint'

// Only a server-issued request from the scheduled handler reaches this branch.
// Never copy SQL rows, prompts, session credentials or provider responses to this bucket.
// Full copies go to a separate bucket that no route reads, see backup.ts.
export async function checkpoint(state:DurableObjectState,now:number,open:boolean){
  const db=state.storage.sql
  const start=Math.floor(now/86400000)*86400000
  const {spend}=db.exec<{spend:number}>('SELECT coalesce(sum(cost+held),0) spend FROM ai_usage WHERE started>=?',start).one()
  const stale=db.exec('SELECT 1 FROM ai_usage WHERE held>0 AND started<? LIMIT 1',now-300000).toArray().length>0
  const limits=policy(db)
  const budget=open?'open':spend>=limits.dailyMicros?'full':spend>=0.8*limits.dailyMicros?'warning':'ok'
  const bookmark=await state.storage.getCurrentBookmark()
  return Response.json({bookmark,object:String(state.id),at:now,budget,stale,paused:limits.paused})
}

// A rotating index into Cloudflare's point-in-time history, not a database dump.
// Keep four recovery markers per day for 28 days and one current health record.
export async function checkServices(env:Bindings,store:string,origin:string,now=Date.now()){
  const bucket=env.ART_BUCKET
  if(!bucket)throw Error('Checkpoint bucket missing')
  const started=Date.now()
  const [storage,service,assets]=await Promise.allSettled([
    env.STUDIO.getByName(store).fetch(new Request(checkpointURL)).then(async r=>{
      if(!r.ok)throw Error()
      const {bookmark,object,at,budget,stale,paused}=await r.json() as Record<string,unknown>
      if(typeof bookmark!=='string'||!bookmark||typeof object!=='string'||!object||typeof at!=='number'||
        !['open','ok','warning','full'].includes(String(budget))||typeof stale!=='boolean'||typeof paused!=='boolean')throw Error()
      const slot=Math.floor(at/21600000)%112
      const key='ops/'+store+'/recovery-'+String(slot).padStart(3,'0')+'.json'
      const saved=await bucket.put(key,JSON.stringify({object,at,bookmark,store}))
      if(!saved)throw Error()
      return {budget,stale,paused}
    }),
    env.GENERATOR.fetch(new Request('https://ai.internal/internal/deployment')).then(async r=>{
      if(!r.ok||!(await r.json() as {active?:unknown}).active)throw Error()
    }),
    env.ASSETS.fetch(new Request(origin+'/index.html',{method:'HEAD'})).then(r=>{if(!r.ok)throw Error()}),
  ])
  const result={at:now,checkpoint:storage.status==='fulfilled',service:service.status==='fulfilled',assets:assets.status==='fulfilled',
    ...(storage.status==='fulfilled'?storage.value:{}),latencyMs:Date.now()-started}
  if(!await bucket.put('ops/'+store+'/health.json',JSON.stringify(result)))throw Error('Health record unavailable')
  if(!result.checkpoint||!result.service||!result.assets)throw Error('Jotcade dependency check failed '+JSON.stringify(result))
  return result
}
