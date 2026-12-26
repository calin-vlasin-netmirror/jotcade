import {afterEach,expect,test,vi} from 'vitest'
import {turnService,type Lease} from './duoTurn'
import {VoiceBroker,audioOnly} from './duoVoice'
import type {VoiceNotice} from '../../src/creative/duo/protocol'

const credentials={TURN_KEY_ID:'e'.repeat(32),TURN_KEY_API_TOKEN:'k1'+'T'.repeat(80)}
const urls=['turn:turn.cloudflare.com:3478?transport=udp','turns:turn.cloudflare.com:443?transport=tcp']
function lease():Lease{return {username:crypto.randomUUID(),credential:crypto.randomUUID(),urls}}
afterEach(()=>vi.useRealTimers())
test('the broker accepts only Cloudflare endpoints and never forwards provider keys or untrusted attributes',async()=>{
  const safe=lease()
  const request=vi.fn(async()=>Response.json({iceServers:[
    {urls,username:'provider',credential:credentials.TURN_KEY_API_TOKEN},
    {...safe,urls:[...urls,'turn:turn.cloudflare.com:53?transport=udp','turn:elsewhere.test:443?transport=udp'],debug:credentials.TURN_KEY_API_TOKEN},
  ]},{status:201}))
  const service=turnService(credentials,request)
  expect(await service.issue(0)).toBeUndefined()
  expect(await service.issue(610)).toBeUndefined()
  expect(await turnService({},request).issue(600)).toBeUndefined()
  expect(request).not.toHaveBeenCalled()
  expect(await service.issue(600)).toEqual(safe)
  expect(await turnService(credentials,async()=>Response.json({error:'hidden'},{status:401})).issue(60)).toBeUndefined()
  expect(await turnService(credentials,async()=>{throw Error('private')}).issue(60)).toBeUndefined()
})
test('relay policy rejects SDP with non-relay candidates or video',()=>{
  const offer='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n'
  const candidate='a=candidate:1 1 udp 10 192.0.2.2 4000 typ relay\r\n'
  expect(audioOnly(offer,true)).toBe(false)
  expect(audioOnly(offer+candidate,true)).toBe(true)
  expect(audioOnly(offer+candidate+'m=video 9 UDP/TLS/RTP/SAVPF 111\r\n',true)).toBe(false)
  expect(audioOnly(offer+candidate+candidate.replace('relay','host'),true)).toBe(false)
})
function broker(){
  const log:VoiceNotice[][]=[[],[]],tasks:Promise<void>[]=[]
  const turn={configured:true,issue:vi.fn(async(_ttl:number):Promise<Lease|undefined>=>lease()),revoke:vi.fn(async(_lease:Lease)=>{})}
  const budget=vi.fn(async()=>true)
  const room=new VoiceBroker({broadcast:(i,m)=>log[i].push(m),turn,background:p=>tasks.push(p),budget,
    occupants:()=>['fake-signed-in'],expires:()=>Date.now()+7200000})
  const accept=(request='relay')=>{room.receive(0,'voice:'+request);room.receive(1,'voice:auto')}
  function last(){
    const notice=log[0].at(-1)
    if(notice?.type!=='voice')throw Error('Missing reply')
    return notice
  }
  return {room,turn,budget,last,log,accept,run:async()=>{while(tasks.length)await tasks.shift()}}
}
test('renewal, bounded retry and stale-session protection all preserve mutual opt-in',async()=>{
  vi.useFakeTimers()
  const {room,turn,last,accept,run}=broker()
  accept('auto');await run()
  const first=last()
  expect(first.ttl).toBe(600)
  expect(first.route).toBe('auto')
  await vi.advanceTimersByTimeAsync(480000)
  await run()
  const replacement=last()
  expect(turn.issue).toHaveBeenCalledTimes(4)
  expect(turn.revoke).toHaveBeenCalledTimes(2)
  expect(first.session).not.toBe(replacement.session)
  room.receive(1,'voice:retry:'+first.session)
  expect(last()).toBe(replacement)
  room.receive(1,'voice:retry:'+replacement.session)
  expect(last().route).toBe('relay')
  expect(turn.issue).toHaveBeenCalledTimes(4)
  room.receive(0,'voice:retry:'+last().session)
  expect(last().consent).toEqual([false,false])
  await vi.advanceTimersByTimeAsync(600000)
  expect(turn.issue).toHaveBeenCalledTimes(4)
  expect(turn.revoke).toHaveBeenCalledTimes(4)
})
test('a late reply after revocation is discarded and both provider credentials are revoked',async()=>{
  const {room,turn,log,accept,run}=broker()
  let resolve!:(value:Lease)=>void
  const slow=new Promise<Lease>(ok=>{resolve=ok})
  turn.issue.mockImplementationOnce(async()=>slow)
  accept()
  await vi.waitFor(()=>expect(turn.issue).toHaveBeenCalledTimes(2))
  room.end()
  resolve(lease())
  await run()
  expect(turn.revoke).toHaveBeenCalledTimes(2)
  expect(log.flat().some(m=>m.type==='voice'&&!!m.session)).toBe(false)
})
test('a rate-limited relay does not downgrade, and partial provisioning is revoked',async()=>{
  const {room,turn,budget,accept,last,run}=broker()
  budget.mockResolvedValueOnce(false)
  accept();await run()
  expect(turn.issue).not.toHaveBeenCalled()
  expect(last().session).toBe('')
  turn.issue.mockResolvedValueOnce(undefined)
  accept();await run()
  expect(turn.revoke).toHaveBeenCalledOnce()
  expect(last().session).toBe('')
  turn.issue.mockResolvedValueOnce(undefined)
  accept('auto');await run()
  expect(last().session).toBeTruthy()
  expect(last().iceServers).toHaveLength(1)
  expect(last().iceServers?.[0].urls[0]).toContain('stun:')
  room.end()
})
test('direct/privacy conflicts and a missing key never mint credentials',async()=>{
  const {room,turn,accept,last,run}=broker()
  room.receive(1,'voice:direct')
  room.receive(0,'voice:relay')
  expect(last().consent).toEqual([false,false])
  turn.configured=false
  accept();await run()
  expect(last().session).toBe('')
  expect(last().reason).toContain('not configured')
  expect(turn.issue).not.toHaveBeenCalled()
})
