import { buildSync } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { WORLD_INPUTS,encodeWorldInput, verifyWorld } from '../../src/game2d/resume'
import { createFree, packFree, type FreeSnapshot } from '../../src/creative/free/game'
import { orbit } from '../../src/creative/free/examples'
import { encode } from '../../src/creative/tape'
import { createWorld, tickWorld, type WorldSpec } from '../../src/game2d/rules'
import { stageMoves } from '../../src/game2d/stage-playtest'
import { CHAIN,CLAIM,encodeChain } from '../../src/game2d/quests'
import { puzzleSample, spaceSample } from '../../src/game2d/samples'
import type { Project, ReleaseIdentity } from '../../src/projects'
import type { PlayerIdentity, PlaySave } from '../../src/progress'
import { expandPlatformer } from '../platformer'
import { campaignStages } from '../../src/game2d/stages'
import type { GuideContext,GuideTurn } from '../openaiNpc'

// Each test uses an isolated, disposable StudioStore. Only this test build
// can inspect reservations or simulate elapsed time. There is no AI binding.
let mf: Miniflare
beforeAll(async () => {
  const script = buildSync({
    bundle:true, write:false, format:'esm', platform:'browser', external:['node:crypto'],
    stdin:{ resolveDir:process.cwd(), contents:`
      import { StudioStore } from './server/staging/accounts'
      export class TestStudio extends StudioStore {
        constructor(state,env){ super(state,env); this.db=state.storage.sql }
        async fetch(req){
          const path=new URL(req.url).pathname
          if (path==='/test/elapsed') {
            this.db.exec('UPDATE review_rounds SET started=started-10000')
            return Response.json({})
          }
          if (path==='/test/day') {
            this.db.exec('UPDATE ai_usage SET started=started-86400000')
            return Response.json({})
          }
          if (path==='/test/threads') return Response.json(this.db.exec('SELECT count(*) threads FROM guide_chats').one())
          if (path==='/test/verified') return Response.json(JSON.parse(this.db.exec('SELECT payload FROM player_saves').one().payload))
          if (path==='/test/usage') return Response.json(this.db.exec(
            'SELECT prompt_version,held FROM ai_usage ORDER BY rowid'
          ).toArray())
          return super.fetch(req)
        }
      }
      export default {fetch:(req,env)=>env.STUDIO.getByName(new URL(req.url).hostname).fetch(req)}
    ` },
  }).outputFiles[0].text
  mf = new Miniflare(convertV4MiniflareOptions({
    cf:false, modules:true, script, compatibilityDate:'2026-03-01', compatibilityFlags:['nodejs_compat'],
    durableObjects:{STUDIO:{className:'TestStudio',useSQLite:true,unsafeUniqueKey:'w2d'}},
  }))
  await mf.ready
}, 30000)
afterAll(async () => { await mf?.dispose() })

import {creativeWorld,fromBunker} from '../../src/creative/project'
import {createCreative} from '../../src/creative/physics'
import {mazeAdventure} from '../../src/game3d/adventure'
const privatePrompt = 'Private notes for the creator'
const draft = (config: WorldSpec) => ({
  title:config.title,description:config.description,config,prompt:privatePrompt,
})
type PublicPlay = {game:{config:WorldSpec;release:ReleaseIdentity}}
type Slot = {player:PlayerIdentity;release:ReleaseIdentity;save:PlaySave|null;incompatible:boolean}

async function fixture() {
  const origin = 'https://' + crypto.randomUUID() + '.invalid/api/'
  const send = (path:string, cookie='', body?:object) => mf.dispatchFetch(new URL(path,origin), {
    headers:{'Content-Type':'application/json',Cookie:cookie},
    ...(body && {method:'POST',body:JSON.stringify(body)}),
  })
  async function read<T>(path:string,cookie='',body?:object) {
    const response = await send(path,cookie,body)
    expect(response.status,path).toBe(200)
    return await response.json() as T
  }
  async function signup(username:string, player=false, password=crypto.randomUUID()) {
    const response = await send(player?'player/signup':'signup','',{username,password})
    expect(response.status).toBe(200)
    return response.headers.get('set-cookie')!.split(';')[0]
  }
  const password=crypto.randomUUID()
  const owner = await signup('world_author',false,password)
  const project = async (path:string, body?:object) => (await read<{game:Project}>(path,owner,body)).game
  const create = (config:WorldSpec) => project('games',{draft:draft(config)})
  const publish = (path:string,version:number) => project(path+'/publish',{version,visibility:'public'})
  return { owner, send, read, signup, project, create, publish, deleteOwner:()=>read('account/delete',owner,{password}) }
}

const story:WorldSpec={...expandPlatformer({kind:'platformer',title:'Giovanni',heroName:'Giovanni',theme:'garden',
  route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',lives:3,seconds:60,key:'none',goal:'rescue'}),
  quests:true,npcChat:true,shop:true,stages:campaignStages('garden',15)}
const free={quest:0,questVariant:0,questStep:0,questDone:0}
type Memory={cursor:string;turns:GuideTurn[];offer:number|null}
test('Creative keeps memory private, allows only tip pages and compares verified trials within the same release',async()=>{
  const {read,send,owner,signup,publish,project}=await fixture()
  const guest=await signup('speedrun',true)
  const p=fromBunker(mazeAdventure())
  p.memory='Private design intent'
  p.scripts[0].source+='\non jump if seconds >= 1 -> win'
  const config=creativeWorld(p)
  const draftA={...draft(config),prompt:'A'.repeat(2400)}
  const game=await project('games',{draft:draftA})
  const path='games/'+game.id
  expect(game.config).toEqual(config)
  expect((await send('games/support',guest,{provider:'ko-fi',handle:'pirate'})).status).toBe(401)
  expect((await send('games/support',owner,{provider:'ko-fi',handle:'../../other'})).status).toBe(400)
  const support={provider:'ko-fi',handle:'test_creator'}
  await read('games/support',owner,support)
  const live=(await publish(path,1)).live!
  const slug=live.path.slice(6)
  const {game:visible}=await read<PublicPlay>('play/'+slug)
  expect(visible).toMatchObject({support,config:{creative:{memory:''}}})
  expect(JSON.stringify(visible)).not.toContain(p.memory)
  const {gameId,compatibility,number}=visible.release
  const endpoint='player/progress/'+slug
  const {player}=await read<Slot>(endpoint,guest)
  const challenge='player/challenge'
  const init={slug,release:number,action:'create'}
  expect((await send(challenge,'',init)).status).toBe(401)
  const {code}=await read<{code:string}>(challenge,owner,init)
  expect((await send(challenge,guest,{...init,code,action:'poll'})).status).toBe(403)
  const joined=await read(challenge,guest,{...init,code,action:'join',ticks:1})
  expect(joined).toMatchObject({lane:2,results:[{lane:1,ticks:null},{lane:2,ticks:null}]})
  const sim=createCreative(p)
  for(let i=0;i<32;i++)sim.step()
  sim.step({jump:true})
  expect(sim.state.status).toBe('won')
  const checkpoint={schema:2,config:compatibility,tape:sim.save(),tick:sim.state.tick}
  const packet={playerId:player.id,gameId,compatibility,round:crypto.randomUUID(),revision:0,checkpoint}
  expect((await send(endpoint,guest,{...packet,checkpoint:{...checkpoint,tick:1}})).status).toBe(400)
  expect(await read(endpoint,guest,packet)).toMatchObject({save:{status:'won',checkpoint}})
  const results=await read(challenge,owner,{...init,code,action:'poll'})
  expect(results).toMatchObject({lane:1,results:[{lane:2,ticks:33},{lane:1,ticks:null}]})
  expect(JSON.stringify(await read('player/dashboard',guest))).not.toContain(p.memory)
  await read('games/support',owner,{remove:true})
  expect((await read<PublicPlay>('play/'+slug)).game).not.toHaveProperty('support')
  const next=await project(path,{version:1,draft:{...draftA,title:'Updated trial'}})
  expect(next.version).toBe(2)
  await project(path+'/publish',{version:2,visibility:'public',expectedRelease:number})
  expect((await send(challenge,guest,{...init,code,action:'join'})).status).toBe(409)
},18000)

test('Creative accepts long offline runs and deltas, then copies only exact replays between private save slots',async()=>{
  const {create,publish,read,send,signup,project}=await fixture()
  const account=await signup('marathoner',true)
  const longGame=(logic:string)=>creativeWorld({...orbit,scripts:[
    {id:'init',source:'s.n=0'}, {id:'update',source:'if(i.up)s.n++; score(s.n);'+logic},
    {id:'draw',source:"circle(300,160,12,'gold')"}]})
  const game=await create(longGame(''))
  const path='games/'+game.id
  const live=(await publish(path,1)).live!
  const endpoint='player/progress/'+live.path.slice(6)
  const {player,release:{gameId,compatibility}}=await read<Slot>(endpoint,account)
  const run={playerId:player.id,gameId,compatibility,round:crypto.randomUUID()}
  const up=encode(packFree(4)),ticks=24000
  const checkpoint={schema:2,config:compatibility,tape:up.repeat(ticks),tick:ticks}
  const {save}=await read<Slot>(endpoint,account,{...run,revision:0,checkpoint})
  expect(save).toMatchObject({status:'paused',score:ticks})
  const delta={after:ticks,moves:up.repeat(5)}
  expect((await send(endpoint,account,{...run,revision:1,delta:{...delta,moves:'AA'}})).status).toBe(400)
  expect(await read(endpoint,account,{...run,revision:1,delta})).toMatchObject({accepted:{revision:2,score:ticks+5}})
  const update=async(version:number,logic:string)=>{
    await project(path,{version,draft:draft(longGame(logic))})
    await project(path+'/publish',{version:version+1,visibility:'public',expectedRelease:version})
    return read<Slot&{previousRun:{compatibility:string;revision:number}}>(endpoint,account)
  }
  const second=await update(1,'if(i.down)s.n--')
  expect(second.previousRun).toMatchObject({compatibility,revision:2})
  const migrate={...run,compatibility:second.release.compatibility,migrate:compatibility,sourceRevision:2,revision:0,round:crypto.randomUUID()}
  expect((await send(endpoint,account,{...migrate,sourceRevision:1})).status).toBe(409)
  expect((await send(endpoint,account,{...migrate,checkpoint})).status).toBe(400)
  const restored=await read<Slot>(endpoint,account,migrate)
  expect(restored.save).toMatchObject({score:ticks+5,revision:1,number:2,checkpoint:{config:second.release.compatibility,tick:ticks+5}})
  expect(restored.save).not.toHaveProperty('free')
  const third=await update(2,'s.extra=4')
  expect((await send(endpoint,account,{...migrate,compatibility:third.release.compatibility})).status).toBe(409)
  expect((await read<Slot>(endpoint,account)).save).toBeNull()
  expect((await update(3,'')).save).toMatchObject({revision:2,score:ticks+5})
},30000)

test('A published program resumes from a verified cloud save without exposing or trusting VM state',async()=>{
  const {create,publish,read,send,signup}=await fixture()
  const account=await signup('orbit_pilot',true)
  const game=await create(creativeWorld({...orbit,memory:'Creator-only mission notes'}))
  const slug=(await publish('games/'+game.id,1)).live!.path.slice(6)
  const {game:{config,release}}=await read<PublicPlay>('play/'+slug)
  expect(config.creative).toEqual({...orbit,memory:''})
  const path='player/progress/'+slug
  const {gameId,compatibility}=release
  const {player}=await read<Slot>(path,account)
  const run={playerId:player.id,gameId,compatibility,round:crypto.randomUUID()}
  const moves=encode(packFree(0))
  const point=(tick:number)=>({schema:2,config:compatibility,tick,tape:moves.repeat(tick)})
  const start={...run,revision:0,checkpoint:point(15)}
  const {save:first}=await read<Slot>(path,account,start)
  expect(first).toMatchObject({status:'paused',revision:1,checkpoint:start.checkpoint})
  expect(first).not.toHaveProperty('free')
  type Stored=PlaySave & {free:FreeSnapshot}
  const trusted=await read<Stored>('/test/verified')
  expect(trusted.free).toEqual(createFree(orbit,start.checkpoint.tape).snapshot())
  const next={...run,revision:1,checkpoint:point(30)}
  const verified=verifyWorld(config,next.checkpoint,compatibility,trusted)!
  expect(verified.replayedTicks).toBe(15)
  expect(verified.free).toEqual(createFree(orbit,next.checkpoint.tape).snapshot())
  const forged={...trusted.free,score:999999}
  expect((await send(path,account,{...next,checkpoint:{...next.checkpoint,free:forged}})).status).toBe(400)
  const {save:second}=await read<Slot>(path,account,{...next,free:forged,score:forged.score})
  expect(second).toMatchObject({revision:2,score:verified.result.score,checkpoint:next.checkpoint})
  expect(second).not.toHaveProperty('free')
  const collision=await send(path,account,next)
  expect(collision.status).toBe(409)
  expect(await collision.json()).toEqual({conflict:true,save:second})
  const stored=await read<Stored>('/test/verified')
  expect(stored.free).toEqual(verified.free)
  const loaded=await read<Slot>(path,account)
  expect(loaded.save).toEqual(second)
  const client=createFree(config.creative!,loaded.save!.checkpoint.tape)
  for(let n=0;n<30;n++)client.step()
  expect(client.snapshot()).toEqual(verifyWorld(config,point(60),compatibility,stored)!.free)
  const branch={...point(60),tape:encode(packFree(1))+moves.repeat(59)}
  expect(verifyWorld(config,branch,compatibility,stored)!.replayedTicks).toBe(60)
  expect(JSON.stringify(await read('player/dashboard',account))).not.toContain('"rows":')
  expect(await read('/test/usage')).toEqual([])
},18000)

test('guide conversations follow the account, game and character, never a creator or a different release by accident',async()=>{
  const {read,send,owner,create,signup,publish,project}=await fixture()
  const player=await signup('walker',true)
  const game=await create(story),another=await create(story)
  const path='games/'+game.id
  const privateGame={projectId:game.id,version:1,stage:1,action:'read'}
  expect((await send('npc','',privateGame)).status).toBe(401)
  expect((await send('npc',player,privateGame)).status).toBe(403)
  expect((await send('npc',await signup('unrelated'),privateGame)).status).toBe(404)
  expect((await send('npc',owner,{...privateGame,version:2})).status).toBe(409)
  expect((await send('npc',owner,{...privateGame,stage:16})).status).toBe(400)
  const live=(await publish(path,1)).live!
  const target={slug:live.path.slice(6),release:1,stage:1,action:'read'}
  const {cursor}=await read<Memory>('npc',player,target)
  const turn={...target,cursor,id:crypto.randomUUID(),action:'send',prompt:'Call me Feather. I like flags.',state:free}
  for(const invalid of [{history:[]},{state:{...free,questVariant:3}},{prompt:' '},{prompt:'a'.repeat(301)},{score:50}]){
    expect((await send('npc',player,{...turn,...invalid})).status).toBe(400)
  }
  const res=await send('npc',player,turn)
  expect(res.status).toBe(202)
  const {npc}=await res.json() as {npc:GuideContext}
  expect(npc.guide.name).toBe('Pip')
  expect(npc.available.map(q=>q.variant)).toContain(3)
  expect(npc.available.map(q=>q.variant)).not.toContain(5)
  expect(JSON.stringify(npc)).not.toMatch(/walker|world_author|Private notes/)
  expect((await send('npc',player,{...turn,id:crypto.randomUUID()})).status).toBe(409)
  const finish=(request:object,variant:number|null)=>send('/internal/npc',player,
    {request,reply:'Feather, try the first checkpoint.',variant,usage:{inputTokens:110,cachedTokens:0,outputTokens:36}})
  const done=await finish(turn,3)
  const memory=await done.json() as Memory
  expect(memory).toMatchObject({offer:3,turns:[{prompt:turn.prompt,variant:3}]})
  expect((await send('npc',player,{...turn,id:crypto.randomUUID()})).status).toBe(409)
  expect((await send('npc',player,{...turn,cursor:memory.cursor})).status).toBe(409)
  expect(await read('npc',player,{...target,stage:2})).toMatchObject({turns:memory.turns,offer:null})
  expect(await read('npc',player,{...target,stage:6})).toMatchObject({turns:[],offer:null})
  expect(await read('npc',owner,target)).toMatchObject({turns:[]})
  const other=(await publish('games/'+another.id,1)).live!
  expect(await read('npc',player,{...target,slug:other.path.slice(6)})).toMatchObject({turns:[]})
  const next={...turn,id:crypto.randomUUID(),cursor:memory.cursor,state:{...free,quest:1,questVariant:3}}
  expect(await (await send('npc',player,next)).json()).toMatchObject({npc:{current:{status:'active'},available:[],history:memory.turns}})
  expect((await finish(next,1)).status).toBe(502)
  expect((await finish(next,null)).status).toBe(409)
  await project(path,{version:1,draft:draft({...story,shop:undefined})})
  await publish(path,2)
  expect(await read('npc',player,{...target,release:2})).toMatchObject({turns:memory.turns,offer:null})
  target.release=2
  const late={...next,release:2,id:crypto.randomUUID()}
  expect((await send('npc',player,late)).status).toBe(202)
  await read('npc',player,{...target,action:'forget',cursor:memory.cursor})
  expect((await finish(late,null)).status).toBe(409)
  expect(await read('npc',player,target)).toMatchObject({turns:[],offer:null})
  await project(path+'/unpublish',{version:2,expectedRelease:2})
  expect((await send('npc',player,target)).status).toBe(409)
},20000)

test('generated quests stay private, follow the stage and cannot be overwritten by a hint or stale edition',async()=>{
  const {owner,create,send,read,project}=await fixture()
  const {id:projectId}=await create(story)
  const target={projectId,version:1,stage:1,action:'read'}
  const {cursor}=await read<Memory>('npc',owner,target)
  const turn={...target,cursor,action:'send',id:crypto.randomUUID(),prompt:'Connect the lights!',state:free}
  const chain=[
    {kind:'coins',goal:2,title:'Sparks',story:'We need sparks for the lantern.'},
    {kind:'flag',goal:1,title:'Signal',story:'Light the first signal.'},
    {kind:'coins',goal:8,title:'Beacon',story:'Power the great beacon.'},
  ]
  const goals=chain.map(({kind,goal})=>({kind,goal}))
  const start=async(request:object)=>{
    const response=await send('npc',owner,request)
    expect(response.status).toBe(202)
    return (await response.json() as {npc:GuideContext}).npc
  }
  const finish=(request:object,offer?:unknown)=>send('/internal/npc',owner,{request,reply:'Follow my lights.',
    variant:null,chain:offer,usage:{inputTokens:500,cachedTokens:0,outputTokens:130}})
  expect(await start(turn)).toMatchObject({limits:{coins:16,patrol:0,flag:2,boss:0}})
  expect((await finish(turn,[{...chain[0],goal:123}])).status).toBe(502)
  const retry={...turn,id:crypto.randomUUID()}
  await start(retry)
  const saved=await (await finish(retry,chain)).json() as Memory
  expect(saved).toMatchObject({offer:null,chain})
  expect(await read('npc',owner,target)).toMatchObject({chain})
  expect(await read('npc',owner,{...target,stage:2})).toMatchObject({chain:null,turns:saved.turns})
  const active={...free,quest:1,goals,index:1}
  const hint={...turn,cursor:saved.cursor,id:crypto.randomUUID(),prompt:'What comes next?',state:active}
  for(const change of [{index:3},{quest:0},{goals:chain},{questStep:2},{index:0,quest:2,questStep:2,questDone:1}]){
    expect((await send('npc',owner,{...hint,state:{...active,...change}})).status).toBe(400)
  }
  expect(await start(hint)).toMatchObject({progress:{goals,index:1},available:[],current:{status:'active'}})
  expect((await finish(hint,chain)).status).toBe(502)
  const again={...hint,id:crypto.randomUUID()}
  await start(again)
  expect(await (await finish(again)).json()).toMatchObject({chain})
  await project('games/'+projectId,{version:1,draft:draft({...story,shop:undefined})})
  expect(await read('npc',owner,{...target,version:2})).toMatchObject({chain:null,offer:null})
},15000)

test('cloud replay restores a chain in progress, rejects partial or repeated claims and carries rewards through a gate',async()=>{
  const {create,publish,send,read,signup}=await fixture()
  const player=await signup('lantern_keeper',true)
  const game=await create(story)
  const live=(await publish('games/'+game.id,1)).live!
  const path='player/progress/'+live.path.slice(6)
  const slot=await read<Slot>(path,player)
  const {gameId,compatibility}=slot.release
  const base={gameId,compatibility,playerId:slot.player.id,round:crypto.randomUUID()}
  const w=createWorld(story)
  let tape=''
  const input=(mask:number)=>{tickWorld(w,mask);tape+=encodeWorldInput(mask)}
  const chain=CHAIN+encodeChain([{kind:'coins',goal:2},{kind:'flag',goal:1},{kind:'coins',goal:10}])
  input(chain)
  const full=(tape:string)=>({...base,revision:0,checkpoint:{schema:2,config:compatibility,tick:tape.length,tape}})
  expect((await send(path,player,full(tape.slice(0,2)))).status).toBe(400)
  expect((await send(path,player,full(tape+'+'))).status).toBe(400)
  const route=stageMoves(story.stages![0])
  let i=0
  while(i<route.length&&!w.variables.questDone)input(route[i++])
  input(CLAIM)
  expect(w.variables).toMatchObject({quest:1,questIndex:1,questCount:3,questDone:0})
  const first=await read<Slot>(path,player,full(tape))
  expect(first.save).toMatchObject({score:w.score,revision:1,status:'paused'})
  const delta=(revision:number,after:number,moves:string)=>({...base,revision,delta:{after,moves}})
  const after=tape.length
  expect((await send(path,player,delta(1,after,'+'))).status).toBe(400)
  expect((await send(path,player,delta(1,after,encodeWorldInput(chain)))).status).toBe(400)
  expect((await read<Slot>(path,player)).save).toEqual(first.save)
  while(i<route.length&&w.stage===1){
    input(route[i++])
    if(w.variables.quest===1&&w.variables.questDone)input(CLAIM)
  }
  expect(w.stage).toBe(2)
  expect(w.variables).toMatchObject({chainJournal:1,journal:1})
  expect(await read(path,player,delta(1,after,tape.slice(after)))).toMatchObject({accepted:{score:w.score,revision:2}})
  const boundary=tape.length
  input(chain)
  for(const move of stageMoves(story.stages![1]).slice(0,12))input(move)
  await read(path,player,delta(2,boundary,tape.slice(boundary)))
  expect((await read<Slot>(path,player)).save).toMatchObject({score:w.score,checkpoint:{tape},revision:3})
},15000)

test('NPC memory keeps the latest ten turns across days and clears on account deletion',async()=>{
  const {owner,create,send,read,deleteOwner}=await fixture()
  const {id:projectId}=await create(story)
  const target={projectId,version:1,stage:1}
  let {cursor}=await read<Memory>('npc',owner,{...target,action:'read'})
  for(let i=0;i<12;i++){
    if(i===9)await read('/test/day')
    const request={...target,action:'send',id:crypto.randomUUID(),cursor,state:free,prompt:'Turn '+i}
    expect((await send('npc',owner,request)).status).toBe(202)
    const next=await read<Memory>('/internal/npc',owner,{request,reply:'Here with you!',variant:null,
      usage:{inputTokens:100,cachedTokens:0,outputTokens:8}})
    cursor=next.cursor
  }
  const final=await read<Memory>('npc',owner,{...target,action:'read'})
  expect(final.turns.map(t=>t.prompt)).toEqual(Array.from({length:10},(_,i)=>'Turn '+(i+2)))
  expect(await read('/test/threads')).toEqual({threads:1})
  await deleteOwner()
  expect(await read('/test/threads')).toEqual({threads:0})
},15000)

test('world drafts, release identities and rollback keep the same link while compatibility follows gameplay', async () => {
  const {read,create,project,publish,send} = await fixture()
  const original = await create(puzzleSample)
  const path = 'games/' + original.id
  expect(original.live).toBeNull()
  expect((await send(path)).status).toBe(401)
  const live = (await publish(path,1)).live!
  const play = live.path.slice(1)
  const first = (await read<PublicPlay>(play)).game
  expect(first.config).toEqual(puzzleSample)
  expect(first.release).toMatchObject({engine:2,schema:1,number:1,compatibility:live.compatibility})
  expect(JSON.stringify(first)).not.toContain(privatePrompt)
  const cosmetic = {...puzzleSample, title:'New cover', background:'#16123B',
    objects:puzzleSample.objects.map(o=>({...o,color:'#FACEAA'}))}
  await project(path,{version:1,draft:draft(cosmetic)})
  expect((await read<PublicPlay>(play)).game).toEqual(first)
  expect((await send(path,'',{version:1,draft:draft(cosmetic)})).status).toBe(401)
  const second = await publish(path,2)
  expect(second.live).toMatchObject({path:live.path,compatibility:live.compatibility,number:2})
  const changed = {...cosmetic,rules:[...cosmetic.rules,'player if tick==720 => lose']}
  await project(path,{version:2,draft:draft(changed)})
  const next = await publish(path,3)
  expect(next.live?.compatibility).not.toBe(live.compatibility)
  expect((await read<PublicPlay>(play)).game.release.gameId).toBe(first.release.gameId)
  const rollback = await project(path+'/rollback',{version:3,number:1,expectedRelease:3})
  expect(rollback.config).toEqual(changed)
  expect(rollback.live).toMatchObject({number:4,version:1,compatibility:live.compatibility,path:live.path})
  expect((await read<PublicPlay>(play)).game.config).toEqual(puzzleSample)
  expect((await project(path+'/unpublish',{version:3,expectedRelease:4})).live).toBeNull()
  expect((await send(play)).status).toBe(404)
  expect((await send(play.replace('play/','reviews/'))).status).toBe(404)
}, 15000)

test('invalid world data and a stale or foreign version cannot alter a published game or trigger an AI charge', async () => {
  const {send,read,create,project,publish,signup,owner} = await fixture()
  const other = await signup('other_author')
  const original = await create(spaceSample)
  const path = 'games/' + original.id
  const live = (await publish(path,1)).live!
  const valid=draft(spaceSample)
  expect((await send('games',owner,{draft:{...valid,art:0}})).status).toBe(400)
  for (const config of [
    {...spaceSample,schema:99}, {...spaceSample,script:'unsafe'},
    {...spaceSample,objects:[]}, {...spaceSample,rules:['ship => fetch(url)']},
    {...spaceSample,objects:[{...spaceSample.objects[0],shape:'<script>'}]},
  ]) {
    const body = {draft:{...valid,config}}
    expect((await send('games',owner,body)).status).toBe(400)
    expect((await send(path,owner,{...body,version:1})).status).toBe(400)
  }
  const edit = {id:crypto.randomUUID(),projectId:original.id,version:1}
  expect((await send('/internal/reserve',other,edit)).status).toBe(404)
  expect((await send('/internal/reserve',owner,{...edit,version:2})).status).toBe(409)
  expect(await read('/test/usage')).toEqual([])
  const createId=crypto.randomUUID()
  await read('/internal/reserve',owner,{id:createId,mode:'world'})
  expect(await read('/test/usage')).toEqual([{prompt_version:'jotcade_world_v1',held:50000}])
  await read('/internal/settle',owner,{id:createId,success:true,usage:{inputTokens:400,cachedTokens:0,outputTokens:500}})
  const proposed = await read('/internal/reserve',owner,edit)
  expect(proposed).toEqual({ok:true,base:{config:spaceSample,art:null}})
  expect(JSON.stringify(proposed)).not.toContain(privatePrompt)
  expect((await send('/internal/reserve',owner,edit)).status).toBe(409)
  expect(await read('/test/usage')).toEqual([
    {prompt_version:'jotcade_world_v1',held:0},{prompt_version:'jotcade_world_edit_v1',held:50000},
  ])
  const failed=await read('/internal/settle',owner,{id:edit.id,success:false,
    usage:{inputTokens:400,cachedTokens:0,outputTokens:500}})
  expect(failed).toMatchObject({personalRemaining:4,usage:{costMicros:2550}})
  expect((await send('/internal/reserve',owner,edit)).status).toBe(409)
  expect((await project(path)).version).toBe(1)
  expect((await read<PublicPlay>(live.path.slice(1))).game.config).toEqual(spaceSample)
}, 15000)

// A deterministic test course. Right held for exactly 80 frames reaches the
// target at x=700. Only server replay can establish that win and score.
const course:WorldSpec = {
  kind:'world',schema:1,title:'Beacon Test',theme:'space',background:'#100D32',
  description:'Reach the beacon.',instructions:'Hold Right to fly to the beacon.',
  variables:[],objects:[
    {id:'pilot',shape:'ship',color:'#58F6EF',x:60,y:240,w:40,h:40,vx:0,vy:0,start:true},
    {id:'light',shape:'star',color:'#EEAF55',x:700,y:240,w:40,h:40,vx:0,vy:0,start:true},
  ],
  rules:['pilot => add x (right-left)*8; clamp','pilot if right => add score 1','pilot if x>=700 => win'],
}
const tape = (config:string,tick:number) => ({schema:2,config,tick,tape:WORLD_INPUTS[2].repeat(tick)})

test('cloud progress and reviews replay world inputs and refuse forged results and old physics', async () => {
  const {send,read,create,project,publish,signup} = await fixture()
  const player=await signup('pilot_player',true)
  const game=await create(course)
  const path='games/'+game.id
  const live=(await publish(path,1)).live!
  const slug=live.path.split('/').pop()!
  const saves='player/progress/'+slug
  const reviews='reviews/'+slug
  const slot=await read<Slot>(saves,player)
  const {gameId,compatibility}=slot.release
  const round=crypto.randomUUID()
  const start={gameId,round,release:1}
  const proof=await send(reviews+'/start',player,start)
  expect(proof.status).toBe(200)
  const cookie=player+'; '+proof.headers.get('set-cookie')!.split(';')[0]
  const {ticket}=await proof.json() as {ticket:string}
  const complete=(checkpoint:object)=>send(reviews+'/finish',cookie,{...start,ticket,checkpoint})
  const packet={gameId,compatibility,playerId:slot.player.id,round,revision:0}
  const partial=tape(compatibility,25)
  const win=tape(compatibility,80)
  for(const checkpoint of [
    {...win,schema:1},{...win,score:999999},{...win,tape:'!'.repeat(80)},
    {...win,tick:77},tape('another-game',80),tape(compatibility,81),
  ]) {
    expect((await send(saves,player,{...packet,checkpoint})).status).toBe(400)
    expect((await complete(checkpoint)).status).toBe(400)
  }
  const halfway=await read<Slot>(saves,player,{...packet,checkpoint:partial,score:9999})
  expect(halfway.save).toMatchObject({status:'paused',score:25,best:25,revision:1})
  expect((await send(saves,player,{...packet,checkpoint:win})).status).toBe(409)
  const finish=await read<Slot>(saves,player,{...packet,revision:1,checkpoint:win})
  expect(finish.save).toMatchObject({status:'won',score:80,best:80,percent:100,revision:2})
  const vote={gameId,action:'save',requestId:crypto.randomUUID(),stars:5,text:'Clear controls'}
  expect((await send(reviews,player,vote)).status).toBe(403)
  await read('/test/elapsed')
  expect((await complete(partial)).status).toBe(400)
  expect((await complete(win)).status).toBe(200)
  expect((await complete(win)).status).toBe(403)
  expect((await send(reviews,player,vote)).status).toBe(201)
  await project(path,{version:1,draft:draft({...course,background:'#241256'})})
  await publish(path,2)
  expect((await read<Slot>(saves,player)).save).toEqual(finish.save)
  await project(path,{version:2,draft:draft({...course,rules:[...course.rules,'pilot if tick==500 => lose']})})
  await publish(path,3)
  expect(await read<Slot>(saves,player)).toMatchObject({save:null,incompatible:true})
  expect((await send(saves,player,{...packet,revision:2,checkpoint:win})).status).toBe(409)
  expect(await read(reviews)).toMatchObject({summary:{average:5,count:1}})
  await project(path+'/rollback',{version:3,number:1,expectedRelease:3})
  expect((await read<Slot>(saves,player)).save).toEqual(finish.save)
},15000)
