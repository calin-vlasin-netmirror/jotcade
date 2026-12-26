// One unranked private 5v5. Ten browser WebSocket clients, one guest reconnect.
// Run locally after bundling the site and AI Workers. Use --staging explicitly
// for the same fixed workload on the public Frostveil demo. No user credentials.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

async function exercise(){
  // Reconstruct snapshots using the same delta decoder as the rendered game.
  const {update,unpack,ARENA_ENGINE}=globalThis.arenaWire
  const heroes=['vaeli','orrun','selyth','kaiv','meiri','tharro','brynja','veyro','nyvra','hallowe']
  const peers=heroes.map((hero,index)=>({hero,index,guest:crypto.randomUUID(),commands:0,frames:0,bytes:0,
    inflight:new Map(),ackMs:[],goals:new Map(),goalMs:[],orders:0,superseded:0,
    intervals:[],pongs:[],moves:0,gaps:0,last:0,ping:0,snapshots:0,deltas:0}))
  const now=()=>performance.now(),wait=ms=>new Promise(r=>setTimeout(r,ms))
  const encoder=new TextEncoder()
  const check=(ok,reason)=>{if(!ok)throw Error(reason)}
  const round=n=>Math.round(n*100)/100
  const stats=values=>{
    const sorted=values.slice().sort((a,b)=>a-b)
    const percentile=f=>round(sorted[Math.ceil(sorted.length*f)-1]??0)
    return {count:sorted.length,p50:percentile(.5),p95:percentile(.95),p99:percentile(.99)}
  }
  let failure,code,objective,interval
  const fail=error=>{failure??=error}
  async function until(test,reason,timeout=12000){
    const start=now()
    while(!test()){
      if(failure)throw failure
      check(now()-start<timeout,reason)
      await wait(40)
    }
    if(failure)throw failure
  }
  const hero=(c,id=c.seat)=>c.state?.units.find(u=>u.id===id&&u.kind==='hero')
  function frame(c,event){
    const stamp=now(),msg=JSON.parse(event.data)
    if(msg==='pong'){
      if(c.ping)c.pongs.push(stamp-c.ping)
      c.ping=0
      return
    }
    if(msg.type==='lobby'){
      check(msg.code===code&&!msg.quick&&!msg.matchmaking,'Expected an unranked private room')
      check(Number.isInteger(msg.seat)&&msg.people.some(p=>p.seat===msg.seat&&p.hero===c.hero),'Incorrect seat assignment')
      check(c.seat===undefined||msg.seat===c.seat,'Seat changed on reconnect')
      c.seat=msg.seat
      c.lobby=msg
      return
    }
    const full=msg.type==='frame'
    check(full||msg.type==='packed','Unexpected server message')
    check(c.state||full,'Delta before snapshot')
    const previous=c.state
    c.state=full?msg.state:update(previous,unpack(msg))
    const received=now()
    if(msg.ack!==undefined){
      check(Number.isSafeInteger(msg.ack)&&msg.ack>=c.lastAck,'Invalid command ACK')
      if(msg.ack>c.lastAck){
        const applied=c.inflight.get(msg.ack)
        check(applied,'Foreign or stale ACK')
        if(applied.move)c.ackMs.push(received-applied.at)
        c.lastAck=msg.ack
        c.inflight.delete(msg.ack)
        for(const id of c.inflight.keys())if(id<msg.ack){
          c.inflight.delete(id)
          c.superseded++
        }
      }
    }
    const {state:s}=c
    const me=hero(c)
    check(me?.hero===c.hero&&me.team===Number(c.seat>=5),'Guest lost control of assigned hero')
    check(s.hz===20,'Missing 20 Hz match')
    if(me.goal&&c.goals.size){
      const key=me.goal.x+','+me.goal.y
      if(c.goals.has(key)){
        c.goalMs.push(received-c.goals.get(key))
        c.goals.delete(key)
      }
    }
    check(s.spec.teamSize===5&&s.paths.length===3&&s.spec.theme==='ice'&&s.spec.art?.boss,'Unexpected arena')
    check(s.seed===0&&s.spec.fog&&s.advanced,'Missing fog or advanced world')
    check(!s.advanced.tactics?.[1-me.team],'Opposing strategy leaked')
    if(s.tick<10){
      check(!s.units.some(u=>u.kind==='hero'&&u.team!==me.team),'Opposing spawn leaked')
      check(s.units.filter(u=>u.kind==='hero').length===5,'Incomplete friendly view')
      c.fog=true
    }
    if(s.tick>0){
      const boss=s.advanced.boss
      check(boss&&Number.isFinite(boss.x)&&Number.isFinite(boss.y)&&boss.spawnAt===300,'Missing or mistimed Crownmaw')
      objective??=boss
      check(boss.unitId===objective.unitId&&boss.spawnAt===objective.spawnAt&&boss.x===objective.x&&boss.y===objective.y,
        'Crownmaw location or wake time differs between seats')
    }
    if(previous){
      const steps=(s.tick-previous.tick)*2
      check(Number.isInteger(steps)&&steps>0,'Invalid 20 Hz step')
      c.intervals.push(stamp-c.last)
      c.gaps+=steps-1
      c.last=stamp
      const last=previous.units.find(u=>u.id===c.seat)
      if(last.x!==me.x||last.y!==me.y)c.moves++
    }else c.last=stamp
    c.frames++
    c.bytes+=encoder.encode(event.data).length
    if(full)c.snapshots++
    else c.deltas++
  }
  async function connect(c){
    const started=now()
    const response=await fetch('/api/arena',{method:'POST',redirect:'error',credentials:'omit',
      headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),
      body:JSON.stringify({slug:'frostveil',guest:c.guest,hero:c.hero,mode:code?'join':'private',code})})
    check(response.ok,'Admission returned HTTP '+response.status)
    const admission=await response.json()
    check(admission.ticket&&admission.code&&(!code||code===admission.code),'Room mismatch')
    check(admission.engine===ARENA_ENGINE,'Stale room engine')
    code=admission.code
    const url=new URL('/api/arena',location.origin)
    url.protocol='wss:'
    url.search=new URLSearchParams({room:code,ticket:admission.ticket,wire:'2'})
    // Deliberately reset numbering on rejoin. Stale ACKs from the old
    // socket must never retire an input on the new one.
    c.seq=c.snapshots?0:1000*(1+c.index)
    c.lastAck=0
    const ws=c.ws=new WebSocket(url)
    ws.onerror=()=>{if(c.ws===ws)fail(Error('Socket error'))}
    ws.onclose=e=>{if(c.ws===ws)fail(Error('Unexpected disconnect '+e.code))}
    ws.onmessage=e=>{
      if(c.ws!==ws)return
      try{frame(c,e)}catch(err){fail(err)}
    }
    await until(()=>c.lobby,'Missing lobby message')
    return now()-started
  }
  function close(c){
    const ws=c.ws
    c.ws=c.lobby=c.state=undefined
    c.ping=0
    ws?.close()
  }
  function send(c,input){
    const seq=++c.seq,at=now()
    c.inflight.set(seq,{move:!!input.move,at})
    if(input.move){
      c.goals.set(input.move.x+','+input.move.y,at)
      c.orders++
    }
    c.ws.send(JSON.stringify({...input,seq}))
    c.commands++
  }
  try{
    const joins=[]
    for(const c of peers)joins.push(await connect(c))
    await until(()=>peers.every(c=>c.lobby.people.filter(p=>p.connected).length===10),'Not all seats connected')
    check(new Set(peers.map(c=>c.seat)).size===10&&peers[0].lobby.host,'Invalid host or duplicate seats')
    peers[0].ws.send('start')
    await until(()=>peers.every(c=>c.state?.tick>=2),'Missing opening frames')
    check(peers.every(c=>c.fog&&!hero(c).bot),'Private room did not start with ten human seats')
    for(const c of peers)send(c,{buy:'armor-1'})
    await until(()=>peers.every(c=>hero(c).items.includes('armor-1')),'Shop purchases not replicated')
    send(peers[1],{cast:1})
    const shield=peers.filter(c=>hero(c).team===hero(peers[1]).team)
    await until(()=>shield.every(c=>hero(c,peers[1].seat).shield>0),'Teammates missed Orrun shield')
    const cutter=peers[0],origin=hero(cutter)
    const dist=t=>Math.hypot(t.x-origin.x,t.y-origin.y)
    const tree=cutter.state.terrain.filter(t=>t.kind==='tree').sort((a,b)=>dist(a)-dist(b))[0]
    send(cutter,{chop:{x:tree.x,y:tree.y}})
    await until(()=>peers.every(c=>!c.state.terrain.some(t=>t.kind==='tree'&&t.x===tree.x&&t.y===tree.y)),
      'Tree removal did not reach all guests',16000)
    const guest=peers[9],prior=guest.state.tick,ally=peers.find(c=>c!==guest&&hero(c).team===hero(guest).team)
    check(!guest.inflight.size&&guest.lastAck===guest.seq,'Guest purchase was not acknowledged')
    close(guest)
    await until(()=>hero(ally,guest.seat)?.bot,'No bot handoff after disconnect')
    const resume=now()
    await connect(guest)
    await until(()=>guest.state?.tick>=prior&&!hero(guest).bot&&!hero(ally,guest.seat).bot,'Seat not restored')
    check(hero(guest).items.includes('armor-1')&&guest.snapshots>=2,'Reconnect lost inventory or missed full snapshot')
    const reconnectMs=round(now()-resume)
    const before=peers.map(c=>({bytes:c.bytes,frames:c.frames,moves:c.moves,n:c.intervals.length}))
    const start=now()
    let cycle=0
    interval=setInterval(()=>{
      try{
        for(const c of peers){
          if(cycle%4===c.index%4&&!c.ping){c.ping=now();c.ws.send('ping')}
          const home=hero(c).team?735:265
          send(c,{move:{x:Math.round(home+80*Math.cos(c.index+cycle*.19)),
            y:Math.round(1000-home+80*Math.sin(c.index+cycle*.19))}})
        }
        cycle++
      }catch(err){fail(err)}
    },500)
    await until(()=>now()-start>=16000,'Sample timeout',21000)
    clearInterval(interval)
    const seconds=(now()-start)/1000
    const sum=fn=>peers.reduce((n,c,i)=>n+fn(c,before[i]),0)
    const teamSizes=[0,1].map(t=>peers.filter(c=>hero(c).team===t&&!hero(c).bot).length)
    const sample={players:peers.length,teamSizes,joinMs:stats(joins),reconnectMs,
      fogChecked:sum(c=>Number(c.fog)),bossWakeTick:objective.spawnAt,
      sampleMs:round(seconds*1000),frames:sum((c,b)=>c.frames-b.frames),
      minHz:round(Math.min(...peers.map((c,i)=>(c.intervals.length-before[i].n)/seconds))),
      tickIntervalMs:stats(peers.flatMap((c,i)=>c.intervals.slice(before[i].n))),
      pingMs:stats(peers.flatMap(c=>c.pongs)),responding:sum(c=>Number(c.pongs.length>0)),
      payloadKiBPerPlayerPerSecond:round(sum((c,b)=>c.bytes-b.bytes)/1024/seconds/peers.length),
      moving:sum((c,b)=>Number(c.moves>b.moves)),commands:sum(c=>c.commands),gaps:sum(c=>c.gaps),
      deltas:sum(c=>c.deltas),snapshots:sum(c=>c.snapshots)}
    // The final batch may still be in flight at the sample boundary.
    await until(()=>peers.every(c=>!c.inflight.size),'Last command was not acknowledged',2000)
    check(peers.every(c=>c.ackMs.length&&c.goalMs.length),'No movement confirmation for one player')
    return {...sample,moveOrders:sum(c=>c.orders),superseded:sum(c=>c.superseded),
      moveAckMs:stats(peers.flatMap(c=>c.ackMs)),inputToGoalMs:stats(peers.flatMap(c=>c.goalMs))}
  }finally{
    clearInterval(interval)
    for(const c of peers)close(c)
  }
}

const args=process.argv.slice(2)
assert(args.length===0||args.length===1&&args[0]==='--staging','Only --staging is supported')
const staging=args.includes('--staging')
const target=staging?'staging':'local'
const issues=[]
const {origin,local}=staging?{origin:'https://staging.jotcade.com'}:
  await creativeLocal(()=>{throw Error('Unexpected AI request')},issues,{siteBundle:process.env.JOTCADE_LOAD_WORKER})
let browser
try{
  const wire=buildSync({entryPoints:['src/arena/net/protocol.ts'],format:'iife',globalName:'arenaWire',bundle:true,write:false})
  browser=await chromium.launch()
  const page=await browser.newPage({baseURL:origin,ignoreHTTPSErrors:!staging,serviceWorkers:'block'})
  // Only load the public document and arena API. Exclude rendering and other page traffic.
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    return url.origin===origin&&['/play/frostveil','/api/arena'].includes(url.pathname)?route.continue():route.abort()
  })
  const pageResponse=await page.goto('/play/frostveil',{waitUntil:'domcontentloaded'})
  assert.equal(pageResponse?.status(),200,'Frostveil must be publicly accessible')
  await page.evaluate(wire.outputFiles[0].text+'\nglobalThis.arenaWire=arenaWire;void 0')
  const result=await page.evaluate(exercise)
  assert.deepEqual(issues,[])
  mkdirSync('.tmp',{recursive:true})
  writeFileSync('.tmp/frostveil-online-load-'+target+'.json',JSON.stringify({target,at:new Date().toISOString(),...result},null,2))
  console.log(target,JSON.stringify(result))
  assert.deepEqual(result.teamSizes,[5,5])
  assert.equal(result.responding,10)
  assert.equal(result.moving,10)
  assert.equal(result.gaps,0)
  assert(result.deltas>0)
  assert(result.minHz>=18,'A player averaged below 18 updates per second')
  assert(result.moveAckMs.count>=result.moveOrders*.9,'Too few individually acknowledged moves')
  assert(result.moveAckMs.p95<500,'Movement ACK p95 exceeded 500 ms')
  assert(result.inputToGoalMs.count>=result.moveOrders*.9,'Too few movement goals were replicated')
  assert(result.inputToGoalMs.p95<500,'Movement goal p95 exceeded 500 ms')
  assert(result.tickIntervalMs.p95<250,'Frame delivery p95 exceeded 250 ms')
  assert(result.pingMs.p95<500,'Round-trip p95 exceeded 500 ms')
  console.log('PASS · 10 guest sockets, fog, purchases, shield, tree cut, Crownmaw marker, bot handoff and reconnect')
}finally{
  await browser?.close()
  await local?.dispose()
}
