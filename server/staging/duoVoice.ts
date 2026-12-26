import type {VoiceNotice,VoiceRoute} from '../../src/creative/duo/protocol'
import {STUN,type Lease,type turnService} from './duoTurn'

type Seat=0|1
type Ports={
  broadcast:(seat:Seat,m:VoiceNotice)=>void
  occupants:()=>string[]
  budget:(members:string[])=>Promise<boolean>
  expires:()=>number
  turn:ReturnType<typeof turnService>
  background:(p:Promise<void>)=>void
}

export function audioOnly(sdp:string,relay:boolean){
  if(!sdp.startsWith('v=0\r\n')||!/^m=audio \d+ UDP\/TLS\/RTP\/SAVPF /m.test(sdp)||
      sdp.match(/^m=/gm)?.length!==1||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(sdp))return false
  if(!relay)return true
  const lines=sdp.split(/\r?\n/).filter(line=>/^a=candidate:/i.test(line))
  return !!lines.length&&lines.every(line=>/^a=candidate:\S+ \d+ (?:udp|tcp) \d+ \S+ \d+ typ relay(?: |$)/i.test(line))
}

export class VoiceBroker{
  private votes:[VoiceRoute?,VoiceRoute?]=[]
  private mode:VoiceRoute='auto'
  private generation=0
  private attempts=0
  private signals=0
  private session=''
  private lastStarts:number[]=[]
  private until=0
  private leases:Lease[]=[]
  private refresh?:ReturnType<typeof setTimeout>
  constructor(private io:Ports){}
  private announce(reason?:string){
    const consent:[boolean,boolean]=[!!this.votes[0],!!this.votes[1]]
    for(const seat of [0,1] as const){
      const lease=this.leases[seat]
      const iceServers=this.mode==='relay'?[]:this.mode==='direct'?[]:[STUN]
      if(lease)iceServers.push(lease)
      this.io.broadcast(seat,{type:'voice',session:this.session,consent,route:this.mode,reason,
        iceServers:this.session?iceServers:undefined,ttl:lease?Math.max(0,Math.floor((this.until-Date.now())/1000)):undefined})
    }
  }
  private revoke(leases:Lease[]){
    for(const lease of leases)this.io.background(this.io.turn.revoke(lease))
  }
  end(reason?:string){
    if(!this.votes.some(Boolean))return
    this.generation++
    clearTimeout(this.refresh)
    this.votes=[];this.session='';this.mode='auto';this.signals=this.attempts=0
    this.revoke(this.leases);this.leases=[];this.until=0
    this.announce(reason)
  }
  private ready(reason?:string){
    this.session=crypto.randomUUID()
    this.signals=0
    this.announce(reason)
  }
  private async setup(){
    const epoch=++this.generation
    this.attempts=0
    const now=Date.now(),ttl=Math.min(600,Math.floor((this.io.expires()-now)/1000)-8)
    const members=this.io.occupants()
    const required=this.mode==='relay'
    const fallback=(reason:string)=>{
      if(epoch!==this.generation)return
      if(required||this.leases.length)return this.end(reason)
      this.ready(reason)
    }
    if(this.mode==='direct')return this.ready()
    if(!members.length)return fallback('A relay requires one signed-in player.')
    if(!this.io.turn.configured)return fallback('Voice relay is not configured.')
    if(ttl<60)return fallback('The room expires soon.')
    if(!await this.io.budget(members).catch(()=>false))return fallback('Relay requests are temporarily limited.')
    if(epoch!==this.generation)return
    const created=(await Promise.all([this.io.turn.issue(ttl),this.io.turn.issue(ttl)])).filter((x):x is Lease=>!!x)
    if(epoch!==this.generation){this.revoke(created);return}
    if(created.length!==2||created[0].username===created[1].username){
      this.revoke(created);return fallback('The voice relay is temporarily unavailable.')
    }
    // A renewal keeps the same two consents, but uses fresh credentials and
    // a new offer id. Revoked or replaced sockets can never inherit this pair.
    this.revoke(this.leases)
    this.leases=created
    this.until=now+ttl*1000
    this.ready()
    clearTimeout(this.refresh)
    if(ttl===600)this.refresh=setTimeout(()=>this.io.background(this.setup()),480000)
    else this.refresh=setTimeout(()=>this.end('Voice access expired with this room.'),Math.max(0,this.until-Date.now()-3000))
  }
  receive(seat:Seat,data:string){
    if(data==='voice:off')return this.end()
    if(['voice:on','voice:auto','voice:relay','voice:direct'].includes(data)){
      if(this.votes[seat])return
      this.votes[seat]=data==='voice:on'?'direct':data.slice(6) as VoiceRoute
      if(this.votes.includes('relay')&&this.votes.includes('direct'))return this.end('Choose compatible voice settings.')
      this.mode=this.votes.includes('relay')?'relay':this.votes.includes('direct')?'direct':'auto'
      if(!this.votes[0]||!this.votes[1])return this.announce()
      this.lastStarts=this.lastStarts.filter(t=>Date.now()-t<30000)
      if(this.lastStarts.length>=4)return this.end('Wait 30 seconds before starting another voice call.')
      this.lastStarts.push(Date.now())
      this.announce()
      this.io.background(this.setup())
      return
    }
    if(!this.session)return
    if(data==='voice:retry:'+this.session){
      if(this.attempts++>=1)return this.end('Voice could not reconnect. Check your network and try again.')
      if(this.leases.length)this.mode='relay'
      return this.ready()
    }
    if(this.signals!==seat||!data.startsWith('voice:'+this.session+':'))return
    const sdp=data.slice(this.session.length+7)
    if(!audioOnly(sdp,this.mode==='relay'))return
    this.signals++
    this.io.broadcast(seat===0?1:0,{type:'signal',session:this.session,kind:seat?'answer':'offer',sdp})
  }
}
