import { buildSync } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { baseConfig } from '../../src/game/engine'
import {builtins,worldGame} from '../../src/catalog'
import {templateDraft,kitCover} from '../../src/artKits'
import {creativeWorld} from '../../src/creative/project'
import {orbit,rally} from '../../src/creative/free/examples'
import {defaultScene,newNode,writeScene} from '../../src/studio3d/scene'
import type {StudioPack} from '../../src/studio3d/marketPacks'
import { gameplayCompatibility, type Draft, type Project, type Release } from '../../src/projects'

// Run the store in a real workerd SQLite Durable Object. The harness substitutes a
// fixed identity for the outer account layer and uses no real sessions or network.
let mf: Miniflare
beforeAll(async () => {
  const script = buildSync({
    bundle: true, write: false, format: 'esm', platform: 'browser', external: ['node:crypto'],
    stdin: { resolveDir: process.cwd(), contents: `
      import {initAdmin} from './server/staging/admin'
      import { games, initGames, removeUserGames, resolveRelease } from './server/staging/games'
      import { markVerified, verifiedVersion } from './server/staging/verifiedBuild'
      import {initMembership,member,receiveMember} from './server/staging/billing'
      import {exchange} from './server/staging/exchange'
      import {artLibrary,fetchArtwork} from './server/staging/artwork'
      export class Store {
        constructor(ctx) {
          this.storage = ctx.storage
          this.storage.sql.exec('CREATE TABLE IF NOT EXISTS accounts(username TEXT PRIMARY KEY)')
          // Start with the legacy round table so this suite exercises the
          // additive migration. The account suite creates a fresh schema.
          this.storage.sql.exec('CREATE TABLE IF NOT EXISTS play_starts (project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, round_id TEXT NOT NULL, PRIMARY KEY(project,round_id))')
          initGames(this.storage.sql)
          // Explore and creator galleries filter suspended owners even before
          // the first marketplace request. Match the site store on a cold DB.
          initAdmin(this.storage.sql)
          initMembership(this.storage.sql)
        }
        async fetch(request) {
          const { username, path, body } = await request.json()
          return this.storage.transactionSync(() => {
            const db = this.storage.sql
            if(path==='/fixture-verify'){
              try{ markVerified(db,body.id,body.version) }
              catch(e){ if(e.message==='Cannot verify a stale or unavailable draft.')return new Response(null,{status:409});throw e }
              return Response.json({version:verifiedVersion(db,body.id)})
            }
            if(path==='/fixture-preupgrade'){
              db.exec('DROP TABLE verified_builds')
              db.exec('CREATE TABLE design_memory(project TEXT PRIMARY KEY, version INTEGER NOT NULL)')
              for(const id of body.ids)db.exec('INSERT INTO design_memory VALUES(?,1)',id)
              initGames(db)
              db.exec('DELETE FROM design_memory')
              initGames(db)
              return Response.json({ok:true})
            }
            if(path==='/fixture-pins')return Response.json(db.exec('SELECT * FROM verified_builds').toArray())
            if(path==='/setup-exchange'){
              db.exec("INSERT OR IGNORE INTO accounts VALUES('fox'),('lynx'),('badger'),('otter')")
              return Response.json({ok:true})
            }
            if(path==='/shop')return exchange(db,username,body,Date.now())
            if(path==='/hold'){
              db.exec("INSERT INTO game_trade_holds VALUES('hold',?,?,'Review',1,100)",body.id,username)
              return Response.json({ok:true})
            }
            if(path==='/lift'){
              db.exec("DELETE FROM game_trade_holds WHERE id='hold'")
              return Response.json({ok:true})
            }
            if(path==='/fixture-art'){
              const id=crypto.randomUUID()
              db.exec("INSERT INTO art_assets VALUES(?,?,'hero','secret image prompt','Pixel art',1000,0)",id,username)
              db.exec("INSERT INTO art_chunks VALUES(?,0,?), (?,1,?)",id,new Uint8Array([1,2]),id,new Uint8Array([3]))
              return Response.json({id})
            }
            if(path==='/art')return artLibrary(db,username,new Request(request.url),null,Date.now(),false)
            if(path==='/asset')return fetchArtwork(db,username,body.id)
            if(path==='/member')return member(db,username,body,1000)
            if(path==='/webhook')return receiveMember(db,body)
            if (path === '/resolve') return Response.json(resolveRelease(db, body.slug))
            if (path === '/block') {
              db.exec('INSERT INTO blocked_games SELECT id,visibility,live_version FROM projects WHERE id=?', body.id)
              return Response.json({ ok: true })
            }
            if (path === '/legacy') {
              db.exec("UPDATE projects SET live_version=1,visibility='public',public_slug='original',slug='original',published=12345,plays=1 WHERE id=?", body.id)
              db.exec('INSERT INTO play_starts(project,round_id) VALUES (?,?)',body.id,body.round)
              initGames(db)
              initGames(db)
              return Response.json({ ok: true })
            }
            if (path === '/remove') {
              removeUserGames(this.storage.sql, username)
              return Response.json({ ok: true })
            }
            return games(this.storage.sql, body === undefined ? 'GET' : 'POST', path, body, username)
          })
        }
      }
      export default { fetch: (req, env) => env.DB.getByName(new URL(req.url).pathname).fetch(req) }
    ` },
  }).outputFiles[0].text
  mf = new Miniflare(convertV4MiniflareOptions({
    cf: false, modules: true, script, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { DB: { className: 'Store', useSQLite: true, unsafeUniqueKey: 'game' } },
  }))
  await mf.ready
}, 30000)
afterAll(async () => { await mf?.dispose() })

const draft = {
  title: 'Foxy Run', description: 'Jump over the gaps.', prompt: 'private text',
  config: { ...baseConfig, durationSeconds: 30 }, art: 2,
} satisfies Draft
const root = '/api/games'
const publish = { visibility: 'public', version: 1 }

function fixture() {
  const url = 'https://fixture.invalid/' + crypto.randomUUID()
  const request = (username: string | null, path: string, body?: object) =>
    mf.dispatchFetch(url, { method: 'POST', body: JSON.stringify({ username, path, body }) })
  const owner = (path: string, body?: object) => request('fox', path, body)
  const guest = (path: string, body?: object) => request(null, path, body)
  const game = async (path: string, body?: object) => {
    const response = await owner(path, body)
    expect(response.status).toBe(200)
    return ((await response.json()) as { game: Project }).game
  }
  const archive = async (path: string) => {
    const response = await owner(path + '/releases')
    expect(response.status).toBe(200)
    return ((await response.json()) as { releases: Release[] }).releases
  }
  const resolve = async (path: string) => (await guest('/resolve', { slug: path.slice(6) })).json()
  return { request, owner, guest, game, archive, resolve }
}

test('the seven HD templates retain their chosen art across edits and public releases',async()=>{
  const kits=builtins.filter(game=>templateDraft(game.slug)?.kit)
  expect(kits).toHaveLength(7)
  for(const {slug} of kits){
    const {game,guest,archive}=fixture()
    const template=templateDraft(slug)!
    const {id,kit}=await game(root,{draft:template})
    expect(kit).toEqual(template.kit)
    const path=root+'/'+id
    const first=await game(path+'/publish',publish)
    const next={...template,title:'My game',prompt:'private note',kit:{...kit!,grade:'aurora',atmosphere:'rain'}}
    await game(path,{version:1,draft:next})
    const read=async()=>((await (await guest('/api'+first.live!.path)).json()) as {game:Project}).game
    expect((await read()).kit).toEqual(kit)
    const updated=await game(path+'/publish',{...publish,version:2})
    expect(updated.live!.compatibility).toBe(first.live!.compatibility)
    const live=await read()
    expect(live.kit).toEqual(next.kit)
    expect(kitCover(live)).toBe(slug)
    expect(live).not.toHaveProperty('prompt')
    expect((await archive(path)).map(r=>r.snapshot.kit)).toEqual([next.kit,kit])
  }
})

test('a Pearlbound remix can be saved and published with its original Creative project',async()=>{
  const {game,guest}=fixture()
  const template=templateDraft('pearlbound')!
  const saved=await game(root,{draft:template})
  expect(saved.live).toBeNull()
  const first=await game(root+'/'+saved.id+'/publish',publish)
  const {game:live}=await (await guest('/api'+first.live!.path)).json() as {game:Project}
  expect(saved.config).toEqual(template.config)
  const config=template.config
  if(!worldGame(config)||!config.creative)throw Error('Expected a Creative template')
  expect(live.config).toEqual({...config,creative:{...config.creative,memory:''}})
  expect(live.kit).toBeUndefined()
})

test('rejects incompatible, malformed and externally sourced artwork kits',async()=>{
  const {owner}=fixture()
  const kit=templateDraft('coast-dash')!.kit!
  for(const override of [null,[],{...kit,family:'post'},{...kit,grade:'toString'},
    {...kit,atmosphere:'url(x)'},{...kit,source:'https://invalid.example'}]){
    expect((await owner(root,{draft:{...draft,kit:override}})).status).toBe(400)
  }
})

test('subscription state follows verified receipts, keyed by account and persistent game identity',async()=>{
  const {game,request,owner}=fixture()
  await owner('/setup-exchange',{})
  const {id}=await game(root,{draft})
  const published=await game(root+'/'+id+'/publish',publish)
  const slug=published.live!.path.slice(6)
  await owner(root+'/exchange',{action:'list',id,price:40,version:1,kind:'pass',license:true})
  const access=async (user='lynx')=>await (await request(user,'/member',{slug,action:'checkout'})).json() as {token:string;active:boolean}
  const {token}=await access()
  expect(token).toHaveLength(36)
  const body={token,customer:'cus_Test',subscription:'sub_Test',expires:3000,state:'active',stamp:1}
  await owner('/webhook',body)
  await owner('/webhook',body)
  expect((await access()).active).toBe(true)
  expect((await access('badger')).active).toBe(false)
  await owner('/webhook',{...body,state:'deleted',expires:0,stamp:2})
  await owner('/webhook',body)
  await owner('/webhook',{...body,stamp:2})
  expect((await access()).active).toBe(false)
  expect((await owner('/member',{slug,action:'checkout'})).status).toBe(404)
})

test('marketplace requires an active public release and only copies the playable template once',async()=>{
  const {game,request,owner,guest}=fixture()
  await owner('/setup-exchange',{})
  const kit=templateDraft('moonlit-run')!.kit
  const {id}=await game(root,{draft:{...draft,kit}})
  const path=root+'/exchange'
  const listing={action:'list',id,price:200,version:1,kind:'template',license:true}
  expect((await owner(path,listing)).status).toBe(409)
  await game(root+'/'+id+'/publish',publish)
  expect((await guest(path,listing)).status).toBe(401)
  expect((await request('lynx',path,listing)).status).toBe(409)
  expect((await owner(path,{...listing,license:false})).status).toBe(400)
  expect((await owner(path,listing)).status).toBe(200)
  const browse=async(user:string)=>(await (await request(user,path,{action:'browse'})).json()) as {
    wallet:{earned:number;paid:number;coins:number};offers:{id:string;copy:string}[];sales:{gross:number;net:number}[]}
  const catalog=await browse('lynx')
  expect(catalog.offers).toHaveLength(1)
  expect(JSON.stringify(catalog)).not.toContain('private text')
  const order={action:'buy',id:catalog.offers[0].id,price:200}
  expect((await owner(path,order)).status).toBe(404)
  expect((await request('lynx',path,{...order,price:0})).status).toBe(409)
  const orders=await Promise.all([request('lynx',path,order),request('lynx',path,order)])
  expect(orders.map(o=>o.status)).toEqual([200,200])
  const after=await browse('lynx')
  expect(after.wallet.coins).toBe(800)
  const {game:fork}=await (await request('lynx',root+'/'+after.offers[0].copy)).json() as {game:Project}
  expect(fork.prompt).toBe('')
  expect(fork.live).toBeNull()
  expect(fork.config).toEqual(draft.config)
  expect(fork.kit).toEqual(kit)
  expect(fork.art).toBe(draft.art)
  const summary=await browse('fox')
  expect(summary.wallet.earned).toBe(160)
  expect(summary.sales[0]).toMatchObject({gross:200,net:160})
  expect((await owner(path,{action:'settle',amount:160})).status).toBe(200)
  expect((await owner(path,{action:'settle',amount:160})).status).toBe(409)
  expect((await browse('fox')).wallet.paid).toBe(160)
  await owner(path,{action:'hide',id:order.id})
  expect((await browse('badger')).offers).toHaveLength(0)
  expect((await request('badger',path,order)).status).toBe(404)
})

test('pass check-ins, refund cases, settlement holds, license revocation and resale protection',async()=>{
  const {game,request,owner}=fixture()
  await owner('/setup-exchange',{})
  const {id}=await game(root,{draft})
  const live=await game(root+'/'+id+'/publish',publish)
  const path=root+'/exchange'
  const listing={action:'list',id,price:200,version:1,kind:'pass',license:true}
  const buyer=(body:object)=>request('lynx',path,body)
  const catalog=async(user:string)=>(await (await request(user,path,{action:'browse'})).json()) as {
    wallet:{earned:number;coins:number};offers:{id:string;kind:string;rank:number;owned:boolean;claim:string}[];cases:{id:string}[]}
  expect((await owner(path,listing)).status).toBe(200)
  const pass=(await catalog('lynx')).offers[0]
  const check={action:'checkin',id:pass.id,slug:live.live!.path.slice(6)}
  expect((await buyer(check)).status).toBe(409)
  const order={action:'buy',id:pass.id,price:200}
  expect((await buyer(order)).status).toBe(200)
  expect((await buyer(check)).status).toBe(200)
  expect((await buyer(check)).status).toBe(409)
  expect((await catalog('lynx')).offers[0].rank).toBe(1)
  const caseBody={action:'dispute',id:pass.id,reason:'Does not work'}
  expect((await buyer(caseBody)).status).toBe(200)
  expect((await buyer(caseBody)).status).toBe(409)
  expect((await owner(path,{action:'settle',amount:160})).status).toBe(409)
  const resolve={action:'resolve',id:(await catalog('fox')).cases[0].id,refund:true}
  expect((await buyer(resolve)).status).toBe(409)
  expect((await owner(path,resolve)).status).toBe(200)
  expect((await owner(path,resolve)).status).toBe(409)
  expect((await catalog('fox')).wallet.earned).toBe(0)
  const after=await catalog('lynx')
  expect(after.wallet.coins).toBe(1000)
  expect(after.offers[0]).toMatchObject({owned:false,claim:'refunded'})
  expect((await buyer(order)).status).toBe(409)
  expect((await owner(path,{...listing,kind:'audio'})).status).toBe(409)
  expect((await owner(path,{...listing,kind:'maps'})).status).toBe(409)
  await owner(path,{...listing,kind:'template'})
  const pack=(await catalog('lynx')).offers.find(o=>o.kind==='template')!
  const {copy}=await (await buyer({...order,id:pack.id})).json() as {copy:string}
  expect((await request('lynx',root+'/'+copy+'/publish',publish)).status).toBe(200)
  expect((await buyer({...listing,id:copy,kind:'template'})).status).toBe(409)
})

const exchangePath=root+'/exchange'
type MarketSnapshot={
  offers:{id:string;kind:string;includes?:string[]}[]
  sales:{id:string;channel:string;direct:number;gross:number;net:number;shared:number}[]
  teams:{id:string;copy:string|null;proposal:string|null}[]
  wallet:{earned:number;coins:number}
  cases:{id:string}[]
  receipts:{offer:string;state:string;release:number}[]
}
async function marketplace(){
  const f=fixture()
  await f.owner('/setup-exchange',{})
  const post=(user:string,body:object)=>f.request(user,exchangePath,body)
  const browse=async(user:string)=>(await (await post(user,{action:'browse'})).json()) as MarketSnapshot
  const shop=(user:string,body:object)=>f.request(user,'/shop',body)
  const refund=async(id:string)=>{
    expect((await post('lynx',{action:'dispute',id,reason:'Does not work'})).status).toBe(200)
    const claim=(await browse('fox')).cases[0]
    expect((await post('fox',{action:'resolve',id:claim.id,refund:true})).status).toBe(200)
  }
  return {...f,post,browse,shop,refund}
}

test('premium editions pin a consented, playable snapshot and never expose the private draft through the shop',async()=>{
  const {game,guest,browse,shop,post,refund}=await marketplace()
  const {id}=await game(root,{draft})
  const path=root+'/'+id
  const demo=await game(path+'/publish',publish)
  const slug=demo.live!.path.slice(6)
  const listing={id,action:'list',kind:'premium',version:1,draftVersion:2,price:105,shareDraft:true,license:true}
  await game(path,{version:1,draft:{...draft,title:'Just a new title'}})
  expect((await post('fox',listing)).status).toBe(409)
  const premium={title:'Beyond orbit',description:'Extra wave',config:creativeWorld({...orbit,memory:'secret design'}),prompt:'secret draft'}
  await game(path,{version:2,draft:premium})
  const latest={...listing,draftVersion:3}
  expect((await post('fox',listing)).status).toBe(409)
  expect((await post('fox',{...latest,shareDraft:false})).status).toBe(400)
  expect((await post('fox',{...latest,price:0})).status).toBe(400)
  expect((await post('fox',latest)).status).toBe(200)
  const store=async(user:string)=>(await (await shop(user,{action:'browse',slug})).json()) as MarketSnapshot
  const catalog=await store('lynx')
  const offer=catalog.offers[0].id
  expect(catalog.offers[0]).toMatchObject({premium:{title:premium.title,version:3}})
  expect(JSON.stringify(catalog)).not.toMatch(/secret|scripts|private text|receipts|teams/)
  expect(await (await guest('/api/play/'+slug)).json()).toMatchObject({game:{title:draft.title,config:draft.config,shopEnabled:true}})
  const open={action:'premium',id:offer}
  expect((await shop('lynx',open)).status).toBe(404)
  expect((await shop('lynx',{action:'buy',id:offer,price:105})).status).toBe(200)
  await game(path,{version:3,draft:{...draft,title:'Future draft'}})
  expect((await post('fox',{...latest,draftVersion:4})).status).toBe(409)
  expect((await post('fox',{action:'hide',id:offer})).status).toBe(200)
  expect(await store('lynx')).toMatchObject({offers:[],editions:[{offer,version:3}]})
  expect(await store('badger')).toMatchObject({offers:[],editions:[]})
  const paid=await shop('lynx',open)
  expect(paid.headers.get('Cache-Control')).toContain('no-store')
  const payload=await paid.json()
  expect(payload).toMatchObject({game:{title:premium.title,preview:true,premiumEdition:3,config:{creative:{memory:''}}}})
  expect(JSON.stringify(payload)).not.toMatch(/secret|Future draft|prompt|artwork|release/)
  expect((await browse('lynx')).receipts[0]).toMatchObject({title:premium.title,release:1,premiumVersion:3,state:'active'})
  await game(path+'/unpublish',{version:4})
  expect((await shop('lynx',open)).status).toBe(404)
  await game(path+'/publish',{...publish,version:4})
  expect((await shop('lynx',open)).status).toBe(200)
  await refund(offer)
  expect((await shop('lynx',open)).status).toBe(404)
  expect((await browse('lynx')).wallet.coins).toBe(1000)
})

test('marketplace checks premium text and helper code before sharing but ignores private creator notes',async()=>{
  const {game,browse,post}=await marketplace()
  const {id}=await game(root,{draft})
  const path=root+'/'+id
  await game(path+'/publish',publish)
  const list={action:'list',id,kind:'premium',license:true,version:1,shareDraft:true,price:25}
  const contact='private@example.invalid'
  const addOn={...draft,config:{...draft.config,seed:11},prompt:contact}
  await game(path,{version:1,draft:{...addOn,description:'Send your password here'}})
  expect((await post('fox',{...list,draftVersion:2})).status).toBe(422)
  const helper={id:'bonus',source:'// '+contact+'\nfunction bonusPoints(n){return n+1;}'}
  const config=creativeWorld({...orbit,scripts:[...orbit.scripts,helper]})
  await game(path,{version:2,draft:{title:'New day',description:'Bonus points',config,prompt:'notes'}})
  expect((await post('fox',{...list,draftVersion:3})).status).toBe(422)
  expect((await browse('lynx')).offers).toEqual([])
  await game(path,{version:3,draft:addOn})
  expect((await post('fox',{...list,draftVersion:4})).status).toBe(200)
  expect(JSON.stringify(await browse('lynx'))).not.toContain(contact)
})

test('a refunded template remains privately editable, including duplicates, without publication or listing rights',async()=>{
  const {game,request,browse,post,refund}=await marketplace()
  const {id}=await game(root,{draft})
  await game(root+'/'+id+'/publish',publish)
  await post('fox',{id,action:'list',license:true,version:1,kind:'template',price:35})
  const offer=(await browse('lynx')).offers[0]
  const {copy}=await (await post('lynx',{action:'buy',id:offer.id,price:35})).json() as {copy:string}
  const manage=root+'/manage'
  const collection=await (await request('lynx',manage)).json() as {games:{id:string;token:string}[]}
  const token=collection.games.find(row=>row.id===copy)!.token
  expect((await request('lynx',manage,{action:'duplicate',targets:[{id:copy,token}]})).status).toBe(200)
  await refund(offer.id)
  const {games}=await (await request('lynx',root)).json() as {games:Project[]}
  expect(games).toHaveLength(2)
  for(const project of games){
    const path=root+'/'+project.id
    expect((await request('lynx',path,{version:1,draft:{...draft,title:'My private revision'}})).status).toBe(200)
    expect((await request('lynx',path+'/publish',{...publish,version:2})).status).toBe(409)
  }
  expect((await browse('lynx')).receipts[0].state).toBe('refunded')
})

test('invitation consent, private attributed fork, first-touch fees and historical refund splits',async()=>{
  const {game,request,guest,browse,shop,post}=await marketplace()
  const {id}=await game(root,{draft})
  const demo=await game(root+'/'+id+'/publish',publish)
  const slug=demo.live!.path.slice(6)
  const listing={id,action:'list',kind:'frame',version:1,price:105,license:true}
  await post('fox',listing)
  const {id:offer,channel}=(await browse('fox')).sales[0]
  const invite={action:'invite',partner:'badger',percent:25,id:offer,allowCopy:true}
  expect((await post('fox',invite)).status).toBe(409)
  const gamePath=async(user:string)=>{
    const created=await request(user,root,{draft:{...draft,title:'Partner game',config:{...draft.config,seed:123}}})
    return root+'/'+((await created.json()) as {game:Project}).game.id
  }
  await request('badger',(await gamePath('badger'))+'/publish',publish)
  expect((await post('fox',{...invite,percent:77})).status).toBe(400)
  expect((await post('fox',invite)).status).toBe(200)
  const team=(await browse('badger')).teams[0]
  const accept={action:'accept',id:team.id,agree:true}
  expect((await post('lynx',accept)).status).toBe(404)
  expect((await post('badger',{...accept,agree:false})).status).toBe(409)
  expect((await post('badger',accept)).status).toBe(200)
  const copyAction={action:'teamCopy',id:team.id}
  const {copy}=await (await post('badger',copyAction)).json() as {copy:string}
  expect((await post('badger',copyAction)).status).toBe(409)
  expect(await (await request('badger',root+'/'+copy)).json()).toMatchObject({game:{prompt:'',live:null}})
  expect((await browse('fox')).teams[0]).toMatchObject({copy:null,proposal:null})
  const proposal=await (await request('badger',root+'/'+copy+'/publish',publish)).json() as {game:Project}
  const playPath=proposal.game.live!.path
  expect(await (await guest('/api'+playPath)).json()).toMatchObject({game:{origin:{owner:'fox',slug,release:1}}})
  expect((await browse('fox')).teams[0].proposal).toBe(playPath.slice(6))
  expect((await post('badger',{...listing,id:copy,kind:'template'})).status).toBe(409)
  const buy={action:'buy',id:offer,price:105}
  expect((await post('badger',buy)).status).toBe(409)
  // No earlier views by otter. Lynx saw the listing before following the link.
  await browse('lynx')
  for(const user of ['otter','lynx']){
    await shop(user,{action:'browse',slug,channel})
    expect((await shop(user,buy)).status).toBe(200)
  }
  expect((await browse('fox')).sales[0]).toMatchObject({sales:2,direct:1,gross:210,net:134,shared:44})
  expect((await browse('badger')).wallet.earned).toBe(44)
  expect((await post('fox',{action:'leave',id:team.id})).status).toBe(200)
  await shop('otter',{action:'dispute',id:offer,reason:'Accidental purchase'})
  expect((await post('badger',{action:'settle',amount:44})).status).toBe(409)
  await post('fox',{action:'resolve',id:(await browse('fox')).cases[0].id,refund:true})
  expect((await browse('fox')).sales[0]).toMatchObject({sales:1,direct:0,gross:105,net:63,shared:21})
  expect((await browse('badger')).wallet.earned).toBe(21)
  expect((await post('badger',{action:'settle',amount:21})).status).toBe(200)
})

test('a partner cannot settle earnings from a held project after source deletion',async()=>{
  const {game,owner,request,browse,post}=await marketplace()
  const {id}=await game(root,{draft})
  await game(root+'/'+id+'/publish',publish)
  const partner=await (await request('badger',root,{draft})).json() as {game:Project}
  await request('badger',root+'/'+partner.game.id+'/publish',publish)
  await post('fox',{id,action:'list',kind:'pass',version:1,price:100,license:true})
  const offer=(await browse('fox')).sales[0]
  await post('fox',{action:'invite',partner:'badger',percent:25,id:offer.id,allowCopy:true})
  await post('badger',{action:'accept',id:(await browse('badger')).teams[0].id,agree:true})
  await browse('lynx')
  await post('lynx',{action:'buy',id:offer.id,price:100})
  expect((await browse('badger')).wallet.earned).toBe(20)
  await owner('/hold',{id})
  await owner('/remove',{})
  expect((await post('badger',{action:'settle',amount:20})).status).toBe(409)
  await owner('/lift',{})
  expect((await post('badger',{action:'settle',amount:20})).status).toBe(200)
})

test('art packs copy independent chunks, exclude private information and revoke further publication on refund',async()=>{
  const {game,owner,request,browse,post,refund}=await marketplace()
  const {id:hero}=await (await owner('/fixture-art',{})).json() as {id:string}
  const {id}=await game(root,{draft:{...draft,artwork:{hero}}})
  await game(root+'/'+id+'/publish',publish)
  const listing={id,action:'list',kind:'art',version:1,price:25,license:true}
  expect((await post('fox',listing)).status).toBe(200)
  const offer=(await browse('lynx')).offers[0]
  expect(offer.includes).toEqual(['hero'])
  expect((await post('lynx',{action:'buy',id:offer.id,price:25})).status).toBe(200)
  const art=async()=>await (await request('lynx','/art')).json() as {assets:{id:string;prompt:string}[]}
  const asset=(await art()).assets[0]
  expect(asset.id).not.toBe(hero)
  expect(asset.prompt).toBe('Marketplace artwork from @fox')
  expect(Array.from(new Uint8Array(await (await request('lynx','/asset',{id:asset.id})).arrayBuffer()))).toEqual([1,2,3])
  const saved=await (await request('lynx',root,{draft:{...draft,artwork:{hero:asset.id}}})).json() as {game:Project}
  const path=root+'/'+saved.game.id
  expect((await request('lynx',path+'/publish',publish)).status).toBe(200)
  expect((await post('lynx',{...listing,id:saved.game.id})).status).toBe(409)
  await refund(offer.id)
  expect((await art()).assets).toEqual([])
  expect((await request('lynx','/asset',{id:asset.id})).status).toBe(404)
  expect((await request('lynx',path+'/publish',publish)).status).toBe(409)
  expect((await request('lynx',path,{version:1,draft})).status).toBe(200)
  expect((await request('lynx',path+'/publish',{...publish,version:2})).status).toBe(200)
})

test('3D offers pin one public asset, protect the payload and honor delisting, refunds and resale restrictions',async()=>{
  const {game,request,browse,post,refund}=await marketplace()
  const tower={...newNode('tower','spire'),name:'Crown Spire'}
  const scene={...defaultScene(),nodes:[tower,{...newNode('light','lamp'),parent:'spire'},newNode('tree','tree')]}
  const source={title:'Sunset',description:'A city sprint.',prompt:'Private idea',config:writeScene(creativeWorld(rally),scene)}
  const {id}=await game(root,{draft:source})
  const list={id,action:'list',kind:'prefab',node:'spire',version:1,price:100,license:true}
  expect((await post('fox',list)).status).toBe(409)
  await game(root+'/'+id+'/publish',publish)
  expect((await post('fox',{...list,node:'missing',scene})).status).toBe(409)
  expect((await post('fox',{...list,scene:{...scene,nodes:[]}})).status).toBe(200)
  expect((await post('fox',{...list,node:'tree'})).status).toBe(409)
  const offer=(await browse('lynx')).offers[0]
  expect(offer.includes).toEqual(['Crown Spire'])
  expect((await post('fox',{...list,kind:'frame'})).status).toBe(200)
  const narrowed=async(params:object)=>await (await post('lynx',{action:'browse',...params})).json() as MarketSnapshot
  expect((await narrowed({studio:true})).offers.map(o=>o.id)).toEqual([offer.id])
  expect((await narrowed({focus:offer.id})).offers.map(o=>o.id)).toEqual([offer.id])
  expect((await narrowed({focus:crypto.randomUUID()})).offers).toEqual([])
  expect(JSON.stringify(offer)).not.toMatch(/Private idea|lamp|tree/)
  const get={action:'studioPack',id:offer.id}
  expect((await post('lynx',get)).status).toBe(404)
  expect((await post('lynx',{action:'buy',id:offer.id,price:100})).status).toBe(200)
  expect((await post('lynx',{action:'buy',id:offer.id,price:100})).status).toBe(200)
  expect((await browse('lynx')).wallet.coins).toBe(900)
  expect((await browse('fox')).wallet.earned).toBe(80)
  await post('fox',{action:'hide',id:offer.id})
  const pack=await (await post('lynx',get)).json() as StudioPack
  expect(pack.scene.nodes.map(n=>n.id)).toEqual(['spire','lamp'])
  expect(pack.scene.nodes.every(n=>n.license===offer.id)).toBe(true)
  expect((await post('otter',get)).status).toBe(404)
  const copy={...pack.scene,nodes:pack.scene.nodes.map(({license,...n})=>({...n,name:'Renamed'}))}
  const untagged=await (await request('lynx',root,{draft:{...source,config:writeScene(source.config,copy)}})).json() as {game:Project}
  expect((await request('lynx',root+'/'+untagged.game.id+'/publish',publish)).status).toBe(200)
  expect((await post('lynx',{...list,id:untagged.game.id})).status).toBe(409)
  const imported={...source,config:writeScene(source.config,pack.scene)}
  const save=async(user:string)=>{
    const res=await request(user,root,{draft:imported})
    return (await res.json() as {game:Project}).game.id
  }
  const mine=await save('lynx')
  const stolen=await save('otter')
  expect((await request('otter',root+'/'+stolen+'/publish',publish)).status).toBe(409)
  expect((await request('lynx',root+'/'+mine+'/publish',publish)).status).toBe(200)
  for(const kind of ['template','prefab','scene'])expect((await post('lynx',{...list,id:mine,kind})).status).toBe(409)
  await refund(offer.id)
  expect((await post('lynx',get)).status).toBe(404)
  expect((await request('lynx',root+'/'+mine+'/unpublish',{version:1})).status).toBe(200)
  expect((await request('lynx',root+'/'+mine+'/publish',publish)).status).toBe(409)
  expect((await request('lynx',root+'/'+mine)).status).toBe(200)
  expect((await browse('lynx')).wallet.coins).toBe(1000)
})
test('a single-file market pack cannot depend on modules absent from the purchase',async()=>{
  const {game,post}=await marketplace()
  const scripts=[...orbit.scripts,
    {id:'notes',source:'function tone(){sound("coin")}'},
    {id:'audio_pack',source:'function pickup(){tone()}'},
  ]
  const {id}=await game(root,{draft:{title:'Cabinet',description:'Pickup sounds',config:creativeWorld({...orbit,scripts}),prompt:''}})
  await game(root+'/'+id+'/publish',publish)
  const listing={id,action:'list',kind:'audio',version:1,price:25,license:true}
  expect((await post('fox',listing)).status).toBe(409)
  expect((await post('fox',{...listing,kind:'modules'})).status).toBe(200)
})

test('module packs preserve dependencies and attribution across import, publication and delisting',async()=>{
  const {game,request,browse,post,refund}=await marketplace()
  const files=[{id:'points',source:'function addPoint(n){return n+1;}'},{id:'bonus',source:'function bonusPoints(n){return addPoint(n)+10;}'}]
  const source={title:'Points',description:'Bonus helpers',config:creativeWorld({...orbit,scripts:[...orbit.scripts,...files]}),prompt:'hidden'}
  const {id}=await game(root,{draft:source})
  await game(root+'/'+id+'/publish',publish)
  const listing={id,action:'list',kind:'modules',version:1,price:25,license:true}
  expect((await post('fox',listing)).status).toBe(200)
  const offer=(await browse('lynx')).offers[0]
  expect(offer.includes).toEqual(['points.js','bonus.js'])
  await post('lynx',{action:'buy',id:offer.id,price:25})
  await post('fox',{action:'hide',id:offer.id})
  const packs=await (await post('lynx',{action:'purchases'})).json() as {packs:{files:typeof files}[]}
  expect(packs.packs).toEqual([{offer:offer.id,creator:'fox',title:'Points',version:1,files}])
  const scripts=orbit.scripts.map(f=>f.id==='init'?{...f,source:f.source+'\ns.bonus=bonusPoints(2);'}:f)
  const imported={...source,title:'New game',config:creativeWorld({...orbit,scripts:[...scripts,...packs.packs[0].files]})}
  const saved=await (await request('lynx',root,{draft:imported})).json() as {game:Project}
  expect((await request('lynx',root+'/'+saved.game.id+'/publish',publish)).status).toBe(200)
  expect((await post('lynx',{...listing,id:saved.game.id})).status).toBe(409)
  await refund(offer.id)
  expect(await (await post('lynx',{action:'purchases'})).json()).toEqual({modules:[],packs:[]})
})

test('private drafts belong to one creator, including writes, history and release controls', async () => {
  const { request, guest, owner, game } = fixture()
  const first = await game(root, { draft, owner: 'other' })
  const path = root + '/' + first.id
  expect(first).toMatchObject({ ...draft, version: 1, live: null, plays: 0 })
  expect(await (await owner(root)).json()).toEqual({ games: [first] })
  expect(await (await request('other', root)).json()).toEqual({ games: [] })
  expect((await guest(root, { draft })).status).toBe(401)
  expect((await guest(path)).status).toBe(401)
  for (const [suffix, body] of [
    ['', undefined], ['/history', undefined], ['/releases', undefined], ['', { version: 1, draft }],
    ['/rollback', { version: 1, number: 1, expectedRelease: 1 }],
    ['/publish', publish], ['/unpublish', { version: 1 }],
  ] as const) expect((await request('other', path + suffix, body)).status).toBe(404)
  expect(await (await guest('/api/explore')).json()).toEqual({ games: [] })
  expect((await guest('/api/play/' + first.id)).status).toBe(404)
})

test('only approved runner fields can be stored and stale writes or invalid releases keep the current version', async () => {
  const { owner, game } = fixture()
  for (const invalid of [
    { title: '   ' }, { title: 'a'.repeat(61) }, { description: 'a'.repeat(181) },
    { prompt: 'a'.repeat(6001) }, { art: 4 }, { art: -1 }, { art: 0.5 }, { config: {} },
    { config: { ...baseConfig, code: 'unknown' } }, { config: { ...baseConfig, jumpCount: 3 } },
  ]) expect((await owner(root, { draft: { ...draft, ...invalid } })).status).toBe(400)
  const first = await game(root, { draft: { ...draft, owner: 'other', live: {}, plays: 123 } })
  expect(first).not.toHaveProperty('owner')
  expect(first).toMatchObject({ live: null, plays: 0 })
  const path = root + '/' + first.id
  const live = await game(path + '/publish', publish)
  expect((await owner(path, { version: 1, draft: { ...draft, config: null } })).status).toBe(400)
  expect((await owner(path + '/publish', { visibility: 'private', version: 1 })).status).toBe(400)
  for (const suffix of ['', '/publish', '/unpublish']) {
    expect((await owner(path + suffix, { draft, visibility: 'public', version: 0 })).status).toBe(409)
  }
  expect(await game(path)).toEqual(live)
})

test('public releases use stable unique links, omit all private fields and support edits and restore', async () => {
  const { owner, guest, game } = fixture()
  const path = root + '/' + (await game(root, { draft })).id
  const next = root + '/' + (await game(root, { draft })).id
  const published = await game(path + '/publish', publish)
  const link = published.live!.path
  expect(link).toMatch(/^\/play\/foxy-run-[a-f0-9]{16}$/)
  expect(await game(path + '/publish', publish)).toEqual(published)
  const { title, description, config, art } = draft
  const release = {
    gameId: expect.stringMatching(/^[a-f0-9-]{36}$/), number: 1, engine: 1, schema: 1,
    compatibility: await gameplayCompatibility(config),
  }
  const playable = { title, description, config, art, creator: 'fox', slug: link.slice(6), release,
    rating: { count: 0, average: null, written: 0 } }
  expect(await (await guest('/api/explore')).json()).toEqual({ games: [playable] })
  const edited = { ...draft, title: 'New title', config: { ...draft.config, jumpCount: 2 } }
  await game(path, { draft: edited, version: 1 })
  expect(await (await guest('/api' + link)).json()).toEqual({ game: playable })
  const updated = await game(path + '/publish', { ...publish, version: 2 })
  expect(updated.live).toMatchObject({ path: link, version: 2, number: 2, visibility: 'public' })
  expect(updated.live?.compatibility).not.toBe(published.live?.compatibility)
  expect(await (await guest('/api' + link)).json()).toMatchObject({ game: { title: edited.title, config: edited.config } })
  const history = await (await owner(path + '/history')).json() as { versions: Project[] }
  expect(history.versions.map(v => v.version)).toEqual([2, 1])
  const restored = await game(path, { draft: history.versions[1], version: 2 })
  expect(restored).toMatchObject({ ...draft, version: 3, live: updated.live })
  expect((await game(next + '/publish', publish)).live!.path).not.toEqual(link)
})

test('unlisted link rotation retains the live snapshot and old links cannot be loaded or counted', async () => {
  const { guest, owner, game } = fixture()
  const path = root + '/' + (await game(root, { draft })).id
  const release = { version: 1, visibility: 'unlisted' }
  const link = (await game(path + '/publish', release)).live!.path
  expect(link).toMatch(/^\/play\/u\/[a-f0-9]{32}$/)
  expect(await (await guest('/api/explore')).json()).toEqual({ games: [] })
  await game(path, { version: 1, draft: { ...draft, title: 'Unpublished edit' } })
  const rotate = { ...release, version: 2, rotate: true, previousPath: link }
  const newLink = (await game(path + '/publish', rotate)).live!.path
  expect(newLink).not.toBe(link)
  expect((await owner(path + '/publish', rotate)).status).toBe(409)
  expect((await guest('/api' + link)).status).toBe(404)
  expect((await guest('/api' + link, { round: crypto.randomUUID() })).status).toBe(404)
  expect(await (await guest('/api' + newLink)).json()).toMatchObject({ game: { title: draft.title } })
  expect((await game(path + '/publish', { ...release, version: 2 })).live!.path).toBe(newLink)
  const publicPath = (await game(path + '/publish', { ...publish, version: 2 })).live!.path
  expect((await guest('/api' + newLink)).status).toBe(404)
  const hidden = (await game(path + '/publish', { ...release, version: 2 })).live!.path
  expect(hidden).not.toBe(newLink)
  expect((await guest('/api' + publicPath)).status).toBe(404)
  expect((await game(path + '/unpublish', { version: 2 })).live).toBeNull()
  expect((await guest('/api' + hidden)).status).toBe(404)
  expect((await game(path + '/publish', { ...release, version: 2 })).live!.path).not.toBe(hidden)
})

test('only distinct round starts count and closing one account revokes its games', async () => {
  const { guest, owner, game, request } = fixture()
  const path = root + '/' + (await game(root, { draft })).id
  const link = '/api' + (await game(path + '/publish', publish)).live!.path
  await guest(link)
  await guest('/api/explore')
  expect((await guest(link, { round: 'invalid' })).status).toBe(400)
  expect((await game(path)).plays).toBe(0)
  const round = crypto.randomUUID()
  const starts = await Promise.all([round, round, round.toUpperCase(), crypto.randomUUID()].map(round => guest(link, { round })))
  expect(starts.every(s => s.ok)).toBe(true)
  expect((await game(path)).plays).toBe(2)
  await request('other', root, { draft })
  await owner('/remove', {})
  expect((await guest(link)).status).toBe(404)
  expect((await owner(path)).status).toBe(404)
  expect(await (await request('other', root)).json()).toMatchObject({ games: [{ title: draft.title }] })
})

test('revision pruning never removes an older live version', async () => {
  const { owner, guest, game } = fixture()
  const path = root + '/' + (await game(root, { draft })).id
  const link = '/api' + (await game(path + '/publish', publish)).live!.path
  for (let version = 1; version <= 51; version++) {
    await game(path, { draft: { ...draft, title: 'Edit ' + version }, version })
  }
  const history = await (await owner(path + '/history')).json() as { versions: Project[] }
  expect(history.versions).toHaveLength(51)
  expect(history.versions.at(-1)?.version).toBe(1)
  expect(await (await guest(link)).json()).toMatchObject({ game: { title: draft.title } })
}, 15000)

test('keeps a tested draft and its assets beyond 50 edits alongside the live game',async()=>{
  const {owner,guest,game,request}=fixture()
  await owner('/setup-exchange',{})
  const {id:hero}=await (await owner('/fixture-art',{})).json() as {id:string}
  const {id}=await game(root,{draft})
  const path=root+'/'+id
  const link='/api'+(await game(path+'/publish',publish)).live!.path
  const checked={...draft,title:'Tested',artwork:{hero}}
  await game(path,{draft:checked,version:1})
  expect(await (await owner('/fixture-verify',{id,version:2})).json()).toEqual({version:2})
  for(let version=2;version<=52;version++)await game(path,{version,draft,verifiedVersion:version+1})
  const history=async()=>await (await owner(path+'/history')).json() as {verifiedVersion?:number;versions:Project[]}
  const saved=await history()
  expect(saved.verifiedVersion).toBe(2)
  expect(saved.versions).toHaveLength(52)
  expect(saved.versions.slice(-2).map(v=>v.version)).toEqual([2,1])
  expect((await request('other',path+'/history')).status).toBe(404)
  expect((await owner('/fixture-verify',{id,version:52})).status).toBe(409)
  expect(await game(path,{version:53,draft:saved.versions.at(-2)})).toMatchObject({...checked,version:54,live:{version:1}})
  expect((await history()).verifiedVersion).toBe(2)
  expect(await (await guest(link)).json()).toMatchObject({game:{title:draft.title}})
  expect(await (await owner('/fixture-verify',{id,version:54})).json()).toEqual({version:54})
  const next=await history()
  expect(next.verifiedVersion).toBe(54)
  expect(next.versions.map(v=>v.version)).not.toContain(2)
  expect(next.versions.at(-1)?.version).toBe(1)
},15000)

test('migrates only surviving verified revisions, independently of design memory and trash',async()=>{
  const {owner,game}=fixture()
  const {id}=await game(root,{draft})
  const path=root+'/'+id
  await game(path,{version:1,draft})
  const missing=(await game(root,{draft})).id
  for(let version=1;version<=50;version++)await game(root+'/'+missing,{version,draft})
  expect((await owner('/fixture-preupgrade',{ids:[id,missing]})).ok).toBe(true)
  const pins=async()=>await (await owner('/fixture-pins')).json()
  expect(await pins()).toEqual([{project:id,version:1}])
  const manage=async(action:string)=>{
    type Entry={id:string;token:string}
    const {games,trash}=await (await owner(root+'/manage')).json() as {games:Entry[];trash:Entry[]}
    const {token}=[...games,...trash].find(row=>row.id===id)!
    const result=await owner(root+'/manage',{action,targets:[{id,token}],confirm:action==='delete'?'DELETE':undefined})
    expect(result.status).toBe(200)
  }
  await manage('trash')
  expect((await owner(path+'/history')).status).toBe(404)
  expect((await owner('/fixture-verify',{id,version:2})).status).toBe(409)
  await manage('restore')
  expect(await (await owner(path+'/history')).json()).toMatchObject({verifiedVersion:1})
  await manage('trash')
  await manage('delete')
  expect(await pins()).toEqual([])
},15000)

test('the staging project limit is per owner, with existing games still editable', async () => {
  const { owner, game, request } = fixture()
  const first = await game(root, { draft })
  for (let i = 1; i < 50; i++) await game(root, { draft })
  expect((await owner(root, { draft })).status).toBe(409)
  const changed = { ...draft, description: 'Level one.\nUse a double jump.' }
  expect((await game(root + '/' + first.id, { draft: changed, version: 1 })).description).toBe(changed.description)
  expect((await request('other', root, { draft })).status).toBe(200)
}, 15000)

test('upgrades existing published games once without changing their URL, timestamp or newer draft', async () => {
  const { owner, game, archive, guest } = fixture()
  const first = await game(root, { draft })
  const path = root + '/' + first.id
  await game(path, { draft: { ...draft, title: 'Unpublished' }, version: 1 })
  expect(await archive(path)).toEqual([])
  const round = crypto.randomUUID()
  expect((await owner('/legacy', { id: first.id, round })).status).toBe(200)
  expect(await game(path)).toMatchObject({
    title: 'Unpublished', version: 2, live: { path: '/play/original', number: 1, version: 1 },
  })
  const releases = await archive(path)
  expect(releases).toHaveLength(1)
  expect(releases[0]).toMatchObject({ number: 1, version: 1, published: 12345, plays: 0, snapshot: draft })
  expect(releases[0].gameId).not.toBe(first.id)
  expect(await (await guest('/api/play/original')).json()).toMatchObject({
    game: { title: draft.title, release: { gameId: releases[0].gameId, number: 1 } },
  })
  expect((await guest('/api/play/original', { round, release: 1 })).status).toBe(200)
  expect((await game(path)).plays).toBe(1)
  expect((await archive(path))[0].plays).toBe(0)
})

test('play attribution deduplicates across releases, rejects stale new starts and accepts older clients', async () => {
  const { game, guest, archive } = fixture()
  const path = root + '/' + (await game(root, { draft })).id
  const link = '/api' + (await game(path + '/publish', publish)).live!.path
  const round = crypto.randomUUID()
  expect((await guest(link, { round, release: 1 })).status).toBe(200)
  await game(path, { version: 1, draft: { ...draft, title: 'New name' } })
  await game(path + '/publish', { ...publish, version: 2 })
  for (const release of [1, 2, 'bad']) {
    expect((await guest(link, { round: round.toUpperCase(), release })).status).toBe(200)
  }
  const next = crypto.randomUUID()
  expect((await guest(link, { round: next, release: 1 })).status).toBe(409)
  expect((await guest(link, { round: next, release: '2' })).status).toBe(400)
  expect((await game(path)).plays).toBe(1)
  expect((await guest(link, { round: next, release: 2 })).status).toBe(200)
  expect((await guest(link, { round: crypto.randomUUID() })).status).toBe(200)
  expect((await archive(path)).map(r => r.plays)).toEqual([2, 1])
  await game(path + '/rollback', { version: 2, expectedRelease: 2, number: 1 })
  expect((await guest(link, { round, release: 3 })).status).toBe(200)
  expect((await guest(link, { round: crypto.randomUUID(), release: 3 })).status).toBe(200)
  expect((await archive(path)).map(r => r.plays)).toEqual([1, 2, 1])
  expect((await game(path)).plays).toBe(4)
  expect(await (await guest(link)).text()).not.toContain('"plays"')
})

test('an immutable release keeps its compatibility across metadata and key-order changes but not changed gameplay', async () => {
  const { owner, game, guest, archive, resolve } = fixture()
  const created = await game(root, { draft })
  const path = root + '/' + created.id
  const changelog = 'First edition.\nEnjoy!'
  const live = (await game(path + '/publish', { ...publish, expectedRelease: null, changelog })).live!
  const [first] = await archive(path)
  expect(first).toMatchObject({
    number: 1, version: 1, gameplayChanged: false, restoredFrom: null, changelog, snapshot: draft,
  })
  expect(first.gameId).not.toBe(created.id)
  const playable = await (await guest('/api' + live.path)).text()
  for (const field of [created.id, 'changelog', 'updated', 'prompt', draft.prompt]) expect(playable).not.toContain(field)
  const metadata = {
    ...draft, title: 'Sunset', prompt: 'Hidden idea', description: 'New summary', art: 0,
    config: Object.fromEntries(Object.entries(draft.config).reverse()),
  }
  await game(path, { draft: metadata, version: 1 })
  for (const bad of ['x'.repeat(281), '<script>', false, {}]) {
    expect((await owner(path + '/publish', { ...publish, version: 2, changelog: bad })).status).toBe(400)
  }
  expect((await owner(path + '/publish', { ...publish, version: 2, expectedRelease: null })).status).toBe(409)
  expect(await archive(path)).toEqual([first])
  const second = (await game(path + '/publish', { ...publish, version: 2, expectedRelease: 1 })).live!
  expect(second).toEqual({ ...live, version: 2, number: 2 })
  const config = { ...draft.config, seed: draft.config.seed + 1 }
  await game(path, { version: 2, draft: { ...draft, config } })
  const third = (await game(path + '/publish', { ...publish, version: 3 })).live!
  expect(third.compatibility).not.toBe(first.compatibility)
  expect(await resolve(live.path)).toEqual({
    config, release: { gameId: first.gameId, number: 3, compatibility: third.compatibility, engine: 1, schema: 1 },
  })
  const list = await archive(path)
  expect(list.map(r => r.gameplayChanged)).toEqual([true, false, false])
  expect(list[2]).toEqual(first)
})

test('rollback restores a retained older release with no change to the latest draft, active link or visibility', async () => {
  const { game, owner, guest, archive, resolve } = fixture()
  const path = root + '/' + (await game(root, { draft })).id
  const first = (await game(path + '/publish', publish)).live!
  const second = { ...draft, title: 'Faster', config: { ...draft.config, speed: 'fast' } }
  await game(path, { version: 1, draft: second })
  const active = (await game(path + '/publish', { visibility: 'unlisted', version: 2 })).live!
  expect(await resolve(first.path)).toBeNull()
  for (let version = 2; version < 55; version++) {
    await game(path, { version, draft: { ...draft, title: 'Draft ' + version } })
  }
  const { live: before, ...working } = await game(path)
  expect(before).toEqual(active)
  const previous = await archive(path)
  expect(previous[1].snapshot).toMatchObject(draft)
  const rollback = { version: 55, expectedRelease: 2, number: 1, changelog: 'Previous pace.' }
  expect((await owner(path + '/rollback', { ...rollback, number: 9 })).status).toBe(404)
  expect((await owner(path + '/rollback', { ...rollback, version: 54 })).status).toBe(409)
  const { live, ...retained } = await game(path + '/rollback', rollback)
  expect(retained).toEqual(working)
  expect(live).toEqual({ ...active, number: 3, version: 1, compatibility: first.compatibility })
  expect((await owner(path + '/rollback', rollback)).status).toBe(409)
  expect((await owner(path + '/unpublish', rollback)).status).toBe(409)
  const [restored, ...older] = await archive(path)
  expect(restored).toMatchObject({
    restoredFrom: 1, gameplayChanged: true, visibility: 'unlisted', number: 3, version: 1,
    gameId: previous[1].gameId, snapshot: previous[1].snapshot, changelog: rollback.changelog,
  })
  expect(older).toEqual(previous)
  expect(await (await guest('/api' + active.path)).json()).toMatchObject({ game: { title: draft.title } })
  expect(await (await guest('/api/explore')).json()).toEqual({ games: [] })
  const rotated = (await game(path + '/publish', {
    visibility: 'unlisted', rotate: true, version: 55, expectedRelease: 3, previousPath: active.path,
  })).live!
  expect(rotated).toMatchObject({ number: 3, version: 1 })
  expect(await resolve(active.path)).toBeNull()
  await game(path + '/unpublish', { version: 55, expectedRelease: 3 })
  expect(await resolve(rotated.path)).toBeNull()
  expect((await owner(path + '/rollback', { ...rollback, expectedRelease: null })).status).toBe(409)
  expect(await archive(path)).toHaveLength(3)
  const republished = (await game(path + '/publish', { ...publish, version: 55, expectedRelease: null })).live!
  expect(republished).toMatchObject({ number: 4, version: 55, path: first.path })
  expect(await resolve(first.path)).toMatchObject({ release: { gameId: restored.gameId } })
}, 15000)

test('access changes never overwrite a snapshot or grant progress access to blocked or stale links', async () => {
  const { owner, game, guest, archive, resolve } = fixture()
  const { id } = await game(root, { draft })
  const path = root + '/' + id
  const first = (await game(path + '/publish', { ...publish, changelog: 'Original' })).live!
  const original = await archive(path)
  const hidden = (await game(path + '/publish', {
    ...publish, visibility: 'unlisted', changelog: 'Ignore', expectedRelease: 1,
  })).live!
  expect(await archive(path)).toEqual(original)
  expect(await resolve(first.path)).toBeNull()
  expect(await resolve(hidden.path)).toMatchObject({ release: { gameId: original[0].gameId } })
  await game(path, { version: 1, draft: { ...draft, title: 'Update' } })
  const latest = (await game(path + '/publish', { ...publish, version: 2 })).live!
  await owner('/block', { id })
  expect(await resolve(latest.path)).toBeNull()
  expect((await guest('/api' + latest.path)).status).toBe(404)
  expect(await (await guest('/api/explore')).json()).toEqual({ games: [] })
  expect((await owner(path + '/rollback', { version: 2, expectedRelease: 2, number: 1 })).status).toBe(403)
  expect((await owner(path + '/publish', { ...publish, version: 2 })).status).toBe(403)
  expect(await archive(path)).toHaveLength(2)
})
