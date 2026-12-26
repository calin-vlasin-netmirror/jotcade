import {createHmac} from 'node:crypto'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {beforeAll,afterAll,expect,test} from 'vitest'
import {membershipRoute,webhook} from './billing'
import sandbox from './stripeSandbox.json'

const game=crypto.randomUUID()
const now=1798100000, month=31*86400
const env={STRIPE_TEST_SECRET:'sk_test_fixture',STRIPE_TEST_SIGNING:'whsec_fixture',
  STRIPE_TEST_CATALOG:JSON.stringify({account:sandbox.account,portal:'bpc_test',prices:{
    pro:'price_pro',studio:'price_studio',creator:'price_creator',pack:'price_pack'}}),
  STRIPE_TEST_DESTINATIONS:JSON.stringify({[game]:'acct_Creator'})}
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {initMembership,member,receiveMember,openClubOrder,detachClubOwner} from './server/staging/billing'
      import {confirmCheckout} from './server/staging/connectRouting'
      export class Club {
        constructor(ctx){
          this.storage=ctx.storage
          const db=ctx.storage.sql
          db.exec("CREATE TABLE accounts(username TEXT PRIMARY KEY)")
          db.exec("INSERT INTO accounts VALUES('creator'),('player'),('other')")
          db.exec("CREATE TABLE projects(id TEXT PRIMARY KEY,slug TEXT,owner TEXT,visibility TEXT,live_version INTEGER)")
          db.exec("INSERT INTO projects VALUES ('p','island','creator','public',1)")
          db.exec("CREATE TABLE game_identities(project TEXT,game_id TEXT PRIMARY KEY)")
          db.exec("INSERT INTO game_identities VALUES ('p','${game}')")
          db.exec("CREATE TABLE game_releases(project TEXT,number INTEGER,version INTEGER)")
          db.exec("INSERT INTO game_releases VALUES('p',1,1)")
          db.exec("CREATE TABLE lab_offer(project TEXT,version INTEGER,active INTEGER,kind TEXT)")
          db.exec("INSERT INTO lab_offer VALUES('p',1,1,'pass')")
          db.exec('CREATE TABLE blocked_games(project TEXT)')
          db.exec('CREATE TABLE user_limits(username TEXT,suspended INTEGER)')
          db.exec('CREATE TABLE project_lifecycle(project TEXT,trashed_at INTEGER)')
          db.exec('CREATE TABLE game_trade_holds(project TEXT)')
          initMembership(db)
          initMembership(db)
        }
        async fetch(req){
          const {action,body,user,when,destinations}=await req.json()
          return this.storage.transactionSync(()=>{
            const db=this.storage.sql
            if(action==='webhook')return receiveMember(db,body)
            if(action==='refunds')return Response.json(db.exec('SELECT payment,refunded FROM connect_refunds').toArray())
            if(action==='issued')return confirmCheckout(db,body)
            if(action==='delist'){
              db.exec("UPDATE lab_offer SET active=0")
              return Response.json({ok:true})
            }
            if(action==='detach'){
              detachClubOwner(db,'creator')
              return Response.json({ok:true})
            }
            if(action==='audit')return Response.json({
              open:openClubOrder(db,user,when),
              ledger:db.exec('SELECT amount,creator,voided,game,owner FROM club_receipts ORDER BY starts').toArray()
            })
            return member(db,user,{action,slug:'island'},when,destinations)
          })
        }
      }
      export default {fetch:(req,env)=>env.DB.getByName(new URL(req.url).pathname).fetch(req)}
    `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',
    compatibilityFlags:['nodejs_compat'],durableObjects:{DB:{className:'Club',useSQLite:true,unsafeUniqueKey:'club'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

async function fixture(){
  const url='https://fixture.invalid/'+crypto.randomUUID()
  let t=now
  const call=async(action:string,body?:object,user='player')=>{
    const r=await mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({action,body,user,when:t*1000,
      destinations:env.STRIPE_TEST_DESTINATIONS})})
    return Response.json(await r.json(),{status:r.status})
  }
  const access=async()=>await (await membershipRoute(env,await call('status'))).json()
  const audit=async()=>await (await call('audit')).json()
  const {token}=await (await call('checkout')).json() as {token:string}
  const metadata={jotcade_member:token,jotcade_game:game}
  const customer='cus_Fan', subscription='sub_Club'
  const sub={id:subscription,customer,metadata,status:'active',current_period_end:now+month,
    transfer_data:{destination:'acct_Creator'},application_fee_percent:20,
    items:{data:[{quantity:1,price:{unit_amount:500,currency:'usd',recurring:{interval:'month',interval_count:1}}}]}}
  const invoice=(n=0)=>({id:'in_'+n,status:'paid',customer,subscription,payment_intent:'pi_'+n,amount_paid:500,currency:'usd',
    subscription_details:{metadata},lines:{data:[{period:{start:now+n*month,end:now+(n+1)*month}}]}})
  const event=async(type:string,object:object,created=t,destination='acct_Creator')=>{
    const body=JSON.stringify({type,livemode:false,created,data:{object}})
    const sig=createHmac('sha256',env.STRIPE_TEST_SIGNING).update(t+'.'+body).digest('hex')
    const req=new Request('https://fixture.invalid/',{method:'POST',body,headers:{'stripe-signature':'t='+t+',v1='+sig}})
    return webhook(req,env,b=>call('webhook',b),t*1000,async address=>{
      if(String(address).endsWith('/account'))return Response.json({id:sandbox.account})
      const n=String(address).split('/pi_')[1].split('?')[0]
      const payment={customer,amount:500,currency:'usd',application_fee_amount:100,livemode:false,
        status:'succeeded',transfer_data:{destination},invoice:'in_'+n}
      return Response.json({...payment,id:'pi_'+n,amount_received:500,latest_charge:{...payment,
        transfer:'tr_'+n,payment_intent:'pi_'+n,paid:true,amount_captured:500,id:'ch_'+n,refunded:false}})
    })
  }
  return {token,metadata,call,audit,access,sub,invoice,event,setTime:(time:number)=>{t=time}}
}

test('Club checkout retries keep one recipient, expiry permits a new order, late expiry does not cancel it',async()=>{
  const {call,token,metadata,audit,event,setTime}=await fixture()
  expect(await audit()).toEqual({open:true,ledger:[]})
  expect((await call('checkout',{},'creator')).status).toBe(404)
  setTime(now+60)
  expect(await (await call('checkout')).json()).toMatchObject({token,created:now*1000,destination:'acct_Creator'})
  setTime(now+1800)
  expect((await call('checkout')).status).toBe(409)
  const expired={id:'cs_test_123',status:'expired',mode:'subscription',payment_status:'unpaid',metadata}
  expect((await event('checkout.session.expired',{...expired,payment_status:'paid'})).status).toBe(400)
  expect((await event('checkout.session.expired',expired)).status).toBe(200)
  expect(await audit()).toEqual({open:false,ledger:[]})
  const second=await (await call('checkout')).json() as {token:string}
  expect(second.token).not.toBe(token)
  await event('checkout.session.expired',expired)
  expect(await audit()).toMatchObject({open:true})
})

test('Club keeps an issued checkout reserved past the hour while its Stripe event is in transit',async()=>{
  const {call,token,metadata,audit,event,setTime}=await fixture()
  const issue=async(session:string)=>membershipRoute(env,await call('checkout'),async url=>Response.json(
    String(url).endsWith('/account')?{id:sandbox.account}:{id:session,livemode:false,url:'https://checkout.stripe.com/test'}
  ),r=>call('issued',r))
  expect((await issue('cs_live_bad')).status).toBe(502)
  expect((await issue('cs_test_123')).status).toBe(200)
  expect((await issue('cs_test_123')).status).toBe(200)
  expect((await issue('cs_test_999')).status).toBe(502)
  setTime(now+3700)
  expect((await call('checkout')).status).toBe(409)
  expect(await audit()).toMatchObject({open:true})
  expect(await (await call('audit',{},'creator')).json()).toMatchObject({open:true})
  await event('checkout.session.expired',{id:'cs_test_123',status:'expired',mode:'subscription',payment_status:'unpaid',metadata})
  expect(await audit()).toMatchObject({open:false})
  expect((await (await call('checkout')).json() as {token:string}).token).not.toBe(token)
})

test('a signed partial Club refund before invoice delivery preserves access, and cannot revive a full reversal',async()=>{
  const {call,access,sub,event,invoice}=await fixture()
  const charge={payment_intent:'pi_0',invoice:'in_0',transfer:'tr_0',transfer_data:{destination:'acct_Creator'},
    amount:500,application_fee_amount:100,amount_refunded:125,refunded:false,livemode:false,currency:'usd'}
  expect((await event('charge.refunded',{...charge,invoice:undefined})).status).toBe(204)
  expect((await event('charge.refunded',charge)).status).toBe(200)
  await event('invoice.paid',invoice())
  await event('customer.subscription.created',sub)
  await event('charge.refunded',{...charge,amount_refunded:100})
  expect(await (await call('refunds')).json()).toEqual([{payment:'pi_0',refunded:125}])
  expect(await access()).toMatchObject({active:true})
  await event('charge.refunded',{...charge,refunded:true,amount_refunded:500})
  await event('charge.refunded',charge)
  expect(await access()).toMatchObject({active:false})
})

test('Club lifecycle requires an independently verified paid invoice, renews and accounts for the 80/20 split just once',async()=>{
  const {call,access,audit,sub,invoice,event,setTime}=await fixture()
  expect((await event('customer.subscription.created',sub)).status).toBe(200)
  expect(await access()).toMatchObject({active:false,canManage:true})
  expect((await membershipRoute(env,await call('checkout'))).status).toBe(409)
  expect((await event('invoice.paid',invoice())).status).toBe(200)
  expect((await event('invoice.paid',invoice())).status).toBe(200)
  expect(await access()).toMatchObject({active:true,expires:(now+month)*1000})
  const receipt={amount:500,creator:400,owner:'creator',game,voided:0}
  expect(await audit()).toEqual({open:true,ledger:[receipt]})
  setTime(now+month)
  expect(await access()).toMatchObject({active:false})
  await event('invoice.paid',invoice(1))
  expect(await access()).toMatchObject({active:true,expires:(now+2*month)*1000})
  await event('charge.refunded',{refunded:true,payment_intent:'pi_0'})
  expect(await access()).toMatchObject({active:true})
  await event('charge.refunded',{refunded:true,payment_intent:'pi_1'})
  await event('invoice.paid',invoice(1))
  expect(await access()).toMatchObject({active:false})
  expect(await audit()).toEqual({open:true,ledger:[{...receipt,voided:1},{...receipt,voided:1}]})
})

test('Paid before activation, concurrent cancellation, inactive and replacement identities never revive old access',async()=>{
  const {access,call,sub,audit,invoice,token,event}=await fixture()
  await event('invoice.paid',invoice())
  expect(await access()).toMatchObject({active:false})
  await event('customer.subscription.created',{...sub,status:'incomplete'})
  await event('customer.subscription.updated',sub)
  expect(await access()).toMatchObject({active:true})
  await event('customer.subscription.updated',{...sub,status:'past_due'},now+1)
  expect(await access()).toMatchObject({active:false})
  expect((await membershipRoute(env,await call('checkout'))).status).toBe(409)
  await event('customer.subscription.deleted',sub,now+1)
  await event('customer.subscription.updated',sub,now+1)
  expect(await audit()).toMatchObject({open:false})
  expect(await access()).toMatchObject({active:false,canManage:true})
  const replacement=await (await call('checkout')).json() as {token:string;customer:string}
  expect(replacement.token).not.toBe(token)
  expect(replacement.customer).toBe(sub.customer)
  await event('customer.subscription.created',sub,now+2)
  expect(await access()).toMatchObject({active:false})
})

test('Wrong destination, fee, price, game and unrelated invoices are rejected. Early disputes win over a paid retry',async()=>{
  const {access,sub,audit,invoice,event}=await fixture()
  expect((await event('invoice.paid',{...invoice(),subscription_details:{metadata:{studio_order:crypto.randomUUID()}}})).status).toBe(204)
  expect((await event('invoice.paid',{...invoice(),amount_paid:1})).status).toBe(400)
  expect((await event('customer.subscription.created',{...sub,application_fee_percent:10})).status).toBe(400)
  expect((await event('customer.subscription.created',{...sub,metadata:{...sub.metadata,jotcade_game:crypto.randomUUID()}})).status).toBe(409)
  expect((await event('invoice.paid',invoice(),now,'acct_Elsewhere')).status).toBe(409)
  expect(await audit()).toEqual({open:true,ledger:[]})
  await event('charge.dispute.created',{payment_intent:'pi_0'})
  await event('invoice.paid',invoice())
  await event('customer.subscription.created',sub)
  expect(await access()).toMatchObject({active:false})
  expect(await audit()).toMatchObject({ledger:[{voided:1}]})
})

test('Buyers retain the portal after delisting, closing an account detaches even delayed earnings',async()=>{
  const {call,sub,audit,invoice,event,access}=await fixture()
  await event('customer.subscription.created',sub)
  await event('invoice.paid',invoice())
  await call('delist')
  expect(await access()).toMatchObject({canStart:false,canManage:true})
  expect((await call('checkout')).status).toBe(404)
  expect((await call('portal',{},'other')).status).toBe(404)
  expect(await (await call('portal')).json()).toMatchObject({customer:sub.customer})
  await event('customer.subscription.deleted',sub)
  expect(await audit()).toMatchObject({open:false})
  await call('detach')
  await event('invoice.paid',invoice(1))
  expect(await audit()).toMatchObject({ledger:[{owner:''},{owner:''}]})
})
