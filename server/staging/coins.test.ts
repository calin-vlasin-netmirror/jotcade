import {buildSync} from 'esbuild'
import {convertV4MiniflareOptions,Miniflare} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {offers} from '../../src/studioOffers'
import {buildCeiling,ceilings,coinMicros,costCeiling,extraCost,figureCeiling,gameCeiling,gameStart,gifts,giftTotal,planCeiling} from '../../src/coins'
import type {PlanStatus} from '../../src/studioOffers'
import type {BuildRecord} from '../../src/director/jobs'
import type {ModelUsage,UsageSummary} from '../../src/admin-types'
import target from './stripeSandbox.json'
import {creativeWorld} from '../../src/creative/project'
import {applyProgram} from '../creativeProgram'
import type {CloudTask} from './cloudTasks'
import {arenaWorld} from '../../src/arena/project'
import {defaultArena} from '../../src/arena/spec'
import {faceSize,pictureSize} from '../../src/artwork'
import {usualFace,type HeroAsset} from '../../src/arena/paint/orders'

// The real site Worker, StudioStore and build queue with coins switched on.
// Only the AI service is a fixture. It reports the usage each test asks for.
let mf:Miniflare
const catalog=JSON.stringify({account:target.account,portal:'bpc_mock',prices:{creator:'price_a',pro:'price_b',studio:'price_c',pack:'price_d'}})
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import site,{StudioStore} from './server/staging/site'
    import {advanceBuild} from './server/staging/cloudBuilds'
    import {summary} from './server/staging/usage'
    let reply={},seen={},broken=false
    const env={STAGING_TEST_MODE:'open',STAGING_ACCESS:'public',STUDIO_COINS:'on',
      STRIPE_TEST_CATALOG:${JSON.stringify(catalog)},STRIPE_TEST_SECRET:'sk_test_fixture',STUDIO_TEST_SIGNING:'whsec_fixture'}
    const answer=async input=>{
      if(input.method==='GET')return Response.json({enabled:true,remaining:30})
      seen={calls:(seen.calls??0)+1,tier:input.headers.get('X-Jotcade-Tier'),body:await input.json()}
      return Response.json(reply.body,{status:reply.status??200,headers:{'X-Jotcade-Metering':reply.meter==='unknown'?'unknown':JSON.stringify(reply.meter)}})
    }
    export class TestStore extends StudioStore{
      constructor(state,own){super(state,{...env,ART_BUCKET:own.ART_BUCKET});this.storage=state.storage}
      async fetch(req){
        const path=new URL(req.url).pathname,db=this.storage.sql
        if(path==='/test/sql'){const {sql,args=[]}=await req.json();return Response.json(db.exec(sql,...args).toArray())}
        if(path==='/test/summary')return Response.json(summary(db,Date.now()))
        if(path==='/test/advance'){
          db.exec("UPDATE cloud_builds SET due=0 WHERE status='running'")
          await advanceBuild(this.storage,{...env,GENERATOR:{fetch:answer}},async()=>{})
          return Response.json({})
        }
        if(path==='/test/receipt')return super.fetch(new Request('https://studio.internal/internal/studio-receipt',req))
        return super.fetch(req)
      }
      async alarm(){}
    }
    export default {async fetch(req,_env,ctx){
      const url=new URL(req.url),store=_env.STUDIO.getByName(url.hostname)
      if(url.pathname==='/test/reply'){reply=await req.json();return Response.json({})}
      if(url.pathname==='/test/broken'){broken=(await req.json()).on;return Response.json({})}
      if(url.pathname==='/test/seen'){const last=seen;seen={};return Response.json(last)}
      if(url.pathname.startsWith('/test/'))return store.fetch(req)
      return site.fetch(new Request('https://staging.jotcade.com'+url.pathname+url.search,req),{...env,
        ART_BUCKET:broken?{get:async()=>{throw Error('The storage is down.')}}:_env.ART_BUCKET,
        ASSETS:{fetch:async()=>new Response('page')},STUDIO:{getByName:()=>store},GENERATOR:{fetch:answer}},ctx)
    }}
  `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{STUDIO:{className:'TestStore',useSQLite:true,unsafeUniqueKey:'coins'}},r2Buckets:['ART_BUCKET']}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

const day=86_400_000
const empty={inputTokens:0,cachedTokens:0,outputTokens:0}
/** A receipt from the AI service that costs exactly this many coins. */
const meter=(coins:number,model='claude-sonnet-5-6')=>{
  const price=model==='claude-haiku-5-5'?.5:model==='claude-opus-5-6'?20:10
  const part:ModelUsage={...empty,model,cacheWriteTokens:0,outputTokens:coins*coinMicros/price}
  return {...empty,outputTokens:part.outputTokens,models:[part]}
}
const world=(color:string)=>creativeWorld(applyProgram({
  result:'project',format:'2d',title:'Courier',objective:'Press Space to deliver',memory:'',
  init:['s.reward=100;'],draw:["circle(500,200,80,'"+color+"');"],update:[],modules:[],
  composition:{systems:[{id:'finish',label:'Delivery',dependsOn:[],update:['if(i.pressA){score(s.reward);win();}']}],
    tests:[{actions:['a'],field:'won',op:'eq',value:1}],remove:[]},
},'2d'))
const simple='A simple game about a courier'
const medium='A platformer with three levels, enemies that patrol and a shop'
const complex='An online RPG with quests, an inventory, bosses, enemies and a shop'

function fixture(){
  const base='https://'+crypto.randomUUID()+'.invalid'
  const send=(path:string,body?:object,cookie='',more:Record<string,string>={})=>mf.dispatchFetch(base+path,{
    headers:{origin:'https://staging.jotcade.com',cookie,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID(),...more},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{}),
  })
  const json=async<T=Record<string,unknown>>(r:Promise<{json():Promise<unknown>}>)=>await (await r).json() as T
  const sql=<T=Record<string,unknown>>(sql:string,...args:(string|number)[])=>json<T[]>(send('/test/sql',{sql,args}))
  async function join(username:string,email?:string){
    const r=await send('/api/signup',{username,password:'a long test phrase '+username})
    expect(r.status,username).toBe(200)
    if(email)await sql('INSERT INTO identities(username,email,subject,has_password) VALUES(?,?,NULL,1)',username,email)
    return r.headers.get('set-cookie')!.split(';')[0]
  }
  const status=async(cookie:string)=>json<PlanStatus>(send('/api/creator/plans',{action:'status'},cookie))
  const wallet=async(cookie:string)=>(await status(cookie)).coins!
  const reply=(body:object,used:object|'unknown',status=200)=>send('/test/reply',{body,meter:used,status})
  const seen=()=>json<{calls?:number;tier?:string|null;body?:CloudTask}>(send('/test/seen'))
  async function build(cookie:string,prompt:string,used:object|'unknown',status=200,extra:object={}){
    await reply(status===200?{config:world('#aa3311'),remaining:30}:{error:'It did not work.'},used,status)
    return send('/api/preview',{prompt,mode:'world',dimension:'creative',format:'2d',
      chat:{action:'build',thread:crypto.randomUUID(),after:0},...extra},cookie)
  }
  const cloud=async(cookie:string,body:object)=>{
    const r=await send('/api/builds',body,cookie)
    return {status:r.status,...await r.json() as {build:BuildRecord;error?:string}}
  }
  /** Run the next step of the queue. The service answers with this output. */
  const step=async(output:object,used:object|'unknown',code=200)=>{
    await reply(output,used,code)
    await send('/test/advance',{})
    return seen()
  }
  const give=(owner:string,kind:string,coins:number)=>sql('INSERT INTO coin_gifts VALUES(?,?,?,?)',owner,kind,coins,Date.now())
  // Large enough that a test about prices never meets the shared budget.
  const budget=()=>sql('UPDATE ai_policy SET daily=100000000,monthly=1000000000')
  return {send,json,sql,join,status,wallet,reply,seen,build,cloud,step,give,budget}
}

test('free coins come once for each person and in steps',async()=>{
  expect(giftTotal).toBe(1000)
  const {join,wallet,sql,send,json}=fixture()
  const nameless=await join('nameless')
  expect(await wallet(nameless)).toMatchObject({active:true,tester:false,balance:0,
    steps:[{kind:'welcome',state:'open'},{kind:'published',state:'locked'},{kind:'return',state:'locked'}]})

  const first=await join('first_fox','First.Fox+games@gmail.com')
  expect(await wallet(first)).toMatchObject({balance:gifts.welcome.coins,free:gifts.welcome.coins,paid:0})
  expect((await wallet(first)).balance).toBe(gifts.welcome.coins)
  // The same mailbox in other spellings.
  for(const [i,email] of ['firstfox@gmail.com','f.i.r.s.t.fox@googlemail.com'].entries()){
    const again=await join('again_'+i,email)
    expect(await wallet(again)).toMatchObject({balance:0,steps:[{kind:'welcome',state:'used'},{state:'locked'},{state:'locked'}]})
  }
  // Coming back on another day, up to ten times. Two visits on one day count once.
  for(let visit=1;visit<=12;visit++){
    await sql("UPDATE coin_gifts SET at=at-? WHERE owner='first_fox'",day)
    await send('/api/preview',undefined,first)
    expect((await json(send('/api/preview',undefined,first))).coins).toBe(gifts.welcome.coins+Math.min(visit,10)*gifts.return.coins)
  }
  await sql("INSERT INTO projects(id,owner,version,updated,published) VALUES('p1','first_fox',1,1,1)")
  expect(await wallet(first)).toMatchObject({balance:giftTotal,steps:[{state:'done'},{state:'done'},{state:'done',done:10}]})
  await sql("DELETE FROM projects WHERE id='p1'")
  expect((await wallet(first)).balance).toBe(giftTotal)

  // Closing the account and starting again is not a second welcome.
  expect((await send('/api/account/delete',{username:'first_fox',password:'a long test phrase first_fox'},first)).status).toBe(200)
  expect(await sql('SELECT * FROM coin_gifts')).toEqual([])
  const back=await join('first_again','first.fox@gmail.com')
  expect((await wallet(back)).balance).toBe(0)
  expect(JSON.stringify(await sql('SELECT * FROM coin_claims'))).not.toContain('fox')
})

test('a quick build uses the model for its size, charges the real cost once and nothing when it fails',async()=>{
  const {join,build,seen,wallet,json,budget,send,sql}=fixture()
  await budget()
  const cookie=await join('maker','maker@example.com')
  expect(await json(send('/api/preview',undefined,cookie))).toMatchObject({coins:400,personalRemaining:20})

  const done=await json<{coins:number;receipt:object}>(build(cookie,simple,meter(4,'claude-haiku-5-5')))
  expect(await seen()).toMatchObject({calls:1,tier:'simple'})
  expect(done).toMatchObject({coins:396,receipt:{coins:4,model:'claude-haiku-5-5',costMicros:4*coinMicros}})
  expect(done).not.toHaveProperty('unlimited')

  await build(cookie,medium,meter(60))
  expect((await seen()).tier).toBe('medium')
  expect((await wallet(cookie)).balance).toBe(336)
  await build(cookie,complex,meter(150,'claude-opus-5-6'))
  expect((await seen()).tier).toBe('complex')
  const after=await wallet(cookie)
  expect(after.balance).toBe(186)
  expect(after.recent.map(r=>r.coins)).toEqual([150,60,4])

  // A failure, and a reply whose cost is unknown, are both free.
  const failed=await build(cookie,medium,meter(70),422)
  expect(failed.status).toBe(422)
  expect((await failed.json() as {error:string}).error).toContain('No coins used.')
  await build(cookie,simple,'unknown')
  expect((await wallet(cookie)).balance).toBe(186)
  // Never above the price shown before the build.
  await sql("INSERT INTO coin_gifts VALUES('maker','extra',1000,1)")
  const large=await json<{receipt:{coins:number}}>(build(cookie,simple,meter(90,'claude-haiku-5-5')))
  expect(large.receipt.coins).toBe(buildCeiling('simple'))
  expect(await sql("SELECT model,tier,coins,held FROM ai_usage WHERE success=1 ORDER BY rowid DESC LIMIT 1"))
    .toEqual([{model:'claude-haiku-5-5',tier:'simple',coins:buildCeiling('simple'),held:0}])
})

test('a small balance gets the best model it can pay for, then stops before any AI call',async()=>{
  const {join,build,seen,give,budget,wallet}=fixture()
  await budget()
  const cookie=await join('saver')
  await give('saver','test',buildCeiling('medium'))
  await build(cookie,complex,meter(80))
  expect((await seen()).tier).toBe('medium')
  await build(cookie,complex,meter(10,'claude-haiku-5-5'))
  expect((await seen()).tier).toBe('simple')
  expect((await wallet(cookie)).balance).toBe(10)
  const refused=await build(cookie,simple,meter(4,'claude-haiku-5-5'))
  expect(refused.status).toBe(402)
  expect(await refused.json()).toMatchObject({error:'This build needs up to 15 coins and you have 10 coins. Get coins to continue.'})
  expect((await seen()).calls).toBeUndefined()
  expect((await wallet(cookie)).balance).toBe(10)
})

test('an unknown model or impossible token count keeps the hold for review and charges nothing',async()=>{
  const {join,build,budget,wallet,sql}=fixture()
  await budget()
  const cookie=await join('odd','odd@example.com')
  await build(cookie,medium,meter(20,'claude-from-the-future'))
  expect((await wallet(cookie)).balance).toBe(400)
  expect(await sql('SELECT held,cost,success FROM ai_usage')).toEqual([{held:700_000,cost:0,success:1}])
})

const design={title:'Courier',format:'2d',concept:'Delivery',goal:'Deliver the parcel',controls:'Space',art:'Moon',audio:'Silence',
  constraints:['100 points'],roles:[{role:'gameplay',brief:'Delivery'},{role:'qa',brief:'Check the score'}],
  steps:[{title:'Delivery',prompt:'Deliver',acceptance:'Space gives 100 points.',roles:['gameplay','qa'],check:'win'}]}
const candidate=(color='#336699')=>({config:world(color),repaired:false,responseProbe:{actions:'right 6',tick:4},
  playtest:{status:'passed',runs:2,ticks:90,checks:['Prompt coverage','Repeatable victory','Visual response'].map(requirement=>
    ({origin:'proof',status:'matched',requirement,evidence:'Measured in a fresh simulation.'})),repaired:false,won:true},
  memory:{title:'Courier',format:'2d',objective:'Delivery',mechanics:['Delivery'],decisions:['Color '+color],verified:['Win']}})
const passed={visual:{status:'passed',summary:'The parcel is visible.',issues:[],frames:3,
  browser:{renderer:'canvas',input:'right 6',ticks:[0,4],width:960,height:540,response:{tick:4,pixels:900}}}}

test('a whole build charges plan and code, includes reviews and repairs, and stops charging at the shown price',async()=>{
  const {join,cloud,step,wallet,budget,give}=fixture()
  await budget()
  const cookie=await join('planner')
  await give('planner','test',1000)
  const start={action:'start',mode:'autonomous',format:'2d',prompt:medium}
  // The button showed a lower price, for example in a tab that is out of date.
  expect(await cloud(cookie,{...start,coins:gameCeiling('simple')})).toMatchObject({status:409,error:'The price changed. Check it and start again.'})
  const {build}=await cloud(cookie,{...start,coins:gameCeiling('medium')})
  expect(build).toMatchObject({tier:'medium',coins:0,coinCap:gameCeiling('medium')})
  expect(build).not.toHaveProperty('wantedTier')

  expect((await step({design},meter(20))).body).toMatchObject({kind:'design',tier:'medium'})
  expect((await wallet(cookie)).balance).toBe(980)
  expect((await step({candidate:candidate()},meter(70))).body).toMatchObject({kind:'build',tier:'medium'})
  expect((await wallet(cookie)).balance).toBe(910)
  const review=await step({visual:{status:'repair',reason:'visual',summary:'The parcel is too small.',issues:['Size'],frames:3}},{inputTokens:4000,cachedTokens:0,outputTokens:300})
  expect(review.body?.kind).toBe('review')
  expect(review.body).not.toHaveProperty('tier')
  expect((await step({candidate:candidate('#663399')},meter(90))).body?.kind).toBe('repair')
  expect((await wallet(cookie)).balance).toBe(910)
  const now=(await cloud(cookie,{action:'status',id:build.id})).build
  expect(now).toMatchObject({coins:90,models:['claude-sonnet-5-6'],status:'running'})
  expect(now.costMicros).toBeGreaterThan(180*coinMicros)
  expect(passed.visual.frames).toBe(3)
})

test('the plan can move an approved build to a larger model, never one that is already priced',async()=>{
  const {join,cloud,step,budget,give}=fixture()
  await budget()
  const big={...design,steps:Array.from({length:8},(_,i)=>({...design.steps[0],title:'Part '+i,check:i===7?'win':'play'})),
    architecture:{actors:'Courier',layout:'Town',progression:'Levels',economy:'Coins',conflicts:[],
      systems:['Player','Enemies','Shop'].map(name=>({name,input:'Keys',output:'State'}))}}
  const a=await join('approver'),b=await join('automatic'),c=await join('short')
  for(const name of ['approver','automatic'])await give(name,'test',1000)
  await give('short','test',gameStart('simple')+100)
  const run=async(cookie:string,mode:string)=>{
    const {build}=await cloud(cookie,{action:'start',mode,format:'2d',prompt:simple})
    expect(build.tier).toBe('simple')
    await step({design:big},meter(2,'claude-haiku-5-5'))
    return (await cloud(cookie,{action:'status',id:build.id})).build
  }
  expect(await run(a,'professional')).toMatchObject({status:'ready',tier:'complex',coinCap:gameCeiling('complex')})
  expect(await run(c,'professional')).toMatchObject({status:'ready',tier:'medium',wantedTier:'complex',coinCap:gameCeiling('medium')})
  expect(await run(b,'autonomous')).toMatchObject({status:'running',tier:'simple',coinCap:gameCeiling('simple')})
})

test('a creator can ask for a complex game, at its own price and never as something smaller',async()=>{
  const {join,cloud,step,budget,give,build,seen,wallet}=fixture()
  await budget()
  const cookie=await join('ambitious')
  await give('ambitious','test',gameStart('complex')-1)
  const start={action:'start',mode:'autonomous',format:'2d',prompt:simple}
  const short=await cloud(cookie,{...start,size:'complex',coins:gameCeiling('complex')})
  expect(short).toMatchObject({status:402,error:'A complex build needs 340 coins to start and you have 339 coins. Get coins or choose Auto.'})
  await give('ambitious','more',1)
  expect((await cloud(cookie,{...start,size:'huge'})).status).toBe(400)
  expect((await cloud(cookie,{...start,size:'complex',coins:gameCeiling('simple')})).status).toBe(409)
  const {build:job}=await cloud(cookie,{...start,size:'complex',coins:gameCeiling('complex')})
  expect(job).toMatchObject({tier:'complex',rich:true,coinCap:gameCeiling('complex')})
  expect((await step({design},meter(20,'claude-opus-5-6'))).body).toMatchObject({kind:'design',tier:'complex',rich:true})
  expect((await step({candidate:candidate()},meter(90,'claude-opus-5-6'))).body).toMatchObject({kind:'build',tier:'complex',rich:true})
  // The same words without the choice keep the automatic size.
  const other=await join('modest')
  await give('modest','test',1000)
  const {build:auto}=await cloud(other,start)
  expect(auto.tier).toBe('simple')
  expect(auto).not.toHaveProperty('rich')

  // A quick build follows the same rule. The service only ever sees the model size.
  const quick=await join('quick')
  await give('quick','test',buildCeiling('complex'))
  await build(quick,simple,meter(100,'claude-opus-5-6'),200,{size:'complex'})
  const call=await seen()
  expect(call).toMatchObject({calls:1,tier:'complex'})
  expect(call.body).not.toHaveProperty('size')
  const refused=await build(quick,simple,meter(100),200,{size:'complex'})
  expect(refused.status).toBe(402)
  expect((await seen()).calls).toBeUndefined()
  expect((await wallet(quick)).balance).toBe(150)
  expect((await build(quick,simple,meter(1),200,{size:'medium'})).status).toBe(400)
})

test('a build that runs out of coins keeps its draft, and a creator retry has its own price',async()=>{
  const {join,cloud,step,budget,give,sql,seen}=fixture()
  await budget()
  const cookie=await join('stopper')
  await give('stopper','test',gameStart('medium'))
  const {build}=await cloud(cookie,{action:'start',mode:'autonomous',format:'2d',prompt:complex})
  expect(build).toMatchObject({tier:'medium',wantedTier:'complex',coinCap:gameCeiling('medium')})
  await step({design},meter(planCeiling('medium')+9))
  const plan=(await cloud(cookie,{action:'status',id:build.id})).build
  expect(plan.coins).toBe(planCeiling('medium'))
  await sql("UPDATE coin_gifts SET coins=coins-1")
  expect((await step({candidate:candidate()},meter(70))).calls).toBeUndefined()
  const stopped=(await cloud(cookie,{action:'status',id:build.id})).build
  expect(stopped).toMatchObject({status:'stopped',error:'This needs up to 100 coins and you have 99 coins. Get coins to continue.'})
  await sql("UPDATE coin_gifts SET coins=coins+1000")
  const again=(await cloud(cookie,{action:'retry',id:build.id,seq:stopped.seq})).build
  expect(again).toMatchObject({status:'running',coinCap:gameCeiling('medium')})
  expect((await step({candidate:candidate()},meter(70))).body?.kind).toBe('build')
  expect((await seen()).calls).toBeUndefined()
})

test('a retry that the larger model takes over costs at most what the page says, and starts with that many coins',async()=>{
  const {join,cloud,step,wallet,budget,give,sql}=fixture()
  await budget()
  const cookie=await join('second_try')
  await give('second_try','test',1000)
  const {build}=await cloud(cookie,{action:'start',mode:'autonomous',format:'2d',prompt:medium})
  await step({design},meter(20))
  for(const part of ['A','B','C'])await step({error:'The replay failed.',rebuild:true,diagnostic:'Problem in system '+part},meter(4),422)
  const stopped=(await cloud(cookie,{action:'status',id:build.id})).build
  expect(stopped).toMatchObject({status:'stopped',tier:'medium',coins:20,progress:{strategy:'alternative'}})
  // The page says: "Retrying uses up to 100 coins, and none if it fails."
  await sql('UPDATE coin_gifts SET coins=coins-?',(await wallet(cookie)).balance-buildCeiling('medium'))
  await cloud(cookie,{action:'retry',id:build.id,seq:stopped.seq})
  expect((await step({candidate:candidate()},meter(190,'claude-opus-5-6'))).body).toMatchObject({kind:'build',tier:'complex'})
  expect((await wallet(cookie)).balance).toBe(0)
  expect((await cloud(cookie,{action:'status',id:build.id})).build.coins).toBe(20+buildCeiling('medium'))
})

test('a step that Studio cannot use gives its coins back',async()=>{
  const {join,cloud,step,budget,give,wallet,sql}=fixture()
  await budget()
  const cookie=await join('refunded')
  await give('refunded','test',500)
  const {build}=await cloud(cookie,{action:'start',mode:'autonomous',format:'2d',prompt:simple})
  await step({design:{...design,title:''}},meter(4,'claude-haiku-5-5'))
  expect((await cloud(cookie,{action:'status',id:build.id})).build).toMatchObject({status:'stopped',coins:0})
  expect((await wallet(cookie)).balance).toBe(500)
  expect(await sql('SELECT coins,cost FROM ai_usage')).toEqual([{coins:0,cost:4*coinMicros}])
})

test('bought coins that expire go first, then free coins, then packs, and old credits keep their value',async()=>{
  const {join,build,sql,status,give,budget}=fixture()
  await budget()
  const cookie=await join('buyer')
  const now=Date.now()
  await sql("INSERT INTO studio_orders(token,owner,sku,mode,created) VALUES('plan','buyer','creator','test',1),('pack','buyer','pack','test',1),('old','buyer','pack','test',1)")
  await sql("INSERT INTO studio_grants(receipt,token,amount,units,at,expires) VALUES('r-plan','plan',1299,20,1,?),('r-pack','pack',499,10,1,?)",now+day,Number.MAX_SAFE_INTEGER)
  await sql("INSERT INTO coin_grants VALUES('r-plan',50),('r-pack',500)")
  // Bought before coins. Two of its ten credits were already used.
  await sql("INSERT INTO studio_grants(receipt,token,amount,units,at,expires) VALUES('r-old','old',499,10,2,?)",Number.MAX_SAFE_INTEGER)
  for(const id of ['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222']){
    await sql("INSERT INTO ai_usage(id,username,started,model,rates,prompt_version,held,finished,success) VALUES(?,'buyer',1,'m','r','rooftop_runner_v1',0,2,1)",id)
    await sql("INSERT INTO studio_spend VALUES(?,'r-old')",id)
  }
  await give('buyer','test',30)
  expect((await status(cookie)).coins).toMatchObject({balance:980,free:30,paid:950})
  await build(cookie,medium,meter(66))
  expect((await status(cookie)).coins).toMatchObject({balance:914,free:14,paid:900})
  expect(await sql("SELECT receipt,coins FROM coin_spend")).toEqual([{receipt:'r-plan',coins:50},{receipt:'free',coins:16}])
  await build(cookie,medium,meter(20))
  const after=await status(cookie)
  expect(after.coins).toMatchObject({balance:894,free:0})
  expect(after.history.map(h=>[h.sku,h.remaining])).toEqual([['pack',400],['creator',0],['pack',494]])
})

test('a paid sandbox order adds its coins once and a refund takes them back',async()=>{
  const {join,send,sql,status}=fixture()
  const cookie=await join('shopper')
  await sql("INSERT INTO studio_orders(token,owner,sku,mode,created) VALUES('order','shopper','pack','test',1)")
  const receipt={token:'order',sku:'pack',customer:'cus_A',receipt:'cs_1',payment:'pi_1',amount:499,at:Date.now()-1000,expires:Number.MAX_SAFE_INTEGER}
  for(let i=0;i<2;i++)expect((await send('/test/receipt',receipt)).status).toBe(200)
  expect(await status(cookie)).toMatchObject({credits:500,coins:{balance:500,paid:500,free:0}})
  expect((await send('/test/receipt',{action:'reverse',reference:'pi_1'})).status).toBe(200)
  expect((await status(cookie)).coins!.balance).toBe(0)
})

test('invited testers keep free AI outside the shared budget and can switch to coins',async()=>{
  const {join,build,wallet,send,sql,json,seen}=fixture()
  const cookie=await join('invited','invited@example.com')
  await sql("INSERT INTO open_testers VALUES('invited')")
  expect(await wallet(cookie)).toMatchObject({active:false,tester:true})
  // The default budget cannot hold one medium build, but testers have none.
  expect(await json(build(cookie,medium,meter(75)))).toMatchObject({unlimited:true,receipt:{model:'claude-sonnet-5-6'}})
  expect((await seen()).tier).toBe('medium')
  expect(await sql('SELECT coins,cost FROM ai_usage')).toEqual([{coins:null,cost:75*coinMicros}])

  expect((await send('/api/creator/plans',{action:'coins',on:true},cookie)).status).toBe(200)
  expect(await wallet(cookie)).toMatchObject({active:true,tester:true,balance:400})
  const refused=await build(cookie,medium,meter(75))
  expect(refused.status).toBe(429)
  expect((await refused.json() as {error:string}).error).toContain('Studio reached its AI limit for now. Your coins are safe.')
  await sql('UPDATE ai_policy SET daily=800000,monthly=800000')
  expect(await json(build(cookie,medium,meter(75)))).toMatchObject({coins:325})
  expect((await send('/api/creator/plans',{action:'coins',on:false},cookie)).status).toBe(200)
  expect(await wallet(cookie)).toMatchObject({active:false})

  const other=await join('newcomer','new@example.com')
  expect((await send('/api/creator/plans',{action:'coins',on:false},other)).status).toBe(409)
})

test('the owner sees the coins that are left and what the used ones paid for',async()=>{
  const {join,build,send,sql,json,budget}=fixture()
  await budget()
  const cookie=await join('report','report@example.com')
  await sql("INSERT INTO studio_orders(token,owner,sku,mode,created) VALUES('report-pack','report','pack','test',1),('gone',NULL,'pack','test',1)")
  await sql("INSERT INTO studio_grants(receipt,token,amount,units,at,expires) VALUES('r-report','report-pack',499,10,1,?),('r-gone','gone',499,10,1,?)",Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER)
  await build(cookie,medium,meter(75))
  await build(cookie,medium,meter(75),422)
  await build(cookie,simple,meter(4,'claude-haiku-5-5'))
  await sql("INSERT INTO open_testers VALUES('report')")
  await build(cookie,complex,meter(200,'claude-opus-5-6'))
  const {coins,wallets,month}=await json<UsageSummary>(send('/test/summary'))
  expect(coins).toMatchObject({free:400-79,paid:500,used:79,usedPaid:0,costMicros:154*coinMicros})
  expect(coins!.models).toEqual([
    {model:'claude-sonnet-5-6',requests:2,coins:75,costMicros:150*coinMicros},
    {model:'claude-haiku-5-5',requests:1,coins:4,costMicros:4*coinMicros},
  ])
  // Free testing by invited people is outside the shared budget.
  expect(month.costMicros-wallets!.month.costMicros).toBe(200*coinMicros)
})

test('an extra answer that broke off stays in the books, but the creator neither pays for it nor gets locked out',async()=>{
  const {join,build,wallet,budget,sql}=fixture()
  await budget()
  const cookie=await join('patient','patient@example.com')
  const used=meter(60),lost=50*coinMicros
  expect((await build(cookie,medium,{...used,lost})).status).toBe(200)
  expect((await wallet(cookie)).balance).toBe(390)
  expect(await sql('SELECT cost,coins,lost FROM ai_usage')).toEqual([{cost:60*coinMicros,coins:10,lost}])
  // However much broke off, the next requests still start.
  await sql('UPDATE ai_usage SET cost=2000000,lost=1980000')
  expect((await build(cookie,medium,meter(5))).status).toBe(200)
  // A receipt can never turn the price below zero or into nonsense.
  for(const odd of [1e12,-5,'all'])await build(cookie,medium,{...meter(3),lost:odd})
  expect((await sql<{coins:number}>('SELECT coins FROM ai_usage ORDER BY started,rowid')).map(row=>row.coins)).toEqual([10,5,1,3,3])
})

test('failed work is free, but not without end',async()=>{
  const {join,build,wallet,budget}=fixture()
  await budget()
  const cookie=await join('unlucky','unlucky@example.com')
  let tries=0
  for(;tries<20;tries++)if((await build(cookie,medium,meter(75),422)).status===429)break
  expect(tries).toBe(4)
  expect((await wallet(cookie)).balance).toBe(400)
})

test('a 3D model costs what it used, joins the library and goes into a game, but its drawing is not kept',async()=>{
  const {join,reply,send,seen,wallet,json,budget,sql}=fixture()
  await budget()
  const cookie=await join('sculptor','sculptor@example.com'),picture='data:image/jpeg;base64,/9j/'+'QUJD'.repeat(100)
  const model={figure:1,name:'Red fox',lines:['ball body #e8762c at 0,30,0 size 40','ball head #e8762c at 0,66,0 size 34']}
  const make=(body:object={})=>send('/api/artwork',{slot:'figure',prompt:'A red fox',tier:'medium',...body},cookie)
  await reply({model},meter(17))
  const made=await json<{asset:{id:string;slot:string;prompt:string};recipe:object;coins:number;costMicros:number}>(make({picture}))
  expect(made).toMatchObject({asset:{slot:'figure',prompt:'Red fox'},recipe:model,coins:17,costMicros:17*coinMicros})
  expect((await seen()).body).toMatchObject({slot:'figure',picture,tier:'medium'})
  expect((await wallet(cookie)).balance).toBe(383)
  expect((await wallet(cookie)).recent[0]).toMatchObject({coins:17})
  const stored=await send('/api/artwork/'+made.asset.id,undefined,cookie)
  expect(await stored.json()).toEqual(model)
  expect((await json<{assets:{id:string;slot:string}[]}>(send('/api/artwork',undefined,cookie))).assets).toMatchObject([{id:made.asset.id,slot:'figure'}])
  for(const {name} of await sql<{name:string}>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'"))
    expect(JSON.stringify(await sql('SELECT * FROM "'+name+'"')),name).not.toContain('QUJDQUJD')

  // Failed and impossible requests are free. A detailed model has its own limit.
  await reply({error:'This model did not come out well.'},meter(20),422)
  expect((await make()).status).toBe(422)
  expect((await make({tier:'simple'})).status).toBe(400)
  expect((await make({prompt:''})).status).toBe(400)
  await reply({model},meter(400,'claude-opus-5-6'))
  expect(await json(make({tier:'complex'}))).toMatchObject({coins:figureCeiling('complex')})
  expect((await wallet(cookie)).balance).toBe(383-figureCeiling('complex'))
  await reply({model:{...model,lines:['alert(1)']}},meter(5))
  expect((await make()).status).toBeGreaterThanOrEqual(400)

  // A change sends the model that is there. Only paintings are read from the stored pictures.
  await reply({model:{...model,name:'Red fox 2'}},meter(9))
  expect(await json(make({prompt:'Add a green hat',base:model}))).toMatchObject({asset:{slot:'figure',prompt:'Red fox 2'},coins:9})
  expect((await seen()).body).toMatchObject({slot:'figure',prompt:'Add a green hat',base:model})

  // Only a figure that the game draws takes it, and only from its owner.
  const village=(kind:string)=>creativeWorld(applyProgram({result:'project',format:'3d',title:'Village',objective:'Walk to the gate',memory:'',init:['s.x=0;'],
    draw:["camera(0,5,9,0,0,0,50);model('"+kind+"',s.x,.5,0,1,'#ff0000',0);"],update:[],modules:[],
    composition:{systems:[{id:'finish',label:'Walk',dependsOn:[],update:['if(i.right)s.x+=.1;if(i.pressA){score(1);win();}']}],
      tests:[{actions:['a'],field:'won',op:'eq',value:1}],remove:[]}},'3d'))
  const save=(who:string,config:object,artwork:object)=>send('/api/games',{draft:{title:'Village',description:'A small village',prompt:'A village',config,artwork}},who)
  const saved=await save(cookie,village('wolf'),{'figure-wolf':made.asset.id})
  expect([saved.status,(await saved.json() as {error?:string}).error]).toEqual([200,undefined])
  expect((await save(cookie,village('hero'),{'figure-wolf':made.asset.id})).status).toBe(400)
  const thief=await join('thief','thief@example.com')
  expect((await save(thief,village('wolf'),{'figure-wolf':made.asset.id})).status).toBeGreaterThanOrEqual(400)
  expect((await send('/api/artwork/'+made.asset.id,undefined,thief)).status).toBe(404)
})

/** The smallest file that passes for a still picture of this size. */
function still([width,height]:readonly [number,number]){
  const file=Buffer.alloc(30)
  file.write('RIFF');file.writeUInt32LE(22,4);file.write('WEBPVP8L',8);file.writeUInt32LE(10,16)
  file[20]=0x2f;file.writeUInt32LE(width-1+(height-1)*16384,21)
  return file.toString('base64')
}
const paint=(tokens:number,more:object={})=>({inputTokens:1000,cachedTokens:0,outputTokens:tokens,...more})
type Painted={asset:HeroAsset;costMicros:number;coins:number;error?:string}

test('painted heroes: titles, one wide picture for each, icons and faces join the library and go into the game',async()=>{
  const {join,reply,send,seen,wallet,json,budget,sql}=fixture()
  await budget()
  const cookie=await join('painter','painter@example.com'),order=(body:object,who=cookie)=>send('/api/artwork',body,who)
  const config=arenaWorld({...defaultArena(),heroes:['flint','sable']},'Painted Test')
  const save=(who:string,patch:object={},artwork?:object)=>send('/api/games',{draft:{title:'Painted Test',description:'Two heroes',prompt:'Two heroes',
    config:{...config,arena:{...config.arena,...patch}},artwork}},who)
  const {game:{id:game}}=await json<{game:{id:string}}>(save(cookie))
  const cast={slot:'cast',look:'painted',language:'English',title:'Painted Test',world:'A forge above the clouds',
    heroes:['flint','sable'].map(id=>({id,name:id,facts:'warden, hammer, main color #ff974f',spells:['Dash','Shield','Stun','Nova']}))}
  const cards=cast.heroes.map(({id})=>({id,title:'The Kiln Keeper',story:'One. Two.',brief:'A smith',icons:['a','b','c','d']}))

  // Texts are paid like everything else, and go into the game instead of the library.
  await reply({cast:cards},meter(16))
  expect(await json(order(cast))).toEqual({cast:cards,costMicros:16*coinMicros,coins:16})
  expect((await seen()).body).toEqual(cast)
  expect((await wallet(cookie)).recent[0]).toMatchObject({coins:16,what:'Hero texts'})

  // The painting. Its service saw the order only, and the library knows the hero, the game and the face.
  const splash={slot:'splash',look:'painted',hero:'flint',game,colors:['#ff974f','#fff0c0'],brief:'A smith with a hammer'}
  await reply({image:still(pictureSize('splash')),face:[30,27,34]},paint(1413))
  const first=await json<Painted>(order(splash))
  expect(first).toMatchObject({asset:{slot:'splash',prompt:splash.brief,style:'Painted fantasy',hero:'flint',game,face:[30,27,34]},costMicros:47390,coins:24})
  expect((await seen()).body).toEqual(splash)
  expect((await wallet(cookie)).balance).toBe(400-16-24)

  // The next hero follows its brushwork. Icons do so when they are asked to.
  await reply({image:still(pictureSize('splash')),face:'nowhere'},paint(1413,{imageTokens:800}))
  const second=await json<Painted>(order({...splash,hero:'sable',like:first.asset.id}))
  expect(second.asset).toMatchObject({hero:'sable',face:usualFace})
  expect((await seen()).body).toMatchObject({hero:'sable',picture:{role:'style',data:still(pictureSize('splash'))}})
  const skills={slot:'skills',look:'painted',hero:'flint',game,colors:splash.colors,icons:['a horseshoe','a shield','a bell','a spark']}
  await reply({image:still(pictureSize('skills'))},paint(535))
  const icons=await json<Painted>(order(skills))
  expect(icons.asset).toMatchObject({slot:'skills',prompt:'a horseshoe · a shield · a bell · a spark',hero:'flint'})
  expect(icons.asset).not.toHaveProperty('face')

  // A change starts from the painting itself.
  await reply({image:still(pictureSize('splash')),face:[31,26,33]},paint(1413,{imageTokens:900}))
  const changed=await json<Painted>(order({...splash,base:first.asset.id,wish:'A red scarf'}))
  expect(changed.asset).toMatchObject({parent:first.asset.id,prompt:'A smith with a hammer A red scarf',hero:'flint'})
  expect((await seen()).body).toMatchObject({picture:{role:'now'},wish:'A red scarf'})

  // The face comes from the browser, for free, at one size only. It keeps the place that it was cut from.
  const before=(await wallet(cookie)).balance,part={slot:'portrait',from:changed.asset.id,face:[70,45,34],image:still(faceSize)}
  const face=await json<Painted>(order(part))
  expect(face.asset).toMatchObject({slot:'portrait',hero:'flint',game,parent:changed.asset.id,style:'Painted fantasy',face:[70,45,34]})
  for(const wrong of [{image:still([1024,1024])},{slot:'splash'},{hero:'sable'},{face:undefined},{face:[70,45]},{face:[70,45,2]},{face:[170,45,34]},{face:'70,45,34'}])
    expect((await order({...part,...wrong})).status,JSON.stringify(wrong).slice(0,60)).toBeGreaterThanOrEqual(400)
  expect((await order({...part,from:icons.asset.id})).status).toBe(404)
  expect((await wallet(cookie)).balance).toBe(before)
  expect(await seen()).toEqual({})

  const {assets}=await json<{assets:HeroAsset[]}>(send('/api/artwork',undefined,cookie))
  expect(assets.map(a=>[a.slot,a.hero,a.game]).sort()).toEqual([['portrait','flint',game],['skills','flint',game],['splash','flint',game],['splash','flint',game],['splash','sable',game]])
  expect(assets.find(a=>a.slot==='portrait')?.face).toEqual(part.face)

  // All of it goes into the game, for heroes that are in it.
  const artwork={'splash-flint':changed.asset.id,'skills-flint':icons.asset.id,'portrait-flint':face.asset.id,'splash-sable':second.asset.id}
  const stories={flint:{title:'The Kiln Keeper',story:'He held the gate alone.',face:[31,26]},sable:{title:'The Pale Hunter'}}
  const saved=await save(cookie,{cast:stories},artwork)
  expect([saved.status,(await saved.json() as {error?:string}).error]).toEqual([200,undefined])
  for(const wrong of [{'splash-nobody':changed.asset.id},{'splash-flint':icons.asset.id},{'skills-flint':changed.asset.id},{'portrait-flint':changed.asset.id}])
    expect((await save(cookie,{},wrong)).status,JSON.stringify(wrong)).toBeGreaterThanOrEqual(400)
  for(const wrong of [{flint:{title:'x'.repeat(41)}},{flint:{note:'x'}},{'no body':{title:'x'}},{flint:{face:[1,2,3]}}])
    expect((await save(cookie,{cast:wrong})).status,JSON.stringify(wrong)).toBe(400)

  // Every picture leaves with the mark for AI pictures, whatever its description says.
  await sql("UPDATE art_assets SET prompt='Imported steel armor' WHERE id=?",changed.asset.id)
  for(const {id} of [changed.asset,face.asset])
    expect(Buffer.from(await (await send('/api/artwork/'+id,undefined,cookie)).arrayBuffer()).includes('trainedAlgorithmicMedia')).toBe(true)

  // A browser keeps a picture and only asks whether it may still show it.
  const full=await send('/api/artwork/'+changed.asset.id,undefined,cookie),tag={'If-None-Match':full.headers.get('ETag')!}
  expect(full.headers.get('Cache-Control')).toBe('private, no-cache')
  await full.arrayBuffer()
  const again=await send('/api/artwork/'+changed.asset.id,undefined,cookie,tag)
  expect([again.status,await again.text()]).toEqual([304,''])
  expect((await send('/api/artwork/'+first.asset.id,undefined,cookie,tag)).status).toBe(200)

  // Nobody paints for, from or into the games of others.
  const thief=await join('thief','thief@example.com')
  expect((await send('/api/artwork/'+changed.asset.id,undefined,thief,tag)).status).toBe(404)
  expect((await order(splash,thief)).status).toBe(404)
  for(const body of [{...splash,game:undefined,like:first.asset.id},{...splash,game:undefined,base:first.asset.id,wish:'Mine'},{...part,from:first.asset.id}])
    expect((await order(body,thief)).status).toBe(404)
  expect((await save(thief,{},artwork)).status).toBeGreaterThanOrEqual(400)
  expect((await wallet(thief)).balance).toBe(400)
})

test('a painting that cannot be read right now costs nothing and holds no coins',async()=>{
  const {join,reply,send,json,seen,wallet,budget,sql}=fixture()
  await budget()
  const cookie=await join('cellar','cellar@example.com')
  const splash={slot:'splash',look:'painted',hero:'flint',colors:['#ff974f','#fff0c0'],brief:'A smith with a hammer'}
  await reply({image:still(pictureSize('splash')),face:[30,27,34]},paint(1413))
  const {asset}=await json<Painted>(send('/api/artwork',splash,cookie)),{balance}=await wallet(cookie)
  const last=()=>sql('SELECT finished IS NULL AS open,success,cost,held FROM ai_usage ORDER BY rowid DESC LIMIT 1')
  await seen()
  await send('/test/broken',{on:true})
  const change={...splash,base:asset.id,wish:'A red scarf'},answer=await send('/api/artwork',change,cookie)
  expect([answer.status,await answer.json()]).toEqual([409,{error:'This painting could not be loaded. Nothing was charged.'}])
  expect(await seen()).toEqual({})
  expect(await last()).toEqual([{open:0,success:0,cost:0,held:0}])
  // A painting that only shows the style is a help. The next hero does not wait for it.
  expect((await send('/api/artwork',{...splash,hero:'sable',like:asset.id},cookie)).status).toBe(200)
  expect((await seen()).body).not.toHaveProperty('picture')
  await send('/test/broken',{on:false})
  expect((await wallet(cookie)).balance).toBeLessThan(balance)
  expect((await send('/api/artwork',change,cookie)).status).toBe(200)
  expect((await seen()).body).toMatchObject({picture:{role:'now'}})
})

test('an answer that got lost is found again, and by nobody else',async()=>{
  const {join,reply,send,json,budget,sql}=fixture()
  await budget()
  const cookie=await join('tunnel','tunnel@example.com'),thief=await join('thief','thief@example.com')
  const order=(id:string,body:object)=>send('/api/artwork',body,cookie,{'Idempotency-Key':id})
  const outcome=async(id:string,who=cookie)=>{const r=await send('/api/art-orders/'+id,undefined,who);return [r.status,await r.json()]}
  const [painting,texts,broken]=Array.from({length:3},()=>crypto.randomUUID()),none=[404,{error:'Order not found.'}]
  const splash={slot:'splash',look:'painted',hero:'flint',colors:['#ff974f','#fff0c0'],brief:'A smith with a hammer'}
  const cast={slot:'cast',look:'painted',language:'English',title:'Painted Test',world:'A forge',heroes:[{id:'flint',name:'Flint',facts:'warden, hammer',spells:['Dash','Shield','Stun','Nova']}]}
  const cards=[{id:'flint',title:'The Kiln Keeper',story:'One. Two.',brief:'A smith',icons:['a','b','c','d']}]
  expect(await outcome(painting)).toEqual(none)

  await reply({image:still(pictureSize('splash')),face:[30,27,34]},paint(1413))
  const {asset,costMicros,coins}=await json<Painted>(order(painting,splash))
  expect(await outcome(painting)).toEqual([200,{state:'done',asset,costMicros,coins}])
  await reply({cast:cards},meter(12))
  expect((await order(texts,cast)).status).toBe(200)
  expect(await outcome(texts)).toEqual([200,{state:'done',cast:cards,costMicros:12*coinMicros,coins:12}])
  await reply({error:'The painter did not want to paint this.'},empty,422)
  expect((await order(broken,splash)).status).toBe(422)
  expect(await outcome(broken)).toEqual([200,{state:'failed'}])
  // The same number never starts twice, so asking again is safe.
  expect((await order(painting,splash)).status).toBe(409)
  for(const id of [painting,texts,broken])expect(await outcome(id,thief)).toEqual(none)
  expect((await outcome(painting,''))[0]).toBe(401)
  for(const path of [painting+'?x=1',painting.slice(1),painting+'/more'])expect((await send('/api/art-orders/'+path,undefined,cookie)).status,path).toBe(404)

  // Still under way, and then lost for good.
  await sql('UPDATE ai_usage SET finished=NULL,success=NULL WHERE id=?',broken)
  expect(await outcome(broken)).toEqual([200,{state:'open'}])
  await sql('UPDATE ai_usage SET started=started-600000,expires=NULL WHERE id=?',broken)
  expect(await outcome(broken)).toEqual([200,{state:'failed'}])

  // Texts go after a month, and a painting when its creator deletes it.
  const later=async(days:number)=>{
    await sql('UPDATE art_orders SET at=at-?',days*day)
    await reply({image:still(pictureSize('splash')),face:[30,27,34]},paint(1413))
    await order(crypto.randomUUID(),splash)
  }
  await later(20)
  expect(await outcome(texts)).toMatchObject([200,{cast:cards}])
  await later(20)
  expect(await outcome(texts)).toEqual([200,{state:'done',costMicros:12*coinMicros,coins:12}])
  expect(await outcome(painting)).toEqual([200,{state:'done',asset,costMicros,coins}])
  await sql('DELETE FROM art_assets WHERE id=?',asset.id)
  expect(await outcome(painting)).toEqual([200,{state:'done',costMicros,coins}])
  // Texts that nobody can use are not paid.
  await reply({cast:'none'},meter(12))
  const before=await sql('SELECT coalesce(sum(coins),0) n FROM ai_usage')
  expect((await order(crypto.randomUUID(),cast)).status).toBe(502)
  expect(await sql('SELECT coalesce(sum(coins),0) n FROM ai_usage')).toEqual(before)
})

/** Paintings that nobody has heard of again since `age` milliseconds. They hold 35 coins each. */
const under=(sql:ReturnType<typeof fixture>['sql'])=>async(owner:string,age=0,count=3)=>{for(let i=0;i<count;i++){
  const id=crypto.randomUUID()
  await sql(`INSERT INTO ai_usage(id,username,started,model,rates,prompt_version,held,coins) VALUES(?,?,?,'gpt-image-2.6-sunburst','r','jotcade_splash_v1',70000,0)`,id,owner,Date.now()-age)
  await sql("INSERT INTO coin_spend VALUES(?,'free',?)",id,ceilings.splash)
}}

test('coins of a page that was closed come back by themselves',async()=>{
  const {join,json,send,build,cloud,wallet,give,budget,sql}=fixture(),paint=under(sql)
  await budget()
  const shown=async(cookie:string)=>{const {coins,held}=await json(send('/api/preview',undefined,cookie));return {coins,held}}
  const all={coins:112,held:undefined}
  for(const look of [shown,async(cookie:string)=>({coins:(await wallet(cookie)).balance,held:undefined}),
    async(cookie:string)=>{expect((await build(cookie,medium,meter(1),200,{coins:buildCeiling('medium')})).status).toBe(200);return all},
    async(cookie:string)=>{expect((await cloud(cookie,{action:'start',mode:'autonomous',format:'2d',prompt:simple,coins:gameCeiling('simple')})).build.tier).toBe('simple');return all}]){
    const name='left'+Math.random().toString(36).slice(2,8),cookie=await join(name)
    await give(name,'test',112)
    // While they can still arrive, the page knows that the coins are only held.
    await paint(name,160_000)
    expect(await shown(cookie)).toEqual({coins:7,held:105})
    await sql('UPDATE ai_usage SET started=started-6000 WHERE username=?',name)
    expect(await look(cookie)).toEqual(all)
  }
  // An answer brings the same numbers as a new look at the page.
  const busy=await join('busybee')
  await give('busybee','test',200)
  await paint('busybee')
  const answer=await json(build(busy,simple,meter(4)))
  expect(answer).toMatchObject({coins:91,held:105})
  expect(await shown(busy)).toEqual({coins:91,held:105})
})

test('a planned build is sized from everything that was said, as on the page',async()=>{
  const {join,send,reply,seen,give,budget,sql}=fixture(),thread=crypto.randomUUID()
  await budget()
  const cookie=await join('planner')
  await give('planner','test',900)
  await sql("INSERT INTO studio_chats(id,owner,request) VALUES(?,'planner','x')",thread)
  const mood=' The mood is calm and the light is warm.'.repeat(27)
  for(const [i,text] of [complex+'.'+mood,'Softer colours.'+mood,'Slower music.'+mood,'Wider streets.'+mood].entries())
    await sql("INSERT INTO studio_turns(thread,position,action,prompt,reply) VALUES(?,?,'plan',?,?)",thread,i*2,text,'A plan. '+'Step by step. '.repeat(140))
  await seen()
  await reply({config:world('#aa3311'),remaining:30},meter(60,'claude-opus-5-6'))
  const r=await send('/api/preview',{prompt:'Build the game we just planned.',mode:'world',dimension:'creative',format:'2d',chat:{action:'build',thread,after:8},coins:buildCeiling('complex')},cookie)
  expect(r.status).toBe(200)
  const {tier,body}=await seen() as {tier?:string;body?:{chat?:{history?:unknown[]}}}
  expect(tier).toBe('complex')
  // The AI itself gets the last messages only.
  expect(body!.chat!.history).toHaveLength(6)
})

test('coins that paintings only hold are waited for, and no smaller model starts without a word',async()=>{
  const {join,send,build,cloud,step,seen,wallet,give,budget,sql}=fixture(),paint=under(sql)
  await budget()
  const held={status:409,error:'The paintings in progress still hold some of your coins. Try again in a minute.'}
  const changed={status:409,error:'The price changed. Check it and start again.'}
  const answer=async(r:Promise<{status:number;json():Promise<unknown>}>)=>({status:(await r).status,...await (await r).json() as object})
  /** They are done, and used this many coins each. */
  const finish=async(used:number)=>{
    await sql('UPDATE coin_spend SET coins=? WHERE request IN (SELECT id FROM ai_usage WHERE finished IS NULL)',used)
    await sql('UPDATE ai_usage SET finished=started,success=1,held=0,coins=?,cost=? WHERE finished IS NULL',used,used*coinMicros)
  }
  const most={coins:buildCeiling('medium')}
  await seen()

  // An edit in the chat. The button named the middle model and its price.
  const muralist=await join('muralist')
  await give('muralist','test',180)
  await paint('muralist')
  expect((await wallet(muralist)).balance).toBe(75)
  expect(await answer(build(muralist,medium,meter(60),200,most))).toMatchObject(held)
  // Even with those coins there would be too few for this one.
  expect(await answer(build(muralist,medium,meter(60),200,{size:'complex'}))).toMatchObject({status:402,error:'A complex build needs up to 250 coins and you have 75 coins. Get coins or choose Auto.'})
  await finish(30)
  expect(await answer(build(muralist,medium,meter(60),200,most))).toMatchObject(changed)
  expect(await seen()).toEqual({})
  // The page has read the balance again, and the button names the smaller one.
  expect((await build(muralist,medium,meter(4,'claude-haiku-5-5'),200,{coins:buildCeiling('simple')})).status).toBe(200)
  expect(await seen()).toMatchObject({calls:1,tier:'simple'})
  // With enough coins the larger one works, but never for more than the button said.
  await give('muralist','more',200)
  expect((await build(muralist,medium,meter(60),200,most)).status).toBe(200)
  expect(await seen()).toMatchObject({calls:1,tier:'medium'})
  const before=(await wallet(muralist)).balance
  expect((await build(muralist,medium,meter(90,'claude-haiku-5-5'),200,{coins:buildCeiling('simple')})).status).toBe(200)
  expect(await seen()).toMatchObject({calls:1,tier:'simple'})
  expect((await wallet(muralist)).balance).toBe(before-buildCeiling('simple'))

  // Nobody is asked to buy coins that come back in a minute.
  const waiter=await join('waiter')
  await give('waiter','test',112)
  await paint('waiter')
  expect(await answer(build(waiter,simple,meter(4)))).toMatchObject(held)
  expect(await cloud(waiter,{action:'start',mode:'autonomous',format:'2d',prompt:simple})).toMatchObject(held)
  const talk={prompt:'What is missing?',dimension:'creative',chat:{action:'discuss',thread:crypto.randomUUID(),after:0}}
  expect(await answer(send('/api/preview',talk,waiter))).toMatchObject(held)
  const order={prompt:simple,mode:'world',dimension:'creative',chat:{action:'build',thread:crypto.randomUUID(),after:0}}
  for(const body of [{...talk,coins:10},{...order,coins:'100'},{...order,coins:0}])
    expect((await send('/api/preview',body,waiter)).status).toBe(400)
  // The same when the button named a larger one that would be too much by now. In a minute a small one can start.
  expect(await answer(build(waiter,medium,meter(4),200,{coins:buildCeiling('complex')}))).toMatchObject(held)
  expect(await cloud(waiter,{action:'start',mode:'autonomous',format:'2d',prompt:medium,coins:gameCeiling('complex')})).toMatchObject(held)
  // Nothing smaller was asked for here, and waiting would not help.
  expect(await cloud(waiter,{action:'start',mode:'autonomous',format:'2d',prompt:medium,size:'complex',coins:gameCeiling('complex')}))
    .toMatchObject({status:402,error:'A complex build needs 340 coins to start and you have 7 coins. Get coins or choose Auto.'})

  // A whole game.
  const planner=await join('planner'),start={action:'start',mode:'autonomous',format:'2d',prompt:medium,coins:gameCeiling('medium')}
  await give('planner','test',230)
  await paint('planner')
  expect(await cloud(planner,start)).toMatchObject(held)
  await finish(32)
  expect((await wallet(planner)).balance).toBe(134)
  expect(await cloud(planner,start)).toMatchObject(changed)
  await give('planner','more',86)
  const {build:game}=await cloud(planner,start)
  expect(game).toMatchObject({tier:'medium',coinCap:gameCeiling('medium')})
  expect((await step({design},meter(40))).body).toMatchObject({kind:'design'})
  // Its next step waits for the coins that paintings hold, and goes on by itself.
  await paint('planner')
  expect((await wallet(planner)).balance).toBe(75)
  expect(await step({candidate:candidate()},meter(70))).toEqual({})
  expect((await cloud(planner,{action:'status',id:game.id})).build).toMatchObject({status:'running',coins:40})
  await finish(24)
  expect((await step({candidate:candidate()},meter(70))).body).toMatchObject({kind:'build',tier:'medium'})
  // Coins that are really gone stop it.
  expect((await cloud(planner,{action:'status',id:game.id})).build).toMatchObject({status:'running',coins:110})
})

test('paintings that are still under way do not count as attempts that failed',async()=>{
  const {join,build,budget,sql}=fixture()
  await budget()
  const cookie=await join('busy','busy@example.com')
  expect((await build(cookie,simple,meter(20))).status).toBe(200)
  // That game cost much more than its coins.
  await sql('UPDATE ai_usage SET cost=cost+450000')
  for(let i=0;i<3;i++)await sql(`INSERT INTO ai_usage(id,username,started,model,rates,prompt_version,held,coins)
    SELECT ?,username,started,model,rates,'jotcade_splash_v1',70000,0 FROM ai_usage WHERE finished IS NOT NULL`,crypto.randomUUID())
  expect((await build(cookie,simple,meter(20))).status).toBe(200)
  await sql('UPDATE ai_usage SET finished=started,success=0 WHERE finished IS NULL')
  expect((await build(cookie,simple,meter(20))).status).toBe(429)
})

test('a painting that fails is free, a wrong order never starts, and faces do not pile up',async()=>{
  const {join,reply,send,seen,wallet,json,budget,sql}=fixture()
  await budget()
  const cookie=await join('novice','novice@example.com'),order=(body:object)=>send('/api/artwork',body,cookie)
  const splash={slot:'splash',look:'anime',hero:'hero-3',colors:['#ff974f','#fff0c0'],brief:'A smith with a hammer'}
  await reply({error:'The painter did not want to paint this.'},empty,422)
  expect((await order(splash)).status).toBe(422)
  await reply({error:'The painter could not finish. Try again.'},'unknown',502)
  expect((await order(splash)).status).toBe(502)
  // A picture of another size is not saved and not paid.
  await reply({image:still([1024,1024])},paint(1413))
  expect((await order(splash)).status).toBe(502)
  await seen()
  for(const body of [{...splash,look:'photo'},{...splash,brief:''},{...splash,base:crypto.randomUUID()},{...splash,picture:{role:'now',data:'UklGR'}},{slot:'splash',prompt:'A smith',style:'Storybook'},{slot:'cast'}])
    expect((await order(body)).status,JSON.stringify(body)).toBe(400)
  expect((await order({...splash,game:crypto.randomUUID()})).status).toBe(404)
  expect((await order({...splash,like:crypto.randomUUID()})).status).toBe(404)
  expect(await seen()).toEqual({})
  expect((await wallet(cookie)).balance).toBe(400)

  await reply({image:still(pictureSize('splash')),face:[30,27,34]},paint(1413))
  const {asset}=await json<Painted>(order(splash))
  const cut=()=>json<Painted>(order({slot:'portrait',from:asset.id,face:usualFace,image:still(faceSize)}))
  const faces=[] as string[]
  for(let i=0;i<10;i++)faces.push((await cut()).asset.id)
  expect(await sql("SELECT count(*) n FROM art_assets WHERE slot='portrait'")).toEqual([{n:8}])
  expect(await sql("SELECT count(*) n FROM art_assets WHERE id=?",faces[9])).toEqual([{n:1}])
  // Faces do not use up the room for own pictures.
  await sql("UPDATE art_assets SET owner='novice'")
  const own=await json<Painted>(order({slot:'portrait',importImage:still([1024,1024])}))
  expect(own.asset.prompt).toBe('Imported portrait')
  // The file of a painting can be lost. Then nothing starts and nothing is paid.
  await sql("UPDATE art_heroes SET asset=? WHERE asset=?",own.asset.id,faces[9])
  await sql("INSERT INTO art_assets SELECT '11111111-1111-4111-8111-111111111111',owner,slot,prompt,style,created,1 FROM art_assets WHERE id=?",asset.id)
  await sql("INSERT INTO art_heroes VALUES('11111111-1111-4111-8111-111111111111','hero-3',NULL,NULL,NULL)")
  const balance=(await wallet(cookie)).balance
  await seen()
  expect((await order({...splash,base:'11111111-1111-4111-8111-111111111111',wish:'Red'})).status).toBe(409)
  expect(await seen()).toEqual({})
  expect((await wallet(cookie)).balance).toBe(balance)
  // The style can be missing. The painting comes without it.
  expect((await order({...splash,like:'11111111-1111-4111-8111-111111111111'})).status).toBe(200)
  expect((await seen()).body).not.toHaveProperty('picture')
})

test('smaller requests use their own prices',()=>{
  expect(Math.max(...Object.values(ceilings))).toBeLessThan(gameStart('medium'))
  expect(gifts.welcome.coins).toBeGreaterThanOrEqual(gameCeiling('medium'))
  expect(gifts.welcome.coins).toBeGreaterThanOrEqual(gameStart('complex'))
})

test('a step that no check confirms gives back all its coins, also those of earlier attempts, but not the plan',async()=>{
  const {join,cloud,step,budget,give,wallet}=fixture()
  await budget()
  const cookie=await join('undecided')
  await give('undecided','test',1000)
  const {build}=await cloud(cookie,{action:'start',mode:'autonomous',format:'2d',prompt:medium})
  await step({design},meter(20))
  const draft={...candidate('#336699'),playtest:{status:'partial',runs:3,ticks:400,checks:[],repaired:false,won:false}}
  await step({candidate:candidate()},meter(70))
  expect((await wallet(cookie)).balance).toBe(910)
  // The browser review objects, the repair costs nothing and still does not convince it.
  const objection={visual:{status:'repair',reason:'visual',summary:'The parcel is too small.',issues:['Size'],frames:3}}
  await step(objection,meter(1))
  await step({error:'No check confirmed the parcel.',diagnosis:'unverified',draft},meter(30),422)
  const stopped=(await cloud(cookie,{action:'status',id:build.id})).build
  expect(stopped).toMatchObject({status:'stopped',coins:20,unproven:{version:1,base:0,step:0}})
  expect((await wallet(cookie)).balance).toBe(980)
  const kept=await cloud(cookie,{action:'keep',id:build.id,seq:stopped.seq})
  expect(kept.build).toMatchObject({status:'complete',coins:20,milestones:[{unverified:true}]})
  expect((await wallet(cookie)).balance).toBe(980)
})

test('the AI cost of one game stops at its limit, and only the creator can raise it',async()=>{
  const {join,cloud,step,budget,give,wallet,sql}=fixture()
  await budget()
  const cookie=await join('capped')
  await give('capped','test',1000)
  const {build}=await cloud(cookie,{action:'start',mode:'autonomous',format:'2d',prompt:medium})
  const first=await step({design},meter(20))
  expect(first.body?.budget).toBeGreaterThan(900_000)
  expect(first.body?.budget).toBeLessThan(costCeiling('medium'))
  // One browser review always stays affordable, so the limit for the rest is lower.
  await sql("UPDATE cloud_builds SET data=json_set(data,'$.costMicros',?) WHERE id=?",costCeiling('medium')-10_000,build.id)
  expect((await step({candidate:candidate()},meter(70))).calls).toBeUndefined()
  const stopped=(await cloud(cookie,{action:'status',id:build.id})).build
  expect(stopped).toMatchObject({status:'stopped',diagnosis:'budget',coins:20})
  expect(stopped.error).toContain('reached its AI cost limit')
  expect(stopped).not.toHaveProperty('costCap')
  await cloud(cookie,{action:'retry',id:build.id,seq:stopped.seq})
  const again=await step({candidate:candidate()},meter(70))
  expect(again.body?.kind).toBe('build')
  expect(again.body?.budget).toBeGreaterThan(300_000)
  expect(again.body?.budget).toBeLessThanOrEqual(extraCost('medium','build'))
  expect((await wallet(cookie)).balance).toBe(910)
})

test('bought coins always bring in more than the most a game can cost',()=>{
  const cheapestCoin=Math.min(...Object.values(offers).map(offer=>offer.amount*10_000/offer.coins))
  for(const tier of ['simple','medium','complex'] as const){
    expect(costCeiling(tier)).toBeGreaterThan(gameCeiling(tier)*coinMicros)
    expect(costCeiling(tier)).toBeLessThan(gameCeiling(tier)*cheapestCoin)
  }
})
