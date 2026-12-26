// Two isolated browser contexts using the deployed voice UI. Hardware capture
// is disabled and the tracks are never fed any samples. Requires explicit opt-in.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
assert.deepEqual(process.argv.slice(2),['--staging'])
const origin='https://staging.jotcade.com'
const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const js=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:[
  "export {orbit} from './src/creative/free/examples'",
  "export {creativeWorld} from './src/creative/project'",
].join('\n')}}).outputFiles[0].contents
const {orbit,creativeWorld}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
const browser=await chromium.launch({args:['--disable-audio-output']})
const options={baseURL:origin,permissions:[],serviceWorkers:'block'}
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
  const host=await account.newPage(),second=await guest.newPage()
  const people=[host,second],issues=[]
  const id=(p,name)=>p.getByTestId('duo-'+name)
  for(const p of people){
    p.on('pageerror',e=>issues.push(e.name))
    await p.addInitScript(()=>{
      window.probeTracks=[]
      Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async constraints=>{
        if(constraints.video||!constraints.audio)throw Error('Audio only')
        const track=new MediaStreamTrackGenerator({kind:'audio'})
        window.probeTracks.push(track)
        return new MediaStream([track])
      }}})
    })
  }
  try{
    await second.setViewportSize({width:390,height:844})
    await host.goto(release.path)
    await id(host,'open').click()
    await id(host,'coop').click()
    await id(host,'room').waitFor()
    const invite=await host.getByLabel('Room invite').inputValue()
    assert.equal(new URL(invite).origin,origin)
    await second.goto(invite)
    await id(second,'join').click()
    await id(second,'room').waitFor()
    await id(host,'voice-route').selectOption('relay')
    await id(host,'voice').click()
    await id(second,'decline').waitFor()
    const states=()=>Promise.all(people.map(p=>p.evaluate(()=>window.probeTracks.map(t=>t.readyState))))
    assert.deepEqual(await states(),[[],[]])
    const start=performance.now()
    await id(second,'voice').click()
    await Promise.all(people.map(p=>id(p,'voice-status').filter({hasText:/Voice live · (Cloudflare relay|Relay)/}).waitFor({timeout:35000})))
    const connectedMs=Math.round(performance.now()-start)
    assert.deepEqual(await states(),[['live'],['live']])
    for(const p of people)assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Voice UI overflows screen')
    await second.getByRole('button',{name:'Turn off voice & mic'}).click()
    await Promise.all(people.map(p=>id(p,'voice').waitFor()))
    assert.deepEqual(await states(),[['ended'],['ended']])
    assert.deepEqual(issues,[])
    console.log(JSON.stringify({connectedMs,relayOnly:true,contexts:2,hardwareCapture:false,released:2}))
  }catch(err){
    for(const p of people)console.log('Voice status',await id(p,'voice-status').textContent({timeout:500}).catch(()=>'-'))
    throw err
  }
}finally{
  try{if(registered){await post('/api/account/delete',{password:signup.password});console.log('Temporary test account removed.')}}
  finally{await browser.close()}
}
