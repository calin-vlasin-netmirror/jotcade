import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {beforeAll,afterAll,expect,test,vi} from 'vitest'
import {creatorConnectRoute} from './creatorConnect'
import {membershipRoute} from './billing'
import sandbox from './stripeSandbox.json'

const game=crypto.randomUUID()
const env={STRIPE_TEST_SECRET:'sk_test_mock',STRIPE_TEST_SIGNING:'whsec_test',
  STRIPE_TEST_CATALOG:JSON.stringify({account:sandbox.account,portal:'bpc_test',prices:{
    pro:'price_pro',studio:'price_studio',creator:'price_creator',pack:'price_pack'}}),
  STRIPE_TEST_DESTINATIONS:JSON.stringify({sandboxCreator:'acct_Shared'})}
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {creatorConnectAction,saveCreatorConnect} from './server/staging/creatorConnect'
      import {initMembership,member} from './server/staging/billing'
      import {initSponsors,sponsorAction} from './server/staging/sponsors'
      import {gameRoute} from './server/staging/connectRouting'
      export class Store {
        constructor(ctx){
          this.storage=ctx.storage
          const db=ctx.storage.sql
          db.exec("CREATE TABLE accounts(username TEXT PRIMARY KEY)")
          db.exec("INSERT INTO accounts VALUES('creator'),('fan'),('other')")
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
          initSponsors(db)
        }
        async fetch(req){
          const {route,user,body,raw}=await req.json()
          return this.storage.transactionSync(()=>{
            const db=this.storage.sql
            const now=Date.now()
            if(route==='prepare')return creatorConnectAction(db,user,body,now)
            if(route==='save')return saveCreatorConnect(db,user,body,now)
            if(route==='recycle'){
              db.exec('DELETE FROM accounts WHERE username=?',user)
              db.exec('INSERT INTO accounts VALUES(?)',user)
              return Response.json({ok:true})
            }
            if(route==='game')return Response.json(gameRoute(db,raw,'${game}',user))
            if(route==='club')return member(db,user,{...body,slug:'island'},now,raw)
            return sponsorAction(db,user,{...body,slug:'island'},'test',raw,now)
          })
        }
      }
      export default {fetch:(req,env)=>env.DB.getByName(new URL(req.url).pathname).fetch(req)}
    `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',
    compatibilityFlags:['nodejs_compat'],durableObjects:{DB:{className:'Store',useSQLite:true,unsafeUniqueKey:'connect'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

type Assignment={binding:string;revision:number;account:string|null;country:string}
function fixture(){
  const url='https://fixture.invalid/'+crypto.randomUUID()
  const call=async(route:string,body:object={},user='creator',raw=env.STRIPE_TEST_DESTINATIONS)=>{
    const res=await mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({route,user,body,raw})})
    return Response.json(await res.json(),{status:res.status})
  }
  const reserve=async(user='creator')=>await (await call('prepare',{action:'start'},user)).json() as Assignment
  const save=(body:object)=>call('save',body)
  const optIn=()=>call('sponsor',{action:'connect',enabled:true,release:1})
  return {call,reserve,save,optIn}
}
const account=(binding:string,active=true)=>({object:'account',id:'acct_Individual',type:'express',country:'RO',
  metadata:{jotcade_binding:binding},details_submitted:active,capabilities:{transfers:active?'active':'inactive'},
  requirements:{currently_due:active?[]:['external_account']},payouts_enabled:active,settings:{payouts:{schedule:{interval:'manual'}}}})

test('Onboarding pins the sandbox, requests only transfers, reuses a binding and keeps one-use links private',async()=>{
  const {call,save}=fixture()
  const start={action:'start',country:'RO'}
  const requests:Request[]=[]
  let binding=''
  const send:typeof fetch=async (url,init)=>{
    const r=new Request(url,init)
    requests.push(r)
    if(String(url).endsWith('/account'))return Response.json({id:sandbox.account})
    if(String(url).endsWith('/accounts')){
      binding=(init!.body as URLSearchParams).get('metadata[jotcade_binding]')!
      return Response.json(account(binding,false))
    }
    if(String(url).endsWith('/account_links'))return Response.json({object:'account_link',url:'https://connect.stripe.com/setup/mock'})
    if(String(url).endsWith('/login_links'))return Response.json({object:'login_link',url:'https://connect.stripe.com/express/mock'})
    return Response.json(account(binding))
  }
  const create=await creatorConnectRoute(env,await call('prepare',start),save,send)
  expect(create.headers.get('Cache-Control')).toContain('no-store')
  expect(await create.json()).toEqual({mode:'test',country:'RO',connected:true,active:false,payouts:false,detailsSubmitted:false,
    currentlyDue:1,url:'https://connect.stripe.com/setup/mock'})
  expect(binding).toMatch(/^[a-f0-9-]{36}$/)
  expect(requests[1].headers.get('Idempotency-Key')).toBe('jotcade-express-'+binding)
  expect(Object.fromEntries(new URLSearchParams(await requests[1].text()))).toEqual({type:'express',country:'RO',
    'capabilities[transfers][requested]':'true','settings[payouts][schedule][interval]':'manual','metadata[jotcade_binding]':binding})
  expect(Object.fromEntries(new URLSearchParams(await requests[2].text()))).toEqual({account:'acct_Individual',type:'account_onboarding',
    refresh_url:sandbox.site+'/my-games?connect=refresh',return_url:sandbox.site+'/my-games?connect=return'})
  expect((await creatorConnectRoute(env,await call('prepare',start),save,send)).ok).toBe(true)
  const status=await creatorConnectRoute(env,await call('prepare',{action:'refresh'}),save,send)
  expect(await status.json()).toEqual({mode:'test',country:'RO',connected:true,active:true,payouts:true,detailsSubmitted:true,currentlyDue:0})
  const dashboard=await creatorConnectRoute(env,await call('prepare',{action:'dashboard'}),save,send)
  expect(await dashboard.json()).toMatchObject({url:'https://connect.stripe.com/express/mock'})
  expect(requests.at(-1)?.url).toBe('https://api.stripe.com/v1/accounts/acct_Individual/login_links')
  expect(requests.filter(r=>r.url.endsWith('/accounts'))).toHaveLength(1)
  expect(requests.every(r=>r.redirect==='manual'&&(r.url.endsWith('/account')||r.headers.get('Stripe-Version')==='2024-06-20'))).toBe(true)
})

test('An account cannot be specified, shared, moved to a new country or inherited by a reused handle',async()=>{
  const {call,save,reserve}=fixture()
  for(const b of [{action:'start',country:'XX'},{action:'start',account:'acct_fake'},{action:'status',active:true},
    {action:'dashboard',return_url:'https://example.org'},{action:'approve'}])
    expect((await call('prepare',b)).status).toBe(400)
  const first=await reserve(),next=await reserve(),other=await reserve('other')
  expect(first.binding).toBe(next.binding)
  expect(first.binding).not.toBe(other.binding)
  const update=(row:Assignment)=>({...row,account:'acct_Individual',active:true,payouts:true})
  expect((await save(update(first))).status).toBe(409)
  expect((await save(update(other))).status).toBe(409)
  expect((await save(update(next))).ok).toBe(true)
  expect((await call('save',update(other),'other')).status).toBe(409)
  expect((await call('prepare',{action:'start',country:'DE'})).status).toBe(409)
  await call('recycle')
  expect((await save(update(next))).status).toBe(409)
  expect((await reserve()).binding).not.toBe(next.binding)
})

test('Only a verified opt-in enables direct Club and sponsor transfers. Manual mappings remain pinned.',async()=>{
  const {call,save,reserve,optIn}=fixture()
  expect((await optIn()).ok).toBe(true)
  expect(await (await call('game')).json()).toMatchObject({destination:'acct_Shared'})
  const row=await reserve()
  expect(await (await call('game')).json()).toEqual({recipient:'pending'})
  expect((await optIn()).status).toBe(403)
  expect((await save({...row,account:'acct_Individual',active:true,payouts:true})).ok).toBe(true)
  expect(await (await call('sponsor',{action:'status'})).json()).toMatchObject({recipient:'individual',sandboxConnected:false})
  expect((await call('club',{action:'checkout'},'fan')).status).toBe(503)
  expect((await optIn()).ok).toBe(true)
  const status=await (await call('sponsor',{action:'status'},'fan')).json()
  expect(status).toMatchObject({ready:true})
  expect(status).not.toHaveProperty('recipient')
  expect(JSON.stringify(status)).not.toContain('acct_')
  expect((await call('sponsor',{action:'configure',enabled:true,release:1})).ok).toBe(true)
  const book=await call('sponsor',{action:'book',viewer:'fan',destination:'acct_wrong'},'fan')
  expect(await book.json()).toMatchObject({destination:'acct_Individual'})
  let destination:string|null=null
  const checkout=await membershipRoute(env,await call('club',{action:'checkout'},'fan'),async(url,opts)=>{
    if(String(url).endsWith('/account'))return Response.json({id:sandbox.account})
    destination=(opts?.body as URLSearchParams).get('subscription_data[transfer_data][destination]')
    return Response.json({livemode:false,url:'https://checkout.stripe.com/test'})
  })
  expect(checkout.ok).toBe(true)
  expect(destination).toBe('acct_Individual')
  expect(await (await call('game',{},'creator',JSON.stringify({[game]:'acct_Pinned'}))).json()).toMatchObject({destination:'acct_Pinned'})
  const again=await reserve()
  expect((await save({...again,active:false,payouts:false})).ok).toBe(true)
  expect(await (await call('game')).json()).toEqual({recipient:'pending'})
})

test('Rejects production, unrelated Stripe projects, spoofed metadata and off-origin links without exposing Stripe responses',async()=>{
  const {call,save,reserve}=fixture()
  const state=await reserve()
  const prepare=()=>call('prepare',{action:'start'})
  const send=vi.fn(async()=>Response.json({id:'acct_Other'}))
  for(const e of [{...env,JOTCADE_ENV:'production'},{...env,STRIPE_TEST_SECRET:'sk_live_disabled'}]){
    expect((await creatorConnectRoute(e,await prepare(),save,send)).status).toBe(503)
  }
  expect(send).not.toHaveBeenCalled()
  expect((await creatorConnectRoute(env,await prepare(),save,send)).status).toBe(503)
  expect(send).toHaveBeenCalledTimes(1)
  for(const fake of [account('wrong'),{...account(state.binding),livemode:true},{...account(state.binding),id:sandbox.account},
    {...account(state.binding),type:'standard'},account(state.binding)]){
    const r=await creatorConnectRoute(env,await prepare(),save,async url=>Response.json(String(url).endsWith('/account')?
      {id:sandbox.account}:String(url).endsWith('/account_links')?{object:'account_link',url:'https://connect.stripe.com@evil.invalid/'}:fake))
    expect(r.status).toBe(502)
    expect(await r.text()).not.toMatch(/acct_|evil|jotcade_binding/)
  }
})
