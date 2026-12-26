import {afterAll,beforeAll,beforeEach,expect,test} from 'vitest'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {arenaWorld} from '../../src/arena/project'
import {createArena,defaultArena,stepArena,viewArena} from '../../src/arena'
import {applyConnections,delta,unpack,update,type Replay,type Message,type PackedDelta} from '../../src/arena/net/protocol'
import {roomInput} from './arena'
import {compatible,fairSeats,ratingRange} from './arenaQueue'
import {ARENA_ENGINE,initializeRoom} from '../../src/arena/net/protocol'

const origin='https://staging.jotcade.com'
const config=arenaWorld({...defaultArena(),teamSize:1,lanes:1,minutes:5})
const guest=()=>crypto.randomUUID()
const hero=config.arena.heroes[0]
let mf:Miniflare
let slug:string,id:string,creator:string,opponent:string
let client=0
beforeEach(()=>{client++})

beforeAll(async()=>{
  // Simulate the end of a real five-minute match within one test invocation.
  // Test-only subclass skips broadcasting intermediate frames during fast-forward.
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:[
      "import {arenaRoute,ArenaRoom} from './server/staging/arena'",
      "import {StudioStore} from './server/staging/accounts'",
      "export class Registry extends StudioStore {",
      "  async fetch(req){",
      "    if(new URL(req.url).pathname!=='/seed-ranks')return super.fetch(req);",
      "    const {ratings,expire,age}=await req.json();",
      "    if(ratings)for(const [user,rating] of Object.entries(ratings))this.sql.exec('INSERT OR REPLACE INTO arena_ladder SELECT g.game_id,1,p.id,0,0,? FROM players p CROSS JOIN game_identities g WHERE p.username=?',rating,user);",
      "    if(ratings===null)this.sql.exec('DELETE FROM arena_ladder');",
      "    if(expire)this.sql.exec('UPDATE arena_queue SET expires=0 WHERE code=?',expire);",
      "    if(age)this.sql.exec('UPDATE arena_queue SET joined=joined-? WHERE account=1',age);",
      "    return Response.json({active:this.sql.exec('SELECT count(*) AS count FROM arena_queue').one().count})",
      "  }",
      "}",
      "export class TestRoom extends ArenaRoom {",
      "  async fetch(req){",
      "    if(new URL(req.url).pathname==='/deadline'){",
      "      this.match.starts=Date.now()-1;",
      "      this.search(this.match);return Response.json({ok:true})",
      "    }",
      "    if(new URL(req.url).pathname==='/watch-delay'){",
      "      const state=this.match.state;",
      "      while(state.tick<=155)this.tick();",
      "      return Response.json({tick:state.tick})",
      "    }",
      // Run a complete input burst in one task so a wall-clock tick can
      // never race between the two commands that should coalesce.
      "    if(new URL(req.url).pathname==='/burst'){",
      "      const actions=await req.json(),[player]=this.sessions;",
      "      for(const action of actions)this.handle(player,JSON.stringify(action));",
      "      return Response.json(this.pending[player.seat]?.map(i=>i.action)??[])",
      "    }",
      "    if(new URL(req.url).pathname==='/checkpoint'){",
      // Simulate a disconnect flush and wake-up at a 50 ms boundary.
      "      if(Number.isInteger(this.match.state.tick))this.tick();",
      "      this.save();this.match=null;this.load();",
      "      const [player]=this.sessions,stamp=this.match.state.tick;",
      "      this.handle(player,JSON.stringify({move:{x:366,y:414},seq:912}));",
      "      this.tick();this.save();",
      "      return Response.json({stamp,tick:this.match.state.tick})",
      "    }",
      "    if(new URL(req.url).pathname==='/prior-engine'){",
      "      this.match.engine=Number(new URL(req.url).searchParams.get('version'));",
      "      this.save();return Response.json({ok:true})",
      "    }",
      "    if(new URL(req.url).pathname==='/idle'){",
      "      this.idleSince=Date.now()-181000;",
      "      this.tick();",
      "      return Response.json({sessions:this.sessions.size,running:!!this.timer})",
      "    }",
      "    if(new URL(req.url).pathname==='/finish'){",
      "      const state=this.match.state;",
      "      this.broadcast=()=>{};",
      "      while(state.winner===null)this.tick();",
      "      return Response.json(state)",
      "    }",
      "    return super.fetch(req)",
      "  }",
      "}",
      "export default {fetch(req,env){",
      "  const url=new URL(req.url);",
      "  if(['/finish','/watch-delay','/idle','/deadline','/burst','/checkpoint','/prior-engine'].includes(url.pathname))return env.ARENA.getByName(url.searchParams.get('room')).fetch(req);",
      "  if(url.pathname==='/api/arena'){",
      "    if(req.method==='POST'){req=new Request(req);req.headers.set('CF-Connecting-IP','192.0.2.'+req.headers.get('X-Test-Client'))}",
      "    return arenaRoute(req,env);",
      "  }",
      "  return env.STUDIO.getByName('jotcade-staging-v1').fetch(req)",
      "}}"
    ].join('\n')}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({
    cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{STUDIO:{className:'Registry',useSQLite:true,unsafeUniqueKey:'arena-test-studio'},
      ARENA:{className:'TestRoom',useSQLite:true,unsafeUniqueKey:'arena-test-room'}},
  }))
  creator=await signup('watchtower')
  opponent=await signup('belltower')
  const result=await post('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Test arena'}},creator)
  expect(result.status).toBe(200)
  id=(await result.json() as {game:{id:string}}).game.id
  const release=await post('/api/games/'+id+'/publish',{visibility:'unlisted',version:1,expectedRelease:null},creator)
  expect(release.status).toBe(200)
  slug=(await release.json() as {game:{live:{path:string}}}).game.live.path.slice('/play/'.length)
},30000)
afterAll(async()=>mf?.dispose())
function post(path:string,body:object,cookie='',site=origin){
  return mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:site,Cookie:cookie,'Content-Type':'application/json','X-Test-Client':String(client)},
    body:JSON.stringify(body)})
}
async function signup(username:string){
  const r=await post('/api/signup',{username,password:crypto.randomUUID()})
  expect(r.status).toBe(200)
  return r.headers.get('Set-Cookie')!.split(';')[0]
}
function reserve(mode:string,code='',key=guest(),cookie='',release=slug){
  return post('/api/arena',{mode,slug:release,guest:key,hero,code},cookie)
}
type Ticket={code:string;ticket:string}
function connect(t:Ticket,wire=''){
  return mf.dispatchFetch(origin+'/api/arena?room='+t.code+'&ticket='+t.ticket+(wire?'&wire='+wire:''),{headers:{Origin:origin,Upgrade:'websocket'}})
}
async function open(mode:string,code='',key=guest(),cookie='',release=slug,wire=''){
  const admission=await reserve(mode,code,key,cookie,release)
  expect(admission.status).toBe(200)
  const ticket=await admission.json() as Ticket
  const response=await connect(ticket,wire)
  expect(response.status).toBe(101)
  const ws=response.webSocket!
  type Packet=Message|PackedDelta
  const queue:Packet[]=[]
  ws.addEventListener('message',e=>queue.push(JSON.parse(String(e.data))))
  ws.accept()
  async function next<K extends Packet['type']>(type:K){
    await expect.poll(()=>queue.some(m=>m.type===type),{timeout:4000,interval:15}).toBe(true)
    return queue.splice(queue.findIndex(m=>m.type===type),1)[0] as Extract<Packet,{type:K}>
  }
  return {ws,queue,ticket,next}
}

test('mixed wire versions share a fog-filtered baseline and only the reconnecting socket gets a new frame',async()=>{
  const primary=guest(),host=await open('private','',primary,'',slug,'1')
  const code=host.ticket.code
  const legacy=await open('join',code,guest(),'',slug,'unknown')
  let returning:Awaited<ReturnType<typeof open>>|undefined
  try{
    host.ws.send('start')
    const first=(await host.next('frame')).state
    await legacy.next('frame')
    const frame=update(first,unpack(await host.next('packed')))
    expect(first.hz).toBe(20)
    expect(frame.tick).toBe(.5)
    expect(frame.seed).toBe(0)
    expect(frame.units.some(u=>u.id===1)).toBe(false)
    expect((await legacy.next('delta')).tick).toBe(.5)
    returning=await open('join',code,primary,'',slug,'1')
    const snapshot=(await returning.next('frame')).state
    expect(snapshot.tick).toBeGreaterThanOrEqual(.5)
    expect(snapshot.units.some(u=>u.id===1)).toBe(false)
    const next=unpack(await returning.next('packed'))
    expect(next.tick).toBe(snapshot.tick+.5)
    await expect.poll(()=>legacy.queue.some(m=>m.type==='delta'&&m.tick===next.tick)).toBe(true)
    const ticks=legacy.queue.filter(m=>m.type==='delta').map(m=>m.tick)
    expect(ticks).toEqual(ticks.map((_,i)=>1+i*.5))
    expect(legacy.queue.some(m=>m.type==='packed'||m.type==='frame')).toBe(false)
  }finally{
    legacy.ws.close()
    returning?.ws.close()
    if(!returning)host.ws.close()
  }
})

test.each([2,3])('existing v%i rooms stay on the 10 Hz clock and unnumbered wire format',async version=>{
  const host=await open('private','',guest(),'',slug,'1')
  try{
    const code=host.ticket.code
    await mf.dispatchFetch(origin+'/prior-engine?room='+code+'&version='+version)
    host.ws.send('start')
    const state=(await host.next('frame')).state
    expect(state.hz).toBeUndefined()
    expect(Boolean(state.advanced)).toBe(version===3)
    expect((await host.next('packed')).tick).toBe(1)
    const move={move:{x:450,y:480}}
    const commands=await post('/burst?room='+code,[{cast:0,seq:1},move])
    expect(await commands.json()).toEqual([move])
    expect((await host.next('packed')).ack).toBeUndefined()
  }finally{host.ws.close()}
})

test('wire 2 retires predictions at the matching simulation step for one session only',async()=>{
  const key=guest(),host=await open('private','',key,'',slug,'2')
  const code=host.ticket.code
  const other=await open('join',code,guest(),'',slug,'2')
  const move={move:{x:450,y:480}}
  let replacement:Awaited<ReturnType<typeof open>>|undefined
  try{
    host.ws.send('start')
    await Promise.all([host.next('frame'),other.next('frame')])
    host.ws.send(JSON.stringify({...move,seq:1}))
    const has=(seq:number)=>host.queue.some(m=>m.type==='packed'&&m.ack===seq)
    await expect.poll(()=>has(1)).toBe(true)
    const confirmed=host.queue.find(m=>m.type==='packed'&&m.ack===1) as PackedDelta
    expect(unpack(confirmed).units.some(u=>u.id===0&&u.goal?.x===450)).toBe(true)
    const cast={cast:0}
    const burst=await post('/burst?room='+code,[
      {...cast,seq:1},{...cast,seq:0},{...cast,seq:2.5},{...cast,seq:99999,seat:1},
      {...move,seq:2},{move:{x:135,y:375},seq:3},{...cast,seq:4},
      {...cast,seq:5},{...cast,seq:6},{...move,seq:7},
    ])
    expect(await burst.json()).toEqual([{move:{x:135,y:375}},cast,cast,cast])
    await expect.poll(()=>has(7)).toBe(true)
    const acks=host.queue.filter((m):m is PackedDelta=>m.type==='packed'&&m.ack!==undefined)
    expect(acks.map(m=>m.ack)).toEqual([1,3,4,5,7])
    expect(acks.slice(1).map(m=>m.tick-acks[1].tick)).toEqual([0,.5,1,1.5])
    await expect.poll(()=>other.queue.some(m=>m.type==='packed'&&m.tick===acks.at(-1)!.tick)).toBe(true)
    expect(other.queue.some(m=>'ack' in m)).toBe(false)
    replacement=await open('join',code,key,'',slug,'2')
    expect(await replacement.next('frame')).not.toHaveProperty('ack')
    replacement.ws.send(JSON.stringify({...move,seq:1}))
    await expect.poll(()=>replacement!.queue.some(m=>m.type==='packed'&&m.ack===1)).toBe(true)
  }finally{
    other.ws.close()
    replacement?.ws.close()
    if(!replacement)host.ws.close()
  }
})

test('built-in Frostveil rooms have isolated matchmaking, roster, rankings and reconnects',async()=>{
  const game={slug:'frostveil',hero:'vaeli',guest:guest()}
  const request=(mode:string,patch:object={})=>post('/api/arena',{...game,mode,...patch})
  expect((await request('private',{hero:'flint'})).status).toBe(400)
  const host=await request('private',{teamSize:1,spec:{minutes:1}})
  expect(host.status).toBe(200)
  const {code}=await host.json() as Ticket
  expect((await request('join',{code,guest:guest(),hero:'tharro'})).status).toBe(200)
  expect((await reserve('join',code)).status).toBe(404)
  expect((await request('rankings')).status).toBe(200)
  expect((await request('quick')).status).toBe(200)
  expect((await request('join',{code})).status).toBe(200)
})

test('admission trusts the release, origin and server-only results, not caller IDs or scores',async()=>{
  expect((await post('/api/arena',{mode:'private',slug,hero,guest:guest()},'','https://other.invalid')).status).toBe(403)
  expect((await post('/api/arena',{mode:'result',winner:0,slug,teams:[[1],[2]]})).status).toBe(400)
  expect((await post('/api/arena',{mode:'queue',action:'start',tickets:[]})).status).toBe(400)
  expect((await post('/api/arena',{mode:'private',slug,hero:'madeUp',guest:guest()})).status).toBe(400)
  expect((await post('/api/arena',{mode:'private',slug:'no-such-slug',hero,guest:guest()})).status).toBe(404)
  expect((await reserve('join','ABCD12345678')).status).toBe(404)
  expect((await reserve('watch','x')).status).toBe(400)
  expect((await post('/api/arena',{mode:'private',slug,hero,guest:guest(),data:'x'.repeat(2048)})).status).toBe(400)
})

test('only one validated control intent enters the simulation or the replay tape per seat and tick',()=>{
  expect(roomInput({cast:0,target:1,aim:{x:11.01111,y:27.98}})).toEqual({cast:0,target:1,aim:{x:11,y:28}})
  expect(roomInput({buy:'mana-stone'})).toEqual({buy:'mana-stone'})
  expect(roomInput({chop:{x:95.119,y:155.81}})).toEqual({chop:{x:95.1,y:155.8}})
  expect(roomInput({chop:{x:123,y:234},cast:1})).toBeNull()
  for(const malformed of [null,[],{},'win',{seat:0},{tick:22},{gold:500},{cooldowns:[]},{winner:1},{use:6},
    {move:{x:Infinity,y:0}},{move:{x:0,y:1},buy:'item'},{move:{x:5,y:3,hp:1}},{cast:4},{sell:-1},{aim:{x:2,y:3}}]){
    expect(roomInput(malformed)).toBeNull()
  }
})

test('a target or chop replaces a pending walk without delaying casts or bypassing the input cap',async()=>{
  const player=await open('private')
  try{
    player.ws.send('start')
    await player.next('frame')
    const move={move:{x:500,y:450}},target={target:1},cast={cast:0},chop={chop:{x:333,y:426}},buy={buy:'mana-stone'}
    const burst=await post('/burst?room='+player.ticket.code,[move,move,target,cast,move,chop,buy,{cast:1}])
    expect(await burst.json()).toEqual([target,cast,chop,buy])
  }finally{player.ws.close()}
})

test('private guests use one-use tickets, host start, fog, reserved reconnect seats and delayed spectators',async()=>{
  const guest1=guest(),guest2=guest()
  const a=await open('private','',guest1)
  expect((await a.next('lobby'))).toMatchObject({host:true,seat:0})
  const {code}=a.ticket
  expect((await connect(a.ticket)).status).toBe(403)
  const b=await open('join',code,guest2)
  const lobby=await b.next('lobby')
  expect(lobby).toMatchObject({host:false,seat:1})
  expect(JSON.stringify(lobby)).not.toContain(guest1)
  expect((await reserve('join',code)).status).toBe(409)
  expect((await reserve('watch',code,guest1)).status).toBe(409)
  const observer=await open('watch',code)
  expect((await observer.next('lobby')).seat).toBeNull()
  b.ws.send('start')
  await new Promise(r=>setTimeout(r,125))
  expect(a.queue.some(m=>m.type==='frame')).toBe(false)
  a.ws.send('start')
  const first=(await a.next('frame')).state,enemyView=(await b.next('frame')).state
  expect(first.units.find(u=>u.id===1)).toBeUndefined()
  expect(enemyView.units.find(u=>u.id===0)).toBeUndefined()
  expect(first.seed).toBe(0)
  expect(first.advanced).toBeDefined()
  expect(enemyView.advanced).toBeDefined()
  expect((await reserve('replay',code)).status).toBe(409)
  a.ws.send(JSON.stringify({seat:1,gold:900000,winner:0}))
  const initial=await a.next('delta')
  expect(initial.winner).toBeNull()
  expect(initial.units.some(u=>u.gold===900000)).toBe(false)
  a.ws.send(JSON.stringify({move:{x:450,y:480}}))
  await expect.poll(()=>a.queue.some(m=>m.type==='delta'&&m.units.some(u=>u.id===0&&u.goal?.x===450)),{timeout:3000}).toBe(true)
  expect(observer.queue.some(m=>m.type==='frame')).toBe(false)
  const delayed=await mf.dispatchFetch(origin+'/watch-delay?room='+code)
  const shown=await observer.next('frame')
  expect((await delayed.json() as {tick:number}).tick-shown.state.tick).toBeGreaterThanOrEqual(150)
  expect(shown.state.seed).toBe(0)
  b.ws.close()
  await expect.poll(()=>a.queue.some(m=>m.type==='delta'&&m.tick>=3)).toBe(true)
  const returning=await open('join',code,guest2)
  expect((await returning.next('lobby')).seat).toBe(1)
  expect((await returning.next('frame')).state.tick).toBeGreaterThan(0)
  expect(await (await mf.dispatchFetch(origin+'/idle?room='+code)).json()).toEqual({sessions:0,running:false})
  expect((await reserve('watch',code)).status).toBe(409)
  const resumed=await open('join',code,guest1)
  expect((await resumed.next('frame')).state.tick).toBeGreaterThan(150)
  resumed.ws.close()
},18000)

test('quick queue starts at capacity, authoritative replay matches final state and ranking settles once',async()=>{
  await post('/seed-ranks',{ratings:null})
  const one=await open('quick','',guest(),creator,slug,'2')
  const {code}=one.ticket
  expect((await one.next('lobby')).host).toBe(false)
  const two=await open('quick','',guest(),opponent)
  expect(two.ticket.code).toBe(code)
  await one.next('frame')
  one.ws.send(JSON.stringify({move:{x:500,y:500}}))
  await expect.poll(()=>one.queue.some(m=>m.type==='packed'&&unpack(m).units.some(u=>u.goal?.x===500))).toBe(true)
  const checkpoint=await (await mf.dispatchFetch(origin+'/checkpoint?room='+code)).json() as {stamp:number;tick:number}
  expect(checkpoint.stamp%1).toBe(.5)
  expect(checkpoint.tick).toBe(checkpoint.stamp+.5)
  const expected=await (await mf.dispatchFetch(origin+'/finish?room='+code)).json() as ReturnType<typeof createArena>
  const getReplay=()=>reserve('replay',code).then(r=>r.json() as Promise<{replay:Replay}>)
  const {replay}=await getReplay()
  expect(replay.engine).toBe(ARENA_ENGINE)
  expect(Object.values(replay.history.find(h=>h[0]===checkpoint.stamp)![2]!)).toContainEqual({move:{x:366,y:414}})
  expect(JSON.stringify(replay)).not.toContain('"seq"')
  expect(JSON.stringify(replay)).not.toContain('watchtower')
  const local=initializeRoom(replay.spec,replay.seed,replay.seats,replay.engine)
  expect(local.advanced).toBeDefined()
  let pointer=0,mask=0
  while(local.tick<replay.ticks&&local.winner===null){
    const next=replay.history[pointer]
    if(next?.[0]===local.tick){
      mask=next[1]
      applyConnections(local,mask)
      stepArena(local,next[2])
      pointer++
    }else{
      applyConnections(local,mask)
      stepArena(local)
    }
  }
  expect(JSON.parse(JSON.stringify(local))).toEqual(expected)
  await getReplay()
  const standings=async()=>(await (await reserve('rankings')).json() as {rankings:unknown[]}).rankings
  await expect.poll(standings).toEqual([
    {name:local.winner===0?'watchtower':'belltower',rating:1016,wins:1,losses:0},
    {name:local.winner===0?'belltower':'watchtower',rating:984,wins:0,losses:1},
  ])
  await expect.poll(()=>one.queue.some(m=>m.type==='lobby'&&Math.abs(m.matchmaking?.delta??0)===16)).toBe(true)
  const me=await (await reserve('rankings','',guest(),creator)).json() as {self:{rating:number};season:{month:string;self:unknown;rankings:unknown[]}}
  expect(me.season.month).toBe(new Date().toISOString().slice(0,7))
  expect(me.season.self).toEqual(me.self)
  expect(me.season.rankings).toEqual(await standings())
  expect(me.self.rating).toBe(local.winner===0?1016:984)
  one.ws.close()
  two.ws.close()
},18000)

test('all queued ratings must fit each player’s window and bot slots are balanced',()=>{
  expect([0,4999,5000,10000,15000,50000].map(ratingRange)).toEqual([100,100,250,400,550,550])
  const party=[{rating:1000,joined:0},{rating:1250,joined:0},{rating:1200,joined:4500}]
  expect(compatible(party,5000)).toBe(false)
  expect(compatible(party,10000)).toBe(true)
  expect(compatible([...party,{rating:1551,joined:0}],20000)).toBe(false)
  const pool=[1600,1580,1230,1210,1140,1130,1100,1060,1010,980]
  for(let side=1;side<=5;side++)for(let size=1;size<=side*2;size++){
    const ratings=pool.slice(0,size),seats=fairSeats(ratings,side)
    expect(new Set(seats).size).toBe(size)
    expect(seats.every(n=>n>=0&&n<side*2)).toBe(true)
    expect(Math.abs(size-2*seats.filter(n=>n<side).length)).toBeLessThanOrEqual(1)
  }
  const groups=fairSeats([1230,1200,1100,1070],2)
  expect(groups.filter(n=>n<2)).toHaveLength(2)
  expect(groups[3]).toBeLessThan(2)
})

test('rated and guest pools are isolated, widening transfers an existing socket and keeps lobby ratings private',async()=>{
  await post('/seed-ranks',{ratings:{watchtower:1250,belltower:1000}})
  const high=await open('quick','',guest(),creator)
  expect((await high.next('lobby')).matchmaking).toMatchObject({eligible:true,rating:1250,range:100})
  const casual=await open('quick')
  const casualCode=casual.ticket.code
  expect((await casual.next('lobby')).matchmaking).toMatchObject({eligible:false,ranked:false})
  const spoof=await post('/api/arena',{mode:'quick',guest:guest(),hero,slug,rating:1250,joined:0,player:'watchtower'},opponent)
  expect(spoof.status).toBe(200)
  const other=await spoof.json() as Ticket
  expect(new Set([high.ticket.code,other.code,casualCode]).size).toBe(3)
  const low=await open('quick','',guest(),opponent)
  expect(low.ticket.code).toBe(other.code)
  expect((await low.next('lobby')).matchmaking).toMatchObject({eligible:true,rating:1000,range:100})
  await post('/seed-ranks',{age:5100})
  const moved=await low.next('transfer')
  expect(moved.code).toBe(high.ticket.code)
  const joining=await open('join',moved.code,guest(),opponent)
  const start=await joining.next('frame')
  expect(start.state.tick).toBe(0)
  expect(joining.queue.some(m=>m.type==='lobby'&&m.matchmaking?.ranked&&m.matchmaking.rating===1000)).toBe(true)
  expect(high.queue.some(m=>m.type==='lobby'&&m.matchmaking?.rating===1000)).toBe(false)
  await mf.dispatchFetch(origin+'/deadline?room='+casualCode)
  const solo=(await casual.next('frame')).state
  expect(solo.units[0].bot).toBe(false)
  expect(casual.queue.some(m=>m.type==='lobby'&&m.matchmaking?.ranked)).toBe(false)
  high.ws.close()
  joining.ws.close()
  casual.ws.close()
},20000)

test('an abandoned queue ticket expires, and concurrent retries reserve exactly one new seat',async()=>{
  const identity=guest()
  const expired=await (await reserve('quick','',identity)).json() as Ticket
  await post('/seed-ranks',{expire:expired.code})
  expect((await connect(expired)).status).toBe(409)
  const retry=()=>reserve('quick','',identity).then(r=>r.json() as Promise<Ticket>)
  const [a,b]=await Promise.all([retry(),retry()])
  expect(a.code).toMatch(/^[0-9A-F]{12}$/)
  expect(a.code).toBe(b.code)
  expect(a.code).not.toBe(expired.code)
  expect(a.ticket).not.toBe(b.ticket)
})

test('delta updates preserve visibility when units spawn, move and disappear',()=>{
  const state=createArena(defaultArena(),48)
  const prior=viewArena(structuredClone(state),0)
  stepArena(state)
  const next=viewArena(state,0)
  expect(update(prior,delta(prior,next))).toEqual(next)
  const reduced={...next,units:next.units.slice(0,8)}
  expect(update(next,delta(next,reduced))).toEqual(reduced)
  expect(JSON.stringify(delta(next,reduced)).length).toBeLessThan(JSON.stringify(next).length)
})

test.each([{teamSize:5,lanes:3},{teamSize:4,lanes:2}] as const)(
  '$teamSize vs $teamSize on $lanes lanes serves concurrent WebSockets and rejects an extra player or unpublished link',async({teamSize,lanes})=>{
  const arena=arenaWorld({...defaultArena(),teamSize,lanes})
  const capacity=teamSize*2
  const project=await post('/api/games',{draft:{config:arena,title:arena.title,description:arena.description,prompt:'Full room'}},creator)
  const game=(await project.json() as {game:{id:string}}).game
  const path='/api/games/'+game.id
  const release=await post(path+'/publish',{visibility:'unlisted',version:1,expectedRelease:null},creator)
  const live=(await release.json() as {game:{live:{path:string;number:number}}}).game.live
  const link=live.path.slice('/play/'.length)
  const owner=await open('private','',guest(),'',link)
  const code=owner.ticket.code
  const others=await Promise.all(Array.from({length:capacity-1},()=>open('join',code,guest(),'',link)))
  const all=[owner,...others]
  try{
    const seats=await Promise.all(all.map(c=>c.next('lobby').then(m=>m.seat)))
    expect([...seats].sort()).toEqual(Array.from({length:capacity},(_,i)=>i))
    expect((await reserve('join',code,guest(),'',link)).status).toBe(409)
    owner.ws.send('start')
    const frames=await Promise.all(all.map(c=>c.next('frame')))
    for(const [i,{state}] of frames.entries()){
      expect(state.spec).toMatchObject({teamSize,lanes})
      expect(state.paths).toHaveLength(lanes)
      expect(state.units.filter(u=>u.kind==='tower')).toHaveLength(lanes*2)
      const allies=state.units.filter(u=>u.kind==='hero'&&!u.bot)
      expect(allies).toHaveLength(teamSize)
      expect(allies.every(u=>u.team===Number(seats[i]!>=teamSize))).toBe(true)
      if(lanes===2)expect(allies.map(u=>u.lane).sort()).toEqual([0,0,1,1])
    }
    for(const seat of all)seat.ws.send(JSON.stringify({move:{x:502,y:498}}))
    await expect.poll(()=>all.every(c=>c.queue.some(m=>m.type==='delta'&&m.tick>=6)),{timeout:5000}).toBe(true)
    const sizes=all.map(c=>c.queue.filter(m=>m.type==='delta').slice(1,6).map(m=>JSON.stringify(m).length)).flat()
    expect(Math.max(...sizes)).toBeLessThan(20000)
    console.log(teamSize+'v'+teamSize+' room bytes per client frame',JSON.stringify(frames[0]).length,'max delta bytes',Math.max(...sizes))
    const revoke=await post(path+'/unpublish',{version:1,expectedRelease:live.number},creator)
    expect(revoke.status).toBe(200)
    expect((await reserve('watch',code,guest(),'',link)).status).toBe(404)
  }finally{
    for(const player of all)player.ws.close()
  }
},18000)
