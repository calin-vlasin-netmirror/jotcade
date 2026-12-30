import {afterAll,beforeAll,beforeEach,expect,test} from 'vitest'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {creativeWorld} from '../../src/creative/project'
import {blackout} from '../../src/creative/blackout'
import {orbit,rally} from '../../src/creative/free/examples'
import {tideFoundry} from '../../src/creative/free/tideFoundry'
import {beaconRush} from '../../src/creative/duo/beaconRush'
import {customReplay} from '../../src/creative/duo/custom'
import {packFree} from '../../src/creative/free/game'
import {pack} from '../../src/creative/tape'
import {duoPlay,crewInput,validControl} from './duoPlay'
import type {CreativeProject} from '../../src/creative/types'
import {groupScreen} from '../../src/creative/duo/group'
import {buildPlatform} from '../../src/bases/platform'
import {mendPlatform} from '../director/platformBoard'
import {platformSamples} from '../director/platformSamples'
import type {DuoMessage} from '../../src/creative/duo/protocol'
import type {CupView} from '../../src/creative/duo/cup'
import type {CreativeState} from '../../src/creative/physics'
import {validDuelReceipt} from './duoCup'
import {homes,LAST_TICK,moveGroup,validOrder} from '../../src/creative/duo/skirmish'
test('strategy commands stay server-authoritative, keep a per-side budget and restore independent rally points',()=>{
  const battle=duoPlay(orbit,'skirmish')
  const view=()=>battle.snapshot().battle!
  expect(validOrder(-1)).toBe(false)
  expect(validOrder(5<<20)).toBe(false)
  expect(validOrder(moveGroup(1,1000,220))).toBe(false)
  battle.step(moveGroup(1,480,140),moveGroup(3,480,400))
  expect(view().armies[0].targets[0]).toEqual({x:480,y:140})
  expect(view().armies[1].targets[0].x).toBeGreaterThan(700)
  for(let i=0;i<20;i++)battle.step(3,0)
  const saved=view()
  expect(saved.units.filter(u=>u.side===0)).toHaveLength(4)
  expect(saved.armies[0].energy).toBe(18)
  expect(saved.armies[1].energy).toBe(60)
  const restored=duoPlay(orbit,'skirmish',battle.snapshot())
  for(let i=0;i<150;i++){battle.step(0,0);restored.step(0,0)}
  expect(view()).toEqual(restored.snapshot().battle)
  expect(view().pylons[0]).toBe(0)
  expect(view().armies[0].energy).toBeGreaterThan(33)
})
test('an attacking force can destroy the rival HQ and a stalemate ends at the time limit',()=>{
  const assault=duoPlay(orbit,'skirmish')
  const {x,y}=homes[1]
  assault.step(moveGroup(0,x,y),0)
  for(let i=0;i<LAST_TICK&&assault.result===undefined;i++)assault.step(i%30===0?2:0,0)
  expect(assault.result).toBe(0)
  expect(assault.snapshot().battle!.armies[1].hp).toBe(0)
  const idle=duoPlay(rally,'skirmish')
  for(let i=0;i<LAST_TICK;i++)idle.step(0,0)
  expect(idle.result).toBe('draw')
})
test('cup rejects forged damage, impossible fire rates and early point outcomes',()=>{
  expect(validDuelReceipt(0,1,[100,0])).toBe(false)
  expect(validDuelReceipt(0,50,[50,0])).toBe(false)
  expect(validDuelReceipt(1,90,[100,50])).toBe(false)
  expect(validDuelReceipt(0,90,[100,32])).toBe(false)
  expect(validDuelReceipt(0,16,[100,75])).toBe(true)
})

const origin='https://staging.jotcade.com'
let mf:Miniflare,creator:string
// Distinct simulated households keep independent scenarios from consuming
// one another's guest admission quota. Reconnects keep the same address.
let household=10
beforeEach(()=>{household++})
const send=(path:string,data:object,cookie='',from=origin)=>mf.dispatchFetch(origin+path,{method:'POST',headers:{
  Cookie:cookie,'Content-Type':'application/json',Origin:from,
  'CF-Connecting-IP':cookie?'192.0.2.11':'192.0.2.'+household},body:JSON.stringify(data)})
const unique=()=>crypto.randomUUID()
const gallery:CreativeProject={...blackout,title:'Duel gallery',scenes:[{...blackout.scenes[0],spawn:{x:1.5,z:3.5,yaw:90},
  map:['###########','#.........#','#.........#','#.........#','#.........#','#.........#','###########'],entities:[]}],scripts:[{id:'test',source:'on second if seconds >= 30 -> win'}]}
test('duel controls are independent, restored on both cameras and allow a simultaneous knockout',()=>{
  const game=duoPlay(gallery,'duel')
  game.step(pack({forward:1}),pack({jump:true}))
  const player=(n:number)=>game.render(n).frame as CreativeState
  expect(player(0).x).toBeGreaterThan(1.5)
  expect(player(1).y).toBeGreaterThan(0)
  expect(player(0).entities.at(-1)?.y).toBe(player(1).y)
  const restore=duoPlay(gallery,'duel',game.snapshot())
  expect(restore.render(1)).toEqual(game.render(1))
  const tie=duoPlay(gallery,'duel')
  for(let i=0;i<30;i++)tie.step(pack({fire:true}),pack({fire:true}))
  expect(tie.result).toBe('draw')
  expect(tie.render(0).scores).toEqual([100,100])
  expect(()=>duoPlay(orbit,'duel')).toThrow()
})
test('duel walls block bullets and mask enemy positions, shots obey cooldown and reload',()=>{
  const level={...gallery.scenes[0],map:['###########','#.........#','#....#....#','#....#....#','#....#....#','#.........#','###########']}
  const s=duoPlay({...gallery,scenes:[level]},'duel')
  const target=()=>(s.render(0).frame as CreativeState).entities.at(-1)
  expect(target()).toMatchObject({visible:false,x:0,z:0})
  for(let i=0;i<30;i++)s.step(pack({fire:true}),0)
  expect(s.render(1).scores).toEqual([0,0])
  expect((s.render(0).frame as CreativeState).ammo).toBe(10)
  for(let i=0;i<26;i++)s.step(pack({reload:true}),0)
  expect((s.render(0).frame as CreativeState).ammo).toBe(16)
})
const turnToken='k1'+'x'.repeat(60)
const turnId='c'.repeat(32)
const issued:string[]=[],revoked:string[]=[]
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:[
      "import {duoRoute,DuoRoom} from './server/staging/duo'",
      "import {StudioStore} from './server/staging/accounts'",
      "export {StudioStore,DuoRoom}",
      "export default {fetch(req,env){",
      " if(new URL(req.url).pathname==='/api/duo')return duoRoute(req,env)",
      " return env.STUDIO.getByName('jotcade-staging-v1').fetch(req)",
      "}}",
    ].join('\n')}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    bindings:{TURN_KEY_ID:turnId,TURN_KEY_API_TOKEN:turnToken},
    outboundService:async req=>{
      const base='https://rtc.live.cloudflare.com/v1/turn/keys/'+turnId+'/credentials/'
      if(req.headers.get('Authorization')!=='Bearer '+turnToken||!req.url.startsWith(base)||req.method!=='POST')return new Response(null,{status:403})
      if(req.url.endsWith('/revoke')){
        revoked.push(decodeURIComponent(req.url.slice(base.length,-7)))
        return new Response(null,{status:204})
      }
      const input=await req.json() as {ttl:number;customIdentifier:string}
      if(input.ttl!==600||!input.customIdentifier.startsWith('duo-')||input.customIdentifier.length>64)return new Response(null,{status:422})
      const username=unique()
      issued.push(username)
      return Response.json({iceServers:[{urls:['turns:turn.cloudflare.com:443?transport=tcp'],username,credential:unique()}]},{status:201})
    },
    durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'duo-studio'},DUO:{className:'DuoRoom',useSQLite:true,unsafeUniqueKey:'duo-private'}}}))
  const login=await send('/api/signup',{username:'doublerunner',password:unique()})
  expect(login.status).toBe(200)
  creator=login.headers.get('Set-Cookie')!.split(';')[0]
},30000)
afterAll(async()=>mf?.dispose())

async function publish(project:CreativeProject){
  const config=creativeWorld(project)
  const saved=await send('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Local co-op check'}},creator)
  expect(saved.status).toBe(200)
  const id=(await saved.json() as {game:{id:string}}).game.id
  const path='/api/games/'+id
  const r=await send(path+'/publish',{version:1,expectedRelease:null,visibility:'unlisted'},creator)
  expect(r.status).toBe(200)
  const {live}=(await r.json() as {game:{live:{path:string;number:number}}}).game
  return {path,slug:live.path.slice('/play/'.length),version:live.number}
}
type Admission={code:string;ticket:string}
function connect({code,ticket}:Admission){
  return mf.dispatchFetch(origin+'/api/duo?room='+code+'&ticket='+ticket,{headers:{Origin:origin,Upgrade:'websocket'}})
}
async function open(data:object,cookie=''){
  const admitted=await send('/api/duo',data,cookie)
  if(admitted.status!==200)throw Error(await admitted.text())
  const ticket=await admitted.json() as Admission
  const r=await connect(ticket)
  expect(r.status).toBe(101)
  const ws=r.webSocket!
  const log:DuoMessage[]=[]
  ws.addEventListener('message',e=>log.push(JSON.parse(String(e.data))))
  ws.accept()
  const until=(fn:(m:DuoMessage)=>boolean)=>expect.poll(()=>log.some(fn),{interval:15,timeout:4500}).toBe(true)
  await until(m=>m.type==='room')
  return {ws,ticket,log,until}
}

test('invalid origins, modes, versions and credentials cannot create a two-player session',async()=>{
  const game=await publish(orbit)
  const request={...game,guest:unique(),mode:'coop'}
  expect((await send('/api/duo',request,'','https://not-jotcade.invalid')).status).toBe(403)
  expect((await send('/api/duo',{...request,mode:'settle'})).status).toBe(400)
  expect((await send('/api/duo',{...request,mode:'custom'})).status).toBe(400)
  expect((await send('/api/duo',{...request,version:123})).status).toBe(409)
  expect((await send('/api/duo',{...request,guest:'abc'})).status).toBe(400)
  expect((await send('/api/duo',{...request,mode:'join',code:'DEADC0DE1111'})).status).toBe(404)
})

test('a signed-in host can retrieve a private seven-day settlement and resume both seats',async()=>{
  const game=await publish(tideFoundry)
  const request={...game,mode:'coop',guest:unique(),persistent:true}
  expect((await send('/api/duo',request)).status).toBe(401)
  expect((await send('/api/duo',{...request,mode:'versus'},creator)).status).toBe(400)
  const host=await open(request,creator)
  const join={...game,guest:unique(),mode:'join',code:host.ticket.code}
  const partner=await open(join)
  const linked=new Set([host,partner])
  try{
    const status=host.log.find(m=>m.type==='room')
    if(status?.type!=='room'||!status.worldExpires)throw Error('Expected a persistent room')
    expect(status.worldExpires-Date.now()).toBeGreaterThan(6*86400_000)
    expect(status.worldExpires-Date.now()).toBeLessThanOrEqual(7*86400_000)
    host.ws.send('start')
    await partner.until(m=>m.type==='room'&&m.phase==='playing')
    for(const mask of [16,0,16])host.ws.send(String(packFree(mask)))
    await partner.until(m=>m.type==='frame'&&m.frame.tick>=8)
    for(const mask of [32,0,64])partner.ws.send(String(packFree(mask)))
    await host.until(m=>m.type==='frame'&&m.scores[0]===100)
    partner.ws.close();linked.delete(partner)
    await host.until(m=>m.type==='room'&&m.phase==='paused'&&!m.online[1])
    host.ws.close();linked.delete(host)
    const returned=await open({...request,guest:unique()},creator)
    linked.add(returned)
    expect(returned.ticket.code).toBe(host.ticket.code)
    await returned.until(m=>m.type==='room'&&m.worldExpires===status.worldExpires&&m.phase==='paused'&&m.seat===0)
    await returned.until(m=>m.type==='frame'&&m.scores[0]===100)
    expect((await send('/api/duo',{...join,guest:unique()})).status).toBe(409)
    const friend=await open(join)
    linked.add(friend)
    friend.ws.send('resume')
    await friend.until(m=>m.type==='room'&&m.phase==='playing')
    await friend.until(m=>m.type==='frame'&&m.frame.tick>=20&&m.scores[0]===100)
  }finally{for(const p of linked)p.ws.close()}
},18000)

test.each([['2d',orbit,'coop'],['3d',rally,'versus'],['fps',blackout,'coop'],['3d custom',beaconRush,'custom']] as const)('two live %s players can join, start, act, pause and reclaim seats',async(kind,project,mode)=>{
  const game=await publish(project),host={...game,mode,guest:unique()}
  const a=await open(host)
  const join={...game,mode:'join',guest:unique(),code:a.ticket.code}
  const b=await open(join,creator)
  try{
    expect((await connect(a.ticket)).status).toBe(403)
    expect((await send('/api/duo',{...join,guest:unique()})).status).toBe(409)
    b.ws.send('start')
    a.ws.send('chat:Try the upper route.')
    await b.until(m=>m.type==='chat'&&m.seat===0&&m.text==='Try the upper route.')
    await new Promise(resolve=>setTimeout(resolve,105))
    expect(a.log.some(m=>m.type==='frame')).toBe(false)
    b.ws.send('ping3')
    await a.until(m=>m.type==='ping'&&m.index===3&&m.seat===1)
    a.ws.send('start')
    await b.until(m=>m.type==='room'&&m.phase==='playing')
    b.ws.send('{"winner":1,"score":900}')
    a.ws.send(String(kind==='fps'?pack({forward:1}):packFree(2)))
    b.ws.send(String(kind==='fps'?pack({turn:4}):packFree(4)))
    await a.until(m=>m.type==='frame'&&m.frame.tick>=5)
    await b.until(m=>m.type==='frame'&&m.frame.tick>=5&&m.scores.length===(mode==='coop'?1:2))
    if(mode==='coop'){
      const a4=a.log.find(m=>m.type==='frame'&&m.frame.tick===4)
      expect(a4).toBeTruthy()
      expect(a4).toEqual(b.log.find(m=>m.type==='frame'&&m.frame.tick===4))
    }
    b.ws.close()
    await a.until(m=>m.type==='room'&&m.phase==='paused'&&!m.online[1])
    const restored=await open({...join,guest:unique()},creator)
    await restored.until(m=>m.type==='room'&&m.phase==='paused'&&m.seat===1)
    expect(restored.log.some(m=>m.type==='chat')).toBe(false)
    restored.ws.send('resume')
    await restored.until(m=>m.type==='frame'&&m.frame.tick>=14)
    restored.ws.close()
    const revoke=await send(game.path+'/unpublish',{version:1,expectedRelease:game.version},creator)
    expect(revoke.status).toBe(200)
    expect((await send('/api/duo',join,creator)).status).toBe(404)
  }finally{a.ws.close()}
},18000)

test('custom rooms run creator rules on one server, replay only finished inputs, and keep team wins separate',async()=>{
  const project={...orbit,scripts:[
    {id:'init',source:'s.a=0;s.b=0;'},
    {id:'update',source:`if(i.pressA)s.a++;
      score(s.a);
      if(i.customDuo){
        if(i.partner.pressB)s.b+=2;
        emitEvent('duoP1',s.a);emitEvent('duoP2',s.b);
        if(s.a&&s.b)emitEvent('duoWinner',2);
        if(i.c&&i.partner.c)win();
      }`},
    {id:'draw',source:"circle(200+s.a,200+s.b,10,'#ffee00');text('Seat '+i.viewer,50,50,16,'#ffffff');"},
  ]}
  const game=await publish(project)
  const host=await open({...game,mode:'custom',guest:unique()})
  const guest=await open({...game,mode:'join',guest:unique(),code:host.ticket.code})
  try{
    host.ws.send('start')
    await guest.until(m=>m.type==='room'&&m.phase==='playing')
    guest.ws.send('{"duoWinner":1,"duoP1":900}')
    host.ws.send('replay')
    host.ws.send(String(packFree(16)))
    await guest.until(m=>m.type==='frame'&&m.scores[0]===1&&m.scores[1]===0)
    expect(host.log.some(m=>m.type==='replay')).toBe(false)
    guest.ws.send(String(packFree(32)))
    await host.until(m=>m.type==='room'&&m.phase==='finished'&&m.series[1]===1)
    await guest.until(m=>m.type==='frame'&&m.result===1&&m.scores[1]===2)
    const ended=host.log.find(m=>m.type==='frame'&&m.result===1)
    expect(ended).not.toEqual(guest.log.find(m=>m.type==='frame'&&m.result===1))
    host.ws.send('replay')
    host.ws.send('replay')
    await host.until(m=>m.type==='replay')
    const saved=host.log.find(m=>m.type==='replay')
    if(saved?.type!=='replay')throw Error('Missing replay')
    const replay=customReplay(project,saved.tape)
    for(let i=1;i<replay.length;i++)replay.next(0)
    expect(replay.next(0)).toEqual(ended)
    expect(guest.log.some(m=>m.type==='replay')).toBe(false)
    host.ws.send('start')
    await expect.poll(()=>guest.log.filter(m=>m.type==='room'&&m.phase==='playing').length).toBe(2)
    host.ws.send(String(packFree(64)))
    guest.ws.send(String(packFree(64)))
    await host.until(m=>m.type==='room'&&m.phase==='finished'&&m.teamSeries?.[0]===1&&m.series[1]===1)
    expect(host.log.filter(m=>m.type==='replay')).toHaveLength(1)
  }finally{host.ws.close();guest.ws.close()}
},18000)

test('FPS driver cannot fire and gunner cannot steer',()=>{
  expect(crewInput(pack({forward:1,fire:true}),pack({right:-1,turn:1}))).toBe(pack({forward:1,turn:1}))
  expect(validControl(1<<24,true)).toBe(false)
  expect(validControl(4,true)).toBe(false)
  expect(validControl(4,false)).toBe(true)
})
test('skirmish sends identical authoritative frames to both seats and does not repeat one-shot commands',async()=>{
  const game=await publish(orbit)
  const a=await open({...game,mode:'skirmish',guest:unique()})
  const b=await open({...game,mode:'join',guest:unique(),code:a.ticket.code})
  try{
    a.ws.send('start')
    await b.until(m=>m.type==='room'&&m.mode==='skirmish'&&m.phase==='playing')
    a.ws.send('1')
    b.ws.send(String(moveGroup(0,410,210)))
    b.ws.send('{"energy":50000}')
    for(const socket of [a,b]){
      await socket.until(m=>m.type==='frame'&&'armies'in m.frame&&m.frame.tick===40&&m.frame.units.length===7&&m.frame.armies[1].targets[1].x===410)
    }
    const find=(m:DuoMessage)=>m.type==='frame'&&m.frame.tick===40
    expect(a.log.find(find)).toEqual(b.log.find(find))
  }finally{a.ws.close();b.ws.close()}
},16000)
test('Duo voice needs both current socket consents, rejects video, stale offers and resets on reconnect',async()=>{
  const game=await publish(gallery)
  const a=await open({...game,mode:'duel',guest:unique()})
  const ticket={...game,mode:'join',code:a.ticket.code,guest:unique()}
  const b=await open(ticket)
  const sdp='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n'
  try{
    a.ws.send('voice:on')
    await b.until(m=>m.type==='voice'&&m.consent[0]&&!m.consent[1]&&!m.session)
    a.ws.send('voice::'+sdp)
    b.ws.send('voice:on')
    await a.until(m=>m.type==='voice'&&!!m.session)
    const msg=a.log.find(m=>m.type==='voice'&&!!m.session)
    if(msg?.type!=='voice')throw Error('Missing consent')
    const prefix='voice:'+msg.session+':'
    a.ws.send(prefix+sdp+'m=video 9 UDP/TLS/RTP/SAVPF 111\r\n')
    a.ws.send(prefix+sdp)
    await b.until(m=>m.type==='signal'&&m.kind==='offer'&&m.sdp===sdp)
    a.ws.send(prefix+sdp)
    b.ws.send(prefix+sdp)
    await a.until(m=>m.type==='signal'&&m.kind==='answer')
    b.ws.send('voice:off')
    await a.until(m=>m.type==='voice'&&!m.consent.some(Boolean))
    a.ws.send('voice:on')
    b.ws.send('voice:on')
    await a.until(m=>m.type==='voice'&&!!m.session&&m.session!==msg.session)
    a.ws.send(prefix+sdp)
    a.ws.send('ping0')
    await b.until(m=>m.type==='ping')
    expect(b.log.filter(m=>m.type==='signal')).toHaveLength(1)
    b.ws.close()
    await a.until(m=>m.type==='room'&&!m.online[1]&&m.mode==='duel'&&a.log.filter(x=>x.type==='voice'&&!x.consent.some(Boolean)).length===2)
    const again=await open(ticket)
    again.ws.send('voice:on')
    await a.until(m=>m.type==='voice'&&!m.consent[0]&&m.consent[1]&&!m.session)
    again.ws.close()
  }finally{a.ws.close()}
},18000)
test('guest-only rooms get STUN, relay only fails closed, mixed rooms receive private leases and revoke on disconnect',async()=>{
  const game=await publish(orbit)
  const a=await open({...game,mode:'coop',guest:unique()})
  const join={...game,mode:'join',code:a.ticket.code,guest:unique(),member:true}
  const b=await open(join)
  const waiting=(m:DuoMessage)=>m.type==='voice'&&m.consent.every(Boolean)&&!!m.session
  try{
    a.ws.send('voice:auto')
    b.ws.send('voice:relay')
    await a.until(m=>m.type==='voice'&&!m.session&&!!m.reason?.includes('signed-in'))
    expect(issued).toHaveLength(0)
    a.ws.send('voice:auto')
    b.ws.send('voice:auto')
    await b.until(waiting)
    const direct=b.log.find(waiting)
    if(direct?.type!=='voice')throw Error('Missing automatic voice')
    expect(direct.iceServers).toEqual([{urls:['stun:stun.cloudflare.com:3478','stun:stun.cloudflare.com:443']}])
    expect(issued).toHaveLength(0)
    b.ws.close()
    await a.until(m=>m.type==='room'&&!m.online[1]&&a.log.some(waiting)&&a.log.at(-1)===m)
    const signed=await open({...join,guest:unique()},creator)
    a.ws.send('voice:relay')
    await signed.until(m=>m.type==='voice'&&m.consent[0]&&!m.consent[1])
    expect(issued).toHaveLength(0)
    signed.ws.send('voice:auto')
    await signed.until(m=>waiting(m)||m.type==='voice'&&!!m.reason)
    const refusal=signed.log.find(m=>m.type==='voice'&&!!m.reason)
    if(refusal?.type==='voice')throw Error(refusal.reason+' Issuances '+issued.length)
    const secure=signed.log.find(waiting)
    if(secure?.type!=='voice')throw Error('Missing lease')
    const own=secure.iceServers?.[0]
    expect(secure.route).toBe('relay')
    expect(secure.ttl).toBeGreaterThan(570)
    expect(issued).toHaveLength(2)
    expect(issued).toContain(own?.username)
    expect(JSON.stringify(a.log)).not.toContain(own!.credential!)
    expect(JSON.stringify([a.log,signed.log])).not.toContain(turnToken)
    expect(JSON.stringify([a.log,signed.log])).not.toContain(turnId)
    const sdp='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=candidate:1 1 udp 1 192.0.2.1 1234 typ '
    a.ws.send('voice:'+secure.session+':'+sdp+'host\r\n')
    a.ws.send('voice:'+secure.session+':'+sdp+'relay\r\n')
    await signed.until(m=>m.type==='signal'&&m.sdp.includes('typ relay'))
    expect(signed.log.filter(x=>x.type==='signal')).toHaveLength(1)
    signed.ws.close()
    await expect.poll(()=>revoked.length).toBe(2)
    expect(new Set(revoked)).toEqual(new Set(issued))
  }finally{a.ws.close()}
},18000)
test('four authenticated players, three server-resolved FPS matches and a monthly title with no client score submissions',async()=>{
  const game=await publish(gallery)
  const cookies=[creator]
  for(let i=1;i<=3;i++){
    const r=await send('/api/signup',{username:'bracketplayer'+i,password:unique()})
    expect(r.status).toBe(200)
    cookies.push(r.headers.get('Set-Cookie')!.split(';')[0])
  }
  let code=''
  const req=(op:string,seat:number)=>send('/api/duo',{...game,mode:'cup',guest:unique(),op,code},cookies[seat])
  const act=async(op:string,seat:number)=>{
    const r=await req(op,seat)
    expect(r.status).toBe(200)
    return await r.json() as CupView
  }
  expect((await req('create',4)).status).toBe(401)
  code=(await act('create',0)).bracket!.code
  expect((await req('refresh',3)).status).toBe(403)
  expect((await req('create',0)).status).toBe(409)
  expect((await req('result',0)).status).toBe(400)
  await act('enter',1)
  await act('leave',1)
  for(let i=1;i<=3;i++)await act('enter',i)
  expect((await req('leave',2)).status).toBe(409)
  for(let round=0;round<3;round++){
    const board=(await act('mine',0)).bracket!
    const match=board.matches[round]
    const {a,b}=match
    const room=(await act('refresh',a)).bracket!.matches[round].room
    const challenge={...game,mode:'join',code:room,guest:unique()}
    const outsider=[0,1,2,3].find(i=>i!==a&&i!==b)!
    expect((await send('/api/duo',challenge,cookies[outsider])).status).toBe(403)
    const second=await open(challenge,cookies[b])
    const first=await open(challenge,cookies[a])
    try{
      await second.until(m=>m.type==='room'&&m.seat===1&&!!m.cup)
      second.ws.send('start')
      await first.until(m=>m.type==='room'&&m.phase==='playing')
      second.ws.send('pause')
      first.ws.send(String(pack({fire:true})))
      await second.until(m=>m.type==='frame'&&m.result===0)
      await expect.poll(async()=>(await act('refresh',a)).bracket!.matches[round].winner,{timeout:2500}).toBe(a)
      expect((await send('/api/duo',challenge,cookies[a])).status).toBe(409)
    }finally{first.ws.close();second.ws.close()}
  }
  const recap=await act('scores',4)
  expect(recap.leaders).toHaveLength(4)
  expect(recap.leaders[0]).toMatchObject({wins:2,games:2,titles:1})
  expect(recap.leaders.map(r=>r.games)).toEqual([2,2,1,1])
},30000)
test('versus outcome is authoritative and a host rematch keeps the series score',async()=>{
  const project:CreativeProject={...orbit,scripts:[{id:'init',source:'s.x=30'},
    {id:'update',source:'if(i.right){s.x+=10} if(s.x>200){win()}'},
    {id:'draw',source:'clear("#1c194a");circle(s.x,100,25,"#ffffff")'}]}
  const game=await publish(project)
  const host=await open({...game,mode:'versus',guest:unique()})
  const guest=await open({...game,mode:'join',guest:unique(),code:host.ticket.code})
  try{
    host.ws.send('start')
    await guest.until(m=>m.type==='room'&&m.phase==='playing')
    guest.ws.send(String(packFree(2)))
    await host.until(m=>m.type==='frame'&&m.result===1)
    await guest.until(m=>m.type==='room'&&m.phase==='finished'&&m.series[1]===1)
    host.ws.send('start')
    await guest.until(m=>m.type==='room'&&m.phase==='playing'&&m.series[1]===1)
    host.ws.send(String(packFree(2)))
    await guest.until(m=>m.type==='room'&&m.phase==='finished'&&m.series[0]===1&&m.series[1]===1)
  }finally{host.ws.close();guest.ws.close()}
},18000)
test('co-op exposes independent actions and a versus race awards only the first finisher',()=>{
  const game:CreativeProject={...orbit,scripts:[{id:'init',source:'s.count=0'},
    {id:'update',source:'if(i.pressA){s.count++} if(i.partner.pressB){s.count+=2} score(s.count);if(s.count>=3){win()}'},
    {id:'draw',source:'clear("#082023")'}]}
  const coop=duoPlay(game,'coop')
  coop.step(packFree(0),packFree(32))
  expect(coop.render(0).scores).toEqual([2])
  const reloaded=duoPlay(game,'coop',coop.snapshot())
  reloaded.step(packFree(16),packFree(32))
  expect(reloaded.render(1).scores).toEqual([3])
  expect(reloaded.result).toBe('won')
  const race=duoPlay(game,'versus')
  for(let k=0;k<5;k++)race.step(packFree(0),packFree(k%2===0?16:0))
  expect(race.result).toBe(1)
  expect(race.render(0).scores).toEqual([0,3])
})

// A player with their own screen, the way the page runs it.
async function friend(data:object,project:CreativeProject,cookie=''){
  const link=await open(data,cookie)
  let screen:ReturnType<typeof groupScreen>|undefined,read=0
  const take=()=>{
    for(;read<link.log.length;read++){
      const m=link.log[read]
      if(m.type==='begin')screen=groupScreen(m,project,data=>{try{link.ws.send(data)}catch{/* left */}})
      else if(m.type==='steps'||m.type==='state'||m.type==='over')screen?.receive(m)
    }
  }
  let before=Date.now()
  const timer=setInterval(()=>{const now=Date.now();take();screen?.advance(now-before);before=now},15)
  const last=()=>{const status=link.log.filter(m=>m.type==='room').at(-1);if(status?.type!=='room')throw Error('No status');return status}
  return {...link,last,get screen(){take();return screen},leave(){clearInterval(timer);try{link.ws.close()}catch{/* already closed */}}}
}
const jumper=buildPlatform(mendPlatform(platformSamples[0].answer,platformSamples[0].title,'2d'))
test('two to four friends share one world by link, one may leave and come back, and a fifth has to wait',async()=>{
  const game=await publish(jumper),first=await friend({...game,mode:'party',guest:unique()},jumper)
  const join=()=>({...game,mode:'join',guest:unique(),code:first.ticket.code})
  const people=[first]
  try{
    first.ws.send('start')
    const places=[join(),join(),join()]
    for(const place of places)people.push(await friend(place,jumper))
    await expect.poll(()=>first.last().online).toEqual([true,true,true,true])
    expect(first.last()).toMatchObject({phase:'lobby',mode:'party',host:0})
    expect((await send('/api/duo',join())).status).toBe(409)
    // Whoever leaves the lobby makes room again, and the others move up.
    people[1].leave()
    await expect.poll(()=>people[3].last()).toMatchObject({seat:2,online:[true,true,true]})
    people[2].ws.send('start')
    first.ws.send('chat:Ready?')
    await people[3].until(m=>m.type==='chat'&&m.seat===0&&m.text==='Ready?')
    expect(first.last().phase).toBe('lobby')
    first.ws.send('start')
    const crew=[first,people[2],people[3]]
    for(const p of crew)await expect.poll(()=>p.last()).toMatchObject({phase:'playing',crew:3})
    for(const p of crew)await expect.poll(()=>p.screen?.tick??0,{timeout:4000}).toBeGreaterThan(20)
    crew[1].screen!.press(packFree(2))
    await expect.poll(()=>crew[2].screen!.tick,{timeout:4000}).toBeGreaterThan(60)
    // The fourth seat is free, but this round is for three. A newcomer watches and joins the next one.
    const late=await friend(join(),jumper)
    people.push(late)
    await expect.poll(()=>late.screen?.looksOn).toBe(true)
    await expect.poll(()=>late.screen!.tick,{timeout:4000}).toBeGreaterThan(80)
    late.ws.send('pause');late.ws.send('16')
    crew[2].leave()
    await expect.poll(()=>crew[1].last().online).toEqual([true,true,false,true])
    expect(crew[1].last().phase).toBe('playing')
    const back=await friend(places[2],jumper)
    people.push(back)
    await expect.poll(()=>back.last()).toMatchObject({seat:2,phase:'playing'})
    await expect.poll(()=>back.screen?.tick??0,{timeout:4000}).toBeGreaterThan(130)
    first.ws.send('pause')
    for(const p of [first,crew[1],back,late])await expect.poll(()=>p.last().phase).toBe('paused')
    await new Promise(resolve=>setTimeout(resolve,350))
    const [one,...others]=[first,crew[1],back,late].map(p=>[p.screen!.tick,p.screen!.print()])
    for(const other of others)expect(other).toEqual(one)
    crew[1].ws.send('resume')
    await expect.poll(()=>late.screen!.tick,{timeout:4000}).toBeGreaterThan(Number(one[0])+20)
    expect(people.flatMap(p=>p.log).filter(m=>m.type==='state')).toHaveLength(0)
  }finally{for(const p of people)p.leave()}
},40_000)
test('rivals run the same game at once, a room survives everybody leaving, and a rematch counts the rounds',async()=>{
  const quick:CreativeProject={...orbit,scripts:[
    {id:'init',source:'s.n=0;'},
    {id:'update',source:"if(i.pressA){s.n++;score(s.n*10);}if(s.n>4)win();if(i.pressB)lose();"},
    {id:'draw',source:"circle(200+s.n*20,200,10,'#ffee00');"},
  ]}
  const game=await publish(quick),request={...game,mode:'rivals',guest:unique()}
  expect((await send('/api/duo',{...request,mode:'party'})).status).toBe(409)
  let a=await friend(request,quick)
  const seat={...game,mode:'join',guest:unique(),code:a.ticket.code},other={...seat,guest:unique()}
  let b=await friend(seat,quick)
  const c=await friend(other,quick)
  const people=new Set([a,b,c]),tap=async(p:typeof a,times:number,key=16)=>{for(let n=0;n<times;n++){p.screen!.press(packFree(key));p.screen!.press(packFree(0));await new Promise(resolve=>setTimeout(resolve,110))}}
  try{
    await expect.poll(()=>a.last().online.length).toBe(3)
    a.ws.send('start')
    for(const p of people)await expect.poll(()=>p.screen?.tick??0,{timeout:4000}).toBeGreaterThan(5)
    await tap(b,2)
    await a.until(m=>m.type==='scores'&&m.scores[1]===20&&m.scores[0]===0&&m.states.every(state=>state==='running'))
    c.screen!.press(packFree(32))
    await b.until(m=>m.type==='scores'&&m.states[2]==='lost')
    // Everybody is gone for a moment. The room remembers how far each of them was.
    a.leave();b.leave();c.leave()
    await new Promise(resolve=>setTimeout(resolve,250))
    b=await friend(seat,quick);a=await friend({...seat,guest:request.guest},quick)
    people.add(a).add(b)
    await expect.poll(()=>b.last()).toMatchObject({seat:1,phase:'paused',crew:3})
    b.ws.send('resume')
    await expect.poll(()=>b.last().phase).toBe('playing')
    await tap(b,3)
    await a.until(m=>m.type==='over'&&m.result===1&&m.scores[1]===50&&m.states?.[1]==='won')
    await expect.poll(()=>a.last()).toMatchObject({phase:'finished',wins:[0,1,0,0],host:0})
    b.ws.send('start')
    a.ws.send('start')
    await expect.poll(()=>a.last()).toMatchObject({phase:'playing',crew:2})
    await expect.poll(()=>a.screen!.tick,{timeout:4000}).toBeLessThan(200)
    await tap(a,5)
    await b.until(m=>m.type==='over'&&m.result===0)
    await expect.poll(()=>b.last()).toMatchObject({phase:'finished',wins:[1,1,0,0]})
    a.ws.send('voice:join')
    a.ws.send('900');a.ws.send('rAAAA')
    await new Promise(resolve=>setTimeout(resolve,80))
    expect(a.log.some(m=>'signal' in m)).toBe(false)
  }finally{for(const p of people)p.leave()}
},40_000)
