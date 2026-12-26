import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,test,expect} from 'vitest'
import {creativeWorld} from '../../src/creative/project'
import {rally} from '../../src/creative/free/examples'
import {defaultScene,newNode,writeScene} from '../../src/studio3d/scene'
import {baseConfig} from '../../src/game/engine'

// Workerd SQLite, real store, license and refund operations. Only Stripe's
// transport is substituted. An external caller cannot inject these fixtures.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,platform:'browser',format:'esm',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
    import {initGames,games} from './server/staging/games'
    import {initCreatorConnect} from './server/staging/creatorConnect'
    import {exchange} from './server/staging/exchange'
    import {marketRequest,marketEvent,processMarket} from './server/staging/marketFlow'
    import {openMarketOrder} from './server/staging/marketLedger'
    export class Shop {
      constructor(ctx){
        this.storage=ctx.storage
        const db=this.db=ctx.storage.sql
        db.exec('CREATE TABLE accounts(username TEXT PRIMARY KEY)')
        db.exec("INSERT INTO accounts VALUES('alba'),('bari'),('caro'),('dora')")
        db.exec("CREATE TABLE user_limits(username TEXT PRIMARY KEY,suspended INTEGER)")
        initGames(db)
        initCreatorConnect(db)
        db.exec("INSERT INTO creator_connect(owner,account,binding,country,active,created) VALUES('alba','acct_first','x','RO',1,1),('bari','acct_second','y','RO',1,1)")
        this.log=[]
        this.status='open'
        this.total=0
        this.fault=''
        this.provider={
          checkout:async(o,url)=>{this.log.push('session');return {session:'cs_test_'+o.token.replaceAll('-',''),url}},
          verify:async o=>this.status==='paid'?{status:'paid',charge:'ch_'+o.token,payment:'pi_'+o.token,refunded:this.total,disputed:false}:{status:this.status},
          expire:async()=>{this.status='expired'},
          transfer:async (o,c,r,d,a)=>{
            if(this.fault===r){this.fault='';throw Error('Injected failure')}
            this.log.push([r,d,a]);return {id:'tr_'+o.token+r,amount:a,currency:'usd'}
          },
          find:async()=>null,
          reverse:async (o,t,r,a)=>{this.log.push(['reverse',r,a]);return 'trr_'+t},
          refund:async o=>{this.log.push('refund');return 're_'+o.token}
        }
      }
      async fetch(request){
        const {user,body,path}=await request.json(),db=this.db
        if(path==='control'){
          if(body.missing!==undefined)db.exec("UPDATE creator_connect SET active=? WHERE owner='bari'",+!body.missing)
          this.status=body.status??this.status;this.fault=body.fault??this.fault;this.total=body.total??this.total
          return Response.json({log:this.log,locked:openMarketOrder(db,user)})
        }
        if(path==='event'){
          const job=marketEvent(db,body)
          return job instanceof Response?job:processMarket(this.storage,this.provider,job)
        }
        if(path==='coinOnly')return games(db,'POST','/api/games/exchange',body,user,false)
        if(path.startsWith('/api/games'))return games(db,'POST',path,body,user,true)
        const job=this.storage.transactionSync(()=>marketRequest(db,user,path!=='shop',body,Date.now()))
        if(job)return job instanceof Response?job:processMarket(this.storage,this.provider,job)
        if(path==='shop')return exchange(db,user,body,Date.now(),undefined,{enabled:true})
        return this.storage.transactionSync(()=>games(db,'POST','/api/games/exchange',body,user,true))
      }
    }
    export default {fetch:(r,e)=>e.DB.getByName(new URL(r.url).pathname).fetch(r)}
    `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',
    compatibilityFlags:['nodejs_compat'],durableObjects:{DB:{className:'Shop',useSQLite:true,unsafeUniqueKey:'market'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf.dispose()})
async function setup(kind='template',team=true){
  const url='https://fixture.invalid/'+crypto.randomUUID()
  async function req(user:string,body:object,path='store',status=200){
    const r=await mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({user,body,path})})
    const v=await r.text()
    expect(r.status,v).toBe(status)
    return v?JSON.parse(v):null
  }
  const draft=kind==='scene'||kind==='material'?{title:'Blue Nebula',description:'Pass three gates.',prompt:'Private',
    config:writeScene(creativeWorld(rally),{...defaultScene(),nodes:[newNode('hero','racer')]})}:{title:'Double hop',description:'Skip over the gaps.',prompt:'Secret',config:{...baseConfig,durationSeconds:30},art:2}
  async function publish(user:string){
    const {game:{id}}=await req(user,{draft},'/api/games')
    const live=await req(user,{version:1,visibility:'public'},'/api/games/'+id+'/publish')
    return {id,slug:live.game.live.path.slice(6)}
  }
  const {id,slug}=await publish('alba')
  const list={action:'list',id,version:1,kind,license:true,price:105,stripe:true,...(kind==='material'?{node:'racer'}:{})}
  await req('alba',list,'coinOnly',409)
  await req('alba',{...list,price:45},'store',409)
  await req('alba',list)
  const browse=(user='alba')=>req(user,{action:'browse'})
  const {id:offer,channel}=(await browse()).sales[0]
  let teamId=''
  if(team){
    await publish('bari')
    await req('alba',{action:'invite',id:offer,partner:'bari',percent:25,allowCopy:true})
    teamId=(await browse('bari')).teams[0].id
    await req('bari',{action:'accept',id:teamId,agree:true})
  }
  const buy={action:'stripe',id:offer,price:105,account:'acct_ignore',platform:0,direct:true}
  const control=(body={})=>req('caro',body,'control')
  const status=(token:string,cancel=false)=>req('caro',{action:'stripeStatus',token,cancel})
  const event=(token:string,code=204)=>req('alba',{token,session:'cs_test_'+token.replaceAll('-','')},'event',code)
  return {req,browse,buy,control,status,event,slug,channel,teamId,list}
}
test.each(['material','scene'])('3D %s checkout releases a usable grant only after both test transfers and revokes it on refund',async kind=>{
  const {req,browse,buy,event,control}=await setup(kind)
  await browse('caro')
  const {token}=await req('caro',buy)
  const get={action:'studioPack',id:buy.id}
  await req('caro',get,'store',404)
  await control({status:'paid'})
  await event(token)
  await event(token)
  const pack=await req('caro',get)
  expect(pack.kind).toBe(kind)
  expect(pack.scene.nodes[0]).toMatchObject(kind==='material'?{materialLicense:buy.id,kind:'box'}:{license:buy.id,kind:'hero'})
  expect((await browse('caro')).studioPacks).toHaveLength(1)
  expect((await browse('alba')).stripeSales[0]).toMatchObject({owner:63,partner:21,platform:21,transfers:2})
  expect((await browse('caro')).wallet.coins).toBe(1000)
  await req('caro',{action:'dispute',id:buy.id,reason:'Missing content'})
  await req('alba',{action:'resolve',id:(await browse()).cases[0].id,refund:true})
  expect((await browse('caro')).studioPacks).toEqual([])
  await req('caro',get,'store',404)
})
test('only approved sellers on a visited listing can be paid, retried checkout does not unlock or charge coins and cancellation releases the lock',async()=>{
  const {req,buy,browse,status,control}=await setup()
  await req('caro',buy,'store',409)
  await control({missing:true})
  expect((await browse('caro')).offers[0].stripe).toBeFalsy()
  await req('caro',buy,'store',409)
  await control({missing:false})
  await req('caro',{...buy,price:50},'store',409)
  await req('alba',buy,'store',409)
  await req('bari',buy,'store',409)
  await req('caro',buy,'shop',409)
  const {token,url}=await req('caro',buy)
  expect((await req('caro',buy)).url).toBe(url)
  await req('dora',{action:'stripeStatus',token,cancel:true},'store',404)
  expect((await control()).locked).toBe(true)
  await req('caro',{...buy,action:'buy',grant:token},'store',409)
  expect((await browse('caro')).receipts).toHaveLength(0)
  expect((await status(token,true)).state).toBe('expired')
  expect(await control()).toMatchObject({log:['session'],locked:false})
  await req('caro',{...buy,action:'buy'})
  expect((await browse('caro')).wallet.coins).toBe(895)
})
test('a failed second transfer resumes once, no premature copy, frozen shares refunded once after ending collaboration',async()=>{
  const {req,buy,browse,status,event,control,teamId}=await setup()
  await browse('caro')
  const {token}=await req('caro',buy)
  await req('caro',{token,session:'cs_test_wrong'},'event',400)
  await control({status:'paid',fault:'partner'})
  await event(token,503)
  expect((await browse('caro')).receipts).toHaveLength(0)
  await event(token)
  await event(token)
  expect((await status(token)).state).toBe('paid')
  const [receipt]=(await browse('caro')).receipts
  expect(receipt).toMatchObject({stripe:1,state:'active',gross:105,copy:expect.any(String)})
  expect((await browse('alba')).sales[0]).toMatchObject({sales:0,gross:0,net:0})
  expect((await browse('bari')).shares).toEqual([])
  expect((await browse('bari')).stripeSales[0]).toMatchObject({partner:21,owner:63,platform:21,role:'partner',transfers:2})
  await req('bari',{action:'leave',id:teamId})
  await req('caro',{action:'dispute',id:buy.id,reason:'Accidental purchase'})
  const resolve={action:'resolve',id:(await browse()).cases[0].id,refund:true}
  await req('bari',resolve,'store',409)
  await req('alba',resolve,'coinOnly',409)
  expect((await req('alba',resolve)).state).toBe('refunded')
  await event(token)
  await req('alba',resolve,'store',409)
  expect((await browse('caro')).receipts[0].state).toBe('refunded')
  expect((await control()).log).toEqual(['session',['creator','acct_first',63],['partner','acct_second',21],
    ['reverse','creator',63],['reverse','partner',21],'refund'])
  for(const user of ['alba','bari','caro'])expect((await browse(user)).wallet).toMatchObject({coins:1000,earned:0})
})
test('public shop direct link allocates rounding correctly and a provider-side refund revokes the purchase',async()=>{
  const {req,buy,browse,event,control,slug,channel}=await setup('frame')
  await req('caro',{action:'browse',slug,channel},'shop')
  const {token}=await req('caro',buy,'shop')
  await control({status:'paid'})
  await event(token)
  expect((await browse()).stripeSales[0]).toMatchObject({owner:71,partner:23,platform:11,direct:1})
  await control({total:105})
  await event(token)
  expect((await browse('caro')).offers[0].owned).toBe(false)
  expect((await browse()).stripeSales[0]).toMatchObject({state:'refunded',reversals:2})
})
test('a changed listing is automatically refunded before delivery, without paying a replacement recipient',async()=>{
  const {req,buy,browse,status,control,list}=await setup()
  await browse('caro')
  const {token}=await req('caro',buy)
  await req('alba',{...list,price:150})
  await control({status:'paid'})
  expect((await status(token)).state).toBe('refunded')
  expect((await control()).log).toEqual(['session','refund'])
  expect((await browse('caro')).receipts).toEqual([])
})
test('a sole creator receives one transfer and partial external refunds are held for review',async()=>{
  const {req,buy,browse,status,event,control}=await setup('pass',false)
  await browse('caro')
  const {token}=await req('caro',buy)
  await control({status:'paid'})
  expect((await status(token)).state).toBe('paid')
  await control({total:35})
  await event(token)
  expect((await browse()).stripeSales[0]).toMatchObject({owner:84,partner:0,platform:21,state:'review',transfers:1})
  expect((await control()).log).toEqual(['session',['creator','acct_first',84]])
  await control({total:105})
  await event(token)
  expect((await browse()).stripeSales[0]).toMatchObject({state:'refunded',transfers:1,reversals:1})
  expect((await browse('caro')).offers[0].owned).toBe(false)
})
