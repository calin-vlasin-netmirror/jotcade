import { buildSync } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { Policy, StudioUsage, UsageSummary } from '../../src/admin-types'
import { creativeLimits } from '../../src/creative/limits'
import { jobWindow, reserveMicros } from './usage'

// Invoke the production synchronous SQL functions in an isolated SQLite Durable
// Object per scenario. No provider endpoints or customer credentials are used.
let mf: Miniflare
beforeAll(async () => {
  const script = buildSync({
    bundle: true, write: false, format: 'esm', platform: 'browser', external: ['node:crypto'],
    stdin: { resolveDir: process.cwd(), contents: `
      import * as usage from './server/staging/usage'
      export class Ledger {
        constructor(ctx) {
          this.storage = ctx.storage
          usage.initUsage(ctx.storage.sql,ctx.id.name?.startsWith('/production/')?{
            JOTCADE_ENV:'production',AI_DAILY_MICROS:'2000000',AI_MONTHLY_MICROS:'30000000',AI_USER_DAILY_MICROS:'1000000'}:{})
        }
        async fetch(request) {
          const [command,...args] = await request.json()
          return this.storage.transactionSync(() =>
            Response.json(usage[command](this.storage.sql,...args) ?? null))
        }
      }
      export default { fetch: (req,env) => env.DB.getByName(new URL(req.url).pathname).fetch(req) }
    ` },
  }).outputFiles[0].text
  mf = new Miniflare(convertV4MiniflareOptions({
    cf: false, modules: true, script, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { DB: { className: 'Ledger', useSQLite: true, unsafeUniqueKey: 'bill' } },
  }))
  await mf.ready
}, 30000)
afterAll(async () => { await mf?.dispose() })

const now = Date.UTC(2026, 10, 29, 23, 59, 59)
const reported = { inputTokens: 1000, cachedTokens: 200, outputTokens: 100 }
const defaults: Policy = { paused: false, dailyMicros: 100_000, monthlyMicros: 3_000_000, defaultAllowance: 5 }

test('internal follow-ups remain fully metered and budgeted but do not debit another creator generation',async()=>{
  const l=setup(),first=crypto.randomUUID(),extra=crypto.randomUUID()
  await l.set({dailyMicros:500_000})
  expect((await l.reserve('fox',first,1,now,'creative')).ok).toBe(true)
  await l.settle(first,true,reported)
  expect((await l.reserve('fox',crypto.randomUUID(),1,now,'creative')).ok).toBe(false)
  expect((await l.reserve('fox',extra,1,now,'creativeRecovery')).ok).toBe(true)
  expect((await l.summary()).today.heldMicros).toBe(310_000)
  await l.settle(extra,true,reported)
  expect(await l.used('fox')).toBe(1)
  const summary=await l.summary()
  expect(summary.today.costMicros).toBeGreaterThan(0)
  expect(summary.recent.some(entry=>entry.operation==='Creative recovery')).toBe(true)
  await l.set({dailyMicros:100_000})
  expect((await l.reserve('fox',crypto.randomUUID(),1,now,'creativeRecovery')).ok).toBe(false)
})

test('3D models use text model rates, separate reporting and respect the global pause',async()=>{
  const ledger=setup(), id=crypto.randomUUID()
  expect(await ledger.reserve('artist',id,5,now,'model3d')).toEqual({ok:true})
  expect((await ledger.summary()).today.heldMicros).toBe(25000)
  await ledger.settle(id,true,{inputTokens:1000,outputTokens:1500,cachedTokens:0},now+90000)
  expect((await ledger.summary()).recent[0]).toMatchObject({operation:'3D model',status:'Successful',costMicros:7500,heldMicros:0})
  await ledger.set({paused:true})
  expect(await ledger.reserve('artist',crypto.randomUUID(),5,now,'model3d',true)).toMatchObject({ok:false,status:503})
})

test('art reserves once, survives long renders and bills image rates separately',async()=>{
  const ledger=setup(), id=crypto.randomUUID()
  expect(await ledger.reserve('artist',id,5,now,'art')).toEqual({ok:true})
  expect(await ledger.blocked(crypto.randomUUID(),'artist',now+140000)).toBe(true)
  expect(await ledger.reserve('artist',id,5,now,'art',true)).toMatchObject({ok:false,status:409})
  await ledger.settle(id,true,{inputTokens:210,outputTokens:1300,cachedTokens:0},now+140000)
  const summary=await ledger.summary()
  expect(summary.recent[0]).toMatchObject({operation:'AI art',status:'Successful',costMicros:40050,heldMicros:0})
  expect(await ledger.used('artist')).toBe(1)
  expect(await ledger.reserve('artist',crypto.randomUUID(),5,now,'art')).toMatchObject({ok:false,status:429})
  expect(await ledger.reserve('artist',crypto.randomUUID(),5,now,'art',true)).toEqual({ok:true})
})

test('orders for heroes run beside each other, a chat and a build',async()=>{
  const ledger=setup(),[one,two,icons,extra,texts,build]=Array.from({length:6},()=>crypto.randomUUID())
  await ledger.set({dailyMicros:2_000_000})
  const paint=(id:string,operation='splash',at=now)=>ledger.reserve('painter',id,20,at,operation)
  // A build can take many minutes. The heroes do not wait for it, and it does not wait for them.
  expect(await ledger.reserve('painter',texts,20,now,'cast')).toEqual({ok:true})
  expect(await ledger.blocked(crypto.randomUUID(),'painter',now)).toBe(false)
  expect(await ledger.reserve('painter',build,20,now,'creative')).toEqual({ok:true})
  expect(await ledger.blocked(crypto.randomUUID(),'painter',now)).toBe(true)
  expect(await ledger.reserve('painter',crypto.randomUUID(),20,now,'creativeDiscuss')).toMatchObject({ok:false,status:409,error:expect.stringContaining('already running')})
  expect(await paint(one)).toEqual({ok:true})
  await ledger.settle(texts,true,reported)
  for(const [id,operation] of [[two,'splash'],[icons,'skills']])expect(await paint(id,operation)).toEqual({ok:true})
  expect(await paint(extra)).toMatchObject({ok:false,status:409,error:expect.stringContaining('Three paintings')})
  expect(await ledger.reserve('painter',crypto.randomUUID(),20,now,'cast')).toMatchObject({ok:false,status:409,error:expect.stringContaining('Three paintings')})
  await ledger.settle(build,true,reported)
  expect((await ledger.summary()).today.heldMicros).toBe((35+35+20)*2000)
  await ledger.settle(two,true,{inputTokens:900,cachedTokens:0,outputTokens:1413})
  expect(await paint(extra)).toEqual({ok:true})
  // Somebody else is not affected, and a lost painting makes room again.
  expect(await ledger.reserve('friend',crypto.randomUUID(),20,now,'splash')).toEqual({ok:true})
  expect(await paint(crypto.randomUUID(),'splash',now+140_000)).toMatchObject({ok:false,status:409})
  expect(await paint(crypto.randomUUID(),'splash',now+170_000)).toEqual({ok:true})
})

test('in production a roster of heroes does not use up the requests of a minute',async()=>{
  const ledger=setup(true)
  await ledger.set({dailyMicros:50_000_000,monthlyMicros:60_000_000})
  // Nothing works out, so that the allowance of the day is not what ends this.
  const run=async(operation:string,at=now)=>{
    const id=crypto.randomUUID(),answer=await ledger.reserve('painter',id,20,at,operation)
    if(answer.ok)await ledger.settle(id,false,{inputTokens:100,cachedTokens:0,outputTokens:50},at)
    return answer
  }
  for(let i=0;i<30;i++)expect(await run(i%2?'skills':'splash')).toEqual({ok:true})
  expect(await run('splash')).toMatchObject({ok:false,status:429,error:expect.stringContaining('in a minute')})
  // The chat has its own count, and both begin again a minute later.
  for(let i=0;i<8;i++)expect(await run('creativeDiscuss')).toEqual({ok:true})
  expect(await run('creativeDiscuss')).toMatchObject({ok:false,status:429,error:expect.stringContaining('in a minute')})
  expect(await run('splash',now+61_000)).toEqual({ok:true})
  expect(await run('creativeDiscuss',now+61_000)).toEqual({ok:true})
})

test('a picture that goes along costs more than words, and finding the face is added',async()=>{
  const ledger=setup()
  await ledger.set({dailyMicros:2_000_000})
  const run=async(operation:string,usage:object)=>{
    const id=crypto.randomUUID()
    expect(await ledger.reserve('painter',id,20,now,operation)).toEqual({ok:true})
    await ledger.settle(id,true,usage as StudioUsage)
    return (await ledger.summary()).recent[0]
  }
  expect(await run('splash',{inputTokens:900,cachedTokens:0,outputTokens:1413})).toMatchObject({operation:'Hero painting',costMicros:900*5+1413*30})
  expect(await run('splash',{inputTokens:2400,cachedTokens:0,outputTokens:1413,imageTokens:1500})).toMatchObject({costMicros:900*5+1500*8+1413*30})
  const face={model:'claude-haiku-5-5',inputTokens:2000,cachedTokens:0,cacheWriteTokens:0,outputTokens:100}
  expect(await run('splash',{inputTokens:900,cachedTokens:0,outputTokens:1413,models:[face]})).toMatchObject({costMicros:900*5+1413*30+250})
  expect(await run('skills',{inputTokens:700,cachedTokens:0,outputTokens:535})).toMatchObject({operation:'Hero painting',costMicros:700*5+535*30})
  // More picture than everything together is no receipt. The amount stays held until somebody looks.
  const wrong=await run('splash',{inputTokens:900,cachedTokens:0,outputTokens:1413,imageTokens:901})
  expect(wrong).toMatchObject({costMicros:0,heldMicros:35*2000})
})

function setup(production=false) {
  const url = 'https://fixture.invalid/' + (production?'production/':'') + crypto.randomUUID()
  const run = async <T>(command: string, ...args: unknown[]) => {
    const response = await mf.dispatchFetch(url, {method:'POST', body:JSON.stringify([command,...args])})
    expect(response.status).toBe(200)
    return await response.json() as T
  }
  return {
    policy: () => run<Policy>('policy'),
    set: (changes: Partial<Policy>) => run('setPolicy', {...defaults,...changes}),
    reserve: (username: string, id: string, allowance=5, at=now, operation='create', unlimited=false, reviewer=false) =>
      run<{ok:boolean; status?:number}>('reserve',username,id,allowance,at,operation,unlimited,reviewer),
    blocked: (id:string,owner:string,at:number) => run<boolean>('pendingOrDuplicate',id,owner,at),
    settle: (id: string, success: boolean, tokens: StudioUsage | null, at=now) =>
      run('settle',id,success,tokens,at),
    reconcile: (id: string, micros: number) => run<boolean>('reconcile',id,micros),
    used: (username: string, at=now) => run<number>('usedToday', username, at),
    summary: (at=now) => run<UsageSummary>('summary', at),
  }
}

test('production funds Creative, counts unresolved spend and ignores an accidental open flag',async()=>{
  const ledger=setup(true)
  await ledger.set({dailyMicros:50_000_000,monthlyMicros:60_000_000})
  expect(await ledger.policy()).toMatchObject({dailyMicros:2_000_000,monthlyMicros:30_000_000})
  const at=now-1000
  for(let i=0;i<3;i++){
    const id=crypto.randomUUID()
    expect(await ledger.reserve('creator',id,5,at,'creative',true)).toEqual({ok:true})
    await ledger.settle(id,false,null,at)
  }
  expect((await ledger.reserve('creator',crypto.randomUUID(),5,at,'creative',true)).status).toBe(429)
  expect(await ledger.reserve('other',crypto.randomUUID(),5,at,'creative')).toEqual({ok:true})
  expect(await ledger.reserve('creator',crypto.randomUUID(),5,at+86400000,'creative')).toEqual({ok:true})
})

test('production throttles repeated failed requests across the UTC reset',async()=>{
  const ledger=setup(true)
  for(let i=0;i<8;i++){
    const id=crypto.randomUUID()
    expect(await ledger.reserve('author',id)).toEqual({ok:true})
    await ledger.settle(id,false,reported)
  }
  expect((await ledger.reserve('author',crypto.randomUUID(),5,now+2000)).status).toBe(429)
  expect(await ledger.reserve('author',crypto.randomUUID(),5,now+60000)).toEqual({ok:true})
})

test('three reviewers can reserve concurrently without unlocking a build or bypassing a pause',async()=>{
  const ledger=setup(),ids=Array.from({length:4},()=>crypto.randomUUID())
  const request=(id:string)=>ledger.reserve('team',id,1,now,'creativeDiscuss',true,true)
  for(const id of ids.slice(0,3))expect(await request(id)).toEqual({ok:true})
  expect((await request(ids[3])).status).toBe(409)
  expect((await ledger.reserve('team',ids[3],1,now,'creative',true)).status).toBe(409)
  expect((await ledger.summary()).today.heldMicros).toBe(150000)
  for(const id of ids.slice(0,3))await ledger.settle(id,true,reported)
  expect(await ledger.used('team')).toBe(0)
  expect((await ledger.summary()).today.heldMicros).toBe(0)
  await ledger.set({paused:true})
  expect((await request(ids[3])).status).toBe(503)
})

test('AI edits share creation credits and expose only the settled cost once', async () => {
  const ledger=setup()
  const id=crypto.randomUUID()
  expect(await ledger.reserve('creator',id,1,now,'edit')).toEqual({ok:true})
  expect(await ledger.settle(id,true,reported)).toEqual({...reported,costMicros:1065})
  expect(await ledger.settle(id,true,reported)).toBeNull()
  expect((await ledger.reserve('creator',crypto.randomUUID(),1)).status).toBe(429)
  expect((await ledger.summary()).recent).toEqual([
    {id,username:'creator',operation:'Edit',time:now,status:'Successful',costMicros:1065,heldMicros:0},
  ])
})

test('Custom 2D creations and edits hold $0.05 each and share the daily budget with Runner', async () => {
  const ledger = setup()
  const first = crypto.randomUUID()
  expect(await ledger.reserve('alice', first, 5, now, 'world')).toEqual({ok:true})
  expect(await ledger.reserve('bob', crypto.randomUUID(), 5, now, 'worldEdit')).toEqual({ok:true})
  expect((await ledger.reserve('eve', crypto.randomUUID())).status).toBe(429)
  const summary = await ledger.summary()
  expect(summary.today.heldMicros).toBe(100_000)
  expect(summary.recent.map(item=>item.operation).sort()).toEqual(['Create 2D','Edit 2D'])
  await ledger.settle(first,true,reported)
  expect((await ledger.reserve('eve', crypto.randomUUID(),5,now,'world')).status).toBe(429)
  expect(await ledger.reserve('eve', crypto.randomUUID())).toEqual({ok:true})
})

test('NPC conversations report usage separately, respect pause and do not consume a build',async()=>{
  const ledger=setup()
  const id=crypto.randomUUID()
  expect(await ledger.reserve('guest',id,0,now,'npc')).toEqual({ok:true})
  expect((await ledger.summary()).today.heldMicros).toBe(10_000)
  await ledger.settle(id,true,reported)
  expect(await ledger.used('guest')).toBe(0)
  expect((await ledger.summary()).recent[0]).toMatchObject({operation:'NPC chat',costMicros:1065})
  await ledger.set({paused:true})
  expect((await ledger.reserve('guest',crypto.randomUUID(),5,now,'npc')).status).toBe(503)
})

test('discussion and runner chat reserve for their own limits and only the build consumes a generation', async () => {
  const ledger=setup()
  await ledger.set({dailyMicros:9_999})
  for (const operation of ['discuss','runnerChat']) {
    expect((await ledger.reserve('author',crypto.randomUUID(),1,now,operation)).status).toBe(429)
  }
  await ledger.set({dailyMicros:20_000})
  const discussion=crypto.randomUUID(), edit=crypto.randomUUID()
  expect(await ledger.reserve('author',discussion,1,now,'discuss')).toEqual({ok:true})
  expect((await ledger.summary()).today.heldMicros).toBe(16_000)
  expect((await ledger.reserve('author',edit,1,now,'runnerChat')).status).toBe(409)
  await ledger.settle(discussion,true,reported)
  expect(await ledger.used('author')).toBe(0)
  expect(await ledger.reserve('author',edit,1,now,'runnerChat')).toEqual({ok:true})
  expect((await ledger.summary()).today.heldMicros).toBe(10_000)
  await ledger.settle(edit,true,reported)
  expect(await ledger.used('author')).toBe(1)
  const data=await ledger.summary()
  expect(data.today).toMatchObject({attempts:2,successes:2,costMicros:2130,inputTokens:2000,outputTokens:200})
  expect(data.recent.map(row=>row.operation)).toEqual(['Edit','Discuss'])
  expect((await ledger.reserve('author',crypto.randomUUID(),1,now,'worldEdit')).status).toBe(429)
  expect(await ledger.reserve('author',crypto.randomUUID(),1,now,'discuss')).toEqual({ok:true})
})

test('web research holds once, bills measured search calls, and counts against discussion only',async()=>{
  const ledger=setup()
  const id=crypto.randomUUID()
  const hold=150_000
  expect(Math.ceil((128000+40*1024)*.75+(550+720)*4.5)+10000).toBeLessThanOrEqual(hold)
  expect(Math.ceil(16*1024*.75+720*4.5)).toBeLessThanOrEqual(16_000)
  expect((await ledger.reserve('author',id,0,now,'research')).status).toBe(429)
  await ledger.set({dailyMicros:hold,monthlyMicros:hold})
  expect((await ledger.reserve('author',id,0,now,'research')).ok).toBe(true)
  expect((await ledger.summary()).today.heldMicros).toBe(hold)
  expect((await ledger.reserve('other',crypto.randomUUID())).status).toBe(429)
  const measured={...reported,webSearchCalls:1}
  expect(await ledger.settle(id,true,measured)).toEqual({...measured,costMicros:11_065})
  expect(await ledger.settle(id,true,measured)).toBeNull()
  const summary=await ledger.summary()
  expect(summary.today).toMatchObject({...reported,heldMicros:0,costMicros:11_065,successes:1})
  expect(summary.recent[0]).toMatchObject({id,operation:'Web research',costMicros:11_065})
  expect(await ledger.used('author')).toBe(0)
  await ledger.set({dailyMicros:2_000_000})
  for(let i=1;i<10;i++){
    const next=crypto.randomUUID()
    expect((await ledger.reserve('author',next,0,now,i%2?'discuss':'creativeDiscuss')).ok).toBe(true)
    await ledger.settle(next,false,reported)
  }
  for(const op of ['research','discuss','creativeDiscuss'])
    expect((await ledger.reserve('author',crypto.randomUUID(),0,now,op)).status).toBe(429)
  expect((await ledger.reserve('author',crypto.randomUUID(),0,now,'npc')).ok).toBe(true)
})

test('open test mode still meters failed searches and holds unknown or invalid tool receipts for review',async()=>{
  const ledger=setup()
  const attempt=async(usage:StudioUsage)=>{
    const id=crypto.randomUUID()
    expect(await ledger.reserve('author',id,0,now,'research',true)).toEqual({ok:true})
    return ledger.settle(id,false,usage)
  }
  expect(await attempt({...reported,webSearchCalls:1})).toMatchObject({costMicros:11_065})
  expect(await attempt({...reported,webSearchCalls:0})).toMatchObject({costMicros:1_065})
  for(const usage of [reported,...[-1,.5,2].map(webSearchCalls=>({...reported,webSearchCalls}))])
    expect(await attempt(usage)).toBeNull()
  const summary=await ledger.summary()
  expect(summary.review).toHaveLength(4)
  expect(summary.today).toMatchObject({heldMicros:600_000,costMicros:12_130,failures:6})
  await ledger.set({paused:true})
  expect((await ledger.reserve('author',crypto.randomUUID(),0,now,'research',true)).status).toBe(503)
})

test('discussion attempts including failures have a per-creator UTC cap and obey pause', async () => {
  const ledger=setup()
  for (let i=0;i<10;i++) {
    const id=crypto.randomUUID()
    expect(await ledger.reserve('author',id,5,now,'discuss')).toEqual({ok:true})
    await ledger.settle(id,i!==3,reported)
  }
  expect((await ledger.reserve('author',crypto.randomUUID(),5,now,'discuss')).status).toBe(429)
  expect(await ledger.used('author')).toBe(0)
  expect(await ledger.reserve('other',crypto.randomUUID(),5,now,'discuss')).toEqual({ok:true})
  await ledger.set({paused:true})
  expect((await ledger.reserve('author',crypto.randomUUID(),5,now+1000,'discuss')).status).toBe(503)
  await ledger.set({paused:false})
  expect(await ledger.reserve('author',crypto.randomUUID(),5,now+1000,'discuss')).toEqual({ok:true})
})

test('Creative reserves one build with repair, counts planning as discussion and reports aggregate spend', async () => {
  const ledger=setup()
  const build=crypto.randomUUID(),plan=crypto.randomUUID()
  expect((await ledger.reserve('designer',build,1,now,'creative')).status).toBe(429)
  expect(await ledger.reserve('designer',plan,0,now,'creativeDiscuss')).toEqual({ok:true})
  expect((await ledger.summary()).today.heldMicros).toBe(50_000)
  await ledger.settle(plan,true,reported)
  expect(await ledger.used('designer')).toBe(0)
  expect(await ledger.reserve('designer',build,1,now,'creative',true)).toEqual({ok:true})
  expect((await ledger.summary()).today.heldMicros).toBe(310_000)
  await ledger.settle(build,true,{inputTokens:2000,cachedTokens:400,outputTokens:200})
  expect(await ledger.used('designer')).toBe(1)
  const summary=await ledger.summary()
  expect(summary.today).toMatchObject({heldMicros:0,costMicros:3195})
  expect(summary.recent.map(r=>r.operation)).toEqual(['Creative build','Creative chat'])
})

test('The pooled Creative build, repair and two reviews fit a single $0.31 hold and settle once',async()=>{
  const ledger=setup()
  const id=crypto.randomUUID()
  const hold=310_000
  await ledger.set({dailyMicros:hold,monthlyMicros:hold})
  expect(await ledger.reserve('designer',id,1,now,'creative')).toEqual({ok:true})
  expect((await ledger.reserve('other',crypto.randomUUID(),1,now,'creative')).status).toBe(429)
  const aggregate={
    inputTokens:creativeLimits.totalKiB*1024,
    cachedTokens:0,
    outputTokens:2*(creativeLimits.buildOutput+creativeLimits.reviewOutput),
  }
  const costMicros=Math.ceil(aggregate.inputTokens*0.75+aggregate.outputTokens*4.5)
  expect(costMicros).toBeLessThanOrEqual(hold)
  expect(await ledger.settle(id,true,aggregate)).toEqual({...aggregate,costMicros})
  expect(await ledger.settle(id,true,reported)).toBeNull()
  expect(await ledger.used('designer')).toBe(1)
  expect((await ledger.summary()).today).toEqual({...aggregate,costMicros,attempts:1,successes:1,failures:0,heldMicros:0})
})

test('Only Creative builds retain the creator slot through the longer review and browser timeouts',async()=>{
  const ledger=setup()
  const build=crypto.randomUUID(),chat=crypto.randomUUID(),next=crypto.randomUUID()
  const start=now-300_000
  expect(await ledger.reserve('builder',build,0,start,'creative',true)).toEqual({ok:true})
  expect(await ledger.reserve('planner',chat,0,start,'creativeDiscuss',true)).toEqual({ok:true})
  expect(creativeLimits.deadlineMs).toBeLessThan(150_000)
  // One alarm runs the whole step. The lease has to end before Cloudflare ends the alarm.
  for(const tier of ['simple','medium','complex'] as const)
    expect(jobWindow({tier,background:true})+35_000).toBeLessThan(14*60_000)
  expect(await ledger.blocked(next,'planner',start+120_000)).toBe(false)
  const check=start+150_000
  expect((await ledger.summary(check)).pending).toBe(1)
  expect(await ledger.blocked(next,'builder',check)).toBe(true)
  expect((await ledger.reserve('builder',next,0,check,'creative',true)).status).toBe(409)
  expect(await ledger.settle(build,true,reported,check)).toEqual({...reported,costMicros:1065})
  expect(await ledger.blocked(next,'builder',check)).toBe(false)
  expect(await ledger.blocked(build,'someone_else',check)).toBe(true)
  expect(await ledger.reserve('builder',next,0,check,'creative',true)).toEqual({ok:true})
  expect(await ledger.blocked(crypto.randomUUID(),'builder',check+164_999)).toBe(true)
  expect(await ledger.blocked(crypto.randomUUID(),'builder',check+165_000)).toBe(false)
  const expired=await ledger.summary(check+165_000)
  expect(expired.pending).toBe(0)
  expect(expired.review).toContainEqual({id:next,username:'builder',time:check,heldMicros:310_000})
  expect(await ledger.settle(next,true,reported,check+165_001)).toBeNull()
})

test('Failed Creative checks bill measured calls without a credit, and incomplete receipts retain the full hold',async()=>{
  const ledger=setup()
  const failed=crypto.randomUUID(),unknown=crypto.randomUUID()
  const aggregate={inputTokens:3010,cachedTokens:340,outputTokens:1020}
  await ledger.reserve('builder',failed,1,now,'creative',true)
  expect(await ledger.settle(failed,false,aggregate)).toEqual({...aggregate,costMicros:6618})
  await ledger.reserve('builder',unknown,1,now,'creative',true)
  expect(await ledger.settle(unknown,false,null)).toBeNull()
  expect(await ledger.settle(unknown,false,aggregate)).toBeNull()
  expect(await ledger.used('builder')).toBe(0)
  const pending=await ledger.summary()
  expect(pending.today).toEqual({...aggregate,attempts:2,successes:0,failures:2,costMicros:6618,heldMicros:310_000})
  expect(pending.review).toEqual([{id:unknown,username:'builder',time:now,heldMicros:310_000}])
})

test('only one competing request can reserve the final cost slot', async () => {
  const ledger = setup()
  expect(await ledger.policy()).toEqual(defaults)
  await ledger.set({dailyMicros:reserveMicros})
  const replies = await Promise.all(['alex','fox','skye'].map(name => ledger.reserve(name,crypto.randomUUID())))
  expect(replies.filter(r=>r.ok)).toHaveLength(1)
  expect(replies.filter(r=>r.status===429)).toHaveLength(2)
  expect(await ledger.summary()).toMatchObject({
    pending:1, review:[], today:{attempts:1,heldMicros:reserveMicros,costMicros:0},
    month:{attempts:1,heldMicros:reserveMicros,costMicros:0},
  })
})

test('open testing retains holds, settlement, duplicate checks, pause and measured spend beyond configured budgets',async()=>{
  const ledger=setup()
  await ledger.set({dailyMicros:1,monthlyMicros:1,defaultAllowance:0})
  const reserve=(id:string)=>ledger.reserve('creator',id,0,now,'world',true)
  const first=crypto.randomUUID()
  expect(await reserve(first)).toEqual({ok:true})
  expect((await reserve(crypto.randomUUID())).status).toBe(409)
  expect((await ledger.summary()).today.heldMicros).toBe(50_000)
  await ledger.settle(first,true,reported)
  expect((await reserve(first)).status).toBe(409)
  const second=crypto.randomUUID()
  expect(await reserve(second)).toEqual({ok:true})
  await ledger.settle(second,false,null)
  const summary=await ledger.summary()
  expect(summary.today).toMatchObject({attempts:2,successes:1,failures:1,heldMicros:50_000,costMicros:1065})
  expect(summary.review).toHaveLength(1)
  expect(await ledger.used('creator')).toBe(1)
  expect((await ledger.reserve('creator',crypto.randomUUID(),5,now,'world')).status).toBe(429)
  await ledger.set({paused:true})
  expect((await reserve(crypto.randomUUID())).status).toBe(503)
})

test('one job per creator, no duplicate dispatch, and successful calls settle exactly once', async () => {
  const ledger = setup()
  const id = crypto.randomUUID()
  expect((await ledger.reserve('fox','bad-id')).status).toBe(400)
  expect((await ledger.reserve('fox',id,0)).status).toBe(429)
  expect((await ledger.reserve('fox',id,1)).ok).toBe(true)
  expect((await ledger.reserve('fox',crypto.randomUUID())).status).toBe(409)
  expect((await ledger.reserve('alex',id.toUpperCase())).status).toBe(409)
  await ledger.settle(id,true,reported)
  await ledger.settle(id,false,null)
  expect(await ledger.used('fox')).toBe(1)
  expect(await ledger.used('alex')).toBe(0)
  expect((await ledger.reserve('fox',crypto.randomUUID(),1)).status).toBe(429)
  expect((await ledger.reserve('alex',id,5,now+86400000)).status).toBe(409)
  const data = await ledger.summary()
  expect(data.today).toEqual({...reported,attempts:1,successes:1,failures:0,costMicros:1065,heldMicros:0})
  expect(data.month).toEqual(data.today)
  expect(data.recent[0]).toEqual({id,username:'fox',operation:'Create',time:now,status:'Successful',costMicros:1065,heldMicros:0})
  expect(await ledger.reconcile(id,0)).toBe(false)
})

test('failed calls retain known billable tokens but return the creator allowance', async () => {
  const ledger = setup()
  const id = crypto.randomUUID()
  await ledger.reserve('alex',id,1)
  await ledger.settle(id,false,{inputTokens:1,cachedTokens:1,outputTokens:0})
  expect(await ledger.used('alex')).toBe(0)
  expect((await ledger.summary()).today).toMatchObject({failures:1,costMicros:1,heldMicros:0})
  expect((await ledger.reserve('alex',crypto.randomUUID(),1)).ok).toBe(true)
})

test('uncertain charges preserve budget until exactly one explicit reconciliation', async () => {
  const ledger = setup()
  await ledger.set({dailyMicros:reserveMicros})
  const id = crypto.randomUUID()
  await ledger.reserve('skye',id,1)
  expect(await ledger.reconcile(id,0)).toBe(false)
  await ledger.settle(id,false,null)
  expect(await ledger.used('skye')).toBe(0)
  expect((await ledger.reserve('skye',crypto.randomUUID())).status).toBe(429)
  expect((await ledger.summary()).review).toEqual([{id,username:'skye',time:now,heldMicros:reserveMicros}])
  expect(await ledger.reconcile(id,-1)).toBe(false)
  expect(await ledger.reconcile(id,0.3)).toBe(false)
  expect(await ledger.reconcile(id,0)).toBe(true)
  expect(await ledger.reconcile(id,1)).toBe(false)
  expect((await ledger.reserve('skye',crypto.randomUUID(),1)).ok).toBe(true)
})

test('invalid usage and interrupted jobs go to review without double billing', async () => {
  const ledger = setup()
  const invalid = crypto.randomUUID()
  const stale = crypto.randomUUID()
  await ledger.reserve('alex',invalid)
  await ledger.settle(invalid,true,{...reported,cachedTokens:5000})
  await ledger.reserve('skye',stale)
  expect(await ledger.used('alex')).toBe(1)
  expect((await ledger.summary()).pending).toBe(1)
  const later = now + 121000
  const snapshot = await ledger.summary(later)
  expect(snapshot.review).toHaveLength(2)
  expect(snapshot.pending).toBe(0)
  expect(snapshot.month).toMatchObject({heldMicros:2*reserveMicros,successes:1,failures:1})
  await ledger.settle(stale,true,reported,later)
  expect(await ledger.reconcile(stale,500)).toBe(true)
  expect((await ledger.summary(later)).month).toMatchObject({heldMicros:reserveMicros,costMicros:500})
  expect((await ledger.reserve('skye',crypto.randomUUID(),1,later)).ok).toBe(true)
})

test('pause blocks new work, settlement continues, UTC budgets reset independently', async () => {
  const ledger = setup()
  const id = crypto.randomUUID()
  await ledger.set({dailyMicros:reserveMicros,monthlyMicros:reserveMicros})
  await ledger.reserve('alex',id,1)
  await ledger.set({paused:true})
  expect((await ledger.reserve('skye',crypto.randomUUID())).status).toBe(503)
  const nextDay = now + 1000
  await ledger.settle(id,true,reported,nextDay)
  await ledger.set({dailyMicros:reserveMicros,monthlyMicros:reserveMicros})
  expect(await ledger.used('alex',nextDay)).toBe(0)
  expect(await ledger.summary(nextDay)).toMatchObject({today:{attempts:0,costMicros:0},month:{costMicros:1065}})
  expect((await ledger.reserve('alex',crypto.randomUUID(),1,nextDay)).status).toBe(429)
  const nextMonth = nextDay + 86400000
  expect((await ledger.reserve('alex',crypto.randomUUID(),1,nextMonth)).ok).toBe(true)
})
