import type {SqlStorage} from '@cloudflare/workers-types'
import type {IceServer} from '../../src/creative/duo/protocol'

export type TurnSecrets={TURN_KEY_ID?:string;TURN_KEY_API_TOKEN?:string}
export type Lease={urls:string[];username:string;credential:string}
export const STUN:IceServer={urls:['stun:stun.cloudflare.com:3478','stun:stun.cloudflare.com:443']}
const approved=new Set([
  'turn:turn.cloudflare.com:3478?transport=udp','turn:turn.cloudflare.com:3478?transport=tcp',
  'turns:turn.cloudflare.com:5349?transport=tcp','turn:turn.cloudflare.com:443?transport=udp',
  'turn:turn.cloudflare.com:80?transport=tcp','turns:turn.cloudflare.com:443?transport=tcp',
])
export function turnConfigured(env:TurnSecrets){
  return /^[a-f0-9]{32}$/i.test(env.TURN_KEY_ID??'')&&/^(?:k1[A-Za-z0-9_-]{32,512}|[0-9a-f]{64})$/i.test(env.TURN_KEY_API_TOKEN??'')
}

// No credential, provider response, SDP or private room code enters storage.
// The provider's opaque temporary username is used only for revocation.
export function turnService(env:TurnSecrets,request:typeof fetch=(input,init)=>fetch(input,init)){
  const base='https://rtc.live.cloudflare.com/v1/turn/keys/'+env.TURN_KEY_ID+'/credentials/'
  async function post(suffix:string,body?:string){
    const control=new AbortController()
    const timer=setTimeout(()=>control.abort(),4500)
    try{
      const response=await request(base+suffix,{method:'POST',redirect:'manual',signal:control.signal,body,
        headers:{Authorization:'Bearer '+env.TURN_KEY_API_TOKEN,'Content-Type':'application/json'}})
      if(!response.ok||!body||Number(response.headers.get('content-length'))>16384){
        await response.body?.cancel()
        return
      }
      return await response.json() as {iceServers?:unknown}
    }catch{return}finally{clearTimeout(timer)}
  }
  return {
    configured:turnConfigured(env),
    async issue(ttl:number):Promise<Lease|undefined>{
      if(!turnConfigured(env)||!Number.isInteger(ttl)||ttl<60||ttl>600)return
      const data=await post('generate-ice-servers',JSON.stringify({ttl,customIdentifier:'duo-'+crypto.randomUUID()}))
      if(!Array.isArray(data?.iceServers))return
      for(const row of data.iceServers){
        if(!row||!Array.isArray(row.urls)||typeof row.username!=='string'||typeof row.credential!=='string')continue
        const {username,credential}=row
        if(!/^[\x21-\x7e]{1,126}$/.test(username)||!/^[\x21-\x7e]{8,256}$/.test(credential))continue
        if([username,credential].some(v=>v.includes(env.TURN_KEY_API_TOKEN!)||v.includes(env.TURN_KEY_ID!)))continue
        const urls=[...new Set<string>(row.urls.filter((url:unknown)=>typeof url==='string'&&approved.has(url)))]
        if(urls.length)return {urls,username,credential}
      }
    },
    async revoke(lease:Lease){
      if(turnConfigured(env))await post(encodeURIComponent(lease.username)+'/revoke')
    },
  }
}

// One internal, non-public object shares a rolling limiter across all rooms.
// Only signed-in, pseudonymous seat ids are counted. Guest-only requests bypass TURN.
export function reserveVoiceBudget(db:SqlStorage,peers:unknown,now:number){
  if(!Array.isArray(peers)||!peers.length||peers.length>2||peers.some(p=>typeof p!=='string'||!(/^[a-f0-9]{64}$/).test(p)))return false
  db.exec('CREATE TABLE IF NOT EXISTS voice_budget(peer TEXT,at INTEGER)')
  db.exec('CREATE INDEX IF NOT EXISTS voice_requests ON voice_budget(peer,at)')
  db.exec('CREATE INDEX IF NOT EXISTS voice_times ON voice_budget(at)')
  db.exec('DELETE FROM voice_budget WHERE at<=?',now-3600000)
  if(db.exec<{n:number}>('SELECT COUNT(*) n FROM voice_budget WHERE at>?',now-600000).one().n>=360)return false
  for(const peer of peers){
    const row=db.exec<{n:number;recent:number;last:number}>('SELECT COUNT(*) n,SUM(at>?) recent,MAX(at) last FROM voice_budget WHERE peer=?',now-600000,peer).one()
    if(row.n>=30||row.recent>=6||row.last&&now-row.last<2500)return false
  }
  for(const peer of peers)db.exec('INSERT INTO voice_budget VALUES(?,?)',peer,now)
  return true
}
