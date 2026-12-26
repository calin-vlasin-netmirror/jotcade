import { buildSync } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { baseConfig } from '../../src/game/engine'
import type { Draft, GameCollection, Project } from '../../src/projects'

// Isolate each test in a separate SQLite Durable Object. Use the full Studio
// schema for cascades and transactions, with a fixed identity in place of login.
let mf: Miniflare
beforeAll(async () => {
  const script = buildSync({
    bundle: true, write: false, format: 'esm', platform: 'browser', external: ['node:crypto'],
    stdin: {resolveDir:process.cwd(), contents:`
      import { StudioStore } from './server/staging/accounts'
      import { member, openClubOrder, receiveMember } from './server/staging/billing'
      import { confirmCheckout } from './server/staging/connectRouting'
      import { games, editSnapshot, nextGameExpiry, purgeExpiredGames, resolveRelease } from './server/staging/games'
      export class Store extends StudioStore {
        constructor(ctx, env) {
          super(ctx, env)
          this.storage = ctx.storage
          this.storage.sql.exec("INSERT OR IGNORE INTO accounts (username,salt,verifier) VALUES ('fox','',''), ('owl','','')")
        }
        async fetch(req) {
          const {username, path, body} = await req.json()
          return this.storage.transactionSync(() => {
            const sql = this.storage.sql
            if (path === '/test/club') {
              const game = sql.exec('SELECT game_id FROM game_identities WHERE project=?',body.id).one().game_id
              return member(sql,username,body,body.now??Date.now(),JSON.stringify({[game]:'acct_Creator'}))
            }
            if (path === '/test/club-event') return receiveMember(sql,body)
            if (path === '/test/club-confirm') return confirmCheckout(sql,body)
            if (path === '/test/club-open') return Response.json(openClubOrder(sql,username,body.now??Date.now()))
            if (path === '/test/next') return Response.json(nextGameExpiry(sql))
            if (path === '/test/purge') {
              purgeExpiredGames(sql, body.now)
              return Response.json({ok:true})
            }
            if (path === '/test/rows') {
              const counts = {}
              for (const table of ['projects','revisions','game_identities','game_releases','play_starts']) {
                const key = table === 'projects' ? 'id' : 'project'
                counts[table] = sql.exec('SELECT COUNT(*) AS n FROM '+table+' WHERE '+key+'=?',body.id).one().n
              }
              return Response.json(counts)
            }
            if (path === '/test/snapshot') {
              const result = editSnapshot(sql, username, body.id, body.version)
              return result instanceof Response ? result : Response.json(result)
            }
            if (path === '/test/resolve') return Response.json(resolveRelease(sql,body.slug))
            return games(sql,body === undefined ? 'GET' : 'POST',path,body,username)
          })
        }
      }
      export default {fetch:(req, env)=>env.DB.getByName(new URL(req.url).pathname).fetch(req)}
    `},
  }).outputFiles[0].text
  mf = new Miniflare(convertV4MiniflareOptions({
    cf:false, modules:true, script, compatibilityDate:'2026-03-01', compatibilityFlags:['nodejs_compat'],
    durableObjects:{DB:{className:'Store',useSQLite:true,unsafeUniqueKey:'manage-games'}},
  }))
  await mf.ready
}, 30000)
afterAll(async () => {await mf?.dispose()})

const root = '/api/games'
const manage = root+'/manage'
const draft = {
  title:'Firefly', description:'Cross the rooftops.', prompt:'Private game idea',
  config:{...baseConfig,durationSeconds:30}, art:2,
} satisfies Draft
const day = 86_400_000
const target = ({id,token}:{id:string;token:string}) => ({id,token})
const empty = {projects:0,revisions:0,game_identities:0,game_releases:0,play_starts:0}

function fixture(){
  const url = 'https://fixture.invalid/'+crypto.randomUUID()
  const request = (path:string,body?:object,username:string|null='fox') =>
    mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({username,path,body})})
  const read = async <T=unknown>(path:string,body?:object,username:string|null='fox') => {
    const response = await request(path,body,username)
    expect(response.status,path).toBe(200)
    return await response.json() as T
  }
  const project = async (path:string,body?:object,username='fox') =>
    (await read<{game:Project}>(path,body,username)).game
  const create = (title=draft.title,username='fox') => project(root,{draft:{...draft,title}},username)
  const list = (username='fox') => read<GameCollection>(manage,undefined,username)
  const run = (action:string,items:{id:string;token:string}[],extra?:object) =>
    read<GameCollection>(manage,{action,targets:items.map(target),...extra})
  const status = async (body:object,username:string|null='fox') => (await request(manage,body,username)).status
  return {request,read,project,create,list,run,status}
}

test('management is private and a mixed-owner batch never mutates its first valid game', async () => {
  const {create,list,status,request}=fixture()
  await create('Sky route')
  await create('Tide pools','owl')
  const mine=await list(), theirs=await list('owl')
  const a=target(mine.games[0]), b=target(theirs.games[0])
  expect((await request(manage,undefined,null)).status).toBe(401)
  expect(await status({action:'trash',targets:[a]},null)).toBe(401)
  expect(await status({action:'trash',targets:[a,b]})).toBe(404)
  expect(await status({action:'duplicate',targets:[b]})).toBe(404)
  expect(await list()).toEqual(mine)
  expect(await list('owl')).toEqual(theirs)
})

test('the server rejects invalid targets, invalid titles and unsupported operations before writing', async () => {
  const {create,list,status}=fixture()
  await create()
  await create('Second')
  const original=await list()
  const [one,two]=original.games.map(target)
  for(const body of [
    {action:'missing',targets:[one]},
    {action:'trash',targets:[]},
    {action:'trash',targets:[one,one]},
    {action:'archive',targets:[one,{id:two.id}]},
    {action:'trash',targets:Array.from({length:51},()=>({...one,id:crypto.randomUUID()}))},
    {action:'rename',targets:[one,two],title:'Title'},
    ...['  ','x'.repeat(61),'Bad<title>','Two\nlines'].map(title=>({action:'rename',targets:[one],title})),
  ])expect(await status(body)).toBe(400)
  expect(await list()).toEqual(original)
})

test('rename creates a revision without rewriting a release and duplication creates an independent draft',async () => {
  const {create,list,project,read,run}=fixture()
  const {id}=await create()
  const path=root+'/'+id
  const {live}=await project(path+'/publish',{version:1,visibility:'public'})
  const link='/api'+live!.path
  await read(link,{round:crypto.randomUUID()},null)
  const original=(await list()).games[0]
  const renamed=(await run('rename',[original],{title:'  Lantern route  '})).games[0]
  expect(renamed).toMatchObject({...draft,title:'Lantern route',version:2,live,plays:1})
  expect(await read(link,undefined,null)).toMatchObject({game:{title:draft.title}})
  expect(await read(path+'/history')).toMatchObject({versions:[
    {title:'Lantern route',version:2},{title:draft.title,version:1},
  ]})
  const copied=await run('duplicate',[renamed],{title:'Independent copy'})
  const copy=copied.games.find(g=>g.id!==id)!
  expect(copy).toMatchObject({...draft,title:'Independent copy',version:1,plays:0,live:null,archivedAt:null})
  expect(await read(root+'/'+copy.id+'/releases')).toEqual({releases:[]})
  await run('trash',[copy])
  expect((await project(path)).title).toBe('Lantern route')
  expect(await read(link,undefined,null)).toMatchObject({game:{title:draft.title}})
})

test('stale snapshots and stale archive actions fail atomically across a selection',async () => {
  const {create,list,project,run,status,read}=fixture()
  await create()
  await create('Another')
  const initial=await list()
  const [first,second]=initial.games.map(target)
  await project(root+'/'+second.id,{version:1,draft:{...draft,title:'Edited elsewhere'}})
  expect(await status({action:'trash',targets:[first,second]})).toBe(409)
  const updated=await list()
  expect(updated.games).toHaveLength(2)
  expect(updated.trash).toHaveLength(0)
  const archived=await run('archive',updated.games)
  expect(archived.games.every(g=>!!g.archivedAt)).toBe(true)
  expect(await read(root)).toEqual({games:[]})
  expect(await status({action:'trash',targets:updated.games.map(target)})).toBe(409)
  expect(await list()).toEqual(archived)
  expect((await run('unarchive',archived.games)).games.every(g=>g.archivedAt===null)).toBe(true)
  expect((await read<{games:Project[]}>(root)).games).toHaveLength(2)
})

test('changing the live link invalidates a pending confirmation but an ordinary play does not',async () => {
  const {create,list,project,run,status,read}=fixture()
  const {id}=await create()
  const publish=root+'/'+id+'/publish'
  const initial=(await list()).games[0]
  const {live}=await project(publish,{version:1,visibility:'unlisted'})
  expect(await status({action:'trash',targets:[target(initial)]})).toBe(409)
  const published=(await list()).games[0]
  const rotated=await project(publish,{version:1,visibility:'unlisted',rotate:true,previousPath:live!.path})
  expect(rotated.live!.path).not.toBe(live!.path)
  expect(await status({action:'trash',targets:[target(published)]})).toBe(409)
  const snapshot=(await list()).games[0]
  await read('/api'+rotated.live!.path,{round:crypto.randomUUID()},null)
  expect((await run('trash',[snapshot])).trash).toMatchObject([{id,plays:1}])
})

test.each(['public','unlisted'])('%s games stay playable in archive and restore privately with their release history',async visibility=>{
  const {create,list,project,run,request,read}=fixture()
  const {id}=await create()
  const path=root+'/'+id
  const {live}=await project(path+'/publish',{version:1,visibility})
  const link='/api'+live!.path
  const slug=live!.path.slice(6)
  await read(link,{round:crypto.randomUUID()},null)
  const original=await read(path+'/releases')
  const archived=await run('archive',(await list()).games)
  expect(archived.games[0]).toMatchObject({archivedAt:expect.any(Number),live,plays:1})
  expect((await request(link,undefined,null)).status).toBe(200)
  expect((await read<{games:unknown[]}>('/api/explore',undefined,null)).games).toHaveLength(visibility==='public'?1:0)
  const {games,trash}=await run('trash',archived.games)
  expect(games).toHaveLength(0)
  expect(trash).toHaveLength(1)
  expect(trash[0]).toMatchObject({id,title:draft.title,version:1,plays:1})
  expect(trash[0].expiresAt-trash[0].trashedAt).toBe(30*day)
  expect(trash[0]).not.toHaveProperty('prompt')
  expect(await read(root)).toEqual({games:[]})
  for(const suffix of ['','/history','/releases'])expect((await request(path+suffix)).status).toBe(404)
  expect((await request('/test/snapshot',{id,version:1})).status).toBe(404)
  expect((await request(path,{draft,version:1})).status).toBe(404)
  expect((await request(path+'/publish',{version:1,visibility})).status).toBe(404)
  expect((await request(link,undefined,null)).status).toBe(404)
  expect((await request(link,{round:crypto.randomUUID()},null)).status).toBe(404)
  expect(await read('/test/resolve',{slug})).toBeNull()
  expect(await read('/api/explore',undefined,null)).toEqual({games:[]})
  const restored=await run('restore',trash)
  expect(restored.trash).toHaveLength(0)
  expect(restored.games[0]).toMatchObject({id,title:draft.title,archivedAt:null,live:null,plays:1})
  expect(await read(path+'/releases')).toEqual(original)
  expect((await request(link,undefined,null)).status).toBe(404)
  expect(await read('/api/explore',undefined,null)).toEqual({games:[]})
  const next=await project(path+'/publish',{version:restored.games[0].version,visibility,expectedRelease:null})
  expect((await request('/api'+next.live!.path,undefined,null)).status).toBe(200)
})

async function clubFixture(offset=0){
  const f=fixture()
  const {id}=await f.create()
  const path=root+'/'+id
  const {live}=await f.project(path+'/publish',{version:1,visibility:'public'})
  const slug=live!.path.slice(6)
  await f.read(root+'/exchange',{action:'list',id,version:1,kind:'pass',license:true,price:100})
  const {token,game}=await f.read<{token:string;game:string}>('/test/club',{id,slug,action:'checkout',now:Date.now()+offset},'owl')
  const state=(state:string)=>f.read('/test/club-event',{action:'state',state,token,game,customer:'cus_Club',
    subscription:'sub_Club',stamp:1,expires:Date.now()+day,destination:'acct_Creator'})
  const hide=async()=>{
    const {offers}=await f.read<{offers:{id:string}[]}>(root+'/exchange',{action:'browse'})
    return f.read(root+'/exchange',{action:'hide',id:offers[0].id})
  }
  return {...f,id,path,slug,game,token,state,hide}
}

test.each([false,true])('pending Club checkouts protect accounts and the link until expiry (issued and delayed: %s)',async issued=>{
  const {create,list,status,request,path,id,token,game,read,project}=await clubFixture(issued?-2*3600000:0)
  if(issued)await read('/test/club-confirm',{token,session:'cs_test_Pending'})
  await create('Different game')
  const initial=await list()
  const targets=initial.games.map(target).sort((a,b)=>Number(a.id===id)-Number(b.id===id))
  for(const user of ['fox','owl'])expect(await read('/test/club-open',{},user)).toBe(true)
  expect((await request(path+'/unpublish',{version:1})).status).toBe(409)
  expect((await request(path+'/publish',{version:1,visibility:'unlisted'})).status).toBe(409)
  expect(await status({action:'trash',targets})).toBe(409)
  expect(await list()).toEqual(initial)
  await read('/test/club-event',{action:'expire',token,game,session:'cs_test_Pending'})
  for(const user of ['fox','owl'])expect(await read('/test/club-open',{},user)).toBe(false)
  expect((await project(path+'/unpublish',{version:1})).live).toBeNull()
})

test('delisting a pass preserves the shop and public link until the existing Club subscription ends',async()=>{
  const {list,status,request,path,id,slug,read,state,hide,run}=await clubFixture()
  await state('active')
  await hide()
  expect(await read('/api/play/'+slug,undefined,null)).toMatchObject({game:{shopEnabled:true}})
  expect(await read('/test/club',{id,slug,action:'portal'},'owl')).toMatchObject({customer:'cus_Club'})
  expect((await request(path+'/unpublish',{version:1})).status).toBe(409)
  const {games}=await list()
  expect(await status({action:'trash',targets:games.map(target)})).toBe(409)
  await state('deleted')
  expect((await read<{game:object}>('/api/play/'+slug,undefined,null)).game).not.toHaveProperty('shopEnabled')
  expect((await run('trash',games)).trash).toHaveLength(1)
})

test('a late subscription on a trashed game prevents permanent deletion and scheduled purge',async()=>{
  const {read,run,list,status,state,id}=await clubFixture(-2*3600000)
  const {trash}=await run('trash',(await list()).games)
  await state('inactive')
  expect(await status({action:'delete',targets:trash.map(target),confirm:'DELETE'})).toBe(409)
  expect(await read('/test/next')).toBeNull()
  await read('/test/purge',{now:trash[0].expiresAt})
  expect(await read('/test/rows',{id})).toMatchObject({projects:1})
  await state('deleted')
  expect(await read('/test/next')).toBe(trash[0].expiresAt)
  await read('/test/purge',{now:trash[0].expiresAt})
  expect(await read('/test/rows',{id})).toEqual(empty)
})

test('permanent deletion requires current trash entries, ownership and exact confirmation',async () => {
  const {create,list,project,run,status,read}=fixture()
  const {id}=await create()
  const {live}=await project(root+'/'+id+'/publish',{version:1,visibility:'public'})
  await read('/api'+live!.path,{round:crypto.randomUUID()},null)
  await create('Another')
  const {games}=await list()
  expect(await status({action:'delete',targets:games.map(target),confirm:'DELETE'})).toBe(409)
  const deleted=await run('trash',games)
  const targets=deleted.trash.map(target)
  for(const confirm of [undefined,'delete','DELETE '])expect(await status({action:'delete',targets,confirm})).toBe(400)
  expect(await status({action:'delete',targets,confirm:'DELETE'},'owl')).toBe(404)
  expect(await list()).toEqual(deleted)
  const changed=await run('restore',[deleted.trash[1]])
  expect(await status({action:'delete',targets,confirm:'DELETE'})).toBe(409)
  expect(await list()).toEqual(changed)
  const retrash=await run('trash',changed.games)
  expect(await status({action:'delete',targets,confirm:'DELETE'})).toBe(409)
  expect(await run('delete',retrash.trash,{confirm:'DELETE'})).toEqual({games:[],trash:[]})
  for(const item of games)expect(await read('/test/rows',{id:item.id})).toEqual(empty)
  expect(await status({action:'restore',targets})).toBe(404)
})

test('expiry removes only games still in the trash at the 30-day boundary and is idempotent',async () => {
  const {create,project,list,run,read}=fixture()
  const expired=await create('Expire this')
  await project(root+'/'+expired.id+'/publish',{version:1,visibility:'unlisted'})
  const retained=await create('Restored')
  const {trash}=await run('trash',(await list()).games)
  const deadline=trash.find(g=>g.id===expired.id)!.expiresAt
  await run('restore',trash.filter(g=>g.id===retained.id))
  await create('Later game','owl')
  const {trash:other}=await read<GameCollection>(manage,{action:'trash',targets:(await list('owl')).games.map(target)},'owl')
  expect(await read('/test/next')).toBe(deadline)
  await read('/test/purge',{now:deadline-1})
  expect(await read('/test/rows',{id:expired.id})).toMatchObject({projects:1,revisions:1,game_releases:1,game_identities:1})
  await read('/test/purge',{now:deadline})
  expect(await read('/test/next')).toBe(other[0].expiresAt>deadline?other[0].expiresAt:null)
  await read('/test/purge',{now:other[0].expiresAt})
  await read('/test/purge',{now:other[0].expiresAt+1})
  expect(await read('/test/next')).toBeNull()
  expect(await read('/test/rows',{id:expired.id})).toEqual(empty)
  expect(await list()).toMatchObject({games:[{id:retained.id}],trash:[]})
})

test('trash frees a slot, archive consumes one and restoring a batch respects the 50-game limit',async () => {
  const {request,create,list,run,status}=fixture()
  for(let i=0;i<50;i++)await create('Game '+i)
  const archived=await run('archive',(await list()).games)
  expect(archived.games).toHaveLength(50)
  expect((await request(root,{draft})).status).toBe(409)
  expect(await status({action:'duplicate',targets:[target(archived.games[0])]})).toBe(409)
  const {trash}=await run('trash',archived.games.slice(0,2))
  await create('Freed slot')
  expect(await status({action:'restore',targets:trash.map(target)})).toBe(409)
  expect((await list()).trash).toHaveLength(2)
  expect((await run('restore',[trash[0]])).games).toHaveLength(50)
  expect((await request(root,{draft})).status).toBe(409)
},15000)
