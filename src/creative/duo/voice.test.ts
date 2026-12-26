import {expect,test,vi} from 'vitest'
import {callAudio,mediaConfig,voiceRoute} from './voice'
import type {IceServer} from './protocol'

function fake(){
  const track={stop:vi.fn(),onended:()=>{}}
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]} as unknown as MediaStream
  const connection={close:vi.fn(),addTrack:vi.fn(),createOffer:vi.fn(),createAnswer:vi.fn(),setLocalDescription:vi.fn(),
    setRemoteDescription:vi.fn(),iceGatheringState:'complete',localDescription:{sdp:'offer'},ontrack:(_:unknown)=>{}}
  const sink={pause:vi.fn(),play:vi.fn().mockResolvedValue(undefined),srcObject:null as MediaStream|null}
  const media={stream:async()=>stream,connection:()=>connection as unknown as RTCPeerConnection,sink:()=>sink as unknown as HTMLAudioElement}
  return {media,track,stream,connection,sink}
}
test('voice cancellation while the permission prompt is pending stops late tracks and never sends a description',async()=>{
  const {media,track,connection}=fake()
  const send=vi.fn()
  const voice=callAudio(0,'a',send,vi.fn(),vi.fn(),media)
  voice.close()
  await Promise.resolve()
  expect(track.stop).toHaveBeenCalledOnce()
  expect(send).not.toHaveBeenCalled()
  expect(connection.addTrack).not.toHaveBeenCalled()
})
test('one answer per session and immediate audio release on revocation',async()=>{
  const {media,track,connection,sink,stream}=fake()
  const send=vi.fn()
  const voice=callAudio(1,'b',send,vi.fn(),vi.fn(),media)
  const offer={type:'signal',session:'b',kind:'offer',sdp:'example'} as const
  await voice.receive({...offer,session:'stale'})
  expect(connection.setRemoteDescription).not.toHaveBeenCalled()
  await voice.receive(offer);await voice.receive(offer)
  expect(send).toHaveBeenCalledOnce()
  connection.ontrack({track:{kind:'audio'},streams:[stream]})
  expect(sink.srcObject).toBe(stream)
  voice.close();voice.close()
  expect(sink.pause).toHaveBeenCalledOnce()
  expect(sink.srcObject).toBeNull()
  expect(track.stop).toHaveBeenCalledOnce()
  expect(connection.close).toHaveBeenCalledOnce()
})
test('failed microphone permission never starts network negotiation',async()=>{
  const {media,connection}=fake()
  const fail=vi.fn()
  const voice=callAudio(1,'b',vi.fn(),vi.fn(),fail,{...media,stream:async()=>{throw Error('Permission denied')}})
  await voice.receive({type:'signal',session:'b',kind:'offer',sdp:'example'})
  expect(fail).toHaveBeenCalledOnce()
  expect(connection.setRemoteDescription).not.toHaveBeenCalled()
})
const relay:IceServer={urls:['turns:turn.cloudflare.com:443?transport=tcp'],username:'temp',credential:'short-lived'}
const stun:IceServer={urls:['stun:stun.cloudflare.com:3478']}
test('a usable relay avoids the long wait on another port with no duplicate offers',async()=>{
  vi.useFakeTimers()
  try{
    const {media,connection}=fake()
    connection.iceGatheringState='gathering'
    connection.localDescription.sdp='a=candidate:1 1 udp 1 192.0.2.1 3478 typ relay\r\n'
    const send=vi.fn()
    const voice=callAudio(0,'x',send,vi.fn(),vi.fn(),media,{route:'relay',iceServers:[relay],ttl:550})
    await vi.advanceTimersByTimeAsync(100)
    const pc=connection as unknown as RTCPeerConnection
    const candidate=(type:string)=>pc.onicecandidate?.({candidate:{type}} as RTCPeerConnectionIceEvent)
    candidate('host')
    await vi.advanceTimersByTimeAsync(900)
    expect(send).not.toHaveBeenCalled()
    candidate('relay')
    await vi.advanceTimersByTimeAsync(400)
    expect(send).toHaveBeenCalledWith('voice:x:'+connection.localDescription.sdp)
    candidate('relay')
    await vi.advanceTimersByTimeAsync(8500)
    expect(send).toHaveBeenCalledOnce()
    voice.close()
  }finally{vi.useRealTimers()}
})
test('relay-only policy requires unexpired TURN, filters out STUN and fails before any capture on a missing key',async()=>{
  const {media}=fake()
  const stream=vi.spyOn(media,'stream'),fail=vi.fn()
  expect(mediaConfig({route:'relay',iceServers:[stun,relay],ttl:550})).toMatchObject({iceServers:[relay],iceTransportPolicy:'relay'})
  expect(mediaConfig({route:'relay',iceServers:[relay],ttl:0})).toBeUndefined()
  expect(mediaConfig({route:'direct',iceServers:[stun,relay],ttl:1})?.iceServers).toEqual([])
  expect(mediaConfig({route:'auto',iceServers:[stun,relay],ttl:1})?.iceServers).toEqual([stun,relay])
  callAudio(0,'ab',vi.fn(),vi.fn(),fail,media,{route:'relay',iceServers:[stun]})
  await Promise.resolve()
  expect(fail).toHaveBeenCalledOnce()
  expect(stream).not.toHaveBeenCalled()
})
test('fresh ICE negotiations reuse the same microphone and an expired lease stops capture',async()=>{
  vi.useFakeTimers()
  try{
    const {media,connection,track}=fake()
    const stream=vi.spyOn(media,'stream'),fail=vi.fn()
    const voice=callAudio(1,'x',vi.fn(),vi.fn(),fail,media,{route:'auto',iceServers:[relay],ttl:10})
    await vi.advanceTimersByTimeAsync(5000)
    voice.configure('y',{route:'auto',iceServers:[relay],ttl:10})
    await vi.advanceTimersByTimeAsync(7000)
    expect(connection.addTrack).toHaveBeenCalledTimes(2)
    expect(stream).toHaveBeenCalledOnce()
    expect(track.stop).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3000)
    expect(track.stop).toHaveBeenCalledOnce()
    expect(fail).toHaveBeenCalledOnce()
    voice.close()
  }finally{vi.useRealTimers()}
})
test('status reports the selected route and round trip latency without any network address',async()=>{
  const stats=new Map<string,unknown>([
    ['local',{candidateType:'relay',address:'192.0.2.1'}],
    ['remote',{candidateType:'host',address:'192.0.2.2'}],
    ['pair',{type:'candidate-pair',state:'succeeded',nominated:true,currentRoundTripTime:.037,
      localCandidateId:'local',remoteCandidateId:'remote'}],
  ])
  expect(await voiceRoute({getStats:async()=>stats} as unknown as RTCPeerConnection)).toBe('Cloudflare relay · 37 ms')
})

test('shows the selected transport even when several ICE paths succeeded',async()=>{
  const stats=new Map<string,unknown>([
    ['remote',{candidateType:'host'}],['relay',{candidateType:'relay'}],
    ['chosen',{type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'relay',remoteCandidateId:'remote',currentRoundTripTime:.041}],
    ['old',{type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'remote',remoteCandidateId:'remote'}],
  ])
  const pc={getStats:async()=>stats} as unknown as RTCPeerConnection
  expect(await voiceRoute(pc)).toBe('')
  stats.set('dtls',{type:'transport',selectedCandidatePairId:'chosen'})
  expect(await voiceRoute(pc)).toBe('Cloudflare relay · 41 ms')
})
