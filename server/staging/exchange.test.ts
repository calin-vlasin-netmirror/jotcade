import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,test,expect} from 'vitest'
import {creativeWorld} from '../../src/creative/project'
import {orbit,rally} from '../../src/creative/free/examples'
import {moduleTemplates} from '../../src/creative/free/modules'
import {defaultScene,newNode,writeScene} from '../../src/studio3d/scene'
import {insertPack} from '../../src/studio3d/marketPacks'
import {baseConfig} from '../../src/game/engine'

// Real store and game handlers in workerd SQLite. Only Stripe is substituted.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,platform:'browser',format:'esm',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
    import {initGames,games} from './server/staging/games'
    import {initCreatorConnect} from './server/staging/creatorConnect'
    import {exchange} from './server/staging/exchange'
    import {marketRequest,processMarket} from './server/staging/marketFlow'
    export class Shop {
      constructor(ctx){
        this.storage=ctx.storage
        const db=this.db=ctx.storage.sql
        db.exec('CREATE TABLE accounts(username TEXT PRIMARY KEY)')
        db.exec("INSERT INTO accounts VALUES('alba'),('bari'),('caro'),('dora')")
        db.exec("CREATE TABLE user_limits(username TEXT PRIMARY KEY,suspended INTEGER)")
        initGames(db)
        initCreatorConnect(db)
        db.exec("INSERT INTO creator_connect(owner,account,binding,country,active,created) VALUES('alba','acct_first','x','RO',1,1)")
        this.log=[];this.status='open'
        this.provider={
          checkout:async(o,url)=>{this.log.push('session');return {session:'cs_test_'+o.token.replaceAll('-',''),url}},
          verify:async o=>this.status==='paid'?{status:'paid',charge:'ch_'+o.token,payment:'pi_'+o.token,refunded:0,disputed:false}:{status:this.status},
          expire:async()=>{this.status='expired'},
          transfer:async(o,c,role,d,amount)=>{this.log.push('transfer');return {id:'tr_'+o.token+role,amount,currency:'usd'}},
          find:async()=>null,
          reverse:async(o,t)=>{this.log.push('reverse');return 'trr_'+t},
          refund:async o=>{this.log.push('refund');return 're_'+o.token}
        }
      }
      async fetch(request){
        const {user,body,path,method}=await request.json(),db=this.db
        if(path==='control'){this.status=body.status??this.status;return Response.json({log:this.log})}
        if(path==='sql')return Response.json({rows:db.exec(body.query,...body.args).toArray()})
        const store=path==='store'||path==='shop'
        if(!store)return this.storage.transactionSync(()=>games(db,method,path,body,user,true))
        const job=this.storage.transactionSync(()=>marketRequest(db,user,path==='store',body,Date.now()))
        if(job)return job instanceof Response?job:processMarket(this.storage,this.provider,job)
        return this.storage.transactionSync(()=>path==='shop'?exchange(db,user,body,Date.now(),undefined,{enabled:true}):
          games(db,'POST','/api/games/exchange',body,user,true))
      }
    }
    export default {fetch:(r,e)=>e.DB.getByName(new URL(r.url).pathname).fetch(r)}
    `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',
    compatibilityFlags:['nodejs_compat'],durableObjects:{DB:{className:'Shop',useSQLite:true,unsafeUniqueKey:'exchange'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

type Json=any
const day=86400000
const runner={title:'Double hop',description:'Skip over the gaps.',prompt:'',config:{...baseConfig,durationSeconds:30},art:2}
const manage='/api/games/manage'
function market(){
  const url='https://fixture.invalid/'+crypto.randomUUID()
  async function raw(user:string|null,body?:object,path='store',method='POST'):Promise<{status:number;json:Json}>{
    const r=await mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({user,body,path,method})})
    return {status:r.status,json:await r.json()}
  }
  async function ok(user:string|null,body?:object,path?:string,method?:string):Promise<Json>{
    const {status,json}=await raw(user,body,path,method)
    expect(status,JSON.stringify(json)).toBe(200)
    return json
  }
  async function publish(user:string,draft:object=runner){
    const {game:{id}}=await ok(user,{draft},'/api/games')
    const {game}=await ok(user,{version:1,visibility:'public'},'/api/games/'+id+'/publish')
    return {id:id as string,slug:game.live.path.slice(6) as string}
  }
  async function update(user:string,id:string,version:number,draft:object,live=false){
    await ok(user,{version,draft},'/api/games/'+id)
    if(live)await ok(user,{version:version+1,visibility:'public'},'/api/games/'+id+'/publish')
  }
  async function folder(user:string,id:string,action:'trash'|'restore'|'delete'){
    const {games,trash}=await ok(user,undefined,manage,'GET')
    const {token}=[...games,...trash].find(g=>g.id===id)
    await ok(user,{action,targets:[{id,token}],...(action==='delete'?{confirm:'DELETE'}:{})},manage)
  }
  const sql=async(query:string,...args:unknown[])=>(await ok(null,{query,args},'sql')).rows as Json[]
  const browse=(user:string,more={})=>ok(user,{action:'browse',...more})
  const list=(user:string,id:string,kind:string,price=0,more={})=>raw(user,{action:'list',id,version:1,kind,license:true,price,...more})
  const refund=async(seller:string,buyer:string,id:string)=>{
    await ok(buyer,{action:'dispute',id,reason:'Accidental purchase'})
    await ok(seller,{action:'resolve',id:(await browse(seller)).cases[0].id,refund:true})
  }
  return {raw,ok,publish,update,folder,sql,browse,list,refund}
}
const titles=(data:Json)=>data.offers.map((o:Json)=>o.title)

test('search, product type and paging reach every listing, and any returned listing can be bought',async()=>{
  const {raw,ok,publish,browse,list,sql}=market()
  const first=await publish('alba',{...runner,title:'100% Lantern_Keeper'})
  expect((await list('alba',first.id,'template',50)).status).toBe(200)
  for(let i=0;i<20;i++){
    const {id}=await publish('bari',{...runner,title:'Filler '+i})
    for(const kind of ['template','frame','pass'])expect((await list('bari',id,kind,5)).status).toBe(200)
  }
  // Equal timestamps must neither repeat nor skip a listing at a page boundary.
  await sql("UPDATE lab_offer SET created=1000 WHERE project IN(SELECT id FROM projects WHERE owner='bari')")
  await sql("UPDATE lab_offer SET created=1000,id='00000000-0000-4000-8000-000000000000' WHERE project=?",first.id)
  const page=await browse('caro')
  expect(page.offers).toHaveLength(60)
  expect(titles(page)).not.toContain('100% Lantern_Keeper')
  const rest=await browse('caro',{cursor:page.next})
  expect(rest).toMatchObject({offers:[{title:'100% Lantern_Keeper'}],next:null})
  expect(new Set([...page.offers,...rest.offers].map(o=>o.id)).size).toBe(61)
  const [{id}]=rest.offers
  for(const query of [' lantern ','@ALBA','0% lantern_','keeper @alba'])
    expect(await browse('dora',{query})).toMatchObject({offers:[{id}],next:null})
  for(const query of ['lantern%','l_ntern','x'.repeat(60)])expect((await browse('dora',{query})).offers).toEqual([])
  expect(new Set((await browse('dora',{kind:'pass'})).offers.map((o:Json)=>o.kind))).toEqual(new Set(['pass']))
  expect((await browse('dora',{kind:'pass'})).offers).toHaveLength(20)
  expect((await browse('dora',{kind:'pass',query:'filler 7'})).offers).toHaveLength(1)
  for(const bad of [{query:'x'.repeat(61)},{query:7},{kind:'toString'},{kind:''},{cursor:'1000'},{cursor:"1000.' OR 1"}])
    expect((await raw('caro',{action:'browse',...bad})).status,JSON.stringify(bad)).toBe(400)
  // Another search in the same visit does not invalidate the earlier result.
  await browse('caro',{query:'filler'})
  expect((await ok('caro',{action:'buy',id,price:50})).copy).toHaveLength(36)
  // A price edit keeps the listing's place.
  expect((await list('alba',first.id,'template',45)).status).toBe(200)
  expect(titles(await browse('dora'))).not.toContain('100% Lantern_Keeper')
},20000)

test('search also finds a premium edition or a 3D pack by its own name',async()=>{
  const {ok,publish,update,browse,list}=market()
  const {id}=await publish('alba')
  await update('alba',id,1,{...runner,title:'Moon chapter',config:{...runner.config,seed:11}})
  await ok('alba',{action:'list',id,kind:'premium',version:1,license:true,shareDraft:true,draftVersion:2,price:100})
  const scene=writeScene(creativeWorld(rally),{...defaultScene(),nodes:[{...newNode('tower','spire'),name:'Copper Spire'}]})
  const city=await publish('bari',{title:'City',description:'A sprint.',prompt:'',config:scene})
  expect((await list('bari',city.id,'prefab',5,{node:'spire'})).status).toBe(200)
  expect(await browse('caro',{query:'moon'})).toMatchObject({offers:[{kind:'premium'}]})
  expect(await browse('caro',{query:'copper',studio:true})).toMatchObject({offers:[{kind:'prefab'}]})
  expect((await browse('caro',{query:'moon',studio:true})).offers).toEqual([])
})

test.each(['an update','a delisting'])('a paid pass stays visible and refundable in the game shop after %s',async change=>{
  const {ok,publish,update,list,sql,browse}=market()
  const {id,slug}=await publish('alba')
  await list('alba',id,'pass',100);await list('alba',id,'frame',0)
  const shop=(user='caro')=>ok(user,{action:'browse',slug},'shop')
  const open=async()=>!!(await ok(null,undefined,'/api/play/'+slug,'GET')).game.shopEnabled
  const offers=(await shop()).offers
  const pass=offers.find((o:Json)=>o.kind==='pass').id
  for(const o of offers)await ok('caro',{action:'buy',id:o.id,price:o.price},'shop')
  expect((await shop()).editions).toEqual([])
  if(change==='an update')await update('alba',id,1,{...runner,config:{...runner.config,seed:9}},true)
  else for(const o of offers)await ok('alba',{action:'hide',id:o.id})
  // The free frame has nothing to refund. Other players see nothing.
  expect(await shop()).toMatchObject({offers:[],editions:[{offer:pass,kind:'pass',version:1,title:'Double hop',state:'active'}]})
  expect((await shop()).editions).toHaveLength(1)
  expect((await shop('bari')).editions).toEqual([])
  expect(await open()).toBe(true)
  await sql('UPDATE lab_order SET created=? WHERE offer=?',Date.now()-15*day,pass)
  expect(await open()).toBe(false)
  expect((await shop()).editions).toEqual([])
  await sql('UPDATE lab_order SET created=? WHERE offer=?',Date.now()-13*day,pass)
  await ok('caro',{action:'dispute',id:pass,reason:'Does not work'},'shop')
  await ok('alba',{action:'resolve',id:(await browse('alba')).cases[0].id,refund:true})
  expect(await shop()).toMatchObject({editions:[{offer:pass,state:'refunded'}],wallet:{coins:1000}})
})

const withModules=(title:string,own:string,builtin:string)=>{
  const {id,source}=moduleTemplates.find(t=>t.id===builtin)!
  return {title,description:'A run.',prompt:'',
    config:creativeWorld({...orbit,scripts:[...orbit.scripts,{id,source:source.trim()},{id:'own',source:own}]})}
}
test.each(['streak','audio_pack'])('buying a game with the built-in %s module never blocks your own listings',async builtin=>{
  const {ok,publish,browse,list,refund}=market()
  const mine=await publish('caro',withModules('Caro Original','function caroOnly(n){return n+7}',builtin))
  expect((await list('caro',mine.id,'template',50)).status).toBe(200)
  const sold=await publish('alba',withModules('Alba Game','function albaOnly(n){return n+3}',builtin))
  await list('alba',sold.id,'template',50)
  const {id}=(await browse('caro')).offers.find((o:Json)=>o.title==='Alba Game')
  const {copy}=await ok('caro',{action:'buy',id,price:50})
  for(const kind of ['template','modules'])expect((await list('caro',mine.id,kind,40)).status).toBe(200)
  // The seller's own helper and the unchanged copy stay protected.
  const copycat=await publish('caro',withModules('Copycat','function albaOnly(n){return n+3}',builtin))
  for(const kind of ['template','modules'])expect((await list('caro',copycat.id,kind,40)).status).toBe(409)
  await ok('caro',{version:1,visibility:'public'},'/api/games/'+copy+'/publish')
  expect((await list('caro',copy,'template',40)).status).toBe(409)
  await refund('alba','caro',id)
  expect((await list('caro',mine.id,'template',45)).status).toBe(200)
})

test('a premium edition can change price, checkout and availability after newer drafts, but never its content',async()=>{
  const {raw,ok,publish,update,browse}=market()
  const {id}=await publish('alba')
  await update('alba',id,1,{...runner,title:'Edition',config:{...runner.config,seed:11}})
  const listing={action:'list',id,kind:'premium',version:1,license:true,shareDraft:true,draftVersion:2,price:100}
  await ok('alba',listing)
  await update('alba',id,2,{...runner,title:'Work in progress',config:{...runner.config,seed:12}})
  expect((await raw('alba',{...listing,draftVersion:3,price:50})).status).toBe(409)
  await ok('alba',{...listing,price:50,stripe:true})
  const [sale]=(await browse('alba')).sales
  expect(sale).toMatchObject({project:id,edition:2,price:50,stripe:1})
  await ok('alba',{action:'hide',id:sale.id})
  // A stopped listing has no public link, so the form relies on these fields.
  expect((await browse('alba')).sales[0]).toMatchObject({project:id,edition:2,slug:null})
  await ok('alba',{...listing,price:45})
  expect((await browse('caro')).offers).toMatchObject([{price:45,premium:{title:'Edition',version:2}}])
  await ok('caro',{action:'buy',id:sale.id,price:45})
  expect(await ok('caro',{action:'premium',id:sale.id})).toMatchObject({game:{title:'Edition',config:{seed:11},premiumEdition:2}})
})

test('a premium edition with a refunded 3D item cannot be listed again, even after its draft was pruned',async()=>{
  const {raw,ok,publish,update,browse,list,refund,sql}=market()
  const config=creativeWorld(rally)
  const seller=await publish('dora',{title:'City',description:'A sprint.',prompt:'',config:writeScene(config,{...defaultScene(),nodes:[newNode('tower','spire')]})})
  await list('dora',seller.id,'prefab',5,{node:'spire'})
  const prefab=(await browse('alba')).offers[0].id
  await ok('alba',{action:'buy',id:prefab,price:5})
  const scene=insertPack({...defaultScene(),nodes:[newNode('tree','tree')]},'',await ok('alba',{action:'studioPack',id:prefab})).scene
  const {id}=await publish('alba')
  await update('alba',id,1,{title:'Edition',description:'A city.',prompt:'',config:writeScene(config,scene)})
  const listing={action:'list',id,kind:'premium',version:1,license:true,shareDraft:true,draftVersion:2,price:100}
  await ok('alba',listing)
  await update('alba',id,2,runner)
  await sql('DELETE FROM revisions WHERE project=? AND version=2',id)
  await ok('alba',{...listing,price:80})
  await refund('dora','alba',prefab)
  expect(await raw('alba',listing)).toMatchObject({status:409,json:{error:expect.stringContaining('active marketplace license')}})
})

test('a deleted template copy is delivered again for free, also after the seller stops the listing',async()=>{
  const {raw,ok,publish,folder,browse,list,refund,sql}=market()
  const {id}=await publish('alba')
  await list('alba',id,'template',50)
  const offer=(await browse('caro')).offers[0].id
  const buy={action:'buy',id:offer,price:50},renew={action:'newCopy',id:offer}
  expect((await raw('caro',renew)).status).toBe(404)
  const {copy}=await ok('caro',buy)
  expect(await ok('caro',renew)).toMatchObject({copy})
  await folder('caro',copy,'trash')
  const trashed=await browse('caro')
  expect(trashed.offers[0]).toMatchObject({owned:true,trashed:true})
  expect(trashed.offers[0]).not.toHaveProperty('copy')
  expect(trashed.receipts[0]).toMatchObject({copy:null,trashed:1})
  for(const body of [buy,renew])expect(await raw('caro',body)).toMatchObject({status:409,json:{error:expect.stringContaining('Trash')}})
  await folder('caro',copy,'restore')
  expect((await browse('caro')).offers[0]).toMatchObject({copy})
  await folder('caro',copy,'trash');await folder('caro',copy,'delete')
  const gone=await browse('caro')
  expect(gone.offers[0]).toMatchObject({owned:true})
  expect(gone.offers[0].copy??null).toBeNull()
  expect(gone.receipts[0]).toMatchObject({copy:null,trashed:0,state:'active'})
  const second=(await ok('caro',buy)).copy
  expect(second).not.toBe(copy)
  expect(await ok('caro',undefined,'/api/games/'+second,'GET')).toMatchObject({game:{title:'Double hop',prompt:'',live:null}})
  await folder('caro',second,'trash');await folder('caro',second,'delete')
  await ok('alba',{action:'hide',id:offer})
  expect((await raw('caro',buy)).status).toBe(404)
  const third=(await ok('caro',renew)).copy
  const last=await browse('caro')
  expect(last).toMatchObject({wallet:{coins:950},receipts:[{copy:third,state:'active'}]})
  expect(last.receipts).toHaveLength(1)
  expect((await browse('alba')).sales[0]).toMatchObject({sales:1,gross:50})
  expect((await raw('bari',renew)).status).toBe(404)
  // The new copy carries the same license and ends with it.
  await refund('alba','caro',offer)
  expect((await raw('caro',{version:1,visibility:'public'},'/api/games/'+third+'/publish')).status).toBe(409)
  expect((await raw('caro',renew)).status).toBe(404)
  expect(await sql('SELECT ended FROM lab_copy_license')).toEqual([{ended:1}])
})

test('a full My Games gives the coin and the card buyer the same answer when a copy is renewed or bought',async()=>{
  const {raw,ok,publish,folder,browse,list,sql}=market()
  const {id}=await publish('alba')
  await list('alba',id,'template',100,{stripe:true})
  const offer=(await browse('caro')).offers[0].id
  const card={action:'stripe',id:offer,price:100},full={status:409,json:{error:'Make space in My Games first.'}}
  const {copy}=await ok('caro',{...card,action:'buy'})
  await folder('caro',copy,'trash');await folder('caro',copy,'delete')
  await browse('dora')
  for(const user of ['caro','dora'])for(let i=0;i<49;i++)await sql('INSERT INTO projects(id,owner,version,updated) VALUES(?,?,1,1)',crypto.randomUUID(),user)
  const extra=(await ok('caro',{draft:runner},'/api/games')).game.id
  expect(await raw('caro',{action:'newCopy',id:offer})).toMatchObject(full)
  await sql('DELETE FROM projects WHERE id=?',extra)
  expect((await ok('caro',{action:'newCopy',id:offer})).copy).toHaveLength(36)
  // One place left when dora starts to pay, none when the payment arrives.
  const {token}=await ok('dora',card)
  await ok('dora',{draft:runner},'/api/games')
  await ok('dora',{status:'paid'},'control')
  expect((await ok('dora',{action:'stripeStatus',token})).state).toBe('refunded')
  expect((await ok('dora',{},'control')).log).toEqual(['session','refund'])
  for(const action of ['stripe','buy'])expect(await raw('dora',{...card,action})).toMatchObject(full)
  expect((await ok('dora',{},'control')).log).toHaveLength(2)
})

test('a full Art Studio library stops card checkout before payment, one free place allows it',async()=>{
  const {raw,ok,publish,browse,list,sql}=market()
  const {id}=await publish('alba')
  const asset=async(user:string)=>{
    const key=crypto.randomUUID()
    await sql("INSERT INTO art_assets VALUES(?,?,'hero','A fox','A fox',1,0)",key,user)
    return key
  }
  const art=await asset('alba')
  await sql("INSERT INTO art_chunks VALUES(?,0,x'00')",art)
  await sql('INSERT INTO art_refs VALUES(?,?,1)',art,id)
  expect((await list('alba',id,'art',100,{stripe:true})).status).toBe(200)
  const offer=(await browse('caro')).offers[0].id
  const card={action:'stripe',id:offer,price:100}
  for(let i=0;i<149;i++)await asset('caro')
  const last=await asset('caro')
  for(const action of ['stripe','buy'])
    expect(await raw('caro',{...card,action})).toMatchObject({status:409,json:{error:'Make space in Art Studio first.'}})
  await sql('DELETE FROM art_assets WHERE id=?',last)
  const {token}=await ok('caro',card)
  await ok('caro',{status:'paid'},'control')
  expect((await ok('caro',{action:'stripeStatus',token})).state).toBe('paid')
  expect((await ok('caro',{},'control')).log).toEqual(['session','transfer'])
})

test('the shop offers a refund for what the buyer paid and when, not for the current price',async()=>{
  const {raw,ok,publish,list,sql}=market()
  const {id,slug}=await publish('alba')
  await list('alba',id,'pass',100);await list('alba',id,'frame',0)
  const shop=async()=>Object.fromEntries((await ok('caro',{action:'browse',slug},'shop')).offers.map((o:Json)=>[o.kind,o])) as Json
  const {pass,frame}=await shop()
  expect([pass.refundable,frame.refundable]).toEqual([false,false])
  for(const o of [pass,frame])await ok('caro',{action:'buy',id:o.id,price:o.price},'shop')
  await list('alba',id,'pass',0);await list('alba',id,'frame',50)
  expect(await shop()).toMatchObject({pass:{owned:true,refundable:true},frame:{owned:true,refundable:false}})
  const dispute=(offer:string)=>raw('caro',{action:'dispute',id:offer,reason:'Does not work'},'shop')
  expect((await dispute(frame.id)).status).toBe(409)
  await sql('UPDATE lab_order SET created=?',Date.now()-15*day)
  expect((await shop()).pass.refundable).toBe(false)
  expect((await dispute(pass.id)).status).toBe(409)
  await sql('UPDATE lab_order SET created=?',Date.now()-13*day)
  expect((await shop()).pass.refundable).toBe(true)
  expect((await dispute(pass.id)).status).toBe(200)
  expect((await shop()).pass).toMatchObject({refundable:false,claim:'open'})
})

test('My purchases returns every module pack that Library lists',async()=>{
  const {ok,publish,browse,list}=market()
  for(let i=0;i<26;i++){
    const helper={id:'bonus',source:'function bonusPoints(n){return n+'+(i+1)+'}'}
    const {id}=await publish('alba',{title:'Pack '+i,description:'Helper',prompt:'',config:creativeWorld({...orbit,scripts:[...orbit.scripts,helper]})})
    expect((await list('alba',id,'modules',5)).status).toBe(200)
  }
  const {offers}=await browse('caro')
  for(const o of offers)await ok('caro',{action:'buy',id:o.id,price:5})
  const {packs}=await ok('caro',{action:'purchases'})
  const data=await browse('caro')
  expect(packs.map((p:Json)=>p.offer).sort()).toEqual(data.receipts.map((r:Json)=>r.offer).sort())
  expect(packs).toHaveLength(26)
  expect(data.modules).toHaveLength(26)
},20000)

test('a game with purchased 3D items is never copied to a partner or a remix without a license',async()=>{
  const {raw,ok,publish,browse,list,sql}=market()
  const base={title:'City',description:'A sprint.',prompt:'',config:creativeWorld(rally)}
  const seller=await publish('dora',{...base,config:writeScene(base.config,{...defaultScene(),nodes:[newNode('tower','spire')]})})
  expect((await list('dora',seller.id,'prefab',5,{node:'spire'})).status).toBe(200)
  const prefab=(await browse('alba')).offers[0].id
  await ok('alba',{action:'buy',id:prefab,price:5})
  const pack=await ok('alba',{action:'studioPack',id:prefab})
  const scene=insertPack({...defaultScene(),nodes:[newNode('tree','tree')]},'',pack).scene
  const licensed=await publish('alba',{...base,config:writeScene(base.config,scene)})
  const original=await publish('alba')
  await publish('bari')
  const games=async()=>(await ok('bari',undefined,manage,'GET')).games.length
  const share=async(id:string,title:string,price:number)=>{
    expect((await list('alba',id,'frame',price)).status).toBe(200)
    const offer=(await browse('alba')).sales.find((s:Json)=>s.title===title).id
    await ok('alba',{action:'invite',id:offer,partner:'bari',percent:25,allowCopy:true})
    const team=(await browse('bari')).teams.find((t:Json)=>t.offer===offer).id
    await ok('bari',{action:'accept',id:team,agree:true})
    return {offer,copy:()=>raw('bari',{action:'teamCopy',id:team})}
  }
  const shared=await share(licensed.id,'City',100)
  expect(await shared.copy()).toMatchObject({status:409,json:{error:expect.stringContaining('licensed 3D items')}})
  expect(await games()).toBe(1)
  // The accepted split still applies.
  await browse('caro')
  await ok('caro',{action:'buy',id:shared.offer,price:100})
  expect((await browse('bari')).wallet.earned).toBe(20)
  const free=await share(original.id,'Double hop',5)
  expect((await free.copy()).status).toBe(200)
  await sql('INSERT INTO discover_settings(project,release,remix,jam) VALUES(?,1,1,0),(?,1,1,0)',licensed.id,original.id)
  const remix=(slug:string)=>raw('bari',{slug,release:1},'/api/games/remix')
  expect(await remix(licensed.slug)).toMatchObject({status:409,json:{error:expect.stringContaining('licensed 3D items')}})
  expect(await games()).toBe(2)
  expect((await remix(original.slug)).status).toBe(200)
})
