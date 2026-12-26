import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {arenaLab} from './arena-lab.mjs'

// These are fixed, bounded workloads. Larger scenarios apply only to ephemeral Miniflare.
// A Chromium page hosts independent wire clients. No canvas drawing is included in timings.
const live=process.argv.includes('--staging'),scale=process.argv.includes('--scale')
assert(!(scale&&live),'Scale mode is exclusively local')
const batches=live?[6]:scale?[7,7,7]:[2]
const rooms=batches.reduce((a,b)=>a+b)
async function exercise({slug,heroes,batches}){
  const clients=[],rooms=[],samples=[],failures=[]
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const now=()=>performance.now()
  const pct=(samples,p)=>Math.round((samples.slice().sort((a,b)=>a-b)[Math.max(0,Math.ceil(p*samples.length)-1)]||0)*10)/10
  const stats=values=>({n:values.length,p50:pct(values,.5),p95:pct(values,.95),p99:pct(values,.99)})
  const fail=m=>{if(failures.length<10)failures.push(m)}
  async function until(ok,message,timeout=12000){
    const start=now()
    while(!ok()){
      if(failures.length)throw Error(failures[0])
      if(now()-start>timeout)throw Error(message)
      await wait(50)
    }
  }
  const joins=[]
  async function open(room,index,prior){
    const observer=index===10
    const guest=prior?.guest??crypto.randomUUID(),start=now()
    const r=await fetch('/api/arena',{method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:observer?'watch':room.code?'join':'private',
        guest,slug,hero:heroes[index%heroes.length],code:room.code})})
    if(!r.ok)throw Error('Admission '+r.status())
    const {ticket,code}=await r.json()
    if(!code||!ticket||room.code&&code!==room.code)throw Error('Room isolation')
    room.code=code
    const target=new URL('/api/arena',location.origin)
    target.protocol='wss:'
    // Keep exercising old clients on the upgraded server. The paired-map
    // benchmark covers the new packed protocol and per-player ACKs.
    target.search=new URLSearchParams({room:code,ticket})
    const ws=new WebSocket(target)
    const c={ws,room,guest,observer,index,tick:-1,active:true,ready:false,last:0,bytes:0,frames:0,gaps:0,
      intervals:[],rtt:[],sent:0,updates:0,commands:0,moveCount:0,team:0}
    clients.push(c)
    ws.onclose=e=>{if(c.active)fail('Unexpected close '+e.code)}
    ws.onerror=()=>{if(c.active)fail('Socket error')}
    ws.onmessage=e=>{
      if(!c.active)return
      const stamp=now()
      const m=JSON.parse(e.data)
      if(m==='pong'){if(c.sent)c.rtt.push(stamp-c.sent);c.sent=0;return}
      if(m.type==='error'){fail('Rejected room command');return}
      if(m.type==='lobby'){
        if(m.code!==code||(observer?m.seat!==null:!Number.isInteger(m.seat)))fail('Incorrect lobby')
        if(prior&&prior.seat!==m.seat)fail('Seat changed during reconnect')
        c.ready=true;c.seat=m.seat;c.team=+(c.seat>=5)
        c.members=m.people.filter(p=>p.connected).length
        return
      }
      const full=m.type==='frame'
      if(!full&&m.type!=='delta')return fail('Invalid update')
      const frame=full?m.state:m
      if(c.tick<0&&!full)return fail('Missing initial snapshot')
      if(c.tick>frame.tick)return fail('Time moved backwards')
      if(full&&frame.hz!==20)return fail('Missing 20 Hz match')
      if(!observer&&c.tick>=0){
        const steps=(frame.tick-c.tick)*2
        if(!Number.isInteger(steps)||steps<1)return fail('Invalid step')
        c.gaps+=steps-1
      }
      if(observer&&room.seats[0].tick+8<frame.tick+150&&frame.winner===null)fail('Observer delay lost')
      if(!observer&&frame.units.some(u=>u.id===c.seat&&('x' in u||'y' in u)))c.moveCount++
      if(c.last&&frame.tick>c.tick)c.intervals.push(stamp-c.last)
      if(c.tick!==frame.tick)c.last=stamp
      c.bytes+=e.data.length // All fixture names and packets in this scenario are ASCII.
      c.tick=frame.tick;c.frames++
      if(!full)c.updates++
    }
    await until(()=>c.ready,'No lobby received')
    joins.push(now()-start)
    if(!observer)room.seats[index]=c
    return c
  }
  let cycle=0
  const pump=setInterval(()=>{
    cycle++
    for(const c of clients)if(c.active&&c.ws.readyState===WebSocket.OPEN&&c.tick>=0){
      if(cycle%4===c.index%4){
        if(c.sent){if(now()-c.sent>8000)fail('Missing heartbeat')}
        else{c.sent=now();c.ws.send('ping')}
      }
      if(!c.observer){
        const corner=c.team?725:275
        const x=corner+Math.round(90*Math.cos(c.index+cycle*.16))
        const y=1000-corner+Math.round(90*Math.sin(c.index+cycle*.16))
        c.ws.send(JSON.stringify(cycle%17===1?{cast:0,aim:{x,y}}:{move:{x,y}}))
        c.commands++
      }
    }
  },500)
  const disconnect=c=>{c.active=false;c.ws.close()}
  try{
    for(const [batch,count] of batches.entries()){
      const began=now()
      const arriving=[]
      for(let i=0;i<count;i++){
        const room={seats:[]}
        rooms.push(room);arriving.push(room)
        await open(room,0)
      }
      if(new Set(rooms.map(r=>r.code)).size!==rooms.length)throw Error('Room collision')
      for(let n=1;n<=10;n++){
        for(let k=0;k<arriving.length;k+=3){
          await Promise.all(arriving.slice(k,k+3).map(room=>open(room,n)))
          await wait(80)
        }
      }
      await until(()=>arriving.every(r=>r.seats[0].members===10),'Lobby incomplete')
      for(const r of arriving)r.seats[0].ws.send('start')
      await until(()=>arriving.every(r=>r.seats.every(c=>c.tick>=20)),'Players did not start')
      for(const r of arriving){
        if(new Set(r.seats.map(c=>c.seat)).size!==10)throw Error('Duplicate seat')
      }
      // One reconnect per new room. Keep previous batches live while adding new games.
      for(const r of arriving){
        const p=r.seats[9]
        disconnect(p)
        const rejoined=await open(r,9,p)
        await until(()=>rejoined.tick>=p.tick,'Reconnect missed snapshot')
      }
      await until(()=>clients.every(c=>!c.active||c.tick>=0),'Delayed spectator missing',30000)
      const players=clients.filter(c=>c.active&&!c.observer)
      const at=now()
      const initial=players.map(c=>[c.tick,c.bytes,c.frames,c.intervals.length,c.rtt.length,c.moveCount])
      await wait(16000)
      if(failures.length)throw Error(failures[0])
      const seconds=(now()-at)/1000
      const changes=players.map((c,i)=>({ticks:c.tick-initial[i][0],bytes:c.bytes-initial[i][1],frames:c.frames-initial[i][2],
        frameMs:c.intervals.slice(initial[i][3]),pongMs:c.rtt.slice(initial[i][4]),moves:c.moveCount-initial[i][5]}))
      const stepHz=changes.map(c=>c.frameMs.length/seconds)
      const sample={rooms:rooms.length,players:players.length,observers:clients.filter(c=>c.active&&c.observer).length,
        durationMs:Math.round(seconds*1000),minHz:+Math.min(...stepHz).toFixed(2),medianHz:pct(stepHz,.5),
        tickIntervalMs:stats(changes.flatMap(c=>c.frameMs)),pingMs:stats(changes.flatMap(c=>c.pongMs)),
        frames:changes.reduce((n,c)=>n+c.frames,0),payloadKiBPerPlayerPerSecond:+(changes.reduce((n,c)=>n+c.bytes,0)/1024/seconds/players.length).toFixed(2),
        stalled:changes.filter(c=>!c.pongMs.length||!c.ticks).length,
        moving:changes.filter(c=>c.moves>0).length}
      samples.push(sample)
      console.log('Sample '+JSON.stringify(sample))
      if(sample.stalled)throw Error('Stalled sessions')
      // Stay within the actual rate limits, also on the local Worker.
      if(batch+1<batches.length)await wait(Math.max(0,64000-(now()-began)))
    }
    return {samples,joinMs:stats(joins),disconnects:failures.length,rejoins:rooms.length,
      gaps:clients.reduce((s,c)=>s+c.gaps,0),commands:clients.reduce((s,c)=>s+c.commands,0)}
  }finally{
    clearInterval(pump)
    for(const c of clients)if(c.active)disconnect(c)
  }
}
const result=await arenaLab(live,async({publish,context})=>{
  const {slug,spec}=await publish()
  const browser=await context()
  try{
    const page=await browser.newPage()
    page.on('console',m=>{if(m.text().startsWith('Sample '))console.log(m.text())})
    await page.goto('/explore',{waitUntil:'domcontentloaded'})
    return await page.evaluate(exercise,{slug,heroes:spec.heroes,batches})
  }finally{await browser.close()}
})
const target=live?'staging':scale?'scale':'local'
mkdirSync('.tmp',{recursive:true})
writeFileSync('.tmp/arena-load-'+target+'.json',JSON.stringify({target,at:new Date().toISOString(),...result},null,2))
console.log('Overall',JSON.stringify({...result,samples:undefined}))
assert.equal(result.rejoins,rooms)
assert.equal(result.gaps+result.disconnects,0)
for(const s of result.samples){
  assert.equal(s.rooms*10,s.players)
  assert.equal(s.observers,s.rooms)
  assert(s.moving>=s.players*.8,'Expected at least 80% of players to move')
  assert(s.minHz>=18,'At least one client averaged below 18 updates per second')
  assert(s.tickIntervalMs.p95<250,'Slow frame delivery')
  assert(s.pingMs.p95<500,'High heartbeat round-trip time')
}
console.log('Arena load checks passed on '+target)
