import { studioStoreName } from '../deploymentTarget'
import type {DurableObjectState,WebSocket as Socket} from '@cloudflare/workers-types'
import {networkView} from './arenaWire'
import {stepArena,viewArena,validArenaInput} from '../../src/arena'
import {HZ,type ArenaInput,type ArenaState,type ArenaSpec} from '../../src/arena/types'
import {ARENA_ENGINE,acceptsArenaEngine,initializeRoom,applyConnections,delta,pack,type HistoryRow,type Lobby} from '../../src/arena/net/protocol'
import {modes,roomCode,type Admission} from './arenaRegistry'
import {fairSeats,ratingRange,type QueueSeat} from './arenaQueue'

declare const WebSocketPair:typeof import('@cloudflare/workers-types').WebSocketPair
type Namespace={getByName(name:string):{fetch(r:Request):Promise<Response>}}
type Env={ARENA?:Namespace;STUDIO:Namespace}
const failure=(error:string,status=400)=>Response.json({error},{status})
function transport(url:URL){
  const wire=url.searchParams.get('wire')
  return wire==='2'?2:wire==='1'?1:0
}
const studio=(env:Env,data:object,r?:Request)=>env.STUDIO.getByName(studioStoreName).fetch(new Request('https://studio.internal/internal/arena',{
  method:'POST',headers:{'Content-Type':'application/json','Cookie':r?.headers.get('Cookie')||'',
    'X-Visitor':r?.headers.get('CF-Connecting-IP')||'local'},body:JSON.stringify(data),
}))

// The edge accepts only admission intents, never match state, seat numbers
// or score reports. The browser gets a one-use, short-lived socket ticket.
export async function arenaRoute(r:Request,env:Env){
  if(!env.ARENA)return failure('Live rooms are unavailable.',503)
  const url=new URL(r.url)
  if(r.headers.get('Origin')!==url.origin)return failure('Invalid origin.',403)
  if(r.method==='GET'&&r.headers.get('Upgrade')?.toLowerCase()==='websocket'){
    const code=url.searchParams.get('room')??'',ticket=url.searchParams.get('ticket')??''
    if(!roomCode.test(code)||!/^[a-f0-9-]{36}$/.test(ticket))return failure('Invalid ticket.')
    const mode=transport(url)
    const wire=mode?'&wire='+mode:''
    return env.ARENA.getByName(code).fetch(new Request('https://room.internal/connect?ticket='+ticket+wire,{headers:{Upgrade:'websocket'}}))
  }
  if(r.method!=='POST'||url.search)return failure('Use a room request.',405)
  const length=r.headers.get('Content-Length')
  if(!length||Number(length)>1024||r.headers.get('Content-Type')!=='application/json')return failure('Invalid request.')
  const body=await r.json().catch(()=>null) as Record<string,unknown>|null
  if(!body||!modes.some(m=>m===body.mode))return failure('Unknown request.')
  const {mode,slug,guest,hero,code}=body
  const result=await studio(env,{mode,slug,guest,hero,code},r)
  if(!result.ok||mode==='rankings')return result
  const admission=await result.json() as Admission
  return env.ARENA.getByName(admission.code).fetch(new Request('https://room.internal/reserve',{
    method:'POST',body:JSON.stringify(admission),
  }))
}

type Member={seat:number;hero:string;peer:string;player:string|null;search?:QueueSeat;delta?:number}
type Match={engine:number;ranked:boolean;game:string;number:number;code:string;spec:ArenaSpec;seed:number;starts:number;quick:boolean;until:number
  members:Member[];state:ArenaState|null;mask:number;settled:boolean}
type Session={socket:Socket;seat:number|null;last:number;count:number;wire:0|1|2;received:number}
type Intent={action:ArenaInput;through:number}
const close=(s:Socket,code=1000)=>{try{s.close(code)}catch{/* already disconnected */}}
const errorText='The match is no longer available.'
function send(c:Session,payload:string){
  if(c.socket.bufferedAmount>512*1024){close(c.socket,4002);return}
  try{c.socket.send(payload)}catch{close(c.socket,4002)}
}

// Serialize a team's filtered frame only once. Each recipient sees at most
// its own transport sequence. No sequence is attached to the stored state.
function sendFrame(c:Session,payload:string,acks?:Record<number,number>){
  const ack=c.wire===2&&c.seat!==null?acks?.[c.seat]:undefined
  send(c,ack?payload.slice(0,-1)+',"ack":'+ack+'}':payload)
}

// Network commands each represent one action. Limit coordinates to a tenth
// of a world unit, including the values kept in a long-match replay.
export function roomInput(value:unknown):ArenaInput|null{
  if(!validArenaInput(value))return null
  const {move,aim,cast,target,buy,sell,use,chop}=value
  const point=({x,y}:{x:number;y:number})=>({x:Math.round(x*10)/10,y:Math.round(y*10)/10})
  const size=Object.keys(value).length
  if(cast!==undefined){
    if(size!==1+Number(aim!==undefined)+Number(target!==undefined))return null
    return {cast,...(target===undefined?{}:{target}),...(aim?{aim:point(aim)}:{})}
  }
  if(size!==1||aim)return null
  if(chop)return {chop:point(chop)}
  return move?{move:point(move)}:buy?{buy}:sell!==undefined?{sell}:use!==undefined?{use}:target!==undefined?{target}:null
}

// One Durable Object per match. No timer runs without an active player.
// Persist snapshots and the replay tape in the same SQLite transaction.
export class ArenaRoom{
  private match:Match|null=null
  private tickets=new Map<string,{until:number;admission:Admission}>()
  private sessions=new Set<Session>()
  private pending:Record<number,Intent[]>={}
  private previous=new Map<number,ArenaState>()
  private audience:{tick:number;picture:string}[]=[]
  private history:HistoryRow[]=[]
  private timer:ReturnType<typeof setInterval>|null=null
  private closeTimer:ReturnType<typeof setTimeout>|null=null
  private reporting=false
  private searching=false
  private roster:Promise<void>=Promise.resolve()
  private idleSince=0
  private get db(){return this.ctx.storage.sql}
  constructor(private ctx:DurableObjectState,private env:Env){}
  private load(){
    if(this.match)return
    this.db.exec('CREATE TABLE IF NOT EXISTS match_snapshot (id INTEGER PRIMARY KEY,data TEXT)')
    this.db.exec('CREATE TABLE IF NOT EXISTS match_log (tick INTEGER PRIMARY KEY,data TEXT)')
    const snapshot=this.db.exec<{data:string}>('SELECT data FROM match_snapshot WHERE id=1').toArray()[0]
    if(snapshot){
      this.match=JSON.parse(snapshot.data)
      // Waiting sockets cannot survive eviction. Reclaim seats on a
      // successful live handshake, never from an old lobby snapshot.
      if(this.match&&!this.match.state)this.match.members=[]
    }
  }
  private save(){
    const m=this.match
    if(!m)return
    this.ctx.storage.transactionSync(()=>{
      if(this.history.length){
        // SQLite INTEGER PRIMARY KEY needs an integer even if a reconnect
        // flushes a chunk starting between two legacy clock ticks. The
        // serialized replay rows retain their original simulation times.
        const step=this.history[0][0]*((m.state?.hz??HZ)/HZ)
        this.db.exec('INSERT INTO match_log VALUES(?,?)',step,JSON.stringify(this.history))
      }
      this.db.exec('INSERT OR REPLACE INTO match_snapshot VALUES(1,?)',JSON.stringify(m))
    })
    this.history=[]
  }
  async alarm(){
    this.shutdown()
    this.tickets.clear()
    this.match=null
    await this.ctx.storage.deleteAll()
  }
  private shutdown(){
    if(this.timer!==null)clearInterval(this.timer)
    if(this.closeTimer!==null)clearTimeout(this.closeTimer)
    this.timer=this.closeTimer=null
    for(const c of this.sessions)close(c.socket)
    this.sessions.clear()
    this.pending={}
    this.previous.clear()
    this.audience=[]
  }
  async fetch(req:Request){
    const url=new URL(req.url),now=Date.now()
    if(req.method==='GET'&&url.pathname==='/connect'){
      const key=url.searchParams.get('ticket')??'',ticket=this.tickets.get(key)
      this.tickets.delete(key)
      if(!ticket||ticket.until<now||!this.match||this.match.until<=now)return failure('Ticket expired.',403)
      if(this.match.quick&&!this.match.state&&ticket.admission.mode!=='watch'){
        const {search,code}=ticket.admission
        if(!search||!(await this.queue(code,'connect',[search.ticket])).ok)return failure('Search expired. Try Quick match again.',409)
      }
      return this.open(ticket.admission,transport(url))
    }
    if(req.method!=='POST'||url.pathname!=='/reserve')return failure('Unknown request.')
    const admission=await req.json() as Admission
    this.load()
    if(!this.match){
      if(!['quick','private'].includes(admission.mode))return failure(errorText,404)
      const {game,number,code,spec,starts,quick,until}=admission
      this.match={engine:ARENA_ENGINE,ranked:false,game,number,code,spec,starts,quick,until,members:[],state:null,mask:0,settled:false,
        seed:crypto.getRandomValues(new Uint32Array(1))[0]||1}
      this.save()
      await this.ctx.storage.setAlarm(until)
    }
    const m=this.match
    if(!m||m.game!==admission.game||m.number!==admission.number||m.code!==admission.code||m.until<=now)
      return failure(errorText,404)
    if(!acceptsArenaEngine(m.engine))return failure('This match used a different arena engine. Start a new match.',409)
    if(m.state&&m.state.winner!==null){
      this.report()
      if(admission.mode!=='replay')return failure('This match has ended. Use Replay to watch it.',409)
      return this.replay(m,m.state)
    }
    if(admission.mode==='replay')return failure('Replays become available at the end of the match.',409)
    const denied=this.denied(admission,m)
    if(denied)return failure(denied,409)
    for(const [key,ticket] of this.tickets)if(ticket.until<=now)this.tickets.delete(key)
    if(this.tickets.size>=32)return failure('Room busy. Try again shortly.',429)
    const ticket=crypto.randomUUID()
    this.tickets.set(ticket,{until:now+20_000,admission})
    return Response.json({ticket,code:m.code,number:m.number,engine:m.engine})
  }
  // Stream the stored five-second chunks. A full 45-minute match with
  // continuous inputs must not materialize the entire tape in server RAM.
  private replay(m:Match,s:ArenaState){
    const db=this.db,encoder=new TextEncoder()
    const head=JSON.stringify({engine:m.engine,spec:m.spec,seed:m.seed,seats:this.seats(m),ticks:s.tick})
    let tick=-1
    const body=new ReadableStream<Uint8Array>({
      start(controller){
        controller.enqueue(encoder.encode('{"code":"'+m.code+'","engine":'+m.engine+',"replay":'+head.slice(0,-1)+',"history":['))
      },
      pull(controller){
        const row=db.exec<{tick:number;data:string}>('SELECT tick,data FROM match_log WHERE tick>? ORDER BY tick LIMIT 1',tick).toArray()[0]
        if(!row){
          controller.enqueue(encoder.encode(']}}'))
          controller.close()
          return
        }
        controller.enqueue(encoder.encode((tick<0?'':',')+row.data.slice(1,-1)))
        tick=row.tick
      },
    })
    return new Response(body,{headers:{'Content-Type':'application/json'}})
  }
  private seats(m:Match){
    return Object.fromEntries(m.members.map(p=>[p.seat,p.hero])) as Record<number,string>
  }
  private denied(a:Admission,m:Match){
    const member=m.members.find(p=>p.peer===a.peer)
    if(a.mode==='watch'){
      if(!this.connected().length)return 'No players are connected.'
      if(member)return 'Rejoin with your hero to continue playing.'
      if(Array.from(this.sessions).filter(c=>c.seat===null).length>=8)return 'Spectator seats are full.'
    }else if(!member){
      if(m.state)return 'Match in progress. Choose Watch instead.'
      if(m.quick&&!a.search)return 'Use Quick match to join the queue.'
      if(m.members.length>=m.spec.teamSize*2)return 'Room full. Choose Watch instead.'
    }
    return ''
  }
  private open(a:Admission,wire:Session['wire']){
    const m=this.match!,denied=this.denied(a,m)
    if(denied||m.state&&m.state.winner!==null)return failure(denied||errorText,409)
    let seat:number|null=null
    if(a.mode!=='watch'){
      let member=m.members.find(p=>p.peer===a.peer)
      if(!member){
        const n=m.spec.teamSize
        const seats=Array.from({length:n},(_,i)=>[i,i+n]).flat()
        const chosen=seats.find(id=>!m.members.some(p=>p.seat===id))!
        member={seat:chosen,hero:a.hero,peer:a.peer,player:a.player,search:a.search}
        m.members.push(member)
      }
      if(!m.state&&a.search)member.search=a.search
      seat=member.seat
      delete this.pending[seat]
      for(const old of this.sessions)if(old.seat===seat){this.sessions.delete(old);close(old.socket,4001)}
    }
    const pair=new WebSocketPair(),socket=pair[1]
    const session:Session={socket,seat,count:0,last:Date.now(),wire,received:0}
    socket.accept()
    this.sessions.add(session)
    // Client heartbeats never extend a waiting room indefinitely.
    if(!m.state&&this.closeTimer===null)this.closeTimer=setTimeout(()=>{
      if(m.state)return
      m.members=[]
      this.save()
      this.shutdown()
    },5*60000)
    socket.addEventListener('message',event=>this.handle(session,event.data))
    socket.addEventListener('close',()=>this.detach(session))
    socket.addEventListener('error',()=>this.detach(session))
    if(seat!==null)this.save()
    this.publishLobby()
    // A reconnect only needs its own baseline. Do not broadcast a duplicate
    // tick to every other player or advance the delayed observer stream.
    if(m.state&&seat!==null){
      const team=seat<m.spec.teamSize?0:1
      const prior=this.previous.get(team)
      const state=prior?.tick===m.state.tick?prior:networkView(viewArena(m.state,team),team)
      this.previous.set(team,state)
      send(session,JSON.stringify({type:'frame',state}))
    }
    if(!m.state&&m.quick&&this.connected().length>=m.spec.teamSize*2&&!this.searching)this.start(m)
    this.schedule(m)
    return new Response(null,{status:101,webSocket:pair[0]} as ResponseInit)
  }
  private connected(){return [...this.sessions].filter(c=>c.seat!==null).map(c=>c.seat as number)}
  private host(){return this.match?.members.find(p=>this.connected().includes(p.seat))?.seat}
  private publishLobby(){
    const m=this.match!,active=this.connected(),host=this.host()
    const people=m.members.map(({seat,hero})=>({seat,hero,connected:active.includes(seat)}))
    for(const c of this.sessions){
      const message:Lobby={type:'lobby',people,host:!m.quick&&host===c.seat,seat:c.seat,code:m.code,quick:m.quick,starts:m.starts}
      const member=m.members.find(p=>p.seat===c.seat)
      if(m.quick&&member?.search){
        const {rating,joined}=member.search
        const side=m.spec.teamSize,now=Date.now()
        message.matchmaking={rating,delta:member.delta,eligible:!!member.player,ranked:m.ranked,
          range:ratingRange(now-joined),seconds:m.state?0:Math.max(0,Math.ceil((m.starts-now)/1000)),
          opponents:m.members.filter(p=>(p.seat<side)!==(member.seat<side)).length}
      }
      send(c,JSON.stringify(message))
    }
  }
  private detach(c:Session){
    if(!this.sessions.delete(c)||!this.match)return
    if(c.seat!==null)delete this.pending[c.seat]
    const m=this.match
    if(!m.state&&c.seat!==null){
      const leaving=m.members.find(p=>p.seat===c.seat)?.search
      if(leaving)this.ctx.waitUntil(this.queue(m.code,'leave',[leaving.ticket]).catch(()=>{}))
      m.members=m.members.filter(p=>p.seat!==c.seat)
    }
    if(!this.connected().length){
      if(this.timer!==null)clearInterval(this.timer)
      if(this.closeTimer!==null)clearTimeout(this.closeTimer)
      this.closeTimer=null
      this.timer=null
      this.previous.clear()
      this.audience=[]
      for(const s of this.sessions)close(s.socket,4003)
    }
    if(c.seat!==null)this.save()
    this.publishLobby()
  }
  private handle(c:Session,data:unknown){
    if(!this.sessions.has(c)||typeof data!=='string'||data.length>320){close(c.socket,4004);return}
    const now=Date.now()
    if(now-c.last>=1000){c.last=now;c.count=0}
    if(++c.count>40){close(c.socket,4004);return}
    if(data==='ping'){send(c,'"pong"');return}
    if(c.seat===null)return
    const m=this.match!
    if(data==='start'&&!m.quick&&this.host()===c.seat&&!m.state){this.start(m);return}
    if(!m.state||m.state.winner!==null)return
    let input:unknown
    try{input=JSON.parse(data)}catch{return}
    let seq=0
    if(input&&typeof input==='object'&&'seq' in input){
      const {seq:id,...command}=input
      if(c.wire!==2||typeof id!=='number'||!Number.isSafeInteger(id)||id<=c.received)return
      seq=id
      input=command
    }
    const action=roomInput(input)
    if(!action||action.chop&&!m.state.advanced)return
    if(seq)c.received=seq
    this.idleSince=now
    const queue=this.pending[c.seat]??=[]
    // A target or chop order supersedes a still-queued walk just like a new
    // destination. Preserve discrete actions and their order across ticks.
    const tail=queue.at(-1)
    if(tail?.action.move&&(action.move||action.target!==undefined||action.chop)){
      tail.action=action
      if(seq)tail.through=seq
    }else if(queue.length<4)queue.push({action,through:seq})
    // The cumulative acknowledgement retires a discarded prediction only
    // after every earlier accepted command has reached the simulation.
    else if(tail&&seq)tail.through=seq
  }
  private start(m:Match){
    if(m.state||!this.connected().length)return
    if(this.closeTimer!==null)clearTimeout(this.closeTimer)
    this.closeTimer=null
    if(this.timer!==null)clearInterval(this.timer)
    this.timer=null
    if(m.quick){
      const seats=fairSeats(m.members.map(p=>p.search?.rating??1000),m.spec.teamSize)
      const revised=new Map(m.members.map((member,i)=>[member.seat,seats[i]]))
      for(const c of this.sessions)if(c.seat!==null)c.seat=revised.get(c.seat)!
      m.members.forEach((member,i)=>{member.seat=seats[i]})
      m.ranked=m.members.length>=2&&m.members.length%2===0&&m.members.every(p=>p.player&&p.search)
      const tickets=m.members.slice().sort((a,b)=>a.seat-b.seat).flatMap(p=>p.search?[p.search.ticket]:[])
      this.roster=this.queue(m.code,'start',tickets).then(r=>{
        if(m.ranked&&!r.ranked){m.ranked=false;this.save();this.publishLobby()}
      }).catch(()=>{m.ranked=false;this.save();this.publishLobby()})
      this.ctx.waitUntil(this.roster)
    }
    m.state=initializeRoom(m.spec,m.seed,this.seats(m),m.engine)
    if(m.quick)this.publishLobby()
    this.save()
    this.broadcast(m.state)
    this.schedule(m)
  }
  private schedule(m:Match){
    if(this.timer!==null||!this.connected().length)return
    if(m.state){
      this.idleSince=Date.now()
      this.timer=setInterval(()=>this.tick(),1000/(m.state.hz??HZ))
    }else if(m.quick){
      this.timer=setInterval(()=>this.search(m),1000)
    }
  }
  private async queue(code:string,action:string,tickets:string[]){
    const response=await studio(this.env,{mode:'queue',code,action,tickets})
    if(!response.ok)return {ok:false,transfer:undefined,ranked:false}
    return response.json() as Promise<{ok:boolean;transfer?:string;ranked?:boolean}>
  }
  private search(m:Match){
    if(m.state||this.searching||!this.connected().length)return
    if(Date.now()>=m.starts||m.members.length===2*m.spec.teamSize){this.start(m);return}
    this.publishLobby()
    const tickets=m.members.flatMap(p=>p.search?[p.search.ticket]:[])
    this.searching=true
    this.ctx.waitUntil(this.queue(m.code,'sync',tickets).then(({transfer})=>{
      if(m!==this.match||m.state||!transfer)return
      for(const c of this.sessions)send(c,JSON.stringify({type:'transfer',code:transfer}))
      m.members=[]
      this.save()
      this.shutdown()
    }).catch(()=>{}).finally(()=>{
      this.searching=false
      if(m===this.match&&m.members.length===2*m.spec.teamSize)this.start(m)
    }))
  }
  private tick(){
    const m=this.match,s=m?.state
    if(!m||!s||s.winner!==null)return
    if(m.until<=Date.now()){this.shutdown();return}
    let mask=0
    for(const session of this.sessions)if(session.seat!==null)mask|=1<<session.seat
    if(Date.now()-this.idleSince>=3*60000){
      for(const c of this.sessions)close(c.socket,4005)
      this.save()
      this.shutdown()
      return
    }
    const inputs:Record<number,ArenaInput>={}
    let acks:Record<number,number>|undefined
    let hasInputs=false
    for(const id in this.pending){
      const queue=this.pending[+id]
      const {action,through}=queue.shift()!
      inputs[+id]=action
      if(through)(acks??={})[+id]=through
      hasInputs=true
      if(!queue.length)delete this.pending[+id]
    }
    if(hasInputs)this.history.push([s.tick,mask,inputs])
    else if(mask!==m.mask)this.history.push([s.tick,mask])
    m.mask=mask
    applyConnections(s,mask)
    stepArena(s,inputs)
    const finished=s.winner!==null
    if(finished||s.tick%(HZ*5)===0)this.save()
    this.broadcast(s,acks)
    if(finished){
      if(this.timer!==null)clearInterval(this.timer)
      this.timer=null
      this.report()
      this.closeTimer=setTimeout(()=>this.shutdown(),1500)
    }
  }
  private broadcast(s:ArenaState,acks?:Record<number,number>){
    const done=s.winner!==null
    if(done){
      const picture=JSON.stringify({type:'frame',state:s})
      for(const c of this.sessions)sendFrame(c,picture,acks)
      return
    }
    const players:[Session[],Session[]]=[[],[]],watchers:Session[]=[]
    for(const c of this.sessions){
      if(c.seat===null)watchers.push(c)
      else players[c.seat<s.spec.teamSize?0:1].push(c)
    }
    for(const team of [0,1] as const){
      const sessions=players[team]
      if(!sessions.length)continue
      const current=networkView(viewArena(s,team),team)
      const before=this.previous.get(team)
      const change=before?delta(before,current):null
      let plain:string|undefined,packed:string|undefined
      for(const c of sessions){
        if(change&&c.wire)sendFrame(c,packed??=JSON.stringify(pack(change)),acks)
        else sendFrame(c,plain??=JSON.stringify(change??{type:'frame',state:current}),acks)
      }
      this.previous.set(team,current)
    }
    // Delay spectator views to keep live fog-of-war information private.
    if(s.tick%5!==0)return
    if(!watchers.length){this.audience=[];return}
    const picture=JSON.stringify({type:'frame',state:{...s,seed:0}})
    this.audience.push({tick:s.tick,picture})
    const delayed=this.audience[0]?.tick<=s.tick-15*HZ?this.audience.shift()?.picture:null
    if(delayed)for(const c of watchers)send(c,delayed)
  }
  private report(){
    const m=this.match
    if(!m||!m.quick||!m.state||m.state.winner===null||m.settled||this.reporting)return
    const teams=[0,1].map(team=>m.members.flatMap(p=>m.ranked&&p.player&&Number(p.seat>=m.spec.teamSize)===team?[p.player]:[]))
    this.reporting=true
    this.ctx.waitUntil(this.roster.then(()=>studio(this.env,{mode:'result',code:m.code,teams,winner:m.state!.winner})).then(async r=>{
      if(!r.ok||this.match!==m)return
      const result=await r.json() as {ranked:boolean;changes?:{player:string;rating:number;delta:number}[]}
      m.settled=true
      m.ranked=result.ranked
      for(const p of m.members){
        const row=result.changes?.find(row=>row.player===p.player)
        if(row&&p.search){p.search.rating=row.rating;p.delta=row.delta}
      }
      this.save()
      this.publishLobby()
    }).catch(()=>{}).finally(()=>{this.reporting=false}))
  }
}
