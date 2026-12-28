import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {buildKit,starterSpec} from '../../src/kits'
import {creativeWorld} from '../../src/creative/project'
import {startingSettings,type Contest,type ContestSource} from '../../src/campaigns/spec'
import type {MarketDetail,MarketPage} from '../../src/market/catalog'

// Guests, creators and buyers against the complete store with real sessions.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import {StudioStore} from './server/staging/accounts'
    import {contestFlags,resolveContest} from './server/staging/campaigns'
    export class TestMarket extends StudioStore{
      constructor(state,env){super(state,env);this.db=state.storage.sql}
      async fetch(req){
        const path=new URL(req.url).pathname
        if(path==='/test/sql')return Response.json(this.db.exec((await req.json()).sql).toArray())
        if(path==='/test/flags')return Response.json(contestFlags(this.db))
        if(path==='/test/resolve'){const {id,close}=await req.json();return Response.json(resolveContest(this.db,id,close,Date.now()))}
        return super.fetch(req)
      }
    }
    export default {fetch:(req,env)=>env.STUDIO.getByName(new URL(req.url).hostname).fetch(req)}
  `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{STUDIO:{className:'TestMarket',useSQLite:true,unsafeUniqueKey:'market'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

type Kit=Parameters<typeof starterSpec>[0]
function fixture(){
  const origin='https://'+crypto.randomUUID()+'.invalid/api/'
  const send=(path:string,body?:object,cookie='')=>mf.dispatchFetch(new URL(path,origin),{
    headers:{'Content-Type':'application/json','X-Visitor':'192.0.2.1',Cookie:cookie},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
  const json=async<T,>(r:Promise<{status:number;json():Promise<unknown>}>,status=200)=>{
    const response=await r,data=await response.json()
    expect({status:response.status,data}).toMatchObject({status})
    return data as T
  }
  const signIn=async(username:string)=>{
    const r=await send('signup',{username,password:crypto.randomUUID()})
    expect(r.status).toBe(200)
    return r.headers.get('Set-Cookie')!.split(';')[0]
  }
  const publish=async(cookie:string,kit:Kit='catch',title='Berry Basket')=>{
    const draft={title,description:'Catch the falling fruit.',prompt:'PRIVATE NOTE',config:creativeWorld(buildKit({...starterSpec(kit),title}))}
    const {game}=await json<{game:{id:string;version:number}}>(send('games',{draft},cookie))
    await json(send('games/'+game.id+'/publish',{version:game.version,visibility:'public'},cookie))
    return {id:game.id,version:game.version}
  }
  const store=<T=unknown,>(cookie:string,body:object,status=200)=>json<T>(send('games/exchange',body,cookie),status)
  const list=(cookie:string,game:{id:string;version:number},kind:string,price=0,status=200)=>
    store(cookie,{action:'list',id:game.id,version:game.version,kind,price,license:true},status)
  const market=(more:object={})=>json<MarketPage>(send('market',more))
  const sql=<T=object,>(text:string)=>json<T[]>(send('/test/sql',{sql:text}))
  return {send,json,signIn,publish,store,list,market,sql}
}

test('anyone can browse, filter, sort and open products without an account or a trace',async()=>{
  const {send,json,signIn,publish,store,list,market,sql}=fixture()
  const alba=await signIn('alba'),bari=await signIn('bari')
  const first=await publish(alba),second=await publish(bari,'snake','Garden Snake')
  await list(alba,first,'template',50)
  await list(alba,first,'contest',200)
  await list(bari,second,'frame')
  await sql("UPDATE lab_offer SET created=CASE kind WHEN 'template' THEN 1000 WHEN 'contest' THEN 2000 ELSE 3000 END")
  const all=await market()
  expect(all).toMatchObject({total:3,next:null})
  expect(all.items.map(i=>i.kind)).toEqual(['frame','contest','template'])
  expect(all.items[1]).toMatchObject({title:'Berry Basket',creator:'alba',price:200,cover:'/art/kit-catch.webp',sold:0,rating:{count:0}})
  // Only public facts leave the store: no project ids, scripts, prompts or notes.
  expect(JSON.stringify(all)).not.toMatch(new RegExp('PRIVATE NOTE|function |scripts|'+first.id))
  expect((await market({sort:'low'})).items.map(i=>i.price)).toEqual([0,50,200])
  expect((await market({sort:'high'})).items.map(i=>i.price)).toEqual([200,50,0])
  expect((await market({free:true})).items.map(i=>i.kind)).toEqual(['frame'])
  expect((await market({group:'games'})).items.map(i=>i.kind)).toEqual(['template'])
  for(const query of ['BERRY',' @alba ','falling fruit'])expect((await market({query,group:'contest'})).items).toHaveLength(1)
  expect(await market({query:'%'})).toMatchObject({items:[],total:0})
  expect(await market({seller:'alba'})).toMatchObject({total:2,seller:{name:'alba',listings:2,sold:0}})
  for(const bad of [{query:'x'.repeat(61)},{group:'toString'},{sort:'constructor'},{seller:"a' OR 1"},{from:-1},{from:1.5},{free:'yes'}])
    expect((await send('market',bad)).status,JSON.stringify(bad)).toBe(400)

  const contest=all.items[1].id
  const detail=await json<MarketDetail>(send('market/'+contest))
  expect(detail).toMatchObject({item:{id:contest,objective:expect.any(String)},more:[{kind:'template'}]})
  expect(JSON.stringify(detail)).not.toMatch(/PRIVATE NOTE|"scripts"/)
  expect((await send('market/'+crypto.randomUUID())).status).toBe(404)
  // Browsing as a guest never counts as a store visit, which buying requires.
  expect(await sql('SELECT * FROM lab_visit')).toEqual([])
  await store(bari,{action:'buy',id:contest,price:200},409)
  // The product link opens the store on that product only.
  const {offers}=await store<{offers:{id:string}[]}>(bari,{action:'browse',focus:contest})
  expect(offers.map(o=>o.id)).toEqual([contest])
  await sql("UPDATE lab_wallet SET coins=500 WHERE owner='bari'")
  await store(bari,{action:'buy',id:contest,price:200})
  expect((await market({sort:'popular'})).items[0]).toMatchObject({id:contest,sold:1})
  // Hidden, held and blocked products leave the public market at once.
  await store(alba,{action:'hide',id:contest})
  expect((await send('market/'+contest)).status).toBe(404)
  await sql("UPDATE projects SET visibility='unlisted' WHERE owner='bari'")
  expect((await market()).items.map(i=>i.kind)).toEqual(['template'])
},60000)

test('the market pages through every product exactly once',async()=>{
  const {signIn,publish,list,market,sql}=fixture()
  const alba=await signIn('alba')
  for(const kit of ['catch','swap','lanes','memory','stack','glide','snake'] as const){
    const game=await publish(alba,kit,'Game '+kit)
    for(const kind of ['template','contest','frame','pass'])await list(alba,game,kind,5)
  }
  // Equal times are the hardest case for a page boundary.
  await sql('UPDATE lab_offer SET created=1000')
  const one=await market(),two=await market({from:24})
  expect(one).toMatchObject({total:28,next:24})
  expect(two).toMatchObject({total:28,next:null})
  expect(new Set([...one.items,...two.items].map(i=>i.id)).size).toBe(28)
},60000)

test('a contest licence runs a contest until it is refunded, and reports reach the administrator',async()=>{
  const {send,json,signIn,publish,store,list,market,sql}=fixture()
  const alba=await signIn('alba'),bari=await signIn('bari')
  const game=await publish(alba)
  await list(alba,game,'contest',20)
  const [{id}]=(await market({group:'contest'})).items
  const settings={...startingSettings(Date.now()-3600000),name:'Berry Week',organiser:'Corner Shop',rules:'The best score wins when the contest closes.',contact:'hello@example.com'}
  const save=()=>send('campaigns',{action:'save',settings,game:{kind:'licence',offer:id}},bari)
  expect((await save()).status).toBe(400)
  await store(bari,{action:'browse',focus:id})
  await store(bari,{action:'buy',id,price:20})
  const {sources}=await json<{sources:ContestSource[]}>(send('campaigns',{action:'list'},bari))
  expect(sources).toEqual([{kind:'licence',offer:id,title:'Berry Basket',by:'alba'}])
  const {contest}=await json<{contest:Contest}>(save())
  await json(send('campaigns',{action:'publish',id:contest.id},bari))
  // A creator who stops selling does not end a licence that was already sold.
  await store(alba,{action:'hide',id})
  const status=async()=>(await send('c/'+contest.slug)).status
  expect(await status()).toBe(200)

  await json(send('c/'+contest.slug,{action:'report',reason:'The prize does not exist.'}))
  expect(await json(send('/test/flags',{}))).toMatchObject([{id:contest.id,name:'Berry Week',owner:'bari',reports:1}])
  expect(await json(send('/test/resolve',{id:contest.id,close:false}))).toBe(true)
  expect(await json(send('/test/flags',{}))).toEqual([])
  expect(await status()).toBe(200)

  const columns=await sql<{name:string}>("SELECT name FROM pragma_table_info('blocked_games')")
  await sql(`INSERT INTO blocked_games(${columns.map(c=>c.name)}) VALUES(${columns.map(c=>c.name==='project'?"'"+game.id+"'":'1')})`)
  expect(await status()).toBe(404)
  await sql('DELETE FROM blocked_games')
  expect(await status()).toBe(200)
  await store(bari,{action:'dispute',id,reason:'Accidental purchase'})
  const {cases}=await store<{cases:{id:string}[]}>(alba,{action:'browse'})
  await store(alba,{action:'resolve',id:cases[0].id,refund:true})
  expect(await status()).toBe(404)
  expect((await save()).status).toBe(400)
},60000)

test('an administrator can close a reported contest while the organiser keeps the results',async()=>{
  const {send,json,signIn}=fixture()
  const owner=await signIn('organiser')
  const settings={...startingSettings(Date.now()-3600000),name:'Catch Day',organiser:'Corner Shop',rules:'The best score wins when the contest closes.',contact:'hello@example.com'}
  const {contest}=await json<{contest:Contest}>(send('campaigns',{action:'save',settings,game:{kind:'kit',spec:starterSpec('catch')}},owner))
  await json(send('campaigns',{action:'publish',id:contest.id},owner))
  await json(send('c/'+contest.slug,{action:'report',reason:'This pretends to be another company.'}))
  expect(await json(send('/test/resolve',{id:contest.id,close:true}))).toBe(true)
  expect(await json(send('/test/resolve',{id:contest.id,close:true}))).toBe(false)
  expect((await send('c/'+contest.slug)).status).toBe(404)
  expect((await send('c/'+contest.slug,{action:'start'})).status).toBe(404)
  expect(await json(send('campaigns',{action:'get',id:contest.id},owner))).toMatchObject({contest:{held:true,status:'ended'}})
  await json(send('campaigns',{action:'results',id:contest.id},owner))
},60000)
