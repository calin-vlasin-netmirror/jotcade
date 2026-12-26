import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,expect,test,vi} from 'vitest'
import {payoutRoute} from './creatorPayouts'
import sandbox from './stripeSandbox.json'

const account='acct_Creator',binding=crypto.randomUUID(),bankId='ba_TestBank'
const env={STRIPE_TEST_SECRET:'sk_test_mock',STRIPE_TEST_CATALOG:JSON.stringify({account:sandbox.account,portal:'bpc_Test',
  prices:{pro:'price_pro',studio:'price_studio',creator:'price_creator',pack:'price_pack'}})}
const withdraw=()=>({action:'withdraw',amount:1000,currency:'ron',bankLast4:'1234',requestId:crypto.randomUUID()})
const status={action:'status'}
const now=Date.now()
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,platform:'browser',format:'esm',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {initCreatorPayouts,payoutAction} from './server/staging/creatorPayouts'
      export class Store {
        constructor(ctx){
          this.storage=ctx.storage
          const db=this.storage.sql
          db.exec('CREATE TABLE IF NOT EXISTS creator_connect(owner TEXT PRIMARY KEY,binding TEXT,country TEXT,account TEXT,active INTEGER,payouts INTEGER)')
          db.exec("INSERT OR IGNORE INTO creator_connect VALUES ('artist','${binding}','RO','${account}',1,1),('other',?,'RO','acct_Other',1,1),('pending',?,'RO','acct_Pending',1,0)",crypto.randomUUID(),crypto.randomUUID())
          initCreatorPayouts(db)
          initCreatorPayouts(db)
        }
        async fetch(req){
          const {user,body,when}=await req.json()
          return this.storage.transactionSync(()=>payoutAction(this.storage.sql,user,body,when))
        }
      }
      export default {fetch:(req,env)=>env.DB.getByName('payouts').fetch(req)}
    `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',
    compatibilityFlags:['nodejs_compat'],durableObjects:{DB:{className:'Store',useSQLite:true,unsafeUniqueKey:'payouts'}}}))
  await mf.ready
},30000)
afterAll(async()=>mf?.dispose())
async function prepare(body:object,user:string|null='artist',when=now){
  const result=await mf.dispatchFetch('https://fixture.invalid/',{method:'POST',body:JSON.stringify({user,body,when})})
  return Response.json(await result.json(),{status:result.status})
}
function mockStripe(){
  const creator={id:account,object:'account',country:'RO',type:'express',metadata:{jotcade_binding:binding},details_submitted:true,
    payouts_enabled:true,capabilities:{transfers:'active'},settings:{payouts:{schedule:{interval:'manual'}}}}
  const bank={object:'bank_account',id:bankId,account,status:'new',bank_name:'Test Bank',currency:'ron',last4:'1234',
    routing_number:'private-routing',account_holder_name:'Hidden Name',default_for_currency:true,available_payout_methods:['standard']}
  const payout={id:'po_ABC',object:'payout',automatic:false,method:'standard',type:'bank_account',destination:bankId,
    amount:1000,currency:'ron',created:1720000000,arrival_date:1720086400,status:'pending',livemode:false,metadata:{jotcade_request:''}}
  const state={platform:sandbox.account,live:false,available:1000,posted:0,reroute:false,reject:false,loseResponse:false,refreshError:false,
    history:[] as (typeof payout)[],creator,bank,payout}
  const send=vi.fn(async(input:RequestInfo|URL,opts?:RequestInit)=>{
    const request=new Request(input,opts)
    const u=new URL(request.url),path=u.pathname
    if(u.origin!=='https://api.stripe.com'||request.redirect!=='manual'||request.headers.get('authorization')!=='Bearer sk_test_mock')throw Error('Invalid provider request')
    if(path==='/v1/account')return Response.json({id:state.platform})
    if(request.headers.get('Stripe-Version')!=='2024-06-20')throw Error('Unpinned version')
    if(path.startsWith('/v1/accounts/')){
      if(request.headers.has('Stripe-Account'))throw Error('Expected platform request')
      if(path==='/v1/accounts/'+account)return Response.json(creator)
      if(path==='/v1/accounts/'+account+'/external_accounts'&&u.searchParams.get('object')==='bank_account')
        return Response.json({data:[bank]})
    }
    if(request.headers.get('Stripe-Account')!==account)throw Error('Wrong account')
    if(path==='/v1/balance'){
      if(state.refreshError&&state.posted)throw Error('Timed out')
      return Response.json({object:'balance',livemode:state.live,
        available:[{amount:state.available,currency:'ron',source_types:{card:state.available}},{amount:100,currency:'eur'}],
        pending:[{amount:1500,currency:'ron'}]})
    }
    if(path==='/v1/payouts'&&request.method==='GET')return Response.json({data:state.history})
    if(path!=='/v1/payouts'||request.method!=='POST')throw Error('Unknown call')
    if(state.reject)return Response.json({error:{message:'Stripe details must remain private'}},{status:400})
    const params=new URLSearchParams(await request.text())
    if(params.get('amount')!=='1000'||params.get('currency')!=='ron'||params.get('destination')!==bankId||
       params.get('method')!=='standard'||params.get('source_type')!=='card')throw Error('Incorrect payout')
    const id=params.get('metadata[jotcade_request]')!
    if(request.headers.get('Idempotency-Key')!=='jotcade-payout-'+binding+'-'+id)throw Error('Missing idempotency')
    state.posted++
    state.available-=1000
    const result={...payout,metadata:{jotcade_request:id},destination:state.reroute?'ba_Other':bankId}
    state.history.push(result)
    if(state.loseResponse)throw Error('Response lost')
    return Response.json(result)
  })
  return {state,send,run:async(body:object,user='artist')=>payoutRoute(env,await prepare(body,user),send)}
}

test('only an authenticated individual creator can request a payout, never a game or shared recipient',async()=>{
  const {run,send}=mockStripe()
  expect((await prepare(status,null)).status).toBe(401)
  expect(await (await run(status,'unknown')).json()).toMatchObject({enabled:false,balances:[],payouts:[]})
  expect((await run(withdraw(),'unknown')).status).toBe(409)
  expect((await run(withdraw(),'pending')).status).toBe(409)
  for(const body of [{...status,owner:'other'},{...withdraw(),destination:bankId},{...withdraw(),account},
    {...withdraw(),amount:0},{...withdraw(),amount:-1},{...withdraw(),amount:0.01},{...withdraw(),amount:100000000},
    {...withdraw(),requestId:'invalid'},{...withdraw(),currency:'huf',amount:101},{...withdraw(),bankLast4:''}]){
    expect((await run(body)).status).toBe(400)
  }
  expect(send).not.toHaveBeenCalled()
})
test('a withdrawal UUID cannot change terms or owner and cannot outlive Stripe idempotency',async()=>{
  const order=withdraw()
  expect((await prepare(order)).status).toBe(200)
  expect((await prepare(order)).status).toBe(200)
  expect((await prepare({...order,amount:500})).status).toBe(409)
  expect((await prepare({...order,bankLast4:'9876'})).status).toBe(409)
  expect((await prepare(order,'other')).status).toBe(409)
  expect((await prepare(order,'artist',now+24*3600000)).status).toBe(409)
})
test('balances and history are scoped, masked and separated by currency and settlement state',async()=>{
  const {run,state}=mockStripe()
  state.history.push({...state.payout,status:'failed'})
  const response=await run(status)
  expect(response.headers.get('Cache-Control')).toContain('no-store')
  expect(await response.json()).toEqual({enabled:true,balances:[
    {currency:'ron',available:1000,pending:1500,bank:{last4:'1234',name:'Test Bank'}},{currency:'eur',available:100,pending:0}],
    payouts:[{currency:'ron',amount:1000,created:1720000000000,arrival:1720086400000,status:'failed',failure:'Check your bank details in Stripe Express.'}]})
})
test('payouts reject live mode, wrong platform, swapped binding and disabled or automatic accounts',async()=>{
  const {state,send,run}=mockStripe()
  for(const unsafe of [{...env,JOTCADE_ENV:'production'},{...env,STRIPE_TEST_SECRET:'sk_live_disabled'},
      {...env,STRIPE_TEST_DESTINATIONS:JSON.stringify({sandboxCreator:account})}])
    expect((await payoutRoute(unsafe,await prepare(withdraw()),send)).status).toBe(503)
  expect(send).not.toHaveBeenCalled()
  state.platform='acct_Wrong'
  expect((await run(withdraw())).status).toBe(503)
  expect(send).toHaveBeenCalledTimes(1)
  state.platform=sandbox.account
  state.creator.metadata.jotcade_binding=crypto.randomUUID()
  expect((await run(withdraw())).status).toBe(403)
  state.creator.metadata.jotcade_binding=binding
  state.creator.payouts_enabled=false
  expect((await run(withdraw())).status).toBe(409)
  state.creator.payouts_enabled=true
  state.creator.settings.payouts.schedule.interval='daily'
  expect((await run(withdraw())).status).toBe(409)
  state.creator.settings.payouts.schedule.interval='manual'
  state.live=true
  expect((await run(withdraw())).status).toBe(502)
  expect(state.posted).toBe(0)
})
test('pending funds, stale bank details, foreign and errored accounts cannot be paid',async()=>{
  const {state,run}=mockStripe()
  expect((await run({...withdraw(),amount:1001})).status).toBe(409)
  expect((await run({...withdraw(),bankLast4:'4321'})).status).toBe(409)
  expect((await run({...withdraw(),currency:'eur',amount:50})).status).toBe(409)
  state.bank.status='errored'
  expect((await run(withdraw())).status).toBe(409)
  state.bank.status='new'
  state.bank.account='acct_Other'
  expect((await run(withdraw())).status).toBe(409)
  expect(state.posted).toBe(0)
})
test('manual payout sends only eligible bank funds, then shows the fresh balance and final Stripe status',async()=>{
  const {state,run}=mockStripe()
  const order=withdraw()
  const result=await run(order)
  expect(result.ok).toBe(true)
  expect(await result.json()).toMatchObject({submitted:true,balances:[{available:0,pending:1500},{available:100}],payouts:[{status:'pending'}]})
  state.history[0].status='paid'
  expect(await (await run(order)).json()).toMatchObject({submitted:true,payouts:[{status:'paid'}]})
  expect(await (await run(status)).json()).toMatchObject({payouts:[{status:'paid'}]})
  expect(state.posted).toBe(1)
})
test('lost responses recover from Stripe without submitting a second payout or claiming a stale balance',async()=>{
  const {state,run}=mockStripe()
  state.loseResponse=true
  const order=withdraw()
  expect((await run(order)).status).toBe(502)
  expect(await (await run(order)).json()).toMatchObject({submitted:true})
  expect(state.posted).toBe(1)
  const second=mockStripe()
  second.state.refreshError=true
  expect(await (await second.run(withdraw())).json()).toMatchObject({enabled:false,submitted:true,balances:[]})
})
test('never trust mismatched provider results or expose Stripe errors',async()=>{
  const {state,run}=mockStripe()
  state.reject=true
  const failed=await run(withdraw())
  expect(failed.status).toBe(409)
  expect(await failed.text()).not.toContain('Stripe details')
  state.reject=false
  state.reroute=true
  expect((await run(withdraw())).status).toBe(502)
})
