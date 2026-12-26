// Purely local. Simulates TURN issuance and revocation on a private Worker
// using Miniflare, real SQLite Durable Objects and two live sockets per room.
// No credentials, live requests, media devices or audio frames.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'

const count=Number(process.argv[2]??12)
assert(Number.isInteger(count)&&count>=1&&count<=24&&process.argv.length<=3,'Use 1–24 local rooms')
const bundle=lines=>buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
  stdin:{resolveDir:process.cwd(),contents:lines.join('\n')}}).outputFiles[0].text
const script=bundle([
  "import {duoRoute,DuoRoom} from './server/staging/duo'",
  "import {StudioStore} from './server/staging/accounts'",
  "export {StudioStore,DuoRoom}",
  "export default {fetch(req,env){",
  "if(new URL(req.url).pathname==='/api/duo')return duoRoute(req,env)",
  "return env.STUDIO.getByName('jotcade-staging-v1').fetch(req)",
  "}}",
])
const fixture=bundle(["export {orbit} from './src/creative/free/examples'","export {creativeWorld} from './src/creative/project'"])
const {orbit,creativeWorld}=await import('data:text/javascript;base64,'+Buffer.from(fixture).toString('base64'))
const origin='https://voice.test.invalid'
const id='e'.repeat(32),secret='k1'+'L'.repeat(75)
const prefix='https://rtc.live.cloudflare.com/v1/turn/keys/'+id+'/credentials/'
const pending=new Set(),identifiers=new Set()
const sleep=t=>new Promise(r=>setTimeout(r,t))
const serviceMs=12
let issued=0,revoked=0,extras=0
const mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
  bindings:{TURN_KEY_ID:id,TURN_KEY_API_TOKEN:secret},
  outboundService:async r=>{
    if(!r.url.startsWith(prefix)||r.method!=='POST'||r.headers.get('Authorization')!=='Bearer '+secret){extras++;return new Response(null,{status:403})}
    await sleep(serviceMs)
    if(r.url.endsWith('/revoke')){
      if(pending.delete(r.url.slice(prefix.length,-7)))revoked++
      else extras++
      return new Response(null,{status:204})
    }
    const body=await r.json()
    if(body.ttl!==600||identifiers.has(body.customIdentifier)){extras++;return new Response(null,{status:400})}
    identifiers.add(body.customIdentifier)
    const username=randomUUID();pending.add(username);issued++
    return Response.json({iceServers:[{username,credential:randomUUID(),urls:['turns:turn.cloudflare.com:443?transport=tcp']}]},{status:201})
  },
  durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'voice-studio'},DUO:{className:'DuoRoom',useSQLite:true,unsafeUniqueKey:'voice-rooms'}}}))
const users=[],sockets=[],setup=[],signal=[]
let bytes=0,error=''
async function post(index,path,data){
  const ip='192.0.2.'+(index+1)
  const r=await mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',
    Cookie:users[index]??'','X-Visitor':ip,'CF-Connecting-IP':ip},body:JSON.stringify(data)})
  assert.equal(r.status,200,path)
  if(path==='/api/signup')users[index]=r.headers.get('Set-Cookie').split(';')[0]
  return r.json()
}
async function until(condition,step){
  const end=Date.now()+18000
  while(!condition()){
    if(error||Date.now()>=end)throw Error(error||step+' timed out')
    await sleep(3)
  }
}
async function connect(index,data){
  const {ticket,code}=await post(index,'/api/duo',{...data,guest:randomUUID()})
  const r=await mf.dispatchFetch(origin+'/api/duo?room='+code+'&ticket='+ticket,{headers:{Origin:origin,Upgrade:'websocket'}})
  assert.equal(r.status,101)
  const ws=r.webSocket,state={ws,code}
  sockets.push(ws)
  ws.addEventListener('message',e=>{
    const m=JSON.parse(e.data)
    if(e.data.includes(secret)||e.data.includes(id))error='Unexpected key disclosure'
    if(m.type==='room')state.ready=m.online.every(Boolean)
    if(m.type==='voice'){
      bytes+=Buffer.byteLength(e.data)
      if(m.reason)error=m.reason
      if(!m.session)return
      if(m.route!=='relay'||m.iceServers.length!==1||!pending.has(m.iceServers[0]?.username))error='Missing private lease'
      state.lease=m.iceServers[0].username
      state.session=m.session
      state.granted=performance.now()
    }
    if(m.type==='signal'){
      bytes+=Buffer.byteLength(e.data)
      if(m.kind==='offer')ws.send('voice:'+m.session+':'+m.sdp)
      else state.answer=performance.now()
    }
  })
  ws.accept()
  await until(()=>state.ready!==undefined,'Join')
  return state
}
try{
  for(let i=0;i<count;i++)await post(i,'/api/signup',{username:'voicetest'+i,password:randomUUID()})
  const config=creativeWorld(orbit)
  const {game}=await post(0,'/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Local voice simulation'}})
  const {game:{live}}=await post(0,'/api/games/'+game.id+'/publish',{version:1,expectedRelease:null,visibility:'unlisted'})
  const data={slug:live.path.slice(6),version:live.number}
  const rooms=await Promise.all(users.map(async(_,i)=>{
    const a=await connect(i,{...data,mode:'coop'})
    const b=await connect(count+i,{...data,mode:'join',code:a.code})
    await until(()=>a.ready&&b.ready,'Seats ready')
    return {a,b}
  }))
  for(const {a} of rooms)a.ws.send('voice:relay')
  await sleep(30)
  assert.equal(issued,0)
  for(const pair of rooms){pair.start=performance.now();pair.b.ws.send('voice:auto')}
  await until(()=>rooms.every(({a,b})=>a.session&&b.session),'Lease delivery')
  assert.equal(new Set(rooms.flatMap(({a,b})=>[a.lease,b.lease])).size,2*count)
  assert.equal(issued,2*count)
  for(const pair of rooms){
    const {a,b,start}=pair
    assert.equal(a.session,b.session)
    setup.push(Math.max(a.granted,b.granted)-start)
    pair.offered=performance.now()
    a.ws.send('voice:'+a.session+':v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=candidate:1 1 udp 1 192.0.2.1 3478 typ relay\r\n')
  }
  await until(()=>rooms.every(({a})=>a.answer),'Offer and answer')
  for(const pair of rooms)signal.push(pair.a.answer-pair.offered)
  const end=performance.now()
  for(const {b} of rooms)b.ws.send('voice:off')
  await until(()=>!pending.size,'Revoke')
  const revocationMs=Math.ceil(performance.now()-end)
  assert.equal(revoked,issued)
  assert.equal(extras,0)
  const percentile=(values,p)=>Math.ceil(values.sort((a,b)=>a-b)[Math.ceil(p*values.length)-1])
  console.log(JSON.stringify({rooms:rooms.length,sockets:sockets.length,simulatedProviderMs:serviceMs,issued,revoked,
    grantP50ms:percentile(setup,.5),grantP95ms:percentile(setup,.95),signalingP95ms:percentile(signal,.95),revocationMs,bytes}))
}finally{for(const ws of sockets)ws.close();await mf.dispose()}
