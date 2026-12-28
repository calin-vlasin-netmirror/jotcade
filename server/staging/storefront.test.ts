import {createHash} from 'node:crypto'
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
        if(path==='/test/alarm')return Response.json(await this.state.storage.getAlarm())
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
    expect(response.status,JSON.stringify(data).slice(0,300)).toBe(status)
    return data as T
  }
  const signIn=async(username:string)=>{
    const r=await send('signup',{username,password:crypto.randomUUID()})
    expect(r.status).toBe(200)
    return r.headers.get('Set-Cookie')!.split(';')[0]
  }
  const publish=async(cookie:string,kit:Kit='catch',title='Berry Basket',more:object={},visibility='public')=>{
    const draft={title,description:'Catch the falling fruit.',prompt:'PRIVATE NOTE',config:creativeWorld(buildKit({...starterSpec(kit),title})),...more}
    const {game}=await json<{game:{id:string;version:number}}>(send('games',{draft},cookie))
    await json(send('games/'+game.id+'/publish',{version:game.version,visibility},cookie))
    return {id:game.id,version:game.version}
  }
  const manage=async(cookie:string,id:string,action:'trash'|'delete')=>{
    const {games,trash}=await json<Record<'games'|'trash',{id:string;token:string}[]>>(send('games/manage',undefined,cookie))
    await json(send('games/manage',{action,targets:[{id,token:[...games,...trash].find(g=>g.id===id)!.token}],...(action==='delete'&&{confirm:'DELETE'})},cookie))
  }
  const settings={...startingSettings(Date.now()-3600000),name:'Berry Week',organiser:'Corner Shop',rules:'The best score wins when the contest closes.',contact:'hello@example.com'}
  const run=async(cookie:string,game:object)=>{
    const {contest}=await json<{contest:Contest}>(send('campaigns',{action:'save',settings,game},cookie))
    return (await json<{contest:Contest}>(send('campaigns',{action:'publish',id:contest.id,updated:contest.updated},cookie))).contest
  }
  const store=<T=unknown,>(cookie:string,body:object,status=200)=>json<T>(send('games/exchange',body,cookie),status)
  const list=(cookie:string,game:{id:string;version:number},kind:string,price=0,status=200)=>
    store(cookie,{action:'list',id:game.id,version:game.version,kind,price,license:true},status)
  const market=(more:object={})=>json<MarketPage>(send('market',more))
  const sql=<T=object,>(text:string)=>json<T[]>(send('/test/sql',{sql:text}))
  const status=async(path:string)=>(await send(path)).status
  return {send,json,signIn,publish,manage,run,store,list,market,sql,status}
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
  await json(send('campaigns',{action:'publish',id:contest.id,updated:contest.updated},bari))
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
  await json(send('campaigns',{action:'publish',id:contest.id,updated:contest.updated},owner))
  await json(send('c/'+contest.slug,{action:'report',reason:'This pretends to be another company.'}))
  expect(await json(send('/test/resolve',{id:contest.id,close:true}))).toBe(true)
  expect(await json(send('/test/resolve',{id:contest.id,close:true}))).toBe(false)
  expect((await send('c/'+contest.slug)).status).toBe(404)
  expect((await send('c/'+contest.slug,{action:'start'})).status).toBe(404)
  expect(await json(send('campaigns',{action:'get',id:contest.id},owner))).toMatchObject({contest:{held:true,status:'ended'}})
  await json(send('campaigns',{action:'results',id:contest.id},owner))
},60000)

const block=(id:string)=>`INSERT INTO blocked_games SELECT id,visibility,live_version FROM projects WHERE id='${id}'`
test('blocking a game takes its contests and pictures down for good, whatever the creator does next',async()=>{
  const {json,send,signIn,publish,manage,run,sql,status}=fixture()
  const alba=await signIn('alba'),asset=crypto.randomUUID()
  await sql(`INSERT INTO art_assets VALUES('${asset}','alba','background','sky','x',1,0)`)
  await sql(`INSERT INTO art_chunks VALUES('${asset}',0,x'00')`)
  const act=(game:{id:string},action:string,body:object={})=>json(send('games/'+game.id+'/'+action,body,alba))
  const steps:Record<string,(game:{id:string;version:number})=>Promise<unknown>>={
    unpublish:g=>act(g,'unpublish',{version:g.version}),
    trash:g=>manage(alba,g.id,'trash'),
    delete:async g=>{await manage(alba,g.id,'trash');await manage(alba,g.id,'delete')},
  }
  for(const [name,step] of Object.entries(steps)){
    const game=await publish(alba,'catch','Game '+name,{artwork:{background:asset}})
    const contest=await run(alba,{kind:'own',project:game.id})
    expect([await status('c/'+contest.slug),await status('artwork/'+asset)]).toEqual([200,200])
    await sql(block(game.id))
    expect([await status('c/'+contest.slug),await status('artwork/'+asset)],name).toEqual([404,404])
    await step(game)
    expect([await status('c/'+contest.slug),await status('artwork/'+asset)],name).toEqual([404,404])
    if(name==='delete')expect(await sql('SELECT * FROM blocked_games WHERE project=\''+game.id+'\'')).toEqual([])
    else{
      // Only a restore by an administrator brings the contest back.
      await sql(`DELETE FROM blocked_games WHERE project='${game.id}'`)
      expect(await status('c/'+contest.slug),name).toBe(200)
      await json(send('campaigns',{action:'end',id:contest.id},alba))
      await json(send('campaigns',{action:'delete',id:contest.id},alba))
    }
  }
  // An unlisted game can run a contest, and changing its address does not hide it from a block.
  const hidden=await publish(alba,'snake','Quiet Snake',{},'unlisted')
  const quiet=await run(alba,{kind:'own',project:hidden.id})
  await act(hidden,'publish',{version:hidden.version,visibility:'public'})
  expect(await status('c/'+quiet.slug)).toBe(200)
  await sql(block(hidden.id))
  expect(await status('c/'+quiet.slug)).toBe(404)
  expect((await send('campaigns',{action:'save',settings:quiet.settings,game:quiet.game},alba)).status).toBe(400)
  // Nobody can run a contest with another creator's project.
  const bari=await signIn('bari'),other=await publish(bari)
  expect((await send('campaigns',{action:'save',settings:quiet.settings,game:{kind:'own',project:other.id}},alba)).status).toBe(400)
},60000)

test('a paid contest licence survives the seller, but not a block of the game',async()=>{
  const {json,send,signIn,publish,manage,run,store,list,market,sql,status}=fixture()
  const alba=await signIn('alba'),bari=await signIn('bari')
  const buy=async(title:string)=>{
    const game=await publish(alba,'catch',title)
    await list(alba,game,'contest',20)
    const {id}=(await market({query:title})).items[0]
    await store(bari,{action:'browse',focus:id})
    await store(bari,{action:'buy',id,price:20})
    return {game,offer:id,contest:await run(bari,{kind:'licence',offer:id})}
  }
  const sources=async()=>(await json<{sources:ContestSource[]}>(send('campaigns',{action:'list'},bari))).sources.map(s=>s.title)
  const remove=async(game:{id:string})=>{await manage(alba,game.id,'trash');await manage(alba,game.id,'delete')}
  const blocked=await buy('Blocked Berries')
  await sql(block(blocked.game.id))
  await remove(blocked.game)
  // A contest that was taken down does not use up the plan of the buyer.
  const kept=await buy('Kept Berries')
  await remove(kept.game)
  expect(await sql('SELECT * FROM lab_order')).toEqual([])
  expect(await sources()).toEqual(['Kept Berries'])
  expect([await status('c/'+kept.contest.slug),await status('c/'+blocked.contest.slug)]).toEqual([200,404])
  await json(send('campaigns',{action:'end',id:kept.contest.id},bari))
  // The buyer can start another contest with what they paid for. A blocked game cannot return this way.
  await run(bari,{kind:'licence',offer:kept.offer})
  expect((await send('campaigns',{action:'save',settings:kept.contest.settings,game:{kind:'licence',offer:blocked.offer}},bari)).status).toBe(400)
},60000)

test('players can remove themselves from a contest that was taken down, and closing one starts the deletion of personal data',async()=>{
  const {json,send,signIn,run,sql,status}=fixture()
  const owner=await signIn('organiser'),contest=await run(owner,{kind:'kit',spec:starterSpec('catch')})
  await sql(`UPDATE campaigns SET settings=json_set(settings,'$.closes',${Date.now()+300*86400000}),ends=${Date.now()+300*86400000}`)
  const player='q'.repeat(43)
  await sql(`INSERT INTO campaign_entries(campaign,player,name,email,created) VALUES('${contest.id}','${createHash('sha256').update(player).digest('base64url')}','Ana','ana@example.com',1)`)
  await json(send('c/'+contest.slug,{action:'report',reason:'This pretends to be another company.'}))
  // The real administrator route, with the grant that two-factor sign-in would create.
  await sql("INSERT INTO owner_account(id,username,sealed,counter) VALUES(1,'organiser','x',0)")
  await sql("INSERT INTO owner_grants(session,expires) SELECT token,9e15 FROM sessions WHERE username='organiser'")
  await json(send('admin',{action:'contestDecision',id:contest.id,hide:true,reason:'Impersonates a shop'},owner))
  expect(await status('c/'+contest.slug)).toBe(404)
  const alarm=await json<number>(send('/test/alarm',{}))
  expect(alarm-Date.now()).toBeLessThan(91*86400000)
  expect((await send('c/'+contest.slug,{action:'leave',player:'r'.repeat(43)})).status).toBe(404)
  await json(send('c/'+contest.slug,{action:'leave',player}))
  expect(await sql('SELECT * FROM campaign_entries')).toEqual([])
},60000)
