import type {VoiceNotice,VoiceSession} from './protocol'

type Signal=Extract<VoiceNotice,{type:'signal'}>
type Policy=Pick<VoiceSession,'route'|'iceServers'|'ttl'>
type Media={
  stream:()=>Promise<MediaStream>
  connection:(config:RTCConfiguration)=>RTCPeerConnection
  sink:()=>HTMLAudioElement
}
const browser:Media={
  stream:()=>navigator.mediaDevices.getUserMedia({audio:true,video:false}),
  connection:config=>new RTCPeerConnection(config),
  sink:()=>new Audio(),
}
const stop=(s?:MediaStream)=>s?.getTracks().forEach(t=>t.stop())
const isRelay=(url:string)=>/^turns?:turn\.cloudflare\.com:(?:443|3478|5349|80)\?transport=(?:udp|tcp)$/.test(url)
const onlyRelay=(sdp:string)=>{
  const candidates=sdp.split(/\r?\n/).filter(x=>/^a=candidate:/i.test(x))
  return !!candidates.length&&candidates.every(x=>/ typ relay(?: |$)/i.test(x))
}

export function mediaConfig(policy:Policy):RTCConfiguration|undefined{
  const relay=policy.route==='relay'
  const iceServers=(policy.iceServers??[]).filter(server=>server.urls.length>0&&(
    server.urls.every(isRelay)&&server.username&&server.credential&&policy.ttl&&policy.ttl>0||
    !relay&&server.urls.every(url=>/^stun:stun\.cloudflare\.com:(?:3478|443)$/.test(url))))
  if(relay&&!iceServers.length)return
  return {iceServers:policy.route==='direct'?[]:iceServers,iceTransportPolicy:relay?'relay':'all',iceCandidatePoolSize:0}
}

// Read only candidate types and RTT. Addresses, SDP and credentials never
// enter the React state, analytics or any persistent log.
export async function voiceRoute(pc:RTCPeerConnection){
  try{
    const stats=await pc.getStats()
    // Several pairs may have been nominated in one ICE session. Only the
    // transport knows which one is currently carrying the audio.
    let selected=''
    const nominated:string[]=[]
    stats.forEach(r=>{
      if(r.type==='transport'&&r.selectedCandidatePairId)selected=r.selectedCandidatePairId
    })
    if(!selected)stats.forEach((r,id)=>{
      if(r.type==='candidate-pair'&&r.nominated&&r.state==='succeeded')nominated.push(id)
    })
    if(!selected&&nominated.length!==1)return ''
    const r=stats.get(selected||nominated[0])
    if(r?.type!=='candidate-pair'||r.state!=='succeeded')return ''
    const local=stats.get(r.localCandidateId),other=stats.get(r.remoteCandidateId)
    const viaTurn=local?.candidateType==='relay'||other?.candidateType==='relay'
    let route=viaTurn?'Cloudflare relay':local?.candidateType&&other?.candidateType?'Direct':'Connected'
    if(Number.isFinite(r.currentRoundTripTime))route+=' · '+Math.round(r.currentRoundTripTime*1000)+' ms'
    return route
  }catch{return ''}
}

// One capture per consent. ICE retries and lease renewal can replace the
// transport, never silently request a second microphone permission.
export function callAudio(seat:0|1,first:string,send:(s:string)=>void,
    status:(s:string)=>void,failed:()=>void,media:Media=browser,initial:Policy={}){
  let active=true,session='',local:MediaStream|undefined,closeTransport=()=>{}
  let accept:(m:Signal)=>Promise<void>=async()=>{}
  let prepared:Promise<MediaStream|undefined>|undefined
  function close(){
    if(!active)return
    active=false
    closeTransport()
    stop(local)
  }
  function fail(){
    if(!active)return
    close();failed()
  }
  async function capture(){
    try{
      const stream=await media.stream()
      if(!active){stop(stream);return}
      local=stream
      const track=stream.getAudioTracks()[0]
      if(!track){fail();return}
      track.onended=fail
      return stream
    }catch{fail();return}
  }
  function configure(id:string,policy:Policy){
    if(!active||!id||id===session)return
    closeTransport()
    session=id
    const config=mediaConfig(policy)
    if(!config){fail();return}
    const relay=config.iceTransportPolicy==='relay'
    let pc:RTCPeerConnection|undefined,sink:HTMLAudioElement|undefined
    let disposed=false,received=false,transmitted=false
    let disconnect:ReturnType<typeof setTimeout>|undefined,gather:ReturnType<typeof setTimeout>|undefined
    let relayReady:ReturnType<typeof setTimeout>|undefined
    let deadline=setTimeout(fail,30000)
    const expiry=policy.ttl?setTimeout(fail,policy.ttl*1000):undefined
    const alive=()=>active&&!disposed&&session===id
    closeTransport=()=>{
      disposed=true
      clearTimeout(disconnect);clearTimeout(gather);clearTimeout(relayReady);clearTimeout(deadline);clearTimeout(expiry)
      if(sink){sink.pause();sink.srcObject=null}
      pc?.close()
    }
    function retry(){
      if(!alive())return
      closeTransport()
      deadline=setTimeout(fail,12000)
      status('Reconnecting · microphone on')
      send('voice:retry:'+id)
    }
    function transmit(partial=false){
      if(!alive()||!pc||transmitted||(!partial&&pc.iceGatheringState!=='complete'))return
      const sdp=pc.localDescription?.sdp
      if(!sdp||sdp.length>16000||relay&&!onlyRelay(sdp))return retry()
      transmitted=true
      clearTimeout(gather);clearTimeout(relayReady)
      send('voice:'+id+':'+sdp)
    }
    async function setLocal(description:RTCSessionDescriptionInit){
      if(!alive()||!pc)return
      await pc.setLocalDescription(description)
      if(!alive())return
      if(!transmitted)gather=setTimeout(()=>transmit(true),8000)
      transmit()
    }
    async function begin(){
      const stream=await (prepared??=capture())
      if(!alive()||!stream)return
      status('Connecting · microphone on')
      clearTimeout(deadline)
      deadline=setTimeout(retry,24000)
      const p=pc=media.connection(config!)
      p.onicegatheringstatechange=()=>transmit()
      // A blocked alternative TURN port can otherwise cost both peers the
      // full gathering timeout. Allow a short window for additional paths
      // after the first usable relay. Preserve the deadline for slow networks.
      p.onicecandidate=event=>{
        if(!alive()||transmitted||relayReady||event.candidate?.type!=='relay')return
        relayReady=setTimeout(()=>{
          const sdp=p.localDescription?.sdp
          if(sdp&&/^a=candidate:.* typ relay(?: |$)/mi.test(sdp))transmit(true)
        },relay?350:600)
      }
      p.onconnectionstatechange=()=>{
        if(!alive())return
        if(p.connectionState==='connected'){
          clearTimeout(deadline);clearTimeout(disconnect)
          const live=(route:string)=>status('Voice live · '+route+' · microphone on')
          live(relay?'Relay':'Connected')
          void voiceRoute(p).then(route=>{if(route&&alive()&&p.connectionState==='connected')live(route)})
        }else if(p.connectionState==='disconnected'){
          clearTimeout(disconnect);disconnect=setTimeout(retry,3500)
        }else if(p.connectionState==='closed'||p.connectionState==='failed')retry()
      }
      p.ontrack=e=>{
        if(!alive()||e.track.kind!=='audio'||sink)return
        sink=media.sink()
        sink.srcObject=e.streams[0]??new MediaStream([e.track])
        void sink.play().catch(()=>{if(alive())fail()})
      }
      p.addTrack(stream.getAudioTracks()[0],stream)
      if(seat===0)await setLocal(await p.createOffer())
    }
    const ready=begin().catch(()=>{if(alive())fail()})
    accept=async msg=>{
      if(!alive()||received||msg.session!==id||msg.kind!==(seat?'offer':'answer'))return
      received=true
      await ready
      if(!alive()||!pc)return
      if(relay&&!onlyRelay(msg.sdp))return fail()
      try{
        await pc.setRemoteDescription({type:msg.kind,sdp:msg.sdp})
        if(alive()&&seat===1)await setLocal(await pc.createAnswer())
      }catch{if(alive())fail()}
    }
  }
  configure(first,initial)
  return {receive:(msg:Signal)=>accept(msg),configure,close}
}
