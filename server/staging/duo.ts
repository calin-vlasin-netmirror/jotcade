import { studioStoreName } from '../deploymentTarget'
import type {DurableObjectState,WebSocket as Socket} from '@cloudflare/workers-types'
import {DUO_ENGINE,cheers,type DuoMode,type RoomStatus} from '../../src/creative/duo/protocol'
import {HZ} from '../../src/creative/tape'
import {validOrder} from '../../src/creative/duo/skirmish'
import {VoiceBroker} from './duoVoice'
import {reserveVoiceBudget,turnService,type TurnSecrets} from './duoTurn'
import type {DuoAdmission} from './duoRegistry'
import {duoPlay,validControl,type DuoSnapshot} from './duoPlay'

declare const WebSocketPair:typeof import('@cloudflare/workers-types').WebSocketPair
type Namespace={getByName(name:string):{fetch(r:Request):Promise<Response>}}
type Env=TurnSecrets&{DUO?:Namespace;STUDIO:Namespace}
const fail=(error:string,status=400)=>Response.json({error},{status})
export async function duoRoute(req:Request,env:Env){
  if(!env.DUO)return fail('Rooms unavailable.',503)
  const url=new URL(req.url)
  if(req.headers.get('Origin')!==url.origin)return fail('Invalid origin.',403)
  if(req.method==='GET'&&req.headers.get('Upgrade')?.toLowerCase()==='websocket'){
    const code=url.searchParams.get('room')??'',ticket=url.searchParams.get('ticket')??''
    if(!/^[A-F0-9]{12}$/.test(code)||!/^[a-f0-9-]{36}$/.test(ticket))return fail('Invalid ticket.')
    return env.DUO.getByName(code).fetch(new Request('https://duo.internal/socket?ticket='+ticket,{headers:{Upgrade:'websocket'}}))
  }
  const length=req.headers.get('Content-Length')
  if(req.method!=='POST'||url.search||!length||Number(length)>1024||req.headers.get('Content-Type')!=='application/json')return fail('Invalid request.')
  const b=await req.json().catch(()=>null) as Record<string,unknown>|null
  if(!b||typeof b.mode!=='string'||!['coop','versus','join','duel','cup','skirmish','custom'].includes(b.mode))return fail('Invalid room request.')
  const {mode,slug,guest,version,code,op}=b
  if(mode==='cup'&&(typeof op!=='string'||!['create','enter','mine','scores','refresh','leave'].includes(op)))return fail('Invalid cup request.')
  const result=await env.STUDIO.getByName(studioStoreName).fetch(new Request('https://studio.internal/internal/duo',{
    method:'POST',headers:{'Content-Type':'application/json','X-Visitor':req.headers.get('CF-Connecting-IP')||'local',Cookie:req.headers.get('Cookie')||''},
    body:JSON.stringify({mode,slug,guest,version,code,op,persistent:b.persistent===true}),
  }))
  if(!result.ok||mode==='cup')return result
  const data=await result.json() as DuoAdmission
  return env.DUO.getByName(data.code).fetch(new Request('https://duo.internal/reserve',{method:'POST',body:JSON.stringify(data)}))
}
type Room=Omit<DuoAdmission,'mode'|'peer'>&{mode:DuoMode;engine:number;peers:string[];save?:DuoSnapshot;series:[number,number,number];teamSeries?:[number,number]}
type Link={ws:Socket;seat:0|1;member:boolean;bits:number;pending:number[];ping:number;since:number;count:number;changes:number;replaySent?:boolean}
const close=(ws:Socket,code=1000)=>{try{ws.close(code)}catch{/* disconnected */}}
function send(link:Link,data:string){
  if(link.ws.bufferedAmount>512*1024)return close(link.ws,4002)
  try{link.ws.send(data)}catch{close(link.ws,4002)}
}

// Only the private Worker binding reaches this class. Persist the release,
// seats and both deterministic snapshots together for a resumable match.
export class DuoRoom{
  private room?:Room
  private live?:ReturnType<typeof duoPlay>
  private links=new Map<number,Link>()
  private tickets=new Map<string,{expires:number;peer:string;member:boolean}>()
  private timer?:ReturnType<typeof setInterval>
  private timeout?:ReturnType<typeof setTimeout>
  private activity=0
  private voiceCall?:VoiceBroker
  private get db(){return this.ctx.storage.sql}
  constructor(private ctx:DurableObjectState,private env:Env){}
  private checkpoint(){
    if(!this.room)return
    this.room.save=this.live?.snapshot()??this.room.save
    this.db.exec('INSERT OR REPLACE INTO duo(id,data) VALUES(1,?)',JSON.stringify(this.room))
  }
  private stop(){
    clearInterval(this.timer)
    this.timer=undefined
    clearTimeout(this.timeout)
    this.timeout=undefined
    for(const l of this.links.values()){l.pending=[];l.bits=this.live?.idle??0}
  }
  private shutdown(reason:string){
    this.endVoice()
    this.stop()
    for(const link of this.links.values()){
      send(link,JSON.stringify({type:'error',error:reason}))
      close(link.ws,4003)
    }
    this.links.clear()
    this.live=undefined
    this.tickets.clear()
  }
  async alarm(){
    this.shutdown('Room expired.')
    this.room=undefined
    await this.ctx.storage.deleteAll()
  }
  async fetch(req:Request){
    const url=new URL(req.url),now=Date.now()
    if(req.method==='POST'&&url.pathname==='/voice-budget'){
      const peers=await req.json()
      const ok=this.ctx.storage.transactionSync(()=>reserveVoiceBudget(this.db,peers,Date.now()))
      if(ok)await this.ctx.storage.setAlarm(now+3600000)
      return new Response(null,{status:ok?204:429})
    }
    if(req.method==='GET'&&url.pathname==='/socket'){
      const ticket=url.searchParams.get('ticket')??'',grant=this.tickets.get(ticket)
      this.tickets.delete(ticket)
      if(!grant||grant.expires<=now||!this.room||this.room.expires<=now)return fail('Ticket expired.',403)
      return this.connect(grant.peer,grant.member)
    }
    if(req.method!=='POST'||url.pathname!=='/reserve')return fail('Invalid request.')
    const admission=await req.json() as DuoAdmission
    if(!this.room){
      this.db.exec('CREATE TABLE IF NOT EXISTS duo(id INTEGER PRIMARY KEY,data TEXT)')
      const stored=this.db.exec<{data:string}>('SELECT data FROM duo WHERE id=1').toArray()[0]
      if(stored)this.room=JSON.parse(stored.data)
      else{
        const {mode,peer,member:_member,...info}=admission
        if(mode==='join'&&!info.cupPeers)return fail('Room unavailable.',404)
        this.room={...info,mode:mode==='join'?'duel':mode,engine:DUO_ENGINE,peers:info.cupPeers??[peer],series:[0,0,0]}
        this.checkpoint()
        await this.ctx.storage.setAlarm(info.expires)
      }
    }
    const room=this.room
    if(!room||room.expires<=now||admission.code!==room.code||room.game!==admission.game||room.version!==admission.version||room.engine!==DUO_ENGINE)
      return fail('Room unavailable for this game version.',409)
    if(room.peers.length===2&&!room.peers.includes(admission.peer))return fail('Both seats are taken.',409)
    for(const [id,g] of this.tickets)if(g.expires<now)this.tickets.delete(id)
    if(this.tickets.size>=12)return fail('Room busy.',429)
    const ticket=crypto.randomUUID()
    this.tickets.set(ticket,{expires:now+20000,peer:admission.peer,member:admission.member===true})
    return Response.json({ticket,code:room.code,engine:room.engine})
  }
  private connect(peer:string,member:boolean){
    const room=this.room!
    if(!room.peers.includes(peer)){
      if(room.peers.length===2)return fail('Both seats are taken.',409)
      room.peers.push(peer)
      this.checkpoint()
    }
    const seat=room.peers.indexOf(peer) as 0|1
    const old=this.links.get(seat)
    if(old){this.endVoice();close(old.ws,4001)}
    const pair=new WebSocketPair(),ws=pair[1]
    const link:Link={ws,seat,member,bits:0,pending:[],ping:0,since:Date.now(),count:0,changes:0}
    ws.accept()
    this.links.set(seat,link)
    ws.addEventListener('message',e=>this.receive(link,e.data))
    ws.addEventListener('close',()=>this.depart(link))
    ws.addEventListener('error',()=>this.depart(link))
    if(room.save&&!this.live)this.live=duoPlay(room.project,room.mode,room.save)
    link.bits=this.live?.idle??0
    this.status()
    if(this.live)this.draw()
    return new Response(null,{status:101,webSocket:pair[0]} as ResponseInit)
  }
  private depart(link:Link){
    if(this.links.get(link.seat)!==link)return
    this.links.delete(link.seat)
    this.endVoice()
    this.stop()
    if(!this.live&&!this.room!.cupPeers&&link.seat===1)this.room!.peers.pop()
    this.checkpoint()
    this.status()
    if(!this.links.size)this.live=undefined
  }
  private status(){
    const room=this.room!
    const phase=!this.live?'lobby':this.live.result!==undefined?'finished':this.timer?'playing':'paused'
    for(const link of this.links.values()){
      const info:RoomStatus={type:'room',seat:link.seat,phase,mode:room.mode,code:room.code,online:[this.links.has(0),this.links.has(1)],paired:this.live?.paired??false,series:room.series}
      if(room.cupPeers)info.cup=true
      if(room.persistent)info.worldExpires=room.expires
      if(room.teamSeries)info.teamSeries=room.teamSeries
      send(link,JSON.stringify(info))
    }
    if(!this.timer&&!this.timeout&&this.links.size)this.timeout=setTimeout(()=>this.shutdown('Room closed for inactivity. Rejoin with the code.'),5*60000)
  }
  // Two explicit, current socket consents. No operators, guests outside
  // this room, spectator channels, voice recording, or persistent consent.
  private endVoice(){this.voiceCall?.end()}
  private voice(link:Link,data:string){
    if(this.links.size!==2||this.room?.cupPeers)return
    if(data!=='voice:off'&&++link.changes>8)return
    this.voiceCall??=new VoiceBroker({
      turn:turnService(this.env),
      background:task=>this.ctx.waitUntil(task),
      expires:()=>this.room?.expires??0,
      occupants:()=>[...this.links.values()].filter(l=>l.member).map(l=>this.room!.peers[l.seat]),
      budget:async peers=>!!(await this.env.DUO?.getByName('voice-budget-v1').fetch(new Request(
        'https://duo.internal/voice-budget',{method:'POST',body:JSON.stringify(peers)})))?.ok,
      broadcast:(seat,m)=>{
        const target=this.links.get(seat)
        if(target)send(target,JSON.stringify(m))
      },
    })
    this.voiceCall.receive(link.seat,data)
  }
  private receive(link:Link,data:unknown){
    if(this.links.get(link.seat)!==link)return
    const now=Date.now(),room=this.room!
    if(now-link.since>=1000){link.since=now;link.count=0;link.changes=0}
    if(typeof data!=='string'||data.length>16384||++link.count>50)return close(link.ws,4004)
    if(data.startsWith('voice:'))return this.voice(link,data)
    if(data.length>165)return close(link.ws,4004)
    if(data==='keep')return send(link,'"ok"')
    // One private copy per connected seat, only after the server has
    // recorded the result. Chat, account data and voice never enter it.
    if(data==='replay'&&room.mode==='custom'&&this.live?.result!==undefined&&room.save?.custom&&!link.replaySent){
      link.replaySent=true
      return send(link,JSON.stringify({type:'replay',tape:room.save.custom.tape}))
    }
    if((data==='start'||data==='resume'||data==='pause')&&++link.changes>4)return
    if(data==='pause'&&this.timer&&!room.cupPeers){
      this.stop();this.checkpoint();this.status()
      return
    }
    if(data==='start'||data==='resume'){
      if(this.links.size!==2||this.timer||data==='start'&&link.seat!==0&&!room.cupPeers||data==='resume'&&(!this.live||this.live.result!==undefined))return
      if(room.cupPeers&&this.live&&this.live.result!=='draw'&&data==='start')return
      if(data==='start'&&this.live&&this.live.result===undefined)return
      try{
        if(data==='start'){
          this.live=duoPlay(room.project,room.mode)
          for(const other of this.links.values())other.replaySent=false
        }
        this.stop()
        this.activity=now
        this.timer=setInterval(()=>this.tick(),1000/HZ)
        this.checkpoint()
        this.status()
        this.draw()
      }catch{this.shutdown('This game could not start in a room.')}
      return
    }
    if(/^ping[0-9]$/.test(data)&&+data[4]<cheers.length&&now-link.ping>=1500){
      link.ping=now
      for(const other of this.links.values())send(other,JSON.stringify({type:'ping',seat:link.seat,index:+data[4]}))
      return
    }
    // Text chat stays in this pair of sockets. It is never written to a
    // room snapshot, stored in a project, or included in a generator prompt.
    if(!this.timer&&data.startsWith('chat:')&&now-link.ping>=1500&&this.links.size===2){
      const text=data.slice(5).trim()
      if(!text||/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(text))return
      link.ping=now
      for(const other of this.links.values())send(other,JSON.stringify({type:'chat',seat:link.seat,text}))
      return
    }
    if(!this.timer||!/^\d{1,8}$/.test(data))return
    const bits=Number(data)
    if(room.mode==='skirmish'){
      if(!validOrder(bits)||link.count>10)return
    }else if(!validControl(bits,!room.project.format))return
    if(link.pending.length<3)link.pending.push(bits)
    else link.pending[2]=bits
    this.activity=now
  }
  private input(seat:number){
    const link=this.links.get(seat)!
    const bits=link.pending.shift()??link.bits
    // Pointer rotation is a delta. Held buttons and axes persist.
    link.bits=this.room!.mode==='skirmish'?0:this.room!.project.format?bits:bits&0xf0003f
    return bits
  }
  private tick(){
    try{
      if(!this.timer||!this.live||this.links.size!==2)return
      if(this.activity+120000<Date.now()){
        this.stop();this.checkpoint();this.status()
        return
      }
      this.live.step(this.input(0),this.input(1))
      const done=this.live.result!==undefined
      if(done){
        const outcome=this.live.result
        const room=this.room!
        if(room.mode==='custom'&&(outcome==='won'||outcome==='lost')){
          room.teamSeries??=[0,0]
          room.teamSeries[outcome==='won'?0:1]++
        }else room.series[outcome==='draw'?2:outcome===0||outcome==='won'?0:1]++
      }
      if(done||this.live.tick%(5*HZ)===0)this.checkpoint()
      if(done||this.live.tick%2===0)this.draw()
      if(done){
        this.stop();this.status()
        const winner=this.live.result
        if(this.room?.cupPeers&&(winner===0||winner===1))this.ctx.waitUntil(this.settle(this.room.code,winner,this.live.tick,this.live.render(0).scores))
      }
    }catch{this.shutdown('Game stopped. The last checkpoint is available.')}
  }
  private async settle(code:string,winner:0|1,tick:number,scores:number[]){
    for(let retry=0;retry<3;retry++){
      try{
        const r=await this.env.STUDIO.getByName(studioStoreName).fetch(new Request('https://studio.internal/internal/duo-result',{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,winner,tick,scores})}))
        if(r.ok||r.status<500)return
      }catch{/* idempotent receipt can be retried */}
      await new Promise(resolve=>setTimeout(resolve,250*(retry+1)))
    }
  }
  private draw(){
    const live=this.live!
    let shared:string|undefined
    for(const link of this.links.values()){
      const data=shared??JSON.stringify(live.render(link.seat))
      if(data.length>96*1024)throw Error('Frame too large')
      if(this.room!.mode==='coop'||this.room!.mode==='skirmish')shared=data
      send(link,data)
    }
  }
}
