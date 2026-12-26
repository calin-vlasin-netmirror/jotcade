// Entirely local. In-memory StudioStore accounts, isolated SQLite rooms and
// Miniflare WebSockets. No network target, credentials or staging mode.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
const count=Number(process.argv[2]??4)
assert(Number.isInteger(count)&&count>=1&&count<=6&&process.argv.length<=3,'Usage: node scripts/duo-cups-local.mjs [1..6]')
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
const fixture=bundle(["export {blackout} from './src/creative/blackout'","export {creativeWorld} from './src/creative/project'","export {pack} from './src/creative/tape'"])
const {blackout,creativeWorld,pack}=await import('data:text/javascript;base64,'+Buffer.from(fixture).toString('base64'))
const project={...blackout,scenes:[{...blackout.scenes[0],entities:[],map:['###########','#.........#','#.........#','#.........#','#.........#','#.........#','###########'],
  spawn:{x:1.5,z:3.5,yaw:90}}],scripts:[{id:'round',source:'on second if seconds >= 30 -> win'}]}
const origin='https://local.invalid'
const mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
  durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'cup-local'},DUO:{className:'DuoRoom',useSQLite:true,unsafeUniqueKey:'cup-rooms'}}}))
const users=[],sockets=new Set(),latencies=[],intervals=[]
let bytes=0,frames=0,peak=0,game
const request=async(index,path,body)=>{
  const ip='192.0.2.'+(index+1)
  const r=await mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',
    Cookie:users[index]??'','X-Visitor':ip,'CF-Connecting-IP':ip},body:JSON.stringify(body)})
  const data=await r.json()
  assert.equal(r.status,200,path+' '+(data.error??r.status))
  if(path==='/api/signup')users[index]=r.headers.get('Set-Cookie').split(';')[0]
  return data
}
const duel=(index,body)=>request(index,'/api/duo',{...game,guest:randomUUID(),...body})
const cup=(index,op,code)=>duel(index,{mode:'cup',op,code})
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(fn,reason){
  const end=Date.now()+12000
  while(!fn()){
    if(Date.now()>=end)throw Error('Timeout: '+reason)
    await wait(12)
  }
}
async function connect(index,code){
  const {ticket}=await duel(index,{mode:'join',code})
  const r=await mf.dispatchFetch(origin+'/api/duo?room='+code+'&ticket='+ticket,{headers:{Origin:origin,Upgrade:'websocket'}})
  assert.equal(r.status,101)
  const ws=r.webSocket,state={ws}
  sockets.add(ws)
  peak=Math.max(peak,sockets.size)
  ws.addEventListener('message',e=>{
    const m=JSON.parse(e.data)
    if(m.type==='room')state.room=m
    if(m.type!=='frame')return
    const now=performance.now()
    if(state.last)intervals.push(now-state.last)
    else latencies.push(now-state.start)
    state.last=now
    bytes+=Buffer.byteLength(e.data)
    frames++
    state.result=m.result
    state.tick=m.frame.tick
  })
  ws.accept()
  return state
}
async function play(cups,final){
  const pairs=await Promise.all(cups.flatMap(({base,board})=>board.matches.filter(m=>m.round===2?final:!final).map(async m=>{
    const code=(await cup(base+m.a,'refresh',board.code)).bracket.matches[m.round].room
    const pair=await Promise.all([connect(base+m.a,code),connect(base+m.b,code)])
    await until(()=>pair.every(p=>p.room?.online.every(Boolean)),'both seats')
    return pair
  })))
  assert.equal(pairs.length,final?count:2*count)
  // Global barrier. All rooms and both human sockets are active together.
  for(const [a,b] of pairs){a.start=b.start=performance.now();a.ws.send('start')}
  const all=pairs.flat()
  await until(()=>all.every(p=>p.tick>=45),'simultaneous streaming')
  for(const [a,b] of pairs){
    b.ws.send('{"winner":1,"hp":999}')
    a.ws.send(String(pack({fire:true})))
  }
  await until(()=>all.every(p=>p.result===0),'server outcome')
  for(const p of all){p.ws.close();sockets.delete(p.ws)}
  for(const c of cups){
    for(let i=0;i<5;i++){
      c.board=(await cup(c.base,'refresh',c.board.code)).bracket
      if(c.board.matches.length===3&&(!final||c.board.matches[2].winner>=0))break
      await wait(100)
    }
    assert.equal(c.board.matches.length,3)
    if(final)assert(c.board.matches.every(m=>m.winner===m.a))
  }
}
try{
  for(let i=0;i<count*4;i++)await request(i,'/api/signup',{username:'localduelist'+i,password:randomUUID()})
  const config=creativeWorld(project)
  const {game:saved}=await request(0,'/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Local cup test'}})
  const {game:{live}}=await request(0,'/api/games/'+saved.id+'/publish',{version:1,expectedRelease:null,visibility:'unlisted'})
  game={slug:live.path.slice(6),version:live.number}
  const cups=await Promise.all(Array.from({length:count},async(_,i)=>{
    const base=i*4
    let {bracket:board}=await cup(base,'create')
    for(let j=1;j<=3;j++)board=(await cup(base+j,'enter',board.code)).bracket
    return {base,board}
  }))
  await play(cups,false)
  await play(cups,true)
  const {leaders}=await cup(0,'scores')
  assert.equal(leaders.length,4*count)
  assert.equal(leaders.filter(row=>row.titles===1).length,count)
  assert.equal(leaders.reduce((n,r)=>n+r.wins,0),3*count)
  const p95=a=>Math.round(a.sort((x,y)=>x-y)[Math.floor(a.length*.95)])
  console.log(JSON.stringify({cups:count,peakSockets:peak,peakMatches:peak/2,settledMatches:3*count,players:users.length,frames,bytes,firstFrameP95ms:p95(latencies),frameIntervalP95ms:p95(intervals)}))
}finally{
  for(const ws of sockets)ws.close()
  await mf.dispose()
}
