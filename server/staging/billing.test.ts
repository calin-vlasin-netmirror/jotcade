import {createHmac} from 'node:crypto'
import {expect,test,vi} from 'vitest'
import {membershipRoute,webhook} from './billing'
import target from './stripeSandbox.json'
const token=crypto.randomUUID()
const game=crypto.randomUUID()
const env={STRIPE_TEST_SECRET:'sk_test_fixture',STRIPE_TEST_SIGNING:'whsec_fixture',
  STRIPE_TEST_CATALOG:JSON.stringify({account:target.account,portal:'bpc_test',prices:{pro:'price_pro',studio:'price_studio',creator:'price_creator',pack:'price_pack'}}),
  STRIPE_TEST_DESTINATIONS:JSON.stringify({demo:'acct_ABC',[game]:'acct_ABC'})}
const time=1800000000
const event={livemode:false,created:time,type:'customer.subscription.created',data:{object:{
  customer:'cus_Test',id:'sub_Test',metadata:{jotcade_member:token,jotcade_game:game},
  transfer_data:{destination:'acct_ABC'},application_fee_percent:20,status:'active',
  items:{data:[{current_period_end:time+500,quantity:1,price:{unit_amount:500,currency:'usd',recurring:{interval:'month',interval_count:1}}}]},
}}}
const signature=(body:string)=>'t='+time+',v1='+createHmac('sha256',env.STRIPE_TEST_SIGNING).update(time+'.'+body).digest('hex')
const post=(object:unknown,sign?:string)=>{
  const body=JSON.stringify(object)
  return new Request('https://staging.jotcade.com/api/billing/webhook',{method:'POST',body,
    headers:{'stripe-signature':sign??signature(body)}})
}
test('test-only monthly checkout fixes price, split and recipient on the server and enforces hosted redirects',async()=>{
  const db=(action='checkout')=>Response.json({action,game:'demo',token,slug:'test-game',active:false,customer:'cus_Test'})
  const send=vi.fn(async(url:RequestInfo|URL,_init?:RequestInit)=>Response.json(String(url).endsWith('/account')?
    {id:target.account}:{url:'https://checkout.stripe.com/c/pay/test',livemode:false}))
  expect((await membershipRoute({...env,STRIPE_TEST_SECRET:'sk_live_disabled'},db(),send)).status).toBe(503)
  expect((await membershipRoute({...env,STRIPE_TEST_DESTINATIONS:'{}'},db(),send)).status).toBe(503)
  expect((await membershipRoute({...env,STRIPE_TEST_DESTINATIONS:'{'},db(),send)).status).toBe(503)
  expect((await membershipRoute({...env,STRIPE_TEST_DESTINATIONS:JSON.stringify({demo:target.account})},db(),send)).status).toBe(503)
  expect(send).not.toHaveBeenCalled()
  expect((await membershipRoute(env,db(),send)).status).toBe(200)
  const params=send.mock.calls[1][1]!.body as URLSearchParams
  expect(params.get('subscription_data[metadata][jotcade_member]')).toBe(token)
  expect(params.get('metadata[jotcade_member]')).toBe(token)
  expect(params.get('metadata[jotcade_game]')).toBe('demo')
  const headers=new Headers(send.mock.calls[1][1]!.headers)
  expect(headers.get('Stripe-Version')).toBe('2024-06-20')
  expect(headers.get('Idempotency-Key')).toBe('club-card-v1-'+token)
  expect(params.get('subscription_data[transfer_data][destination]')).toBe('acct_ABC')
  expect(params.get('subscription_data[application_fee_percent]')).toBe('20')
  expect(params.get('line_items[0][price_data][unit_amount]')).toBe('500')
  expect(params.get('line_items[0][price_data][recurring][interval]')).toBe('month')
  expect((await membershipRoute(env,db('portal'),send)).status).toBe(502)
  expect(send.mock.calls[3][0]).toBe('https://api.stripe.com/v1/billing_portal/sessions')
  send.mockResolvedValueOnce(Response.json({id:target.account})).mockResolvedValueOnce(Response.json({url:'https://billing.stripe.com/p/session/test',livemode:false}))
  expect((await membershipRoute(env,db('portal'),send)).status).toBe(200)
  const status=await membershipRoute(env,db('status'),send)
  expect(await status.json()).toEqual({enabled:true,active:false,canManage:true,canStart:true})
})
test('only fresh, signed sandbox events reach the subscription ledger, cancellations revoke access',async()=>{
  const record=vi.fn(async(_data:object)=>Response.json({ok:true}))
  const now=time*1000
  expect((await webhook(post(event),{},record,now)).status).toBe(404)
  expect((await webhook(post(event),env,record,now+301000)).status).toBe(400)
  expect((await webhook(post(event,signature('other')),env,record,now)).status).toBe(400)
  expect((await webhook(post({...event,livemode:true}),env,record,now)).status).toBe(400)
  expect(record).not.toHaveBeenCalled()
  expect((await webhook(post(event),env,record,now)).status).toBe(200)
  expect(record.mock.calls[0][0]).toMatchObject({token,state:'active',expires:now+500000})
  expect((await webhook(post({...event,type:'customer.subscription.deleted'}),env,record,now)).status).toBe(200)
  expect(record.mock.calls[1][0]).toMatchObject({token,state:'deleted',expires:0})
})
