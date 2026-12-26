// No microphone, speakers, camera or generated media. Exchange one small
// WebRTC data-channel ping. Only an explicit --staging may contact a live site.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const option=process.argv[2]
assert(process.argv.length===3&&['--isolated','--local','--staging','--staging-stun'].includes(option),'Choose --local, --isolated, --staging or --staging-stun.')
const live=option.startsWith('--staging')
const mode=option==='--staging'?'relay':option==='--staging-stun'?'auto':'direct'
const js=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:[
  "export {orbit} from './src/creative/free/examples'",
  "export {creativeWorld} from './src/creative/project'",
].join('\n')}}).outputFiles[0].contents
const {orbit,creativeWorld}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
const issues=[]
const {origin,local,login}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:
  await creativeLocal(()=>{throw Error('No model calls expected')},issues,option==='--isolated'?{siteBundle:'.tmp/duo-worker/site.js',assetDirectory:'.tmp/duo-dist'}:{})
const browser=await chromium.launch({args:['--disable-audio-output',...(!live?['--ignore-certificate-errors']:[])]})
const options={baseURL:origin,permissions:[],ignoreHTTPSErrors:!live,serviceWorkers:'block'}
const account=await browser.newContext({...options,httpCredentials:{...login,origin,send:'always'}})
const guest=await browser.newContext(options)
const signup={username:'probe_'+randomUUID().slice(0,8),password:randomUUID()}
let registered=false
async function post(path,data,ctx=account){
  const r=await ctx.request.post(path,{data,headers:{Origin:origin},maxRedirects:0,maxRetries:0})
  if(r.status()!==200)throw Error('Request failed: '+path+' ('+r.status()+')')
  return r.json()
}
try{
  await post('/api/signup',signup)
  registered=true
  const config=creativeWorld(orbit)
  const {game}=await post('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Temporary voice transport check'}})
  const {game:{live:release}}=await post('/api/games/'+game.id+'/publish',{visibility:'unlisted',version:1,expectedRelease:null})
  const page=await guest.newPage()
  await page.route('**/*',r=>r.request().url()===origin+release.path?r.continue():r.abort())
  await page.goto(origin+release.path)
  const auth={slug:release.path.slice(6),version:release.number}
  const host=await post('/api/duo',{...auth,mode:'coop',guest:randomUUID()},mode==='auto'?guest:account)
  const other=await post('/api/duo',{...auth,mode:'join',guest:randomUUID(),code:host.code},guest)
  const report=await page.evaluate(async({host,other,mode})=>{
    const sockets=[],leases=[],peers=[]
    let reason='',start=performance.now()
    const until=async(fn,label,limit=16000)=>{
      const deadline=performance.now()+limit
      while(!fn()){
        if(reason||performance.now()>=deadline)throw Error(reason||label)
        await new Promise(ok=>setTimeout(ok,20))
      }
    }
    try{
      const ready=[]
      for(const [seat,admission] of [host,other].entries()){
        const u=new URL('/api/duo',location.href)
        u.protocol='wss:';u.searchParams.set('room',admission.code);u.searchParams.set('ticket',admission.ticket)
        const ws=new WebSocket(u)
        ws.onerror=()=>{reason='WebSocket could not open for seat '+seat}
        ws.onclose=e=>{reason='WebSocket closed for seat '+seat+' ('+e.code+')'}
        sockets.push(ws)
        ws.onmessage=e=>{
          const data=JSON.parse(e.data)
          if(data.type==='room')ready[seat]=data.online.every(Boolean)
          if(data.type==='voice'){
            if(data.reason&&mode==='relay')reason=data.reason
            if(data.session)leases[seat]=data
          }
        }
        await until(()=>ready[seat]!==undefined,'Room connection failed')
      }
      await until(()=>ready[0]&&ready[1],'Both seats are required')
      start=performance.now()
      for(const ws of sockets)ws.send('voice:'+mode)
      await until(()=>leases[0]&&leases[1],'ICE provisioning timeout')
      const issuedMs=Math.round(performance.now()-start)
      if(leases[0].session!==leases[1].session||leases.some(x=>x.route!==mode))throw Error('Unexpected voice policy')
      if(mode==='relay'&&(!leases[0].iceServers[0]?.username||leases[0].iceServers[0].username===leases[1].iceServers[0]?.username))throw Error('Shared or missing relay credentials')
      if(mode==='auto'&&leases.some(x=>!x.iceServers.some(s=>s.urls.includes('stun:stun.cloudflare.com:3478'))))throw Error('Missing STUN configuration')
      for(const grant of leases)peers.push(new RTCPeerConnection({iceServers:grant.iceServers,iceTransportPolicy:mode==='relay'?'relay':'all'}))
      const [a,b]=peers
      const signal=(p,q)=>{p.onicecandidate=e=>{if(!e.candidate)return
        void (async()=>{await until(()=>q.remoteDescription,'Missing remote SDP');await q.addIceCandidate(e.candidate)})().catch(()=>{reason='ICE signaling failed'})
      }}
      signal(a,b);signal(b,a)
      b.ondatachannel=e=>{e.channel.onmessage=m=>{if(m.data==='ping')e.channel.send('pong')}}
      const port=a.createDataChannel('probe')
      let received=false
      port.onmessage=e=>{received=e.data==='pong'}
      await a.setLocalDescription(await a.createOffer())
      await b.setRemoteDescription(a.localDescription)
      await b.setLocalDescription(await b.createAnswer())
      await a.setRemoteDescription(b.localDescription)
      await until(()=>port.readyState==='open','No viable ICE path')
      const ping=performance.now()
      port.send('ping')
      await until(()=>received,'No WebRTC reply')
      const rttMs=Math.round(performance.now()-ping)
      const selected=[]
      for(const peer of peers){
        // ICE can nominate multiple successful pairs while choosing a route.
        // Inspect the actual selected pair for this transport on each side.
        let candidateType
        for(let tries=0;tries<12&&!candidateType;tries++){
          const stats=await peer.getStats()
          const transport=[...stats.values()].find(s=>s.type==='transport'&&s.selectedCandidatePairId)
          const pair=transport&&stats.get(transport.selectedCandidatePairId)
          if(pair?.state==='succeeded')candidateType=stats.get(pair.localCandidateId)?.candidateType
          if(!candidateType)await new Promise(ok=>setTimeout(ok,100))
        }
        selected.push(candidateType??'unknown')
      }
      if(mode==='relay'&&(selected.length!==2||selected.some(s=>s!=='relay')))throw Error('Expected two relay candidates, got '+selected.join('/'))
      return {mode,issuedMs,connectedMs:Math.round(ping-start),rttMs,selected}
    }catch(e){
      return {failed:e instanceof DOMException?'WebRTC operation failed':String(e.message).slice(0,90)}
    }finally{
      for(const p of peers)p.close()
      for(const ws of sockets){if(ws.readyState===1)ws.send('voice:off');ws.close()}
    }
  },{host,other,mode})
  if(report.failed)throw Error(report.failed)
  assert.deepEqual(issues,[])
  console.log(JSON.stringify(report))
}finally{
  try{if(registered){await post('/api/account/delete',{password:signup.password});console.log('Temporary test account removed.')}}
  finally{await browser.close();await local?.dispose()}
}
