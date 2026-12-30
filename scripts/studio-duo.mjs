// Two independent guest Chromium contexts. Only --staging contacts a live
// service. Use temporary unlisted games and never invoke a paid endpoint.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const fixture=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:[
  "export {orbit,rally} from './src/creative/free/examples'",
  "export {beaconRush} from './src/creative/duo/beaconRush'",
  "export {blackout} from './src/creative/blackout'",
  "export {creativeWorld} from './src/creative/project'",
  "export {allBaseGames} from './server/staging/baseGames.fixture'",
].join('\n')}})
const {orbit,rally,blackout,creativeWorld,beaconRush,allBaseGames}=await import('data:text/javascript;base64,'+Buffer.from(fixture.outputFiles[0].contents).toString('base64'))
const issues=[]
const live=process.argv.includes('--staging')
assert(!live||!process.argv.includes('--isolated'),'Select either staging or the isolated local build.')
const user={username:'duo_'+randomUUID().slice(0,7),password:randomUUID()}
let registered=false
const sandbox=process.argv.includes('--isolated')?{siteBundle:'.tmp/duo-worker/site.js',assetDirectory:'.tmp/duo-dist'}:{}
const {origin,local,login}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:
  await creativeLocal(()=>{throw Error('No paid requests expected')},issues,sandbox)
const image=name=>'.tmp/duo-'+(live?'staging-':'')+name+'.png'
const browser=await chromium.launch({args:process.argv.includes('--gpu')?['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']:['--enable-unsafe-swiftshader'],executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
const options={baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block'}
const creator=await browser.newContext({...options,httpCredentials:{...login,origin,send:'always'}})
async function post(path,data){
  const r=await creator.request.post(path,{data,headers:{Origin:origin},maxRedirects:0,maxRetries:0})
  assert.equal(r.status(),200,path)
  return r.json()
}
async function guest(width,height){
  const p=await (await browser.newContext({...options,viewport:{width,height}})).newPage()
  p.setDefaultTimeout(live?30000:18000)
  p.on('pageerror',e=>issues.push(e.message.slice(0,110)))
  await p.route('**/*',route=>{
    const r=route.request(),u=new URL(r.url())
    if(u.origin!==origin)return route.abort()
    if(!['GET','HEAD'].includes(r.method())&&(u.pathname!=='/api/duo'||r.method()!=='POST')){
      issues.push('Unexpected write on guest page')
      return route.abort()
    }
    return route.continue()
  })
  return p
}
const id=(p,key)=>p.getByTestId('duo-'+key)
const ticks=p=>p.evaluate(()=>Number(document.querySelector('[data-testid=duo-board]')?.dataset.tick??0))
/** Three or four friends in one room: everybody joins by link, plays on their own screen, one leaves and returns. */
async function friends(){
  const samples=Object.fromEntries(allBaseGames().map(([name,text])=>[name,JSON.parse(text)]))
  const third=await guest(844,390),fourth=await guest(1024,768)
  const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7)
  const rounds=[['platform 0 2d','party',3],['race 0 3d','party',4],['story 0 3d','party',2],['action 0 2d','party',3],['puzzle 0','rivals',3],['aim 0 2d','rivals',2]]
  for(const [name,mode,crew] of rounds)if(!only||name.startsWith(only)){
    step=name+' setup'
    const config=creativeWorld(samples[name])
    const {game}=await post('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Temporary private room test'}})
    const {path}=(await post('/api/games/'+game.id+'/publish',{version:1,visibility:'unlisted',expectedRelease:null})).game.live
    const people=[host,second,third,fourth].slice(0,crew)
    await host.goto(path)
    await id(host,'open').click()
    await id(host,mode).waitFor()
    await host.screenshot({path:image(name+' choose')})
    await id(host,mode).click()
    const invite=await host.getByLabel('Room invite').inputValue()
    step=name+' join'
    for(const p of people.slice(1)){await p.goto(invite);await id(p,'join').click();await id(p,'room').waitFor()}
    await host.getByText('P'+crew+' · Ready',{exact:true}).waitFor()
    if(name.startsWith('platform'))for(const [p,view] of [[host,'lobby'],[second,'lobby-phone']])await p.screenshot({path:image(name+' '+view)})
    assert.equal(await id(second,'start').count(),0)
    await id(host,'start').click()
    step=name+' play'
    for(const p of people)await p.waitForFunction(()=>Number(document.querySelector('[data-testid=duo-board]')?.dataset.tick)>=20)
    for(const p of people)assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' is wider than the screen')
    // The title of a story or a race waits for a key.
    for(let n=0;n<4;n++){await host.keyboard.press('Space',{delay:90});await host.waitForTimeout(300)}
    await host.keyboard.down('KeyD');await host.waitForTimeout(900);await host.keyboard.up('KeyD')
    if(name.startsWith('puzzle'))await host.keyboard.type('CRANE',{delay:60})
    await id(second,'board').click()
    await Promise.all(people.map((p,k)=>p.screenshot({path:image(name+' P'+(k+1))})))
    if(crew>2){
      step=name+' leave'
      const last=people.at(-1)
      await last.goto('about:blank')
      const before=await ticks(host)
      await host.waitForFunction(n=>Number(document.querySelector('[data-testid=duo-board]')?.dataset.tick)>n+15,before)
      step=name+' return'
      await last.goto(invite);await id(last,'join').click()
      await last.waitForFunction(n=>Number(document.querySelector('[data-testid=duo-board]')?.dataset.tick)>n+15,mode==='party'?before:0)
    }
    step=name+' pause'
    await id(host,'pause').click()
    for(const p of people)await id(p,'resume').waitFor()
    if(mode==='party'){
      // Four 3D windows without a graphics card need a while to show the last moments.
      let seen=[]
      for(let n=0;n<40&&(!seen.length||new Set(seen).size>1);n++){await host.waitForTimeout(400);seen=await Promise.all(people.map(ticks))}
      assert.equal(new Set(seen).size,1,name+' stopped at different moments: '+seen)
    }
    await id(second,'chat').fill('One more minute');await id(second,'chat').press('Enter')
    await host.getByText('P2 · One more minute',{exact:true}).waitFor()
    await id(second,'resume').click()
    await id(host,'pause').waitFor()
    for(const p of people)await id(p,'leave').click()
    console.log('Passed '+name+' '+mode+' with '+crew+' players.')
  }
}
let step='register'
const host=await guest(1380,900),second=await guest(390,844)
try{
  await post('/api/signup',user)
  registered=true
  if(process.argv.includes('--friends')){await friends();assert.deepEqual(issues,[])}
  const games=process.argv.includes('--friends')?[]:[[orbit,'coop','2d'],[rally,'rivals','3d'],[blackout,'coop','fps'],[blackout,'duel','duel'],[orbit,'skirmish','strategy']]
  const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7)
  if(only)games.splice(0,games.length,...games.filter(([,,name])=>name===only))
  // End on an explicit P2 confirmation rather than racing a WebGL timer
  // on a slow test machine. The real scoring rules run in duoCustom.test.
  if(process.argv.includes('--custom')){
    const project=structuredClone(beaconRush)
    project.scripts[1].source+="\nif(i.customDuo&&i.partner.b)emitEvent('duoWinner',2);"
    games.splice(0,games.length,[project,'custom','beacon'])
  }
  for(const [project,mode,name] of games){
    step=name+' setup'
    const config=creativeWorld(project)
    const {game}=await post('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Temporary private room test'}})
    const published=await post('/api/games/'+game.id+'/publish',{version:1,visibility:'unlisted',expectedRelease:null})
    const path=published.game.live.path
    if(name==='2d'){
      const ref={slug:path.slice(6),release:published.game.live.number}
      const badges=mask=>post('/api/player/achievements',{...ref,mask})
      assert.equal((await badges()).mask,0)
      assert.equal((await badges(1)).mask,1)
      assert.equal((await badges(4)).mask,5)
      assert.equal((await badges()).mask,5)
      console.log('Temporary account achievements persisted and merged on an unlisted release.')
    }
    assert.match(path,/^\/play\/u\/[a-f0-9]{32}$/)
    await host.goto(path)
    await id(host,'open').click()
    await id(host,mode).click()
    const room=await id(host,'room').innerText()
    const invite=await host.getByLabel('Room invite').inputValue()
    assert.equal(invite,origin+path+'?duo='+room)
    step=name+' invite'
    await second.goto(invite)
    assert.equal(await id(second,'code').inputValue(),room)
    await id(second,'join').click()
    await id(second,'room').waitFor()
    if(mode==='duel'){
      // A single invitation and a decline exercise signaling without
      // ever granting browser permission or touching a microphone.
      await id(host,'voice').click()
      await id(second,'decline').click()
      await id(host,'voice').waitFor()
    }
    await id(host,'chat').fill('Ready for another round?')
    await id(host,'chat').press('Enter')
    await second.getByText('P1 · Ready for another round?',{exact:true}).waitFor()
    await second.getByRole('button',{name:'Ready!',exact:true}).click()
    await host.getByText('P2 · Ready!',{exact:true}).waitFor()
    await id(host,'start').click()
    step=name+' play'
    for(const p of [host,second]){
      await id(p,'board').waitFor()
      await p.waitForFunction(()=>Number(document.querySelector('[data-testid=duo-board]')?.dataset.tick)>=4)
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    }
    if(mode==='skirmish'){
      for(const p of [host,second]){
        await id(p,'train-0').click()
        await p.getByText(/4\/14 troops/).waitFor()
        await id(p,'board').click()
      }
    }else{
      await host.keyboard.down('KeyD')
      await host.waitForTimeout(220)
      await host.keyboard.up('KeyD')
    }
    // Capture the restored seats. Capturing two WebGL views before the
    // disconnect can leave an idle FPS player under fire until game over.
    const before=Number(await id(host,'board').getAttribute('data-tick'))
    step=name+' reconnect'
    await second.reload()
    await id(second,'join').click()
    // Friends who only compare results go on when somebody leaves.
    if(mode!=='rivals')await id(second,'resume').click()
    await id(host,'pause').waitFor()
    await second.waitForFunction(n=>Number(document.querySelector('[data-testid=duo-board]')?.dataset.tick)>n,before)
    await Promise.all([host.screenshot({path:image(name)}),second.screenshot({path:image(name+'-phone')})])
    if(mode==='custom'){
      step='custom outcome and replay'
      await second.getByRole('button',{name:'B',exact:true}).click()
      await second.getByText('You win!',{exact:true}).waitFor()
      await host.getByText('Game over',{exact:true}).waitFor()
      await id(host,'replay').click()
      await id(host,'stop-replay').waitFor()
      await id(second,'replay').waitFor()
      await id(host,'stop-replay').click()
      await id(host,'replay').waitFor()
      assert.equal(await id(host,'series').innerText(),await id(second,'series').innerText())
    }
    await id(host,'leave').click()
    await id(second,'leave').click()
    console.log('Passed '+name+' '+mode+' invite, guest play, phone, reload, seat restore and resume.')
  }
  assert.deepEqual(issues,[])
} catch(e){
  console.error('Failure',step,issues.slice(0,3))
  await host.screenshot({path:image('fail')}).catch(()=>{})
  await second.screenshot({path:image('fail-phone')}).catch(()=>{})
  throw e
}finally{
  try{
    await Promise.allSettled([host.context().close(),second.context().close()])
    if(registered){
      await post('/api/account/delete',{password:user.password})
      console.log('Temporary creator removed. No model calls.')
    }
  }finally{await browser.close();await local?.dispose()}
}
