import {createHmac} from 'node:crypto'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,describe,expect,test} from 'vitest'
import {apiVersion,coinCheckout,coinEvent,coinSetup,planStatus,taxCodes} from './coinShop'
import {compareCoins} from './coinCheck'
import market from './stripeSandbox.json'
import {offers,type PlanStatus,type SKU} from '../../src/studioOffers'
import type {CoinFinance} from '../../src/finance-types'
import {coveredByStripe} from '../../src/coinTax'

// The real order rules, ledger and webhook check, on a database of their own.
// The stand-in for Stripe keeps the documented shapes and refuses what the
// documentation says Managed Payments refuses. Nothing here reaches Stripe.
const hour=3600000,day=24*hour,begin=Date.UTC(2026,0,10,9)
const env={STUDIO_COINS:'on',COIN_SELLER:'managed',COINS_TEST_SECRET:'sk_test_coins',COINS_TEST_SIGNING:'whsec_coins',
  COINS_TEST_SETUP:JSON.stringify({account:'acct_coins',portal:'bpc_coins'})}
const setup=coinSetup(env)!
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],define:{'import.meta.env':'{}'},
    stdin:{resolveDir:process.cwd(),contents:`
      import {studioOrder,setCreditMode,credits} from './server/staging/studioCredits'
      import {initUsage,reserve,settle} from './server/staging/usage'
      import {coinReceipt,coinFinance,coinProblems} from './server/staging/coinLedger'
      export class Wallet {
        constructor(ctx){ this.storage=ctx.storage; initUsage(this.storage.sql,{STUDIO_COINS:'on'}) }
        async fetch(req) {
          const {action,body,now,seller}=await req.json()
          const db=this.storage.sql
          return this.storage.transactionSync(()=>{
            setCreditMode(db,'test')
            if(action==='receipt')return coinReceipt(db,body,now)
            if(action==='finance')return Response.json(coinFinance(db,[0,now+1])??null)
            if(action==='problems')return Response.json(coinProblems(db,now))
            if(action==='spend'){
              db.exec("INSERT INTO ai_usage(id,username,started,finished,success,held,cost,model,rates,prompt_version) VALUES(?,'buyer-name',?,?,1,0,1,'m','r','p')",body.id,now,now)
              db.exec('INSERT INTO coin_spend SELECT ?,receipt,? FROM coin_sales LIMIT 1',body.id,body.coins)
              return Response.json({})
            }
            if(action==='credits')return Response.json(credits(db,'buyer-name',now))
            return studioOrder(db,'buyer-name',body,now,'test',false,undefined,seller)
          })
        }
      }
      export default {fetch:(req,env)=>env.DB.getByName(new URL(req.url).pathname).fetch(req)}
    `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{DB:{className:'Wallet',useSQLite:true,unsafeUniqueKey:'coins'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

type Row=Record<string,any>
const refusedByStripe=/^(?:automatic_tax|tax_id_collection|payment_method_types|payment_method_configuration|excluded_payment_method_types|adaptive_pricing|customer_update|shipping|invoice_creation|custom_text\[submit|payment_intent_data\[(?:shipping|application_fee|on_behalf_of|transfer|statement|receipt)|subscription_data\[(?:application_fee|on_behalf_of|transfer|invoice_settings|default_tax))/
function stripe(clock:()=>number){
  const store:Record<string,Row>={},calls:{path:string;params:URLSearchParams}[]=[],pages:Record<string,Row>={}
  let number=0,down=false
  const id=(prefix:string)=>prefix+'_'+(++number).toString(36).padStart(4,'0')
  const now=()=>Math.floor(clock()/1000)
  const charge=(amount:number,tax:number)=>{
    const payment=id('pi'),fee=Math.round(amount*.064)+30
    store[payment]={id:payment,object:'payment_intent',livemode:false,amount,currency:'usd',status:'succeeded',created:now(),latest_charge:{
      id:id('ch'),object:'charge',livemode:false,amount,currency:'usd',paid:true,captured:true,created:now(),payment_intent:payment,amount_refunded:0,disputed:false,
      balance_transaction:{object:'balance_transaction',currency:'eur',amount:Math.round(amount*.9),fee:Math.round((fee+tax)*.9),
        fee_details:[{type:'stripe_fee',amount:Math.round(fee*.9)},{type:'withheld_tax',amount:Math.round(tax*.9)}]}}}
    return payment
  }
  const send=(async(url:string|URL|Request,options?:RequestInit)=>{
    const at=new URL(String(url)),path=at.pathname.slice(4),params=new URLSearchParams(String(options?.body??''))
    const headers=new Headers(options?.headers)
    if(headers.get('Authorization')!=='Bearer sk_test_coins')return Response.json({},{status:401})
    if(path==='account')return Response.json({id:'acct_coins'})
    expect(headers.get('Stripe-Version')).toBe(apiVersion)
    expect(options?.redirect).toBe('manual')
    calls.push({path,params})
    if(down)return Response.json({error:{type:'api_error',message:'private detail'}},{status:500})
    if(path==='checkout/sessions'&&options?.method==='POST'){
      const key=headers.get('Idempotency-Key')!
      if([...params.keys()].some(k=>refusedByStripe.test(k)))return Response.json({error:{code:'parameter_unknown'}},{status:400})
      if(!pages[key]){
        const session=id('cs_test')
        const price=Number(params.get('line_items[0][price_data][unit_amount]'))
        pages[key]=store[session]={id:session,object:'checkout.session',livemode:false,mode:params.get('mode'),status:'open',payment_status:'unpaid',created:now(),
          currency:'usd',amount_subtotal:price,amount_total:price,customer:params.get('customer'),managed_payments:{enabled:params.get('managed_payments[enabled]')==='true'},
          metadata:{studio_order:params.get('metadata[studio_order]'),studio_sku:params.get('metadata[studio_sku]'),studio_seller:params.get('metadata[studio_seller]')},
          url:'https://checkout.stripe.com/c/pay/'+session}
      }
      return Response.json(pages[key])
    }
    if(path==='billing_portal/sessions')return Response.json({livemode:false,url:'https://billing.stripe.com/p/session/x',customer:params.get('customer')})
    const kinds:Record<string,string>={'checkout/sessions':'checkout.session',invoices:'invoice',refunds:'refund',disputes:'dispute'}
    if(kinds[path]){
      const from=Number(at.searchParams.get('created[gte]')??0),size=Number(at.searchParams.get('limit')),after=at.searchParams.get('starting_after')
      let rows=Object.values(store).filter(r=>r.object===kinds[path]&&r.created>=from&&(!at.searchParams.get('status')||r.status===at.searchParams.get('status'))&&
        (!at.searchParams.get('payment_intent')||r.payment_intent===at.searchParams.get('payment_intent'))).reverse()
      if(after)rows=rows.slice(rows.findIndex(r=>r.id===after)+1)
      return Response.json({object:'list',has_more:rows.length>size,data:rows.slice(0,size)})
    }
    const found=store[path.split('/').at(-1)!]
    if(!found)return Response.json({error:{code:'resource_missing'}},{status:404})
    return Response.json(found.object==='checkout.session'?{...found,payment_intent:store[found.payment_intent]??null}:found)
  }) as typeof fetch
  return {store,calls,send,fail:(on:boolean)=>{down=on},
    /** The buyer pays on Stripe's page. VAT is part of the price. */
    pay(session:string,country='RO',rate=.21){
      const s=store[session],tax=Math.round(s.amount_total*rate/(1+rate))
      Object.assign(s,{status:'complete',payment_status:'paid',customer:s.customer??id('cus'),customer_details:{address:{country}},total_details:{amount_tax:tax}})
      if(s.mode==='payment')s.payment_intent=charge(s.amount_total,tax)
      else{s.subscription=id('sub');store[s.subscription]={id:s.subscription,object:'subscription',livemode:false,status:'active'};this.renew(session,country,rate)}
      return s
    },
    renew(session:string,country='RO',rate=.21){
      const s=store[session],tax=Math.round(s.amount_total*rate/(1+rate)),invoice=id('in')
      store[invoice]={id:invoice,object:'invoice',livemode:false,status:'paid',currency:'usd',subtotal:s.amount_total,total:s.amount_total,amount_paid:s.amount_total,
        customer:s.customer,customer_address:{country},total_taxes:[{amount:tax}],created:now(),
        parent:{subscription_details:{subscription:s.subscription,metadata:s.metadata}},lines:{data:[{period:{start:now(),end:now()+30*86400}}]},
        payments:{data:[{status:'paid',payment:{type:'payment_intent',payment_intent:charge(s.amount_total,tax)}}]}}
      return invoice
    },
    refund(payment:string,amount:number){
      const c=store[payment].latest_charge
      c.amount_refunded+=amount
      const refund=id('re')
      return store[refund]={id:refund,object:'refund',created:now(),payment_intent:payment,amount,status:'succeeded'}
    },
    dispute(payment:string,status:string){
      store[payment].latest_charge.disputed=true
      const old=Object.values(store).find(r=>r.object==='dispute'&&r.payment_intent===payment)
      if(old)return Object.assign(old,{status})
      const dispute=id('du')
      return store[dispute]={id:dispute,object:'dispute',created:now(),payment_intent:payment,status}
    }}
}
function buyer(){
  const url='https://coins.invalid/'+crypto.randomUUID()
  let time=begin
  const provider=stripe(()=>time)
  const ask=async(action:string,body:object={},seller='managed')=>{
    const r=await mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({action,body,seller,now:time})})
    return new Response(await r.text(),{status:r.status})
  }
  const receipt=(data:object)=>ask('receipt',data)
  const order=async(sku:SKU)=>{
    const answer=await ask('order',{action:'checkout',sku})
    if(!answer.ok)return answer
    return coinCheckout(setup,await answer.json() as Parameters<typeof coinCheckout>[1],provider.send)
  }
  const buy=async(sku:SKU)=>{
    const {url:page}=await (await order(sku)).json() as {url:string}
    return page.split('/').at(-1)!
  }
  const tell=(type:string,object:object,change:object={},signing='whsec_coins')=>{
    const at=Math.floor(time/1000),body=JSON.stringify({type,livemode:false,created:at,data:{object},...change})
    return coinEvent(new Request('https://staging.jotcade.com/api/billing/coins-webhook',{method:'POST',body,
      headers:{'Stripe-Signature':'t='+at+',v1='+createHmac('sha256',signing).update(at+'.'+body).digest('hex')}}),setup,receipt,time,provider.send)
  }
  return {provider,ask,receipt,order,buy,tell,wait:(ms:number)=>{time+=ms},
    coins:async()=>Number(await (await ask('credits')).text()),
    status:async()=>await (await ask('order',{action:'status'})).json() as PlanStatus,
    checked:async()=>await (await planStatus(setup,await (await ask('order',{action:'status',check:true})).json() as {subscription?:string},provider.send)).json() as PlanStatus&{subscription?:string},
    finance:async()=>await (await ask('finance')).json() as CoinFinance,
    problems:async()=>(await (await ask('problems')).json() as {key:string}[]).map(p=>p.key),
    compare:()=>compareCoins(setup,receipt,provider.send,time)}
}
const done='checkout.session.completed'

describe('the coin shop',()=>{
  test('needs a complete test setup of its own and stays out of production',()=>{
    expect(coinSetup({...env,COIN_SELLER:'own'})).toBeUndefined()
    expect(coinSetup({...env,STUDIO_COINS:undefined})).toBeUndefined()
    expect(coinSetup({...env,JOTCADE_ENV:'production'})).toBeUndefined()
    expect(coinSetup({...env,COINS_TEST_SECRET:'sk_live_coins'})).toBeUndefined()
    expect(coinSetup({...env,COINS_TEST_SIGNING:undefined})).toBeUndefined()
    expect(coinSetup({...env,COINS_TEST_SETUP:'{}'})).toBeUndefined()
    // Stripe does not let an account with Connect use Managed Payments.
    expect(coinSetup({...env,COINS_TEST_SETUP:JSON.stringify({account:market.account,portal:'bpc_coins'})})).toBeUndefined()
  })
  test('asks Stripe to sell, with the tax inside the price and nothing Stripe refuses',async()=>{
    const b=buyer(),session=await b.buy('pack'),{params}=b.provider.calls[0]
    expect(params.get('managed_payments[enabled]')).toBe('true')
    expect(params.get('line_items[0][price_data][tax_behavior]')).toBe('inclusive')
    expect(params.get('line_items[0][price_data][product_data][tax_code]')).toBe(taxCodes.pack)
    expect(params.get('line_items[0][price_data][unit_amount]')).toBe('499')
    expect(params.has('line_items[0][price_data][recurring][interval]')).toBe(false)
    expect(String(params)).not.toContain('buyer-name')
    // Pressing the button again opens the same page.
    b.wait(10*60000)
    expect(await b.buy('pack')).toBe(session)
    const plan=buyer()
    await plan.buy('creator')
    expect(plan.provider.calls[0].params.get('line_items[0][price_data][recurring][interval]')).toBe('month')
    expect(plan.provider.calls[0].params.get('subscription_data[metadata][studio_seller]')).toBe('managed')
  })
  test('never sends a buyer to a page where Stripe is not the seller',async()=>{
    const b=buyer(),send:typeof fetch=async(url,options)=>{
      const r=await b.provider.send(url,options)
      return String(url).endsWith('/checkout/sessions')?Response.json({...await r.json() as object,managed_payments:{enabled:false}}):r
    }
    const answer=await coinCheckout(setup,await (await b.ask('order',{action:'checkout',sku:'pack'})).json() as never,send)
    expect(answer.status).toBe(502)
    b.provider.fail(true)
    const refused=await b.order('pack')
    expect(refused.status).toBe(502)
    expect(await refused.text()).not.toContain('private')
  })
})

describe('a paid pack',()=>{
  async function paid(){
    const b=buyer(),session=b.provider.pay(await b.buy('pack'))
    expect((await b.tell(done,session)).status).toBe(200)
    return {...b,session,payment:session.payment_intent as string}
  }
  test('adds its coins once, with tax, fee and country in the ledger',async()=>{
    const b=await paid()
    expect(await b.coins()).toBe(500)
    expect((await b.tell(done,b.session)).status).toBe(200)
    expect(await b.coins()).toBe(500)
    const {countries,settled}=await b.finance()
    expect(countries).toEqual([{country:'RO',sales:1,grossCents:499,taxCents:87,refundedCents:0}])
    expect(settled).toEqual([{currency:'eur',sales:1,amount:449,fees:56,withheld:78,net:315}])
    expect((await b.status()).seller).toBe('managed')
  })
  test('is not believed when the message, the signature or the amounts are wrong',async()=>{
    const b=buyer(),session=b.provider.pay(await b.buy('pack'))
    expect((await b.tell(done,session,{},'whsec_other')).status).toBe(400)
    expect((await b.tell(done,session,{livemode:true})).status).toBe(400)
    expect((await b.tell(done,session,{account:'acct_x'})).status).toBe(400)
    expect((await b.tell(done,{...session,metadata:{}})).status).toBe(204)
    for(const [name,value] of [['amount_total',100],['currency','eur'],['managed_payments',null],['livemode',true]] as const){
      const before=session[name]
      session[name]=value
      expect((await b.tell(done,{...session,livemode:false})).status,name).toBe(503)
      session[name]=before
    }
    // The message says paid, Stripe says it is not.
    session.payment_status='unpaid'
    expect((await b.tell(done,{...session,payment_status:'paid'})).status).toBe(204)
    expect(await b.coins()).toBe(0)
  })
  test('gives back the share of a partial refund, but not coins that were already used',async()=>{
    const b=await paid()
    b.wait(day)
    expect((await b.tell('charge.refunded',{payment_intent:(b.provider.refund(b.payment,250),b.payment)})).status).toBe(200)
    expect(await b.coins()).toBe(249)
    await b.ask('spend',{id:'job',coins:200})
    expect(await b.coins()).toBe(49)
    b.wait(day);b.provider.refund(b.payment,200)
    await b.tell('refund.created',{payment_intent:b.payment})
    expect(await b.coins()).toBe(0)
    b.provider.refund(b.payment,49)
    b.wait(1000)
    await b.tell('refund.created',{payment_intent:b.payment})
    expect((await b.status()).history[0].voided).toBe(1)
    expect((await b.finance()).countries[0].refundedCents).toBe(499)
  })
  test('is on hold during a dispute, comes back when it is won and is gone when it is lost',async()=>{
    const b=await paid()
    b.provider.dispute(b.payment,'needs_response')
    await b.tell('charge.dispute.created',{payment_intent:b.payment})
    expect(await b.coins()).toBe(0)
    expect(await b.problems()).toEqual(['coins-dispute'])
    b.provider.dispute(b.payment,'won')
    await b.tell('charge.dispute.closed',{payment_intent:b.payment})
    expect(await b.coins()).toBe(500)
    expect(await b.problems()).toEqual([])
    b.provider.dispute(b.payment,'lost')
    await b.tell('charge.dispute.closed',{payment_intent:b.payment})
    expect(await b.coins()).toBe(0)
    expect((await b.finance()).lost).toBe(1)
  })
  test('keeps the newest answer when an older one arrives late',async()=>{
    const b=await paid(),state={action:'state',payment:b.payment,dispute:''}
    await b.receipt({...state,refunded:499,seen:begin+2000})
    await b.receipt({...state,refunded:0,seen:begin+1000})
    expect(await b.coins()).toBe(0)
  })
  test('cannot settle an order of the other Stripe account',async()=>{
    const b=buyer(),{token}=await (await b.ask('order',{action:'checkout',sku:'pack'},'')).json() as {token:string}
    expect((await b.receipt({action:'sale',token,sku:'pack',receipt:'cs_test_x',customer:'cus_x',amount:499,payment:'pi_x',at:begin,
      expires:Number.MAX_SAFE_INTEGER,gross:499,tax:0,country:'RO',state:{payment:'pi_x',refunded:0,dispute:'',seen:1}})).status).toBe(409)
  })
})

describe('a plan',()=>{
  test('adds the coins of each paid month and ends with the subscription',async()=>{
    const b=buyer(),session=b.provider.pay(await b.buy('creator'),'DE',.19)
    expect((await b.tell(done,session)).status).toBe(200)
    expect(await b.coins()).toBe(0)
    const invoice=Object.values(b.provider.store).find(r=>r.object==='invoice')!
    expect((await b.tell('invoice.paid',invoice)).status).toBe(200)
    expect(await b.coins()).toBe(1500)
    expect(await b.status()).toMatchObject({plan:'creator',canManage:true})
    expect((await b.order('pro')).status).toBe(409)
    const portal=await (await coinCheckout(setup,await (await b.ask('order',{action:'portal'})).json() as never,b.provider.send)).json() as {url:string}
    expect(portal.url).toContain('https://billing.stripe.com/')
    b.wait(30*day)
    expect(await b.coins()).toBe(0)
    await b.tell('invoice.paid',b.provider.store[b.provider.renew(session.id,'DE',.19)])
    expect(await b.coins()).toBe(1500)
    expect((await b.tell('customer.subscription.deleted',{id:session.subscription,metadata:session.metadata})).status).toBe(200)
    b.wait(31*day)
    expect((await b.order('pro')).status).toBe(200)
    expect((await b.finance()).countries).toEqual([{country:'DE',sales:2,grossCents:2*offers.creator.amount,taxCents:2*207,refundedCents:0}])
  })
})

describe('the daily comparison',()=>{
  test('finds a sale, a renewal and a refund whose messages got lost',async()=>{
    const b=buyer(),plan=b.provider.pay(await b.buy('creator'))
    await b.tell(done,plan)
    const pack=b.provider.pay(await b.buy('pack'))
    b.wait(2*hour)
    expect(await b.compare()).toEqual({sales:2,fixed:2,unmatched:0,missing:0,complete:true})
    expect(await b.coins()).toBe(2000)
    // Once a day is enough.
    b.wait(6*hour)
    expect(await b.compare()).toBeUndefined()
    b.wait(18*hour)
    b.provider.refund(pack.payment_intent,499)
    b.wait(hour)
    expect(await b.compare()).toMatchObject({fixed:1,unmatched:0,missing:0})
    expect(await b.coins()).toBe(1500)
    b.wait(day)
    expect(await b.compare()).toMatchObject({sales:2,fixed:0})
    expect((await b.finance()).check).toMatchObject({result:{fixed:0,complete:true}})
  })
  test('follows an open dispute until it ends, even months later',async()=>{
    const b=buyer(),pack=b.provider.pay(await b.buy('pack'))
    await b.tell(done,pack)
    b.provider.dispute(pack.payment_intent,'under_review')
    await b.tell('charge.dispute.created',{payment_intent:pack.payment_intent})
    expect(await b.coins()).toBe(0)
    b.wait(80*day)
    b.provider.dispute(pack.payment_intent,'won')
    await b.compare()
    expect(await b.coins()).toBe(500)
  })
  test('notices that a plan ended, so the buyer can choose another one',async()=>{
    const b=buyer(),plan=b.provider.pay(await b.buy('creator'))
    await b.tell(done,plan)
    await b.compare()
    b.wait(32*day)
    // Stripe still tries to collect the next month.
    expect(await b.compare()).toMatchObject({fixed:0})
    expect((await b.order('pro')).status).toBe(409)
    b.provider.store[plan.subscription].status='canceled'
    b.wait(day)
    expect(await b.compare()).toMatchObject({fixed:1})
    expect((await b.order('pro')).status).toBe(200)
  })
  test('shows at once that the buyer cancelled a plan, and never the id of the plan',async()=>{
    const b=buyer(),plan=b.provider.pay(await b.buy('creator'))
    await b.tell(done,plan)
    await b.compare()
    expect(await b.status()).not.toHaveProperty('subscription')
    expect(await b.checked()).toMatchObject({plan:'creator',renews:true})
    const subscription=b.provider.store[plan.subscription]
    // The two ways in which Stripe's page notes it, and a change of mind.
    for(const [change,renews] of [[{cancel_at:Math.floor(begin/1000)+30*86400},false],[{cancel_at:null},true],[{cancel_at_period_end:true},false]] as const){
      Object.assign(subscription,change)
      expect((await b.checked()).renews).toBe(renews)
    }
    b.provider.fail(true)
    const quiet=await b.checked()
    expect(quiet.plan).toBe('creator')
    expect(quiet).not.toHaveProperty('renews')
    b.provider.fail(false)
    expect(await b.checked()).not.toHaveProperty('subscription')
    await b.tell('customer.subscription.deleted',{...subscription,metadata:plan.metadata})
    const asked=b.provider.calls.length
    expect((await b.checked()).renews).toBe(false)
    expect(b.provider.calls.length).toBe(asked)
    // The coins stay for the month that was paid.
    expect(await b.coins()).toBe(offers.creator.coins)
  })
  test('says when a payment has no order, when coins have no payment and when it could not run',async()=>{
    const b=buyer(),pack=b.provider.pay(await b.buy('pack'))
    await b.tell(done,pack)
    const other=b.provider.pay((await (async()=>{const x=buyer();const id=await x.buy('pack');b.provider.store[id+'x']={...x.provider.store[id],id:id+'x'};return id+'x'})()))
    delete b.provider.store[pack.id]
    b.wait(3*hour)
    expect(await b.compare()).toEqual({sales:1,fixed:0,unmatched:1,missing:1,complete:true})
    expect(other.payment_status).toBe('paid')
    expect(await b.problems()).toEqual(['coins-unmatched','coins-missing'])
    b.provider.fail(true)
    b.wait(day)
    await expect(b.compare()).rejects.toThrow('comparison refused (500, api_error)')
    expect(await b.problems()).toEqual(['coins-unmatched','coins-missing'])
    b.wait(8*hour)
    expect(await b.problems()).toContain('coins-check')
    b.provider.fail(false)
    delete b.provider.store[other.id]
    b.wait(3*day)
    await b.compare()
    expect(await b.problems()).toEqual([])
  })
  test('reads long lists page by page and does nothing without a shop',async()=>{
    const b=buyer()
    for(let i=0;i<230;i++)b.provider.store['cs_test_p'+i]={id:'cs_test_p'+i,object:'checkout.session',status:'complete',mode:'subscription',created:Math.floor(begin/1000)}
    expect(await b.compare()).toMatchObject({sales:0,complete:true})
    expect(b.provider.calls.filter(c=>c.path==='checkout/sessions')).toHaveLength(3)
    expect(await compareCoins(undefined,async()=>{throw Error('asked')})).toBeUndefined()
  })
})

test('the tax report knows where Stripe files the tax',()=>{
  for(const code of ['RO','US','DE','GB','CH'])expect(coveredByStripe(code),code).toBe(true)
  for(const code of ['BR','CN','AE',''])expect(coveredByStripe(code),code).toBe(false)
})
