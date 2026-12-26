// 8 local or 6 staging private rooms. One ephemeral unlisted creator release,
// 10 independent guest WebSockets per room. No matchmaking, retries, AI or GPU.
// Keep other admission tests at least one minute apart on a shared staging IP.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {arenaLab} from './arena-lab.mjs'

const args=process.argv.slice(2)
assert(args.length===new Set(args).size&&args.every(a=>['--staging','--legacy'].includes(a)),
  'Use --legacy for old wire format and/or --staging for the staging deployment')
const staging=args.includes('--staging'),legacy=args.includes('--legacy')
const target=staging?(legacy?'staging-legacy':'staging'):legacy?'legacy':'local'
const roomCount=staging?6:8
const ember=Object.assign({},...Object.values(JSON.parse(readFileSync('Frostveil/Ember-Crown-38.arena-modules.json','utf8'))))
const wire=buildSync({entryPoints:['src/arena/net/protocol.ts'],format:'iife',globalName:'arenaWire',bundle:true,write:false})

// This function is evaluated in a single Chromium page. Times include browser
// scheduling and protocol work, and exclude the independent graphics benchmark.
async function exercise({fixtures,roomCount,legacy}){
  const {update,unpack,ARENA_ENGINE}=globalThis.arenaWire
  const now=()=>performance.now(),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const check=(condition,message)=>{if(!condition)throw Error(message)}
  check(legacy||typeof unpack==='function','Missing packed decoder')
  const encoder=new TextEncoder()
  const rooms=Array.from({length:roomCount},(_,i)=>({...fixtures[i%2],peers:[]}))
  const peers=[]
  let failed,interval,measuring=false
  const fail=err=>{failed??=err}
  async function until(test,reason,timeout=10000){
    const start=now()
    while(!test()){
      if(failed)throw failed
      check(now()-start<timeout,reason)
      await wait(25)
    }
    if(failed)throw failed
  }
  const hero=(c,state=c.state)=>state.units.find(u=>u.id===c.seat&&u.kind==='hero')
  function send(c,input){
    c.commands++
    if(legacy)return c.ws.send(JSON.stringify(input))
    // Disjoint ranges catch a teammate's ACK accidentally sent to the room.
    const seq=c.sequenceBase+c.commands
    c.inflight.set(seq,{at:now(),move:!!input.move})
    c.ws.send(JSON.stringify({...input,seq}))
  }
  function acknowledge(c,seq,received){
    check(!legacy&&Number.isSafeInteger(seq)&&seq>=c.lastAck,'Invalid command acknowledgement')
    if(seq===c.lastAck)return
    const command=c.inflight.get(seq)
    check(command,'Unknown command acknowledgement')
    c.lastAck=seq
    if(command.move)c.ackMs.push(received-command.at)
    c.inflight.delete(seq)
    // An ACK for a replacement move also retires older queued moves. Never
    // count those as independently timed confirmations.
    for(const id of c.inflight.keys())if(id<seq){
      c.inflight.delete(id)
      c.superseded++
    }
  }
  function receive(c,data){
    const stamp=now(),msg=JSON.parse(data)
    if(msg==='pong'){
      if(c.ping)c.pongs.push(stamp-c.ping)
      c.ping=0
      return
    }
    if(msg.type==='lobby'){
      check(msg.code===c.room.code&&!msg.quick&&!msg.matchmaking,'Wrong private room')
      check(Number.isInteger(msg.seat)&&msg.people.some(p=>p.seat===msg.seat&&p.hero===c.hero),'Incorrect seat')
      c.lobby=msg
      c.seat=msg.seat
      return
    }
    const full=msg.type==='frame',packed=msg.type==='packed'
    check(full||packed||msg.type==='delta','Unexpected network message')
    const previous=c.state
    check(full||previous,'Delta without snapshot')
    const s=c.state=full?msg.state:update(previous,packed?unpack(msg):msg)
    const received=now()
    if(msg.ack!==undefined)acknowledge(c,msg.ack,received)
    const me=hero(c)
    check(me?.hero===c.hero&&!me.bot&&me.team===Number(c.seat>=5),'Seat not controlled by player')
    check(s.spec.theme===c.room.theme&&s.spec.teamSize===5&&s.spec.fog&&s.spec.art?.boss&&s.advanced,'Unexpected map')
    check(s.seed===0&&!s.advanced.tactics?.[1-me.team],'Opponent data leaked')
    if(!previous){
      check(s.hz===20,'Expected a 20 Hz room')
      check(s.units.filter(u=>u.kind==='hero').length===5&&!s.units.some(u=>u.kind==='hero'&&u.team!==me.team),
        'Opening visibility is incorrect')
    }else{
      // The public game clock keeps 10 logical units per second. Each
      // authoritative update now advances by exactly half a logical unit.
      const elapsed=(s.tick-previous.tick)*2
      check(Number.isInteger(elapsed)&&elapsed>0,'Invalid 20 Hz step')
      c.gaps+=Math.max(0,elapsed-1)
      if(measuring&&elapsed){
        c.intervals.push(stamp-c.last)
        const old=hero(c,previous)
        if(me.x!==old.x||me.y!==old.y)c.moved=true
      }
    }
    if(!previous||s.tick!==previous.tick)c.last=stamp
    if(measuring){
      c.frames++
      c.packed+=Number(packed)
      c.deltas+=Number(!full)
      c.bytes+=encoder.encode(data).length
      c.decode.push(received-stamp)
    }
    // Match the exact, unique destination replicated by the server. Only
    // movement orders have this marker. This is distinct from the wire ACK.
    if(c.pending.size&&me.goal){
      const key=me.goal.x+','+me.goal.y
      if(c.pending.has(key)){
        c.confirmed.push(received-c.pending.get(key))
        c.pending.delete(key)
      }
    }
  }
  async function connect(room,index){
    const hero=room.heroes[index],start=now()
    const res=await fetch('/api/arena',{method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify({slug:room.slug,mode:index?'join':'private',
        guest:crypto.randomUUID(),hero,code:room.code})})
    check(res.ok,'Room admission HTTP '+res.status)
    const {ticket,code,engine}=await res.json()
    check(ticket&&code&&(!index||code===room.code)&&engine===ARENA_ENGINE,'Wrong release or engine')
    room.code=code
    const url=new URL('/api/arena',location.origin)
    url.protocol='wss:'
    url.search=new URLSearchParams({room:code,ticket,...(legacy?{}:{wire:'2'})})
    const ws=new WebSocket(url)
    const c={room,hero,ws,index,frames:0,deltas:0,packed:0,bytes:0,gaps:0,commands:0,orders:0,
      sequenceBase:peers.length*1000,lastAck:0,inflight:new Map(),superseded:0,ackMs:[],
      pongs:[],intervals:[],decode:[],confirmed:[],pending:new Map()}
    peers.push(c)
    room.peers.push(c)
    ws.onerror=()=>fail(Error('Socket error'))
    ws.onclose=e=>fail(Error('Unexpected disconnect '+e.code))
    ws.onmessage=e=>{try{receive(c,e.data)}catch(err){fail(err)}}
    await until(()=>c.lobby,'No lobby')
    c.join=now()-start
  }
  const round=value=>Math.round(value*100)/100
  const stats=values=>{
    const sorted=values.sort((a,b)=>a-b)
    const pct=p=>round(sorted[Math.ceil(sorted.length*p)-1]??0)
    return {n:sorted.length,p50:pct(.50),p95:pct(.95),p99:pct(.99)}
  }
  function summarize(players,seconds){
    const sum=fn=>players.reduce((n,c)=>n+fn(c),0)
    const bytes=sum(c=>c.bytes)
    return {
      rooms:players.length/10,players:players.length,frames:sum(c=>c.frames),deltas:sum(c=>c.deltas),packed:sum(c=>c.packed),
      minHz:round(Math.min(...players.map(c=>c.intervals.length/seconds))),gaps:sum(c=>c.gaps),
      payloadKiBPerSecond:round(bytes/seconds/1024),payloadKiBPerPlayerPerSecond:round(bytes/seconds/1024/players.length),
      moving:sum(c=>Number(c.moved)),responsive:sum(c=>Number(c.pongs.length&&c.confirmed.length>0)),
      commands:sum(c=>c.commands),moveOrders:sum(c=>c.orders),unconfirmed:sum(c=>c.pending.size),
      ...(legacy?{}:{moveAckMs:stats(players.flatMap(c=>c.ackMs)),unacknowledged:sum(c=>c.inflight.size),
        superseded:sum(c=>c.superseded),acknowledgedPlayers:sum(c=>Number(c.ackMs.length>0))}),
      joinMs:stats(players.map(c=>c.join)),pingMs:stats(players.flatMap(c=>c.pongs)),
      inputToGoalMs:stats(players.flatMap(c=>c.confirmed)),tickIntervalMs:stats(players.flatMap(c=>c.intervals)),
      decodeMs:stats(players.flatMap(c=>c.decode)),
    }
  }
  try{
    // 3 admissions at a time and no more than 80 total. A 429 stops the run.
    for(let i=0;i<10;i++)for(let j=0;j<roomCount;j+=3){
      await Promise.all(rooms.slice(j,j+3).map(room=>connect(room,i)))
      await wait(75)
      if(failed)throw failed
    }
    check(new Set(rooms.map(r=>r.code)).size===roomCount,'Duplicate code')
    await until(()=>peers.every(c=>c.lobby.people.filter(p=>p.connected).length===10),'Lobby incomplete')
    for(const room of rooms){
      check(new Set(room.peers.map(c=>c.seat)).size===10&&room.peers[0].lobby.host,'Duplicate seats or missing host')
      room.peers[0].ws.send('start')
    }
    await until(()=>peers.every(c=>c.state?.tick>=10),'Game did not start')
    const started=now()
    measuring=true
    // Five offset input groups avoid synchronizing orders to the 50 ms server
    // tick. Use mirrored trajectories, one ability per 12 inputs and a heartbeat
    // every five inputs. Maximum 48 gameplay commands per player.
    let cycle=0
    interval=setInterval(()=>{
      if(failed||cycle>=240||now()-started>=20000)return
      try{
        const step=Math.floor(cycle/5)
        for(const c of peers){
          if(c.index%5!==cycle%5)continue
          if((step+c.index)%5===0&&!c.ping){c.ping=now();c.ws.send('ping')}
          const side=hero(c).team
          const phase=c.index%5+step*.19
          // The tenths encode the step index so no previous goal can match.
          const x=Math.round(270+100*Math.cos(phase)),y=Math.round(730+100*Math.sin(phase))
          const point={x:(side?1000-x:x)+Math.floor(step/10)/10,y:(side?1000-y:y)+(step%10)/10}
          if((step+c.index)%12===11)send(c,{cast:0,aim:point})
          else{
            const key=point.x+','+point.y
            c.pending.set(key,now())
            c.orders++
            send(c,{move:point})
          }
        }
        cycle++
      }catch(err){fail(err)}
    },83)
    await until(()=>now()-started>=20000,'Timed out',24000)
    clearInterval(interval)
    const seconds=(now()-started)/1000
    measuring=false
    // Keep sockets open while in-flight actions complete. Report unmatched
    // goals explicitly (including moves that arrive immediately or coalesce).
    await wait(1000)
    if(failed)throw failed
    return {sampleMs:round(seconds*1000),all:summarize(peers,seconds),
      games:Object.fromEntries(fixtures.map(f=>[f.name,summarize(peers.filter(c=>c.room.name===f.name),seconds)]))}
  }finally{
    clearInterval(interval)
    for(const c of peers)c.ws.close()
  }
}

const result=await arenaLab(staging,async({origin,publish,context})=>{
  const generated=await publish(ember)
  const fixtures=[
    {name:'Frostveil',slug:'frostveil',theme:'ice',heroes:['vaeli','orrun','selyth','kaiv','meiri','tharro','brynja','veyro','nyvra','hallowe']},
    {name:'Ember Crown',slug:generated.slug,theme:generated.spec.theme,heroes:generated.spec.heroes},
  ]
  const guests=await context()
  let deadline
  try{
    const page=await guests.newPage()
    await page.route('**/*',route=>{
      const u=new URL(route.request().url())
      return u.origin===origin&&['/play/frostveil','/api/arena'].includes(u.pathname)?route.continue():route.abort()
    })
    const res=await page.goto('/play/frostveil',{waitUntil:'domcontentloaded'})
    assert.equal(res?.status(),200,'Missing public Frostveil demo')
    await page.evaluate(wire.outputFiles[0].text+'\nglobalThis.arenaWire=arenaWire;void 0')
    return await Promise.race([page.evaluate(exercise,{fixtures,roomCount,legacy}),
      new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('Room scenario timeout')),100000)})])
  }finally{
    clearTimeout(deadline)
    await guests.close()
  }
})

mkdirSync('.tmp',{recursive:true})
writeFileSync('.tmp/arena-scale41-'+target+'.json',JSON.stringify({target,at:new Date().toISOString(),...result},null,2))
console.log(target,JSON.stringify(result))
for(const sample of Object.values(result.games)){
  assert.equal(sample.players,roomCount*5)
  assert.equal(sample.responsive,sample.players)
  assert.equal(sample.moving,sample.players)
  assert.equal(sample.gaps,0)
  assert(sample.deltas>0&&sample.packed===(legacy?0:sample.deltas),'Expected negotiated wire format')
  assert(sample.commands>=sample.players*40,'Input scheduler fell behind')
  assert.equal(sample.moveOrders,sample.inputToGoalMs.n+sample.unconfirmed)
  assert(sample.unconfirmed<sample.moveOrders*.1,'Fewer than 90% of move goals replicated')
  assert(sample.minHz>=18,'A client averaged below 18 steps per second')
  if(!legacy){
    assert.equal(sample.acknowledgedPlayers,sample.players)
    assert.equal(sample.unacknowledged,0,'Commands still pending after drain')
    assert(sample.moveAckMs.n>=sample.moveOrders*.9,'Too few individually acknowledged moves')
    assert(sample.moveAckMs.p95<500,'Movement ACK p95 exceeded 500 ms')
  }
  assert(sample.tickIntervalMs.p95<250,'Frame delivery p95 exceeded 250 ms')
  assert(sample.pingMs.p95<500,'Heartbeat p95 exceeded 500 ms')
  assert(sample.inputToGoalMs.p95<500,'Command to authoritative goal p95 exceeded 500 ms')
}
console.log('PASS: '+roomCount+' private 5v5 rooms with decoders, fog checks, movement and latency probes')
