import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import type {FinanceReport} from '../../src/finance-types'
import {refundRoute} from './connectRefunds'
import target from './stripeSandbox.json'

// Temporary SQLite with a real owner grant and deliberately mixed receipt modes.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {initUsage} from './server/staging/usage'
      import {initSponsors} from './server/staging/sponsors'
      import {initMembership} from './server/staging/billing'
      import {initMarketLedger} from './server/staging/marketLedger'
      import {initChat,claimChat} from './server/staging/chat'
      import {ownerAccess,initOwner} from './server/staging/owner'
      import {initAdmin} from './server/staging/admin'
      import {creatorRefundAction,creatorSales,recordRefund} from './server/staging/connectRefunds'
      const now=Date.UTC(2026,0,4,12)
      export class FinanceTest {
        constructor(ctx){
          const db=this.db=ctx.storage.sql
          db.exec("CREATE TABLE accounts(username TEXT PRIMARY KEY)")
          db.exec("CREATE TABLE sessions(token TEXT PRIMARY KEY)")
          db.exec("CREATE TABLE projects(id TEXT PRIMARY KEY, owner TEXT,visibility TEXT,live_version INTEGER)")
          db.exec("CREATE TABLE blocked_games(project TEXT PRIMARY KEY)")
          db.exec("CREATE TABLE revisions(project TEXT,version INTEGER,contents TEXT)")
          db.exec("CREATE TABLE game_identities(game_id TEXT PRIMARY KEY,project TEXT)")
          initOwner(db);initAdmin(db);initChat(db);initUsage(db);initSponsors(db);initMembership(db)
          db.exec("INSERT INTO accounts VALUES ('owner'),('sky'),('luna')")
          db.exec("INSERT INTO owner_account VALUES (1,'owner','private-seed',0)")
          db.exec("INSERT INTO sessions VALUES ('active'),('expired')")
          db.exec("INSERT INTO owner_grants VALUES('active',?),('expired',?)",now+1,now)
          db.exec("INSERT INTO projects VALUES('game','sky','public',1),('draft','sky','unlisted',1)")
          db.exec("INSERT INTO revisions VALUES('game',1,?),('draft',1,?)",JSON.stringify({title:'Jump',prompt:'private-seed'}),JSON.stringify({title:'private-title'}))
          db.exec("INSERT INTO game_identities VALUES('pub','game')")
          const ai=(id,user,thread,time,success,cost,hold)=>{
            db.exec("INSERT INTO ai_usage(id,username,started,held,cost,model,rates,prompt_version) VALUES(?,?,?,?,?,'m','r','p')",id,user,time,hold,cost)
            if(thread)claimChat(db,user,thread,id)
            if(success!==null)db.exec("UPDATE ai_usage SET success=?,finished=? WHERE id=?",success,now,id)
          }
          ai('AA','sky','thread',now,1,10000,0)
          ai('b','sky','thread',now,0,5000,0)
          claimChat(db,'sky','thread','local',false)
          db.exec("UPDATE studio_chats SET id='game' WHERE id='thread'")
          ai('c','sky','draft',now,0,0,310000)
          ai('d','luna',null,now,null,0,50000)
          ai('e','deleted-x',null,now,0,800,0)
          ai('old','sky',null,Date.UTC(2025,11,31),1,41000,0)
          ai('future','sky',null,now+1,1,99000,0)
          ai('yesterday','sky',null,now-86400000,1,1000,0)
          for(const [token,mode,sku,amount,voided] of [
            ['a','live','creator',1299,0],['b','live','pack',499,0],['c','test','studio',7999,0],
            ['d','preview','pack',499,0],['e','live','pro',2999,1],['f','unknown','creator',1299,0]]) {
            db.exec("INSERT INTO studio_orders(token,owner,sku,mode,created,customer) VALUES(?,'sky',?,?,?,'private-customer')",token,sku,mode,now)
            db.exec("INSERT INTO studio_grants VALUES(?,?,?,?,?,?,?,NULL)",'private-'+token,token,amount,10,now,now+10,voided)
          }
          db.exec("INSERT INTO sponsor_bookings VALUES('s','pub','live','luna','sky',?,?,'private-payment',0),('void','pub','live','luna','sky',?,?,'reversed',1),('q','pub','test','luna','sky',?,?,'sandbox',0),('pending','pub','live','luna','sky',?,NULL,NULL,0)",now,now,now,now,now,now,now)
        }
        async fetch(req) {
          const {user,session,period,remove,mismatch,malformed,club,action,body}=await req.json()
          if(action==='marketFixture'){
            initMarketLedger(this.db)
            const order=(id,state,partial=false,fulfilled=now,created=now)=>{
              const confirmed=state==='paid'||state==='refunded'
              this.db.exec("INSERT INTO market_sales(token,offer,title,amount,owner_amount,partner_amount,platform,direct,destination,partner_destination,return_path,created,state,fulfilled,payment,charge) VALUES(?,?,'private-title',525,315,105,105,0,'acct_seller','acct_partner','/my-games',?,?,?,?,?)",
                id,id,created,state,confirmed?fulfilled:null,confirmed&&!partial?'pi_'+id:null,confirmed?'ch_'+id:null)
              if(confirmed&&!partial)for(const role of ['creator','partner']){
                this.db.exec("INSERT INTO market_transfers VALUES(?,?,?,?,?,?)",id,role,'tr_'+role+id,role==='creator'?298:99,'eur',state==='refunded'?'trr_'+role+id:null)
              }
            }
            order('current','paid',false,now,now-86400000)
            order('reversed','refunded')
            order('yesterday','refunded',false,now-86400000,now-86400000)
            order('future','paid',false,now+1)
            order('incomplete','paid',true)
            for(const state of ['open','opening','processing','expired','review','refunding'])order(state,state)
          }
          if(action==='refundFixture'){
            this.db.exec("INSERT INTO creator_connect(owner,binding,country,account,active,created) VALUES ('sky','test','RO','acct_creator',1,?)",now)
            this.db.exec("INSERT INTO club_orders VALUES('club','pub','sky','acct_creator',?,'cus_club','sub_club')",now)
            this.db.exec("INSERT INTO club_receipts VALUES('in_club','pi_club','tr_club','sub_club','pub','sky',?,?,?,500,400,0)",now,now,now+1000)
            this.db.exec("UPDATE sponsor_bookings SET payment='pi_sponsor' WHERE token='q'")
            this.db.exec("INSERT INTO sponsor_routes VALUES('q','acct_creator','tr_sponsor')")
            this.db.exec("INSERT INTO connect_individual_orders VALUES('club')")
          }
          if(action==='deactivate')this.db.exec('UPDATE creator_connect SET active=0')
          if(action==='creator')return creatorRefundAction(this.db,user,body,now)
          if(action==='admin')return ownerAccess(this.db,{},'/api/admin/refund','POST',body,user,session,now,()=>false,()=>false,()=>{throw Error()})
          if(action==='record')return recordRefund(this.db,body,now)
          if(action==='earnings')return Response.json(creatorSales(this.db,user,true))
          if(action==='audit')return Response.json(this.db.exec('SELECT action,actor,target FROM admin_audit').toArray())
          if(club){
            this.db.exec("INSERT INTO club_orders VALUES('order','pub','sky','acct_private',?,'cus_private','sub_private')",now)
            this.db.exec("INSERT INTO lab_member VALUES('order','luna','pub','cus_private','sub_private',?,1,'active')",now+1000)
            if(club==='paid'){
              const add=(n,paid,creator,voided)=>this.db.exec("INSERT INTO club_receipts VALUES(?,?,?,'sub_private','pub','sky',?,?,?,500,?,?)",
                'in_private'+n,'pi_private'+n,'tr_private'+n,paid,paid,paid+1000,creator,voided)
              add(1,now,400,0)
              add(2,now,400,1)
              add(3,now,300,0)
              add(4,now+1,400,0)
              add(5,now-86400000,400,0)
            }
          }
          if(remove)this.db.exec("DELETE FROM studio_chats WHERE id='game'")
          if(mismatch)this.db.exec("UPDATE projects SET owner='luna' WHERE id='game'")
          if(malformed){
            this.db.exec("UPDATE studio_grants SET amount=NULL WHERE token='a'")
            this.db.exec("UPDATE studio_orders SET sku='unsupported' WHERE token='b'")
            this.db.exec("UPDATE sponsor_bookings SET payment=NULL WHERE token='s'")
          }
          return ownerAccess(this.db,{},'/api/admin','POST',{action:'finance',period},user,session,now,()=>false,()=>false,()=>{throw Error()})
        }
      }
      export default {fetch:(req,env)=>env.DB.getByName(new URL(req.url).pathname).fetch(req)}
    `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{DB:{className:'FinanceTest',useSQLite:true,unsafeUniqueKey:'fin'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})
const request=(args:object={})=>mf.dispatchFetch('https://fixtures.invalid/'+crypto.randomUUID(),{
  method:'POST',body:JSON.stringify({user:'owner',session:'active',period:'today',...args})})
const report=async(args:object={})=>{
  const response=await request(args)
  if(response.status!==200)throw Error((await response.text()).slice(0,500))
  return await response.json() as FinanceReport
}

test('only a verified owner can read the finance report, only fixed periods are supported',async()=>{
  expect((await request({user:null})).status).toBe(401)
  expect((await request({user:'sky'})).status).toBe(403)
  expect((await request({session:'expired'})).status).toBe(403)
  expect((await request({period:'__proto__'})).status).toBe(400)
  expect((await request({period:'unknown'})).status).toBe(400)
})
test('keeps pending and reversed receipts, simulations, test money, creator shares and live volume separate',async()=>{
  const r=await report()
  expect(r.sales.live).toEqual({sales:3,studioCents:1299,packCents:499,clubCents:0,sponsorshipCents:2500,creatorCents:2000,platformCents:2298,reversals:2,reversedCents:5499})
  expect(r.sales.test).toMatchObject({sales:2,studioCents:7999,creatorCents:2000,platformCents:8499})
  expect(r.sales.preview).toMatchObject({sales:1,packCents:499,platformCents:499})
  expect(r.unclassified).toBe(1)
  expect(JSON.stringify(r)).not.toMatch(/private-|deleted-x|sandbox/)
})
test('only verified, unrefunded Club invoices reach the 80/20 sandbox split, separate from Studio and live transactions',async()=>{
  const active=await report({club:'active'})
  expect(active.sales.test).toMatchObject({sales:2,clubCents:0})
  const r=await report({club:'paid'})
  expect(r.sales.test).toEqual({sales:3,clubCents:500,studioCents:7999,packCents:0,sponsorshipCents:2500,
    creatorCents:2400,platformCents:8599,reversals:1,reversedCents:500})
  expect(r.unclassified).toBe(active.unclassified+1)
  expect(r.sales.live).toEqual(active.sales.live)
  expect(r.games).toEqual(active.games)
  expect(r.accounts).toEqual(active.accounts)
  expect(JSON.stringify(r)).not.toContain('private')
  expect((await report({club:'paid',period:'month'})).sales.test.clubCents).toBe(1000)
})
test('Marketplace uses each sandbox quote once, isolates transfers in other currencies and separates refunds',async()=>{
  const base=await report()
  expect(base.marketplace).toBeUndefined()
  const r=await report({action:'marketFixture'})
  const split={orders:1,grossCents:525,creatorCents:315,partnerCents:105,platformCents:105}
  expect(r.marketplace).toEqual({paid:split,refunded:split,pending:3,refunding:1,review:2,reversals:2})
  expect(r.sales).toEqual(base.sales)
  expect(r.accounts).toEqual(base.accounts)
  expect(r.games).toEqual(base.games)
  expect(r.refundable).toEqual(base.refundable)
  expect(JSON.stringify(r.marketplace)).not.toMatch(/private|acct_|pi_|ch_|trr?_/)
  expect((await report({action:'marketFixture',period:'month'})).marketplace).toMatchObject({
    paid:split,refunded:{orders:2,grossCents:1050},reversals:4})
  expect((await report({action:'marketFixture',period:'previous'})).marketplace).toMatchObject({
    paid:{orders:0},refunded:{orders:0},pending:0,refunding:0,review:0,reversals:0})
})
test('retains exact cost links after first save, excludes private titles, preserves unrelated and deleted-account costs',async()=>{
  const r=await report()
  expect(r.usage).toEqual({attempts:5,failures:3,failedMicros:5800,costMicros:15800,pendingMicros:50000,
    reviewMicros:310000,unassignedMicros:800,unassignedRequests:2})
  expect(r.games).toHaveLength(2)
  expect(r.games[0]).toMatchObject({title:'Jump',account:'sky',platformCents:500,creatorCents:2000,requests:2,costMicros:15000,failedMicros:5000})
  expect(r.games[1]).toMatchObject({title:null,heldMicros:310000})
  expect(r.accounts[0]).toMatchObject({title:null,account:'sky',platformCents:2298,requests:3,costMicros:15000,heldMicros:310000})
  expect(r.accounts.find(x=>!x.account)?.costMicros).toBe(800)
  expect((await report({remove:true})).usage.unassignedMicros).toBe(15800)
})
test('uses UTC boundaries through year rollover without counting future charges',async()=>{
  expect((await report({period:'previous'})).usage.costMicros).toBe(41000)
  expect((await report({period:'month'})).usage.costMicros).toBe(16800)
  expect((await report({period:'all'})).usage.costMicros).toBe(57800)
})
test('prevents wrong-owner game links and flags incomplete payment records without adding them to live sales',async()=>{
  const r=await report({mismatch:true})
  expect(r.usage.unassignedMicros).toBe(15800)
  expect(r.games).toHaveLength(1)
  expect(r.games[0]).toMatchObject({title:null,costMicros:0,platformCents:0})
  expect(r.sales.live.platformCents).toBe(2298)
  const invalid=await report({malformed:true})
  expect(invalid.unclassified).toBe(4)
  expect(invalid.sales.live).toMatchObject({sales:0,platformCents:0,creatorCents:0,reversedCents:5499})
  expect(invalid.accounts.every(a=>a.platformCents===0&&a.creatorCents===0)).toBe(true)
})

const refundTest=async()=>{
  const url='https://fixtures.invalid/'+crypto.randomUUID()
  async function call(action:string,body:object={},user='owner',session='active'){
    const result=await mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({action,user,session,body,period:'today'})})
    return Response.json(await result.json(),{status:result.status})
  }
  const initial=await (await call('refundFixture')).json() as FinanceReport
  const club=initial.refundable.find(r=>r.kind==='club')!
  const sponsor=initial.refundable.find(r=>r.kind==='sponsor')!
  const sale={request:crypto.randomUUID(),amount:127,expected:0,reason:'Sandbox check',id:club.id}
  return {call,club,sponsor,sale,initial}
}

test('partial refunds preserve exact cents through reordering, duplicates and a final reversal',async()=>{
  const {initial,call}=await refundTest()
  const reverse=(kind:string,refunded:number)=>call('record',{action:'connectRefund',payment:'pi_'+kind,transfer:'tr_'+kind,
    amount:kind==='club'?500:2500,refunded})
  for(const invalid of [501,0,-200,1.3])expect((await reverse('club',invalid)).status).toBe(400)
  for(const total of [100,127,60,127])expect((await reverse('club',total)).status).toBe(200)
  await reverse('sponsor',513)
  const report=await (await call('report')).json() as FinanceReport
  expect(report.sales.live).toEqual(initial.sales.live)
  expect(report.sales.test).toMatchObject({creatorCents:1888,platformCents:8471,clubCents:373,sponsorshipCents:1987,
    reversedCents:640,reversals:2,sales:3})
  const rows=await (await call('earnings',{},'sky')).json()
  expect(rows).toEqual(expect.arrayContaining([
    expect.objectContaining({kind:'club',gross:373,creator:298,platform:75,refunded:127}),
    expect.objectContaining({kind:'sponsor',gross:1987,creator:1590,platform:397,refunded:513}),
  ]))
  expect(JSON.stringify([report,rows])).not.toMatch(/pi_|in_club|sub_|tr_|acct_|cus_/)
  await reverse('club',500)
  await reverse('club',127)
  expect((await (await call('report')).json() as FinanceReport).sales.test).toMatchObject({clubCents:0,reversedCents:1013,sales:2})
  expect(await (await call('earnings',{},'sky')).json()).toHaveLength(1)
})

test('owner grant, original individual routing and active creator binding are required. A single refund reserves the balance',async()=>{
  const {call,club,sponsor,sale}=await refundTest()
  const rows=await (await call('earnings',{},'sky')).json() as {id?:string;kind:string}[]
  expect(rows.find(r=>r.kind==='club')?.id).toBe(club.id)
  expect(rows.find(r=>r.kind==='sponsor')?.id).toBeUndefined()
  expect((await call('admin',sale,'owner','expired')).status).toBe(403)
  expect((await call('admin',sale,'sky')).status).toBe(403)
  expect((await call('creator',sale,'luna')).status).toBe(404)
  expect((await call('creator',{...sale,id:sponsor.id},'sky')).status).toBe(404)
  expect((await call('creator',{...sale,amount:501},'sky')).status).toBe(409)
  expect((await call('creator',{...sale,expected:1},'sky')).status).toBe(409)
  expect((await call('creator',{...sale,amount:0},'sky')).status).toBe(400)
  expect((await call('creator',sale,'sky')).status).toBe(200)
  expect((await call('creator',sale,'sky')).status).toBe(200)
  expect((await call('admin',{...sale,request:crypto.randomUUID()})).status).toBe(409)
  expect((await call('admin',{...sale,amount:1})).status).toBe(409)
  expect(await (await call('audit')).json()).toEqual([{actor:'sky',action:'Creator sandbox refund',target:club.id}])
  await call('deactivate')
  expect((await call('creator',sale,'sky')).status).toBe(404)
  expect((await call('admin',{...sale,id:sponsor.id,request:crypto.randomUUID()})).status).toBe(200)
})

test('Stripe refunds verify the payment, pin the idempotency key, reverse transfers and fees and survive a lost response',async()=>{
  const {call,sale}=await refundTest()
  const env={STRIPE_TEST_SECRET:'sk_test_fixture',STRIPE_TEST_CATALOG:JSON.stringify({account:target.account,
    prices:{pro:'price_pro',studio:'price_studio',creator:'price_creator',pack:'price_pack'},portal:'bpc_test'})}
  let sends=0,destination='acct_other'
  const send:typeof fetch=async(url,opts)=>{
    const path=String(url)
    expect(opts?.redirect).toBe('manual')
    if(path.endsWith('/account'))return Response.json({id:target.account})
    if(path.includes('/payment_intents/'))return Response.json({id:'pi_club',livemode:false,latest_charge:{
      id:'ch_payment',livemode:false,payment_intent:'pi_club',amount:500,amount_captured:500,amount_refunded:0,
      paid:true,currency:'usd',transfer:'tr_club',transfer_data:{destination},application_fee_amount:100}})
    expect(path).toBe('https://api.stripe.com/v1/refunds')
    expect(opts?.method).toBe('POST')
    expect(new Headers(opts?.headers).get('Idempotency-Key')).toBe('jotcade-connect-refund-'+sale.request)
    expect(Object.fromEntries(opts?.body as URLSearchParams)).toMatchObject({
      payment_intent:'pi_club',amount:'127',reverse_transfer:'true',refund_application_fee:'true'})
    if(++sends===1)throw Error('Transport error')
    return Response.json({id:'re_qa',charge:'ch_payment',payment_intent:'pi_club',amount:127,currency:'usd',status:'succeeded'})
  }
  const request=async(config=env)=>refundRoute(config,await call('admin',sale),b=>call('record',b),send)
  expect((await request({...env,STRIPE_TEST_SECRET:'sk_live_disabled'})).status).toBe(503)
  expect((await request()).status).toBe(409)
  expect(sends).toBe(0)
  destination='acct_creator'
  expect((await request()).status).toBe(503)
  expect(await (await request()).json()).toEqual({ok:true,refunded:127})
  expect(await (await request()).json()).toEqual({ok:true,refunded:127})
  expect(sends).toBe(2)
  expect(await (await call('audit')).json()).toHaveLength(1)
})
