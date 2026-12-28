import { buildSync } from 'esbuild'
import { createHash } from 'node:crypto'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { checkpoint } from '../../src/game/checkpoint'
import { baseConfig, createRun, step } from '../../src/game/engine'
import type { PlayerIdentity, PlaySave } from '../../src/progress'
import type { GameCollection, Project, ReleaseIdentity } from '../../src/projects'
import type { ReviewPage } from '../../src/reviewTypes'
import { spaceSample } from '../../src/game2d/samples'
import { createWorld, tickWorld, FRAME_RATE } from '../../src/game2d/rules'
import { campaignStages } from '../../src/game2d/stages'
import { stageMoves } from '../../src/game2d/stage-playtest'
import { WORLD_INPUTS, checkpointUpdate, verifyWorld } from '../../src/game2d/resume'
import { expandPlatformer } from '../platformer'
import site from './site'

// Ephemeral SQLite and a distinct Durable Object per test. Exercise the complete
// account handler, including the runtime's password verifier and real session cookies.
let mf: Miniflare
beforeAll(async () => {
  const script = buildSync({
    bundle: true, write: false, format: 'esm', platform: 'browser', external: ['node:crypto'],
    stdin: { resolveDir: process.cwd(), contents: `
      import { StudioStore } from './server/staging/accounts'
      import { getIssues } from './server/staging/gameIssues'
      // Only this test bundle can simulate elapsed play time or read the private queue directly.
      export class TestAccounts extends StudioStore {
        constructor(state, env) { super(state, env); this.db = state.storage.sql }
        async fetch(req) {
          const path = new URL(req.url).pathname
          if(path==='/test/catalog'){
            const {id}=await req.json()
            // Fill the entire recent feed with newer releases in one local transaction.
            this.db.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<101) "+
              "INSERT INTO projects(id,owner,version,updated,slug,visibility,live_version,published) "+
              "SELECT 'seed-'||i,'other_'||(i%3),1,updated,'new-'||i,'public',1,published+i FROM n,projects WHERE id=?",id)
            this.db.exec("INSERT INTO revisions SELECT id,1,contents FROM projects,revisions WHERE project=? AND id LIKE 'seed-%'",id)
            this.db.exec("INSERT INTO game_identities SELECT id,'game-'||id FROM projects WHERE id LIKE 'seed-%'")
            this.db.exec("INSERT INTO game_releases SELECT p.id,g.number,1,p.published,'public','',null,g.compatibility,g.engine,g.schema_version,1 "+
              "FROM projects p,game_releases g WHERE p.id LIKE 'seed-%' AND g.project=?",id)
            this.db.exec("INSERT INTO blocked_games VALUES('seed-101','public',1)")
            return Response.json({})
          }
          if(path==='/test/plans'){
            this.env={...this.env,STRIPE_TEST_SECRET:'sk_test_mock',STUDIO_TEST_SIGNING:'whsec_mock',
              STRIPE_TEST_CATALOG:JSON.stringify({account:'acct_1Uq2AvLge6NvuMZy',portal:'bpc_test',
                prices:{pro:'price_pro',studio:'price_studio',creator:'price_creator',pack:'price_pack'}})}
            const all=this.db.exec('SELECT game_id FROM game_identities').toArray()
            this.env.STRIPE_TEST_DESTINATIONS=JSON.stringify(Object.fromEntries(all.map(g=>[g.game_id,'acct_creator'])))
            this.db.exec('UPDATE ai_policy SET allowance=1,daily=100000,monthly=3000000')
            return Response.json({})
          }
          if (path === '/test/mode') {
            const {mode,suspend,paused}=await req.json()
            this.env={...this.env,STAGING_TEST_MODE:mode}
            this.db.exec('UPDATE ai_policy SET allowance=0, daily=1, monthly=1, paused=?',Number(!!paused))
            if(suspend) this.db.exec('INSERT INTO user_limits(username,suspended) VALUES(?,1)',suspend)
            return Response.json({})
          }
          if (path === '/test/age') {
            const { seconds } = await req.json()
            this.db.exec('UPDATE review_rounds SET started=started-?,expires=expires-?', seconds * 1000, seconds * 1000)
            return Response.json({ ok: true })
          }
          if (path === '/test/issues') return Response.json(getIssues(this.db))
          if (path === '/test/trash') {
            const {id,seed,expire}=await req.json()
            if(seed){
              this.db.exec("INSERT INTO studio_chats(id,owner,request) SELECT id,owner,'test' FROM projects WHERE id=?",id)
              this.db.exec("INSERT INTO studio_turns VALUES(?,0,'discuss',1,'private idea','private answer')",id)
              this.db.exec("INSERT INTO guide_chats(player,project,guide,cursor,turns) SELECT owner,id,1,'cursor','[]' FROM projects WHERE id=?",id)
            }
            const scheduled=await this.state.storage.getAlarm()
            if(expire){
              this.db.exec('UPDATE project_lifecycle SET trashed_at=trashed_at-? WHERE project=?',30*86400000,id)
              await super.alarm()
            }
            const counts={}
            for(const table of ['studio_chats','studio_turns','guide_chats','game_reviews','player_saves','player_library','projects','revisions']){
              counts[table]=this.db.exec('SELECT count(*) AS n FROM '+table).one().n
            }
            return Response.json({scheduled,counts})
          }
          return super.fetch(req)
        }
      }
      export default { fetch: (req, env) => env.STUDIO.getByName(new URL(req.url).hostname).fetch(req) }
    ` },
  }).outputFiles[0].text
  mf = new Miniflare(convertV4MiniflareOptions({
    cf: false, modules: true, script, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { STUDIO: { className: 'TestAccounts', useSQLite: true, unsafeUniqueKey: 'acct' } },
  }))
  await mf.ready
}, 30000)
afterAll(async () => { await mf?.dispose() })

const account = (username: string) => ({ username, password: crypto.randomUUID() })
const progressPath = 'player/progress/rooftop-rush'
type Slot = { player: PlayerIdentity; release: ReleaseIdentity; save: PlaySave | null; incompatible: boolean }
function packet({ player, release, save }: Slot, ticks = 80) {
  const run = createRun()
  for (let i = 0; i < ticks; i++) step(run)
  return {
    playerId: player.id, gameId: release.gameId, compatibility: release.compatibility,
    revision: save?.revision ?? 0, round: crypto.randomUUID(), checkpoint: checkpoint(run),
  }
}

test('only signed-in, unsuspended creators can start Connect or access payout and refund operations',async()=>{
  const {send,signIn}=fixture()
  const user=await signIn(account('bank_creator'))
  const player=await signIn(account('bank_player'),'player/signup')
  const actions=['games/connect','games/payouts','games/refund']
  for(const path of actions)expect((await send(path,{action:'status'},user)).status).toBe(503)
  await send('/test/plans',{})
  for(const path of actions){
    expect((await send(path,{action:'status'},player)).status).toBe(403)
    expect((await send(path,{action:'status'})).status).toBe(403)
  }
  expect((await send('games/connect',{action:'status'},user)).status).toBe(200)
  expect((await send('games/payouts',{action:'status'},user)).status).toBe(200)
  expect((await send('games/connect',{action:'start',account:'acct_other'},user)).status).toBe(400)
  await send('/test/mode',{mode:'open',suspend:'bank_creator'})
  for(const path of actions)expect((await send(path,{action:'status'},user)).status).toBe(403)
})

test('plan preview, duplicate purchase events, spend, failure, refunds and private sessions',async()=>{
  const {send,signIn}=fixture()
  const user=await signIn(account('studio_buyer'))
  const guest=await signIn(account('plans_player'),'player/signup')
  const path='creator/plans'
  const buy={action:'checkout',sku:'pack'}
  const state=()=>send(path,{action:'status'},user).then(r=>r.json())
  expect((await send(path,buy,guest)).status).toBe(401)
  expect((await send(path,buy,user)).status).toBe(503)
  await send('/test/mode',{mode:'open'})
  expect((await send(path,buy,user)).status).toBe(200)
  expect(await state()).toMatchObject({credits:10,mode:'preview',unlimited:true})
  await send('/test/mode',{mode:'closed'})
  await send('/test/plans',{})
  expect(await state()).toMatchObject({credits:0,mode:'test'})
  const {token}=await (await send(path,buy,user)).json() as {token:string}
  const receipt={token,sku:'pack',receipt:'cs_test_one',customer:'cus_1',payment:'pi_1',at:Date.now(),expires:Number.MAX_SAFE_INTEGER,amount:499}
  const event=(b:object)=>send('/internal/studio-receipt',b)
  expect((await event({...receipt,amount:1})).status).toBe(400)
  expect((await event(receipt)).status).toBe(200)
  expect((await event(receipt)).status).toBe(200)
  expect(await state()).toMatchObject({credits:10,canManage:true})
  for(const [success,left] of [[true,10],[false,10],[true,9]] as const){
    const id=crypto.randomUUID()
    expect((await send('/internal/reserve',{id},user)).status).toBe(200)
    expect((await send('/internal/settle',{id,success,usage:{inputTokens:200,cachedTokens:0,outputTokens:80}},user)).status).toBe(200)
    expect(await state()).toMatchObject({credits:left})
  }
  expect((await event({action:'reverse',reference:'pi_1'})).status).toBe(200)
  expect(await state()).toMatchObject({credits:0})
  expect((await send('/internal/reserve',{id:crypto.randomUUID()},user)).status).toBe(429)
},15000)

test('parallel views, overlapping rollouts and redeploys preserve one shared app history',async()=>{
  const {send}=fixture()
  const live=(target:'site'|'ai',n:number)=>({
    target,id:crypto.randomUUID(),ref:crypto.randomUUID(),date:new Date(Date.UTC(2026,11,24,0,n)).toISOString(),
    notes:['Released '+target],areas:{'Studio chat':'a'.repeat(64)},
  })
  const visit=async(...active:ReturnType<typeof live>[])=>{
    const res=await send('/internal/app-releases',{active})
    expect(res.status).toBe(200)
    return (await res.json() as {releases:{version:string;target:string;changes:string[]}[]}).releases
  }
  const site=live('site',1),ai=live('ai',2)
  const parallel=await Promise.all(Array.from({length:6},()=>visit(ai,site)))
  for(const rows of parallel){
    expect(rows.map(r=>r.version)).toEqual(['0.1.2','0.1.1','0.1.0'])
    expect(rows[1]).toMatchObject({target:'site',changes:site.notes})
    expect(rows[0]).toMatchObject({target:'ai',changes:ai.notes})
    expect(JSON.stringify(rows)).not.toContain(site.id)
    expect(JSON.stringify(rows)).not.toContain(site.areas['Studio chat'])
  }
  const next={...live('site',3),notes:[],areas:{'Studio chat':'b'.repeat(64)}}
  const history=await visit(next,ai)
  expect(history[0]).toMatchObject({version:'0.1.3',changes:['Updated Studio chat.']})
  expect(await visit(site,ai)).toEqual(history)
  expect(await visit(live('site',0))).toEqual(history)
  const same=await visit({...next,...live('site',4),areas:next.areas,notes:[]})
  expect(same[0].changes[0]).toContain('unchanged')
  const inherited=await visit({...live('ai',5),ref:ai.ref})
  expect(inherited[0]).toMatchObject({version:'0.1.5',target:'ai'})
  expect(inherited[0].changes).not.toEqual(ai.notes)
  expect(inherited[0]).not.toHaveProperty('ref')
  expect(await visit()).toEqual(inherited)
})

function fixture() {
  const origin = 'https://' + crypto.randomUUID() + '.invalid/api/'
  const send = (path: string, body?: object, cookie = '', visitor = '192.0.2.1') => mf.dispatchFetch(new URL(path, origin), {
    headers: { 'Content-Type': 'application/json', 'X-Visitor': visitor, Cookie: cookie },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
  })
  const signIn = async (credentials: ReturnType<typeof account>, path = 'signup', current = '') => {
    const response = await send(path, credentials, current)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ username: credentials.username.trim().toLowerCase() })
    const cookie = response.headers.get('Set-Cookie')!
    expect(cookie).toMatch(/^__Host-jotcade=[a-f0-9]{64};/)
    expect(cookie.split('; ')).toEqual(expect.arrayContaining([
      'Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=604800',
    ]))
    expect(cookie).not.toMatch(/domain=/i)
    return cookie.split(';')[0]
  }
  const session = async (cookie: string) => (await send('session', undefined, cookie)).json()
  const readSlot = async (cookie: string, path = progressPath) => {
    const response = await send(path, undefined, cookie)
    expect(response.status).toBe(200)
    const slot = await response.json() as Slot
    expect(slot.player).toBeTruthy()
    expect(slot.release).toBeTruthy()
    return slot
  }
  return { send, signIn, session, readSlot }
}

const reviewPath = 'reviews/rooftop-rush'

test('Developer checkpoints are private, revision-guarded and committed with the draft',async()=>{
  const {send,signIn}=fixture()
  const owner=await signIn(account('dev_owner')),other=await signIn(account('dev_other'))
  const draft={title:'Quartz',description:'Jump!',config:baseConfig,prompt:'Game idea'}
  const development={revision:0,version:1,brief:'Private strategy',steps:[{prompt:'Jump',test:'draw',version:1,evidence:'drawn'}]}
  const {game}=await (await send('games',{draft,development},owner)).json() as {game:Project}
  const path='games/'+game.id,endpoint=path+'/development'
  expect(await (await send(endpoint,undefined,owner)).json()).toEqual({...development,revision:1})
  expect((await send(endpoint,undefined,other)).status).toBe(404)
  expect((await send(endpoint,development,other)).status).toBe(404)
  expect((await send(endpoint,development,owner)).status).toBe(409)
  expect((await send(endpoint,{...development,revision:1,version:3},owner)).status).toBe(409)
  expect((await send(endpoint,{...development,revision:1,secret:'x'},owner)).status).toBe(400)
  const next={...development,version:2,steps:[...development.steps,{prompt:'Collect',test:'win',version:2,evidence:'won'}]}
  expect((await send(path,{draft,version:1,development:next},owner)).status).toBe(409)
  expect((await (await send(path,undefined,owner)).json() as {game:Project}).game.version).toBe(1)
  expect((await send(path,{draft,version:1,development:{...next,revision:1}},owner)).status).toBe(200)
  expect(await (await send(endpoint,undefined,owner)).json()).toEqual({...next,revision:2})
  const published=await (await send(path+'/publish',{visibility:'public',version:2},owner)).json() as {game:Project}
  for(const url of [path,path+'/history',path+'/releases','play/'+published.game.live!.path.slice(6)]){
    const result=await send(url,undefined,owner)
    expect(result.status).toBe(200)
    expect(await result.text()).not.toContain(next.brief)
  }
  await send('/test/mode',{mode:'open',suspend:'dev_owner'})
  expect((await send(endpoint,undefined,owner)).status).toBe(403)
},20000)

test('Director notes stay owner-only, reject stale edits and never enter a release or remix',async()=>{
  const {send,signIn}=fixture()
  const owner=await signIn(account('director_owner'))
  const other=await signIn(account('director_guest'))
  const player=await signIn(account('director_player'),'player/signup')
  const draft={title:'Private run',description:'Jump!',config:baseConfig,prompt:'Game idea'}
  const {game}=await (await send('games',{draft},owner)).json() as {game:Project}
  const path='games/'+game.id,endpoint=path+'/director'
  const initial={revision:0,version:1,brief:'',steps:[]}
  const notes={...initial,brief:'Păstrează toate acoperișurile.',steps:[
    {title:'Jump again',prompt:'Allow a second jump.',test:'Press Space twice.',done:false}]}
  expect(await (await send(endpoint,undefined,owner)).json()).toEqual(initial)
  for(const [cookie,status] of [['',401],[player,401],[other,404]] as const){
    expect((await send(endpoint,undefined,cookie)).status).toBe(status)
    expect((await send(endpoint,notes,cookie)).status).toBe(status)
  }
  expect((await send(endpoint,{...notes,frame:'data:image/jpeg'},owner)).status).toBe(400)
  expect(await (await send(endpoint,notes,owner)).json()).toEqual({...notes,revision:1})
  expect((await send(endpoint,notes,owner)).status).toBe(409)
  const published=await (await send(path+'/publish',{visibility:'public',version:1},owner)).json() as {game:Project}
  const slug=published.game.live!.path.slice(6)
  for(const url of [path,path+'/history',path+'/releases','play/'+slug]){
    const result=await send(url,undefined,owner)
    expect(result.status).toBe(200)
    expect(await result.text()).not.toContain(notes.brief)
  }
  const request={slug,release:1}
  expect((await send('games/discover',{...request,action:'settings',remix:true,jam:true},owner)).status).toBe(200)
  const copy=await (await send('games/remix',request,other)).json() as {id:string}
  expect(await (await send('games/'+copy.id+'/director',undefined,other)).json()).toEqual(initial)
  expect((await send(path,{version:1,draft:{...draft,title:'Changed'}},owner)).status).toBe(200)
  expect((await send(endpoint,{...notes,revision:1},owner)).status).toBe(409)
  expect(await (await send(endpoint,undefined,owner)).json()).toEqual({...notes,revision:1})
  await send('/test/mode',{mode:'open',suspend:'director_owner'})
  expect((await send(endpoint,undefined,owner)).status).toBe(403)
},20000)

function scrollingRun() {
  const config = {
    ...expandPlatformer({kind:'platformer',title:'Giovanni in Rescue',heroName:'Giovanni',
      theme:'garden',route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',
      lives:3,seconds:60,key:'none',goal:'rescue'}),
    stages:campaignStages('garden',15).map(stage=>({...stage,seconds:90})),
  }
  const world = createWorld(config)
  let tape = ''
  const gates:number[] = []
  for (const [i,stage] of config.stages.entries()) {
    const moves = stageMoves(stage)
    // Wait before jumping to exercise a near-maximum campaign tape.
    const wait = stage.seconds*FRAME_RATE-moves.length-2
    for (let frame=-wait;frame<moves.length;frame++) {
      const mask = frame<0 ? 0 : moves[frame]
      tickWorld(world,mask)
      tape += WORLD_INPUTS[mask]
      if (world.stage!==i+1 || world.status!=='running') break
    }
    gates.push(world.tick)
  }
  expect(world.status).toBe('won')
  expect(tape.length).toBeGreaterThan(39000)
  const at = (key:string,tick=tape.length) => ({schema:2 as const,config:key,tick,tape:tape.slice(0,tick)})
  return {config,at,gates,score:world.score}
}

test('scrolling campaign replay cost is bounded by the active stage after a verified gate', () => {
  const {config,at,gates,score} = scrollingRun()
  const key = 'campaign-test'
  const checkpoint = at(key,gates[13]+30)
  const previous = verifyWorld(config,checkpoint,key)!
  expect(previous.boundary).toMatchObject({index:14,tick:gates[13]})
  const prior = {checkpoint,boundary:previous.boundary}
  const next = verifyWorld(config,at(key),key,prior)!
  expect(next.result).toMatchObject({stage:15,stageCount:15,status:'won',score})
  expect(next.replayedTicks).toBe(gates[14]-gates[13])
  expect(next.replayedTicks).toBeLessThan(gates[14]/14)
  expect(verifyWorld(config,at(key,gates[13]),key,prior)?.replayedTicks).toBe(0)
  expect(verifyWorld(config,at(key,10),key,prior)?.result).toMatchObject({stage:1,score:0})
  // Skipping levels by splicing a valid ending onto an idle run must fail.
  const forged = {...at(key),tape:'A'.repeat(gates[13])+at(key).tape.slice(gates[13])}
  expect(verifyWorld(config,forged,key,prior)).toBeNull()
})

test('large saves and reviews verify in SQLite, deltas require the exact round, prefix and revision', async () => {
  const {send,signIn,readSlot} = fixture()
  const creator = await signIn(account('world_author'))
  const user = await signIn(account('world_player'),'player/signup')
  const {config,at,gates,score} = scrollingRun()
  const draft = {title:config.title,description:config.description,config,prompt:'15 levels'}
  const created = await send('games',{draft},creator)
  expect(created.status).toBe(200)
  const id = (await created.json() as {game:Project}).game.id
  const published = await send('games/'+id+'/publish',{visibility:'public',version:1},creator)
  expect(published.status).toBe(200)
  const slug = (await published.json() as {game:Project}).game.live!.path.slice('/play/'.length)
  const path = 'player/progress/'+slug
  const reviews = 'reviews/'+slug
  const {player,release} = await readSlot(user,path)
  const {compatibility,gameId} = release
  const round = {gameId,round:crypto.randomUUID(),release:release.number}
  const join={action:'join',viewer:'world_player',slug,enabled:true}
  expect((await send('player/discover',join,user)).status).toBe(200)
  const start = await send(reviews+'/start',round,user)
  expect(start.status).toBe(200)
  const browser = user+'; '+start.headers.get('Set-Cookie')!.split(';')[0]
  const {ticket} = await start.json() as {ticket:string}
  const base = {playerId:player.id,gameId,round:round.round,compatibility}
  const checkpoint = at(compatibility,gates[14]-90)
  const first = await send(path,{...base,revision:0,checkpoint},user)
  expect(first.status).toBe(200)
  const {save} = await first.json() as {save:PlaySave}
  expect(save).toMatchObject({status:'paused',revision:1,checkpoint})
  expect(save).not.toHaveProperty('boundary')
  const goal = {...save,checkpoint:at(compatibility)}
  const update = checkpointUpdate(goal,save)
  expect(update.delta?.moves).toHaveLength(90)
  expect(checkpointUpdate(goal,null)).toEqual({checkpoint:goal.checkpoint})
  expect(checkpointUpdate({...goal,round:crypto.randomUUID()},save)).toEqual({checkpoint:goal.checkpoint})
  const request = {...base,revision:save.revision,...update}
  expect(JSON.stringify(request).length).toBeLessThan(512)
  const after = checkpoint.tick
  for (const change of [
    {round:crypto.randomUUID()}, {delta:{after:after-1,moves:'A'}}, {delta:{after,moves:'!'}},
    {delta:{after,moves:''}}, {delta:{after,moves:'A',score:999}}, {checkpoint},
    {delta:{after,moves:update.delta!.moves+'A'}},
  ]) expect((await send(path,{...request,...change},user)).status).toBe(400)
  const accepted = await send(path,request,user)
  expect(accepted.status).toBe(200)
  const receipt = await accepted.json()
  expect(receipt).toMatchObject({accepted:{status:'won',score,revision:2,percent:100}})
  expect(JSON.stringify(receipt).length).toBeLessThan(512)
  const slot = await readSlot(user,path)
  expect(slot.save).toMatchObject({checkpoint:goal.checkpoint,status:'won',score,revision:2})
  expect(slot.save).not.toHaveProperty('boundary')
  const stale = await send(path,request,user)
  expect(stale.status).toBe(409)
  expect(await stale.json()).toEqual({conflict:true,save:slot.save})
  expect((await send(path,{...request,revision:2,delta:{after:gates[14],moves:'A'}},user)).status).toBe(400)
  await send('/test/age',{seconds:Math.ceil(gates[14]/FRAME_RATE)})
  const finish = await send(reviews+'/finish',{...round,ticket,checkpoint:goal.checkpoint},browser)
  expect(finish.status).toBe(200)
  expect(await finish.json()).toMatchObject({eligibleRelease:1})
  const board=()=>send('player/discover',{action:'board',slug,daily:true}).then(r=>r.json())
  expect(await board()).toMatchObject({scores:[{username:'world_player',score}]})
  expect((await send('player/discover',{...join,enabled:false},user)).status).toBe(200)
  expect(await board()).toMatchObject({scores:[]})
},15000)

test('creator profiles and activity include older games while omitting blocked, private, unlisted and withdrawn releases',async()=>{
  const {send,signIn}=fixture()
  const author=await signIn(account('mint_maker'))
  const draft={title:'Sunset',description:'One hill',config:baseConfig,prompt:'private design notes'}
  const create=async()=>((await (await send('games',{draft},author)).json()) as {game:Project}).game.id
  const id=await create()
  const {game}=await (await send('games/'+id+'/publish',{visibility:'public',version:1},author)).json() as {game:Project}
  const slug=game.live!.path.slice(6)
  const feed=(creator?:string)=>send('player/discover',{action:'feed',creator}).then(r=>r.json())
  const catalog=async(creator?:string)=>{
    const response=await send('explore'+(creator?'/'+creator:''))
    expect(response.status).toBe(200)
    return (await response.json() as {games:{slug:string;title:string}[]}).games
  }
  await create()
  expect((await send('games/'+(await create())+'/publish',{visibility:'unlisted',version:1},author)).status).toBe(200)
  expect((await send('/test/catalog',{id})).status).toBe(200)
  const recent=await catalog()
  expect(recent).toHaveLength(100)
  expect(recent.map(g=>g.slug)).not.toContain(slug)
  expect(recent.map(g=>g.slug)).not.toContain('new-101')
  expect(JSON.stringify(await feed())).not.toContain(slug)
  const older=await catalog('mint_maker')
  expect(older).toMatchObject([{slug,title:'Sunset'}])
  expect(older[0]).not.toHaveProperty('prompt')
  expect(await feed('mint_maker')).toMatchObject({authors:{mint_maker:0},releases:[{slug}]})
  expect(await catalog('unknown_handle')).toEqual([])
  expect(await feed('unknown_handle')).toMatchObject({authors:{},releases:[]})
  expect((await send('player/discover',{action:'feed',creator:'bad/input'})).status).toBe(400)
  expect((await send('games/'+id+'/unpublish',{version:1},author)).status).toBe(200)
  expect(await catalog('mint_maker')).toEqual([])
  expect(await feed('mint_maker')).toMatchObject({authors:{},releases:[]})
},15000)

test('discovery, following and credited remix are scoped to live releases and creator sessions',async()=>{
  const {send,signIn}=fixture()
  const author=await signIn(account('mint_maker')),other=await signIn(account('new_maker'))
  const draft={title:'Sunset',description:'One hill',config:baseConfig,prompt:'private design notes'}
  const {game:{id}}=await (await send('games',{draft},author)).json() as {game:Project}
  const {game}=await (await send('games/'+id+'/publish',{visibility:'public',version:1},author)).json() as {game:Project}
  const slug=game.live!.path.slice(6)
  const request={slug,release:1},settings={...request,action:'settings',remix:true,jam:true}
  expect((await send('games/remix',request,other)).status).toBe(409)
  expect((await send('games/discover',settings,other)).status).toBe(403)
  expect((await send('player/discover',settings,author)).status).toBe(403)
  expect((await send('games/discover',settings,author)).status).toBe(200)
  expect((await send('player/discover',{action:'follow',slug,owner:'mint_maker',enabled:true},other)).status).toBe(200)
  const feed=await (await send('player/discover',{action:'feed'},other)).json() as {today:string; ranked:Record<string,number>}
  const gallery=['rooftop-rush','pulse-patrol','petal-post','pearlbound']
  expect(gallery).toContain(feed.today)
  expect(Object.keys(feed.ranked).sort()).toEqual([...gallery,slug].sort())
  expect(feed).toMatchObject({following:['mint_maker'],authors:{mint_maker:1},releases:[{slug,remix:true,jam:true}]})
  expect(JSON.stringify(feed)).not.toContain(draft.prompt)
  const enable={action:'configure',slug,release:1,enabled:true}
  expect((await send('player/sponsors',enable,author)).status).toBe(403)
  expect((await send('games/sponsors',enable,other)).status).toBe(403)
  expect((await send('games/sponsors',enable,author)).status).toBe(200)
  const book={action:'book',slug,viewer:'new_maker'}
  expect((await send('player/sponsors',book,other)).status).toBe(403)
  await send('/test/plans',{})
  const order=await (await send('player/sponsors',book,other)).json() as {token:string}
  expect(order).toMatchObject({action:'sponsor',destination:'acct_creator'})
  const paid={action:'sponsor',at:Date.now(),payment:'pi_2',token:order.token,amount:2500,destination:'acct_creator',transfer:'tr_2'}
  for(let i=0;i<2;i++)expect((await send('/internal/studio-receipt',paid)).status).toBe(200)
  const sales=()=>send('games/sponsors',{action:'earnings'},author).then(r=>r.json())
  expect(await sales()).toMatchObject({mode:'test',rows:[{gross:2500,creator:2000,platform:500}]})
  expect(await (await send('player/sponsors',{action:'status',slug})).json()).toMatchObject({active:'new_maker'})
  await send('/internal/studio-receipt',{action:'reverse',reference:'pi_2'})
  expect((await send('/internal/studio-receipt',paid)).status).toBe(200)
  expect(await sales()).toMatchObject({rows:[]})
  const next=await (await send('player/sponsors',book,other)).json() as {token:string}
  expect(next.token).not.toBe(order.token)
  await send('/internal/studio-receipt',{action:'reverse',reference:'pi_3'})
  expect((await send('/internal/studio-receipt',{...paid,token:next.token,payment:'pi_3',transfer:'tr_3'})).status).toBe(200)
  expect(await sales()).toMatchObject({rows:[]})
  expect(await (await send('player/sponsors',{action:'status',slug})).json()).toMatchObject({active:null})
  const copy=await (await send('games/remix',request,other)).json() as {id:string}
  const result=await (await send('games/'+copy.id,undefined,other)).json()
  expect(result).toMatchObject({game:{prompt:'',live:null,version:1}})
  const published=await (await send('games/'+copy.id+'/publish',{visibility:'public',version:1},other)).json() as {game:Project}
  const play=()=>send(published.game.live!.path.slice(1)).then(r=>r.json())
  expect(await play()).toMatchObject({game:{origin:{owner:'mint_maker',slug,release:1}}})
  expect((await send('games/'+id+'/unpublish',{version:1},author)).status).toBe(200)
  expect((await send('games/remix',request,other)).status).toBe(409)
  expect(await play()).not.toHaveProperty('game.origin')
},15000)

// Exercise the public site controller and an actual StudioStore. Only the
// private AI binding is a fixture so these requests never leave the test.
function chatFixture(mode?:string) {
  const {send,signIn}=fixture()
  const origin='https://staging.jotcade.com'
  const calls:unknown[]=[]
  const reply='Try using arrow keys to steer.'
  const env={
    STAGING_TEST_MODE:mode,
    STAGING_LOGIN:JSON.stringify({digest:createHash('sha256').update('fixture:local').digest('hex'),expiresAt:Date.now()+60000}),
    ASSETS:{fetch:async()=>new Response(null,{status:404})},
    STUDIO:{getByName:()=>({fetch:async(req:Request)=>{
      const response=await send(new URL(req.url).pathname,req.method==='POST'?await req.json():undefined,
        req.headers.get('cookie')??'')
      return new Response(await response.text(),{status:response.status})
    }})},
    GENERATOR:{fetch:async(req:Request)=>{
      if (req.method==='GET') return Response.json({enabled:true,remaining:19})
      expect([...req.headers.keys()].sort()).toEqual(['content-type','idempotency-key'])
      const request=await req.json() as {prompt:string;chat:{action:string;search?:boolean};base?:{config:unknown}}
      calls.push(request)
      if(request.chat.search)return Response.json({
        reply:'Try lanterns [1]',remaining:19,
        citations:[{title:'Design notes',url:'https://example.org/design',start:13,end:16}],
        suggestions:[{label:'Beacon',prompt:'Place a beacon at the exit.'}],
      },{headers:{'X-Jotcade-Metering':JSON.stringify({inputTokens:1000,outputTokens:100,cachedTokens:200,webSearchCalls:1})}})
      const failure=request.prompt==='fail'
      const output=failure ? {error:'PRIVATE_PROVIDER_ERROR'} :
        request.chat.action==='discuss'? {reply:request.prompt==='long'?'星'.repeat(1000):reply} :
          {config:request.base?.config??spaceSample}
      return Response.json({...output,remaining:19},{status:failure?422:200,headers:{
        ...(failure ? {'X-Jotcade-Issue':'rules'} : {}),
        'X-Jotcade-Metering':JSON.stringify({inputTokens:1000,outputTokens:100,cachedTokens:200}),
      }})
    }},
  }
  const request=(cookie:string,path:string,body?:object,id:string=crypto.randomUUID())=>site.fetch(
    new Request(origin+'/api/'+path,{
      headers:{cookie,origin,authorization:'Basic '+btoa('fixture:local'),'Content-Type':'application/json','Idempotency-Key':id},
      ...(body && {method:'POST',body:JSON.stringify(body)}),
    }),env)
  return {signIn,send,calls,reply,request}
}

test('Studio discussions, builds and saved edits use an owner-only thread and authoritative history',async()=>{
  const {signIn,request,calls,reply}=chatFixture()
  const credentials=account('chat_owner')
  const owner=await signIn(credentials)
  const other=await signIn(account('chat_other'))
  const player=await signIn(account('chat_player'),'player/signup')
  const thread=crypto.randomUUID()
  const path='studio-chat/'+thread
  const prompt='Private discussion about steering'
  const chat={action:'discuss',thread,after:0}
  const first={prompt,chat}
  expect((await request('',path)).status).toBe(401)
  expect((await request(player,path)).status).toBe(401)
  expect((await request(player,'preview',first)).status).toBe(401)
  expect((await request(owner,path,{})).status).toBe(405)
  expect(await (await request(owner,path)).json()).toEqual({messages:[]})
  const id=crypto.randomUUID()
  const answer=await request(owner,'preview',first,id)
  const messages=[{role:'user',action:'discuss',text:prompt},{role:'assistant',action:'discuss',text:reply}]
  expect(await answer.json()).toEqual({messages,reply,personalRemaining:5,remaining:19,receipt:{tokens:1100,costMicros:1065}})
  expect(calls).toEqual([{prompt,chat:{action:'discuss',history:[]}}])
  expect((await request(owner,'preview',first)).status).toBe(409)
  expect((await request(other,'preview',first)).status).toBe(404)
  expect((await request(other,path)).status).toBe(404)
  const next={prompt:'Build it',mode:'world',chat:{thread,after:2,action:'build'}}
  expect((await request(owner,'preview',next,id)).status).toBe(409)
  const failed=await request(owner,'preview',{...next,prompt:'fail'})
  expect(failed.status).toBe(422)
  const failure=await failed.json()
  expect(failure).toMatchObject({code:'rules',personalRemaining:5,remaining:19,receipt:{tokens:1100,costMicros:1065}})
  expect(JSON.stringify(failure)).not.toContain('PRIVATE_PROVIDER_ERROR')
  expect(await (await request(owner,path)).json()).toEqual({messages})
  const created=await (await request(owner,'preview',next)).json()
  expect(created).toMatchObject({config:spaceSample,personalRemaining:4,messages:[...messages,
    {role:'user',action:'build',text:'Build it'},{role:'assistant',action:'build'}]})
  expect(calls).toHaveLength(3)
  expect(calls.at(-1)).toEqual({prompt:'Build it',mode:'world',chat:{action:'build',
    history:messages.map(({role,text})=>({role,text}))}})
  const draft={title:'Test',description:'Public',config:spaceSample,prompt:'Private draft prompt'}
  const save={draft,chatThread:thread}
  expect((await request(other,'games',save)).status).toBe(404)
  expect((await request(owner,'games',{...save,draft:{}})).status).toBe(400)
  const {game}=await (await request(owner,'games',save)).json() as {game:Project}
  expect((await request(owner,'games',save)).status).toBe(409)
  expect((await request(owner,'games',{...save,chatThread:game.id})).status).toBe(404)
  expect(await (await request(owner,path)).json()).toEqual({projectId:game.id,messages:created.messages})
  expect((await request(owner,'preview',first)).status).toBe(409)
  expect(calls).toHaveLength(3)
  expect((await request(other,'studio-chat/'+game.id)).status).toBe(404)
  const edit={projectId:game.id,version:1,prompt:'What if I add shields?',chat:{...chat,thread:game.id,after:4}}
  expect((await request(owner,'preview',{...edit,version:2})).status).toBe(409)
  expect((await request(owner,'preview',{prompt:'Missing project',chat:edit.chat})).status).toBe(400)
  expect((await request(other,'preview',edit)).status).toBe(404)
  const discussed=await (await request(owner,'preview',edit)).json() as {messages:unknown[];personalRemaining:number}
  expect(discussed.personalRemaining).toBe(4)
  expect(discussed.messages).toHaveLength(6)
  expect(discussed.messages.slice(4)).toEqual([
    {role:'user',action:'discuss',text:edit.prompt,version:1},{role:'assistant',action:'discuss',text:reply,version:1},
  ])
  expect(calls).toHaveLength(4)
  expect(calls.at(-1)).toMatchObject({base:{config:spaceSample,art:null}})
  expect(JSON.stringify(calls)).not.toContain('Private draft prompt')
  expect(JSON.stringify(calls)).not.toContain(game.id)
  const published=await (await request(owner,'games/'+game.id+'/publish',{version:1,visibility:'public'})).json() as {game:Project}
  for(const path of [published.game.live!.path.slice(1),'explore','games/'+game.id+'/history']) {
    const result=await request(path.startsWith('games')?owner:'',path)
    expect(result.status).toBe(200)
    expect(await result.text()).not.toContain(prompt)
  }
  expect((await request(owner,'account/delete',{password:credentials.password})).status).toBe(200)
  const replacement=await signIn(credentials)
  expect(await (await request(replacement,'studio-chat/'+game.id)).json()).toEqual({messages:[]})
},20000)

test('a Studio lookup is opted into automatically, manually or explicitly disabled before reserving',async()=>{
  const {request,signIn,send,calls}=chatFixture('open')
  await send('/test/mode',{mode:'open'})
  const owner=await signIn(account('research_flow'))
  const action='discuss'
  const prompt='Fă un research pe net pentru un joc de platforme.'
  for(const [asked,lookup] of [[undefined,true],[true,true],[false,false]] as const){
    const thread=crypto.randomUUID()
    const response=await request(owner,'preview',{
      prompt:asked===true?'Any ideas?':prompt,chat:{thread,after:0,action,search:asked},
      ...(asked===true?{dimension:'creative'}:{}),
    })
    expect(response.status).toBe(200)
    const data=await response.json() as {messages:unknown[];receipt:{costMicros:number}}
    expect(data.receipt.costMicros).toBe(lookup?11065:1065)
    expect((calls.at(-1) as {chat:unknown}).chat).toEqual({action,history:[],...(lookup?{search:true}:{})})
    if(lookup)expect(data.messages[1]).toMatchObject({suggestions:[{label:'Beacon'}],citations:[{url:'https://example.org/design'}]})
    else expect(data.messages[1]).not.toHaveProperty('citations')
    const loaded=await request(owner,'studio-chat/'+thread)
    expect(await loaded.json()).toMatchObject({messages:data.messages})
  }
})

test('research links stay private across reload and first save, numbered options survive follow-up turns',async()=>{
  const {signIn,send}=fixture()
  const owner=await signIn(account('research_owner'))
  const other=await signIn(account('research_other'))
  const thread=crypto.randomUUID()
  const path='studio-chat/'+thread
  const id=crypto.randomUUID()
  const chat={thread,action:'discuss',after:0,search:true}
  const usage={inputTokens:1000,cachedTokens:200,outputTokens:100}
  const prompt='Fă research pe net pentru un platformer original.'
  const reply='Începe cu sărituri scurte. [1]'
  const suggestions=[{label:'Grădină',prompt:'Adaugă flori care te ridică.'},
    {label:'Acoperișuri',prompt:'Adaugă o cursă peste oraș, cu 3 poduri.'}]
  const citation={url:'https://example.org/platforms',title:'Design notes',start:reply.indexOf('[1]'),end:reply.length}
  const reserve=(chat:object)=>send('/internal/reserve',{id,chat},owner)
  // A discussion cannot hide its larger web hold in a smaller chat budget.
  expect((await reserve(chat)).status).toBe(429)
  await send('/test/mode',{mode:'open'})
  for(const bad of [{...chat,search:'yes'},{...chat,suggestions},{...chat,action:'build'},{...chat,action:'plan'}]){
    expect((await reserve(bad)).status).toBe(400)
  }
  expect(await (await reserve(chat)).json()).toMatchObject({chat:{action:'discuss',search:true,history:[]}})
  const settlement=await send('/internal/settle',{id,success:true,chat,prompt,reply,
    usage:{...usage,webSearchCalls:1},
    suggestions:[...suggestions,{label:'Link',prompt:'https://unexpected.example/path'}],
    citations:[citation,{...citation,url:'javascript:alert(1)'},{...citation,start:0,end:3}]},owner)
  const messages=[{role:'user',text:prompt,action:'discuss'},
    {role:'assistant',text:reply,action:'discuss',suggestions,citations:[citation]}]
  expect(await settlement.json()).toMatchObject({usage:{...usage,costMicros:11_065,webSearchCalls:1},messages})
  expect(await (await send(path,undefined,owner)).json()).toEqual({messages,cursor:2})
  expect((await send(path,undefined,other)).status).toBe(404)

  const build={action:'build',thread,after:2}
  const buildId=crypto.randomUUID()
  const next=await send('/internal/reserve',{id:buildId,chat:build,mode:'world'},owner)
  const context=await next.json() as {chat:{history:{role:string;text:string}[]}}
  expect(context.chat.history[0]).toEqual({role:'user',text:prompt})
  expect(context.chat.history[1].text).toContain('2. Acoperișuri')
  expect(context.chat.history[1].text).toContain(suggestions[1].prompt)
  expect(JSON.stringify(context.chat)).not.toMatch(/"search"|citations|example\.org|Design notes|https:/i)
  const complete=await send('/internal/settle',{id:buildId,success:true,chat:build,
    prompt:'Aleg varianta 2.',reply:'Ready',usage,suggestions,citations:[citation]},owner)
  expect((await complete.json() as {messages:unknown[]}).messages.at(-1)).toEqual({role:'assistant',text:'Ready',action:'build'})
  const draft={title:'Garden',description:'Public',config:spaceSample,prompt:'Private draft prompt'}
  const data=await (await send('games',{draft,chatThread:thread},owner)).json() as {game:Project}
  expect(JSON.stringify(data.game)).not.toMatch(/citations|Acoperișuri|example\.org/)
  const savedPath='studio-chat/'+data.game.id
  const saved=await (await send(savedPath,undefined,owner)).json() as {messages:unknown[]}
  expect(saved.messages.slice(0,2)).toEqual(messages)
  expect(await (await send(path,undefined,owner)).json()).toEqual(saved)
  expect((await send(savedPath,undefined,other)).status).toBe(404)
})

test('history is bounded in UTF-8 and stale saved-game results settle without appending messages',async()=>{
  const {signIn,request,calls,send}=chatFixture()
  const owner=await signIn(account('chat_versions'))
  const draft={title:'Draft',description:'Public',config:baseConfig,prompt:'Private'}
  const {game}=await (await request(owner,'games',{draft})).json() as {game:Project}
  const thread=game.id
  const chat={action:'discuss',thread,after:0}
  const saved={projectId:thread,version:1}
  for(let i=0;i<8;i++) {
    const response=await request(owner,'preview',{...saved,prompt:i<6?'short '+i:'long',chat:{...chat,after:2*i}})
    expect(response.status).toBe(200)
    const {chat:{history}}=calls.at(-1) as {chat:{history:{role:string;text:string}[]}}
    expect(Buffer.byteLength(JSON.stringify(history))).toBeLessThanOrEqual(5000)
    expect(history.length).toBeLessThanOrEqual(10)
    if(i===6) expect(history[0]).toEqual({role:'user',text:'short 1'})
  }
  const build={action:'build',thread,after:16}
  const edited=await request(owner,'preview',{...saved,prompt:'Speed up',chat:build})
  expect(await edited.json()).toMatchObject({config:baseConfig,personalRemaining:4})
  expect(calls.at(-1)).toMatchObject({chat:{action:'build',history:[{role:'user',text:'long'},{role:'assistant',text:'星'.repeat(1000)}]}})
  const id=crypto.randomUUID()
  const stale={...build,after:18}
  expect((await send('/internal/reserve',{...saved,chat:stale,id},owner)).status).toBe(200)
  expect((await request(owner,'games/'+thread,{draft,version:1})).status).toBe(200)
  const settlement=await send('/internal/settle',{id,version:1,success:true,chat:stale,prompt:'stale',
    reply:'wrong version',usage:{inputTokens:1,outputTokens:1,cachedTokens:0}},owner)
  expect(settlement.status).toBe(409)
  const history=await (await request(owner,'studio-chat/'+thread)).json() as {messages:unknown[]}
  expect(history.messages).toHaveLength(18)
  expect(await (await send('/internal/allowance',undefined,owner)).json()).toMatchObject({personalRemaining:4})
},15000)

test('only the configured open mode skips limits, keeps the latest 100 pairs and detects stale editors',async()=>{
  const {signIn,request,send,calls}=chatFixture('open')
  const owner=await signIn(account('unlimited_author'))
  const other=await signIn(account('another_author'))
  const thread=crypto.randomUUID()
  const turn=(after:number,prompt='idea '+after)=>({prompt,chat:{action:'discuss',thread,after}})
  await send('/test/mode',{mode:'Open'})
  expect((await send('/internal/reserve',{id:crypto.randomUUID(),unlimited:true},owner)).status).toBe(429)
  expect(await (await send('/internal/allowance',undefined,owner)).json()).toEqual({paused:false,personalRemaining:0})
  await send('/test/mode',{mode:'open'})
  expect(await (await request(owner,'preview')).json()).toEqual({
    enabled:true,remaining:19,personalRemaining:20,unlimited:true,
  })
  expect((await request('','preview',turn(0))).status).toBe(401)
  expect((await request(owner,'preview',turn(0,'x'.repeat(501)))).status).toBe(400)
  const failure=await request(owner,'preview',turn(0,'fail'))
  const rejected=await failure.json()
  expect(rejected).toMatchObject({unlimited:true,code:'rules',personalRemaining:20,receipt:{costMicros:1065}})
  expect(JSON.stringify(rejected)).not.toMatch(/shared|credit/i)
  for(let after=0;after<=200;after+=2) {
    const response=await request(owner,'preview',turn(after))
    expect(response.status).toBe(200)
    const data=await response.json()
    expect(data).toMatchObject({cursor:after+2,unlimited:true,personalRemaining:20,receipt:{costMicros:1065}})
    expect(data.messages).toHaveLength(Math.min(200,after+2))
  }
  const history=await (await request(owner,'studio-chat/'+thread)).json()
  expect(history.cursor).toBe(202)
  expect(history.messages).toHaveLength(200)
  expect(history.messages[0].text).toBe('idea 2')
  expect(history.messages.at(-2).text).toBe('idea 200')
  expect((await request(other,'studio-chat/'+thread)).status).toBe(404)
  expect((await request(owner,'preview',turn(200))).status).toBe(409)
  const build={mode:'world',prompt:'Create it',chat:{action:'build',thread,after:202}}
  const result=await request(owner,'preview',build)
  expect(await result.json()).toMatchObject({unlimited:true,cursor:204,personalRemaining:20,config:spaceSample})
  expect(calls).toHaveLength(103)
  await send('/test/mode',{mode:'open',paused:true})
  expect((await request(owner,'preview',turn(204))).status).toBe(503)
  expect(await (await request(owner,'preview')).json()).toMatchObject({enabled:false,remaining:0,unlimited:true})
  await send('/test/mode',{mode:'open',suspend:'unlimited_author'})
  expect((await request(owner,'preview',turn(204))).status).toBe(401)
  expect((await request(owner,'studio-chat/'+thread)).status).toBe(403)
  expect(calls).toHaveLength(103)
},30000)
const gameId = 'builtin-rooftop-rush'
const roundStart = () => ({ gameId, round: crypto.randomUUID(), release: 1, source: 'public' })
const vote = () => ({ gameId, action: 'save', stars: 4, text: 'Great run!', requestId: crypto.randomUUID() })
const replay = (ticks = 300) => {
  const run = createRun()
  for (let i = 0; i < ticks; i++) step(run)
  return checkpoint(run)
}

function reviewFixture() {
  const { send, signIn } = fixture()
  const read = async (cookie = '') => (await send(reviewPath, undefined, cookie)).json()
  const start = async (cookie = '') => {
    const details = roundStart()
    const response = await send(reviewPath + '/start', details, cookie)
    expect(response.status).toBe(200)
    const setCookie = response.headers.get('Set-Cookie')!
    expect(setCookie).toMatch(/^__Host-jotcade-play=[\w-]{43}; Path=\/; Max-Age=3600; Secure; HttpOnly; SameSite=Lax$/)
    const { ticket } = await response.json() as { ticket: string }
    expect(ticket).toMatch(/^[\w-]{43}$/)
    return { browser: setCookie.split(';')[0], finish: { ...details, ticket, checkpoint: replay() } }
  }
  const age = async (seconds: number) => {
    expect((await send('/test/age', { seconds })).status).toBe(200)
  }
  return { send, signIn, read, start, age }
}

test('a completed guest round stays in its browser and must be claimed exactly once after sign-in', async () => {
  const { send, signIn, read, start, age } = reviewFixture()
  const { browser, finish } = await start()
  const claim = reviewPath + '/claim'
  expect(await read(browser)).toMatchObject({ guest: false, eligibleRelease: null })
  await age(10)
  const finished = await send(reviewPath + '/finish', finish, browser)
  expect(await finished.json()).toEqual({ guest: true, eligibleRelease: 1 })
  expect((await send(reviewPath + '/finish', finish, browser)).status).toBe(403)
  expect(await read()).toMatchObject({ guest: false, eligibleRelease: null })
  expect(await read(browser)).toMatchObject({ guest: true, eligibleRelease: 1, username: null })
  expect((await send(claim, { gameId }, browser)).status).toBe(401)
  expect((await send(reviewPath, vote(), browser)).status).toBe(401)
  const player = await signIn(account('guest_runner'), 'player/signup', browser)
  const signed = player + '; ' + browser
  expect(await read(signed)).toMatchObject({ guest: true, eligibleRelease: 1, username: 'guest_runner', mine: null })
  expect((await send(reviewPath, vote(), signed)).status).toBe(403)
  expect((await send(claim, { gameId }, player)).status).toBe(409)
  expect((await send(claim, { gameId: 'elsewhere' }, signed)).status).toBe(409)
  expect(await (await send(claim, { gameId }, signed)).json()).toEqual({ guest: false, eligibleRelease: 1 })
  expect((await send(claim, { gameId }, signed)).status).toBe(409)
  expect(await read(player)).toMatchObject({ guest: false, eligibleRelease: 1, mine: null, summary: { count: 0 } })
  const other = await signIn(account('next_runner'), 'player/signup')
  expect((await send(claim, { gameId }, other + '; ' + browser)).status).toBe(409)
  expect((await send(reviewPath, vote(), player)).status).toBe(201)
  expect(await read(other)).toMatchObject({ eligibleRelease: null, mine: null, summary: { count: 1, average: 4 } })
}, 15000)

test('the server checks public source, elapsed time, replay, ticket, browser and account before granting a rating', async () => {
  const { send, signIn, read, start, age } = reviewFixture()
  const player = await signIn(account('runner_first'), 'player/signup')
  const other = await signIn(account('runner_second'), 'player/signup')
  const path = reviewPath + '/start'
  expect((await send(path, undefined, player)).status).toBe(405)
  for (const source of ['studio', 'unlisted', 'automated']) {
    expect((await send(path, { ...roundStart(), source }, player)).status).toBe(403)
  }
  expect((await send(path, { ...roundStart(), release: 2 }, player)).status).toBe(409)
  expect((await send(path, { ...roundStart(), round: 'bad' }, player)).status).toBe(400)
  const { browser, finish } = await start(player)
  const signed = player + '; ' + browser
  const complete = (cookie: string, changes = {}) => send(reviewPath + '/finish', { ...finish, ...changes }, cookie)
  expect((await send(path, finish, signed)).status).toBe(409)
  expect((await complete(signed, { elapsed: 60000, status: 'won' })).status).toBe(400)
  await age(10)
  expect((await complete(signed, { checkpoint: replay(60) })).status).toBe(400)
  expect((await complete(signed, { checkpoint: { ...finish.checkpoint, score: 5000 } })).status).toBe(400)
  expect((await complete(signed, { ticket: 'x'.repeat(43) })).status).toBe(403)
  expect((await complete(signed, { round: crypto.randomUUID() })).status).toBe(403)
  expect((await complete(player)).status).toBe(403)
  expect((await complete(browser)).status).toBe(403)
  expect((await complete(other + '; ' + browser)).status).toBe(403)
  expect((await complete(player + '; ' + (await start()).browser)).status).toBe(403)
  expect(await read(signed)).toMatchObject({ guest: false, eligibleRelease: null })
  expect(await (await complete(signed)).json()).toEqual({ guest: false, eligibleRelease: 1 })
  expect((await complete(signed)).status).toBe(403)
  expect(await read(player)).toMatchObject({ guest: false, eligibleRelease: 1 })
  expect((await send(reviewPath, vote(), other)).status).toBe(403)
  expect((await send(reviewPath, vote(), player)).status).toBe(201)
}, 15000)

test('one guest cannot keep the server busy with long recordings that never finish', async () => {
  const { send, start, age } = reviewFixture()
  const { browser, finish } = await start()
  await age(10)
  // The largest upload costs as much as minutes of normal play, whatever its content.
  const tape = '0'.repeat(180000), answers: number[] = []
  for (let i = 0; i < 3; i++) answers.push((await send(reviewPath + '/finish', { ...finish, checkpoint: { ...finish.checkpoint, tape } }, browser)).status)
  expect(answers).toEqual([400, 400, 429])
}, 15000)

test('both unfinished round tickets and completed guest claims expire', async () => {
  const { send, signIn, read, start, age } = reviewFixture()
  const pending = await start()
  const { browser, finish } = await start()
  await age(10)
  expect((await send(reviewPath + '/finish', finish, browser)).status).toBe(200)
  expect(await read(browser)).toMatchObject({ guest: true })
  await age(31 * 60)
  expect((await send(reviewPath + '/finish', pending.finish, pending.browser)).status).toBe(403)
  expect(await read(browser)).toMatchObject({ guest: false, eligibleRelease: null })
  const signed = browser + '; ' + await signIn(account('late_runner'), 'player/signup')
  expect((await send(reviewPath + '/claim', { gameId }, signed)).status).toBe(409)
  expect((await send(reviewPath, vote(), signed)).status).toBe(403)
}, 15000)

test('Trash hides releases and private chat, preserves player data through restore, and the alarm erases expired records',async()=>{
  const {send,signIn,readSlot}=fixture()
  const creator=await signIn(account('trash_creator'))
  const player=await signIn(account('trash_player'),'player/signup')
  const read=async<T>(path:string,body?:object,session=creator)=>{
    const response=await send(path,body,session)
    expect(response.status,path).toBe(200)
    return await response.json() as T
  }
  const draft={title:'Night race',description:'Jump',prompt:'Private idea',config:baseConfig}
  const {game}=await read<{game:Project}>('games',{draft})
  const id=game.id
  const publish=()=>read<{game:Project}>('games/'+id+'/publish',{version:1,visibility:'public'})
  const published=(await publish()).game.live!
  const slug=published.path.slice('/play/'.length)
  const reviews='reviews/'+slug
  const progress='player/progress/'+slug
  const slot=await readSlot(player,progress)
  const gameId=slot.release.gameId
  await read(progress,packet(slot),player)
  await read('player/favorite',{slug,favorite:true},player)
  const round={...roundStart(),gameId}
  const start=await send(reviews+'/start',round,player)
  const browser=start.headers.get('Set-Cookie')!.split(';')[0]
  const {ticket}=await start.json() as {ticket:string}
  await read('/test/age',{seconds:10})
  await read(reviews+'/finish',{...round,ticket,checkpoint:replay()},player+'; '+browser)
  expect((await send(reviews,{...vote(),gameId},player)).status).toBe(201)
  await read('/test/trash',{id,seed:true})
  const thread='studio-chat/'+id
  expect(JSON.stringify(await read(thread))).toContain('private answer')
  const manage='games/manage'
  const list=await read<GameCollection>(manage)
  const act=(action:string,target:{id:string;token:string})=>read<GameCollection>(manage,{action,targets:[{id,token:target.token}]})
  expect((await send(manage,undefined,player)).status).toBe(401)
  expect((await send(manage,{action:'trash',targets:[{id,token:list.games[0].token}]},player)).status).toBe(401)
  const trashed=await act('trash',list.games[0])
  for(const path of [reviews,progress,thread,'games/'+id,'play/'+slug]){
    expect((await send(path,undefined,creator)).status,path).toBe(404)
  }
  const check=(expire=false)=>read<{counts:Record<string,number>;scheduled:number}>('/test/trash',{id,expire})
  const queued=await check()
  expect(queued.scheduled).toBe(trashed.trash[0].expiresAt)
  for(const value of Object.values(queued.counts))expect(value).toBe(1)
  const restored=await act('restore',trashed.trash[0])
  expect(restored.games[0].live).toBeNull()
  expect(JSON.stringify(await read(thread))).toContain('private answer')
  expect((await publish()).game.live?.path).toBe(published.path)
  expect((await readSlot(player,progress)).save?.revision).toBe(1)
  expect(await read(reviews,undefined,player)).toMatchObject({mine:{stars:4,text:'Great run!'}})
  await act('trash',(await read<GameCollection>(manage)).games[0])
  for(const value of Object.values((await check(true)).counts))expect(value).toBe(0)
  expect(await read(manage)).toEqual({games:[],trash:[]})
},20000)

test('user-published rounds and claims are tied to a live public release, and private issues stay outside the game', async () => {
  const { send, signIn, age } = reviewFixture()
  const author = await signIn(account('new_publisher'))
  const player = await signIn(account('new_player'), 'player/signup')
  const draft = { title: 'My public run', description: 'Jump', config: baseConfig, prompt: 'Private' }
  const created = await send('games', { draft }, author)
  const project = 'games/' + (await created.json() as { game: Project }).game.id
  const publish = async (version: number) => {
    const response = await send(project + '/publish', { visibility: 'public', version }, author)
    const { game } = await response.json() as { game: Project }
    return 'reviews/' + game.live!.path.slice('/play/'.length)
  }
  const path = await publish(1)
  const { gameId: custom } = await (await send(path)).json() as ReviewPage
  const round = { ...roundStart(), gameId: custom }
  expect((await send(path + '/start', round, author)).status).toBe(403)
  const started = await send(path + '/start', round)
  const browser = started.headers.get('Set-Cookie')!.split(';')[0]
  const { ticket } = await started.json() as { ticket: string }
  await age(10)
  expect((await send(path + '/finish', { ...round, ticket, checkpoint: replay() }, browser)).status).toBe(200)
  const issue = { requestId: crypto.randomUUID(), text: 'Sound cuts out during play' }
  expect((await send(path + '/issue', issue, player)).status).toBe(200)
  expect(await (await send('/test/issues')).json()).toEqual([
    expect.objectContaining({ gameId: custom, title: draft.title, reporter: 'new_player' }),
  ])
  expect(await (await send(project, undefined, author)).text()).not.toContain(issue.text)
  expect((await send(project, { draft: { ...draft, title: 'My new run' }, version: 1 }, author)).status).toBe(200)
  expect(await publish(2)).toBe(path)
  const signed = player + '; ' + browser
  expect((await send(path + '/claim', { gameId: custom }, signed)).status).toBe(409)
  expect((await send(path + '/start', { ...round, round: crypto.randomUUID() }, signed)).status).toBe(409)
  expect(await (await send(path, undefined, signed)).json()).toMatchObject({ gameId: custom, eligibleRelease: null, guest: false })
  expect((await send(project + '/unpublish', { version: 2 }, author)).status).toBe(200)
  expect((await send(path + '/issue', issue, player)).status).toBe(404)
  expect((await send(path + '/start', { ...round, release: 2 }, signed)).status).toBe(404)
}, 15000)

test('anonymous game issues are private, deduplicated, throttled and independent of ratings', async () => {
  const { send, read } = reviewFixture()
  const path = reviewPath + '/issue'
  const issue = { requestId: crypto.randomUUID(), text: '  Play button does not respond.  ' }
  const submit = (data: object, visitor?: string) => send(path, data, '', visitor)
  expect((await send('reviews/missing/issue', issue, '', '192.0.2.2')).status).toBe(404)
  for (const invalid of [{ requestId: 'bad' }, { text: '   ' }, { text: 'a'.repeat(501) }, { text: '\u0000' }]) {
    expect((await submit({ ...issue, ...invalid }, '192.0.2.2')).status).toBe(400)
  }
  for (let i = 0; i < 10; i++) expect(await (await submit(issue)).json()).toEqual({ ok: true })
  expect((await submit({ ...issue, requestId: crypto.randomUUID() })).status).toBe(429)
  const queue = await (await send('/test/issues')).json()
  expect(queue).toEqual([expect.objectContaining({ gameId, reporter: null, text: issue.text.trim() })])
  const page = await read()
  expect(page).toMatchObject({ reviews: [], mine: null, eligibleRelease: null, summary: { count: 0, average: null, written: 0 } })
  expect(JSON.stringify(page)).not.toContain(issue.text.trim())
  expect((await send(reviewPath + '/start', roundStart())).status).toBe(200)
  expect((await submit({ ...issue, requestId: crypto.randomUUID() }, '192.0.2.2')).status).toBe(200)
})

test('signed-in posting and abuse limits follow the account across networks without blocking play or reading', async () => {
  const { send, read, signIn } = reviewFixture()
  const player = await signIn(account('frequent_runner'), 'player/signup')
  const issue = { requestId: crypto.randomUUID(), text: 'Cannot start a round.' }
  for (let i = 1; i <= 10; i++) {
    expect((await send(reviewPath + '/issue', issue, player, '192.0.2.' + i)).status).toBe(200)
  }
  const report = { action: 'report', gameId, id: crypto.randomUUID(), requestId: crypto.randomUUID(), revision: 1, reason: 'other' }
  expect((await send(reviewPath, report, player, '192.0.2.11')).status).toBe(429)
  expect(await (await send('/test/issues')).json()).toEqual([expect.objectContaining({ reporter: 'frequent_runner' })])
  for (let i = 1; i <= 30; i++) {
    expect((await send(reviewPath, vote(), player, '192.0.2.' + i)).status).toBe(403)
  }
  expect((await send(reviewPath, vote(), player, '192.0.2.31')).status).toBe(429)
  expect(await read(player)).toMatchObject({ mine: null, summary: { count: 0 } })
  expect((await send(reviewPath + '/start', roundStart(), player)).status).toBe(200)
}, 15000)

test('rejects invalid or reserved handles, malformed input and invalid password lengths without issuing a cookie', async () => {
  const { send } = fixture()
  for (const body of [
    [], {}, account('xy'), account('Jotcade'), account('user.name'), account('a'.repeat(25)),
    { username: 'test', password: 'x'.repeat(14) }, { username: 'test', password: ' '.repeat(15) },
    { username: 'test', password: 'x'.repeat(129) }, { ...account('test'), data: 'x'.repeat(8192) },
  ]) {
    const response = await send('signup', body)
    expect(response.status).toBe(400)
    expect(response.headers.has('Set-Cookie')).toBe(false)
  }
  expect((await send('account/delete', account('test'))).status).toBe(401)
  expect((await send('games')).status).toBe(401)
})

test('sign-up creates a secure session, login rotates it and logout invalidates it server-side', async () => {
  const { send, signIn, session } = fixture()
  const user = account('  Fox_01 ')
  const first = await signIn(user)
  expect(await session(first)).toEqual({ username: 'fox_01' })
  expect((await send('signup', account('fox_01'))).status).toBe(409)
  const denied = await send('login', account('fox_01'))
  expect(denied.status).toBe(401)
  expect(denied.headers.has('Set-Cookie')).toBe(false)
  const next = await signIn(user, 'login', first)
  expect(next).not.toBe(first)
  expect(await session(first)).toEqual({ username: null })
  expect(await session('other=1; ' + next)).toEqual({ username: 'fox_01' })
  const logout = await send('logout', {}, next)
  expect(logout.headers.get('Set-Cookie')).toMatch(/^__Host-jotcade=;.*Max-Age=0/)
  expect(await session(next)).toEqual({ username: null })
  expect((await send('games', undefined, next)).status).toBe(401)
}, 15000)

test('two creators cannot read or change each other’s games and closure revokes all owner sessions and published links', async () => {
  const { send, signIn, session } = fixture()
  const owner = account('creator')
  const first = await signIn(owner)
  const second = await signIn(owner, 'login')
  const other = await signIn(account('guest_creator'))
  const draft = { title: 'My run', description: 'Jump!', config: baseConfig, prompt: 'Private idea' }
  const created = await send('games', { draft, owner: 'guest_creator' }, first)
  const { game } = await created.json() as { game: Project }
  const path = 'games/' + game.id
  expect((await send(path, undefined, second)).status).toBe(200)
  expect(await (await send('games', undefined, other)).json()).toEqual({ games: [] })
  expect((await send(path, undefined, other)).status).toBe(404)
  expect((await send(path, { draft, version: 1 }, other)).status).toBe(404)
  const settings = { visibility: 'public', version: 1 }
  expect((await send(path + '/publish', settings, other)).status).toBe(404)
  const published = await send(path + '/publish', settings, first)
  const link = (await published.json() as { game: Project }).game.live!.path.slice(1)
  expect((await send(link)).status).toBe(200)
  const remove = 'account/delete'
  expect((await send(remove, account('creator'), first)).status).toBe(401)
  expect((await send(link)).status).toBe(200)
  const closed = await send(remove, { password: owner.password, username: 'guest_creator' }, first)
  expect(closed.status).toBe(200)
  expect(closed.headers.get('Set-Cookie')).toContain('Max-Age=0')
  expect(await session(first)).toEqual({ username: null })
  expect(await session(second)).toEqual({ username: null })
  expect(await session(other)).toEqual({ username: 'guest_creator' })
  expect((await send(link)).status).toBe(404)
  expect((await send('login', owner)).status).toBe(401)
}, 15000)

test('the per-visitor and handle throttle also applies to login after repeated sign-up attempts', async () => {
  const { send, signIn } = fixture()
  const user = account('runner')
  await signIn(user)
  // Duplicate signups count towards the same local limit without repeated expensive hashes.
  for (let i = 0; i < 9; i++) expect((await send('signup', user)).status).toBe(409)
  const blocked = await send('login', { ...user, username: 'RUNNER' })
  expect(blocked.status).toBe(429)
  expect(blocked.headers.has('Set-Cookie')).toBe(false)
  expect((await send('signup', user, '', '192.0.2.2')).status).toBe(409)
}, 15000)

test('AI reservations pin a private owner snapshot and reject stale drafts before charging', async () => {
  const { send, signIn } = fixture()
  const author = await signIn(account('fox_author'))
  const other = await signIn(account('second_author'))
  const draft = { title: 'Private title', description: 'Private notes', prompt: 'Private prompt',
    config: { ...baseConfig, seed: 17, pointsPerItem: 5 }, art: 1 }
  const { game } = await (await send('games', { draft }, author)).json() as {game:Project}
  const request = { id: crypto.randomUUID(), projectId: game.id, version: 1 }
  const reserve = (as: string, body: object) => send('/internal/reserve', body, as)
  expect((await reserve('', request)).status).toBe(401)
  expect((await reserve(other, request)).status).toBe(404)
  expect((await reserve(author, { ...request, version: '1' })).status).toBe(400)
  expect((await reserve(author, { ...request, version: 2 })).status).toBe(409)
  const reservation = await reserve(author, request)
  expect(await reservation.json()).toEqual({ ok:true, base: { config: draft.config, art: 1 } })
  expect((await reserve(author, request)).status).toBe(409)
  const receipt = await send('/internal/settle', { id: request.id, success: true,
    usage: { inputTokens: 1000, cachedTokens: 200, outputTokens: 100 } }, author)
  expect(await receipt.json()).toEqual({ ok:true, personalRemaining:4,
    usage:{ inputTokens:1000, cachedTokens:200, outputTokens:100, costMicros:1065 } })
  const path = 'games/' + game.id
  const read = async () => (await (await send(path, undefined, author)).json() as {game:Project}).game
  expect(await read()).toEqual(game)
  const updated = { ...draft, art: undefined, config: { ...draft.config, speed: 'fast' } }
  expect((await send(path, { version:1, draft: updated }, author)).status).toBe(200)
  const next = { ...request, id: crypto.randomUUID() }
  expect((await reserve(author, next)).status).toBe(409)
  expect(await (await reserve(author, { ...next, version:2 })).json()).toEqual({
    ok:true, base:{ config:updated.config, art:null },
  })
  expect((await send(path, { version:1, draft }, author)).status).toBe(409)
  expect((await read()).config).toMatchObject({speed:'fast'})
})

test('public sessions support cloud play but cannot open Studio, administer or reserve paid requests', async () => {
  const { send, signIn, session, readSlot } = fixture()
  const user = account('public_runner')
  expect(await (await send('player/session')).json()).toEqual({ player: null })
  expect(await (await send(progressPath)).json()).toEqual({ player: null, save: null, incompatible: false })
  expect((await send(progressPath, {})).status).toBe(401)
  const first = await signIn(user, 'player/signup')
  const { player } = await readSlot(first)
  expect(player).toEqual({ username: user.username, id: expect.any(String), creator: false })
  expect((await send('player/login', account(user.username))).status).toBe(401)
  const second = await signIn(user, 'player/login', first)
  expect(await (await send('player/session', undefined, first)).json()).toEqual({ player: null })
  expect(await (await send('player/session', undefined, second)).json()).toEqual({ player })
  expect(await session(second)).toEqual({ username: null })
  expect((await send('games', undefined, second)).status).toBe(401)
  expect((await send('admin', undefined, second)).status).toBe(401)
  expect((await send('/internal/reserve', { id: crypto.randomUUID() }, second)).status).toBe(401)
  const logout = await send('player/logout', {}, second)
  expect(logout.headers.get('Set-Cookie')).toContain('Max-Age=0')
  expect(await (await send('player/session', undefined, second)).json()).toEqual({ player: null })
  expect((await send(progressPath, {}, second)).status).toBe(401)
}, 15000)

test('a creator shares progress with their player login without granting the public cookie creator privileges', async () => {
  const { signIn, readSlot, send, session } = fixture()
  const user = account('creator_runner')
  const creator = await signIn(user)
  const player = await signIn(user, 'player/login')
  const cloud = await readSlot(player)
  expect(cloud.player.creator).toBe(true)
  expect((await readSlot(creator)).player).toEqual(cloud.player)
  expect((await send(progressPath, packet(cloud), player)).status).toBe(200)
  expect((await readSlot(creator)).save?.revision).toBe(1)
  expect((await send('games', undefined, player)).status).toBe(401)
  expect((await send('/internal/reserve', { id: crypto.randomUUID() }, player)).status).toBe(401)
  expect((await send('admin', undefined, player)).status).toBe(401)
  expect((await send('player/account/delete', { password: user.password }, player)).status).toBe(403)
  expect((await send('games', undefined, creator)).status).toBe(200)
  expect(await session(creator)).toEqual({ username: user.username })
}, 15000)

test('two devices resolve concurrent writes by revision and retain only verified personal bests', async () => {
  const { signIn, readSlot, send } = fixture()
  const user = account('two_devices')
  const phone = await signIn(user, 'player/signup')
  const tablet = await signIn(user, 'player/login')
  const initial = await readSlot(phone)
  expect(await readSlot(tablet)).toEqual(initial)
  expect(initial.save).toBeNull()
  const contenders = [packet(initial, 80), packet(initial, 120)]
  const replies = await Promise.all([phone, tablet].map((cookie, i) => send(progressPath, contenders[i], cookie)))
  expect(replies.map(r => r.status).sort()).toEqual([200, 409])
  const winner = replies.findIndex(r => r.ok)
  const current = await readSlot(phone)
  expect(current.save).toMatchObject({ revision: 1, status: 'paused', round: contenders[winner].round })
  expect(await replies[1 - winner].json()).toEqual({ conflict: true, save: current.save })
  expect(await readSlot(tablet)).toEqual(current)
  const terminal = { ...packet(current, 300), score: 999999, best: 999999, status: 'won', updated: 1 }
  expect((await send(progressPath, terminal, tablet)).status).toBe(200)
  const finished = await readSlot(phone)
  expect(finished.save).toMatchObject({ revision: 2, status: 'lost', score: 70, best: 70 })
  expect(finished.save!.updated).toBeGreaterThan(1)
  expect((await send(progressPath, packet(finished, 10), phone)).status).toBe(200)
  expect((await readSlot(tablet)).save).toMatchObject({ revision: 3, status: 'paused', score: 0, best: 70 })
}, 15000)

test('cloud saves reject mismatched accounts, releases and invalid physics without leaking other players’ progress', async () => {
  const { signIn, readSlot, send } = fixture()
  const owner = await signIn(account('one_runner'), 'player/signup')
  const other = await signIn(account('other_runner'), 'player/signup')
  const slot = await readSlot(owner)
  const valid = packet(slot)
  for (const invalid of [
    { round: 'bad' }, { revision: 1.5 }, { checkpoint: null }, { checkpoint: checkpoint(createRun()) },
    { checkpoint: { ...valid.checkpoint, score: 100000 } }, { checkpoint: { ...valid.checkpoint, tick: 1_000_000 } },
    { checkpoint: { ...valid.checkpoint, tape: '!' } }, { checkpoint: { ...valid.checkpoint, schema: 2 } },
  ]) {
    expect((await send(progressPath, { ...valid, ...invalid }, owner)).status).toBe(400)
  }
  expect((await send(progressPath, { ...valid, gameId: 'other' }, owner)).status).toBe(409)
  expect((await send(progressPath, { ...valid, compatibility: 'changed' }, owner)).status).toBe(409)
  expect((await send('player/progress/missing', valid, owner)).status).toBe(404)
  expect((await readSlot(owner)).save).toBeNull()
  expect((await send(progressPath, valid, owner)).status).toBe(200)
  const denied = await send(progressPath, valid, other)
  expect(denied.status).toBe(403)
  expect(await denied.json()).not.toHaveProperty('save')
  expect((await readSlot(other)).save).toBeNull()
  expect((await readSlot(owner)).save?.revision).toBe(1)
}, 15000)

test('deleting a player revokes every device and a reused handle receives a fresh, empty slot', async () => {
  const { signIn, readSlot, send } = fixture()
  const user = account('recycled')
  const first = await signIn(user, 'player/signup')
  const second = await signIn(user, 'player/login')
  const original = await readSlot(first)
  const saved = packet(original)
  expect((await send(progressPath, saved, first)).status).toBe(200)
  expect((await send('player/account/delete', account(user.username), first)).status).toBe(401)
  expect((await readSlot(second)).save?.revision).toBe(1)
  expect((await send('player/account/delete', { password: user.password }, first)).status).toBe(200)
  for (const cookie of [first, second]) {
    expect(await (await send('player/session', undefined, cookie)).json()).toEqual({ player: null })
  }
  const fresh = await signIn(account(user.username), 'player/signup')
  const empty = await readSlot(fresh)
  expect(empty.player.id).not.toBe(original.player.id)
  expect(empty.save).toBeNull()
  expect((await send(progressPath, saved, fresh)).status).toBe(403)
}, 15000)

test('unlisted saves survive link rotation and compatible releases, stay separate after rule changes and return on rollback', async () => {
  const { signIn, readSlot, send } = fixture()
  const creator = await signIn(account('publisher'))
  const player = await signIn(account('subscriber'), 'player/signup')
  const draft = { title: 'Skylines', description: 'Keep running', prompt: 'Private', config: baseConfig }
  const created = await send('games', { draft }, creator)
  const project = 'games/' + (await created.json() as { game: Project }).game.id
  const publish = async (version: number, rotate = false) => {
    const response = await send(project + '/publish', { version, visibility: 'unlisted', rotate }, creator)
    expect(response.status).toBe(200)
    const { game } = await response.json() as { game: Project }
    return 'player/progress/' + game.live!.path.slice('/play/'.length)
  }
  const original = await publish(1)
  const first = await readSlot(player, original)
  const body = packet(first)
  expect((await send(original, body, player)).status).toBe(200)
  const saved = (await readSlot(player, original)).save
  expect(saved).toMatchObject({ round: body.round, number: 1, revision: 1 })
  expect((await readSlot(creator, original)).save).toBeNull()
  const link = await publish(1, true)
  expect(link).not.toBe(original)
  expect((await send(original, undefined, player)).status).toBe(404)
  expect((await readSlot(player, link)).save).toEqual(saved)

  const renamed = { ...draft, title: 'New skyline' }
  expect((await send(project, { version: 1, draft: renamed }, creator)).status).toBe(200)
  await publish(2)
  const compatible = await readSlot(player, link)
  expect(compatible.release.number).toBe(2)
  expect(compatible.save).toEqual(saved)
  const changed = { ...renamed, config: { ...baseConfig, jumpCount: 2 } }
  expect((await send(project, { version: 2, draft: changed }, creator)).status).toBe(200)
  await publish(3)
  const separate = await readSlot(player, link)
  expect(separate.incompatible).toBe(true)
  expect(separate.save).toBeNull()
  expect((await send(link, packet(compatible), player)).status).toBe(409)
  expect((await send(link, packet(separate), player)).status).toBe(400)
  const rollback = await send(project + '/rollback', { version: 3, number: 1, expectedRelease: 3 }, creator)
  expect(rollback.status).toBe(200)
  const restored = await readSlot(player, link)
  expect(restored.release.number).toBe(4)
  expect(restored.save).toEqual(saved)
  expect((await send(project + '/unpublish', { version: 3 }, creator)).status).toBe(200)
  expect((await send(link, undefined, player)).status).toBe(404)
  expect((await send(link, packet(restored), player)).status).toBe(404)
}, 15000)
