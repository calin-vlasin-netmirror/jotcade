// Real browser clients. One demo and one unlisted copy of a previously generated
// Studio export. No AI requests or permanent creator content in this test.
import {readFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {arenaLab} from './arena-lab.mjs'
import {hardwareLaunch,physicalGPU,stats} from './arena-hardware.mjs'
const staging=process.argv.includes('--staging')
const fullRoom=process.argv.includes('--full-room')
const hardware=process.argv.includes('--hardware')||fullRoom
const delayMove=process.argv.includes('--delay-move')
const quick=process.argv.includes('--local-quick')
assert(!delayMove||hardware&&!fullRoom&&!quick,'Use --delay-move with a hardware pair')
assert(!(quick&&staging),'Quick queue tests use isolated local matchmaking only')
const dest=(hardware?'.tmp/online41-':'.tmp/online39-')+(staging?'live':'local')
mkdirSync(dest,{recursive:true})
const read=name=>JSON.parse(readFileSync('Frostveil/'+name+'.arena-modules.json','utf8'))
const ember=Object.assign({},...Object.values(read('Ember-Crown-38')))
const id=(page,name)=>page.getByTestId('arena-'+name)
const button=(page,name)=>page.getByRole('button',{name,exact:true})
const capture=(p,name)=>p.screenshot({path:dest+'/'+name+'.jpg',quality:89,timeout:18000})
async function view(p){
  await p.waitForFunction(()=>document.querySelector('[data-testid="arena-3d-canvas"]')?.dataset.backend?.includes('webgl')||
    document.querySelector('[data-testid="arena-3d-canvas"]')?.dataset.backend?.includes('gpu'),null,{timeout:42000})
  await p.waitForFunction(()=>Number(document.querySelector('.rf-match')?.dataset.tick)>=12)
  assert.equal(await p.locator('.rf-match').getAttribute('data-view'),'3d')
  const renderer=hardware?await id(p,'3d-canvas').evaluate(physicalGPU):undefined
  const m=await id(p,'3d-canvas').evaluate(c=>({w:c.width,h:c.height,renderer:c.dataset.backend,scale:c.dataset.scale}))
  assert(m.w>32&&m.h>32)
  assert.equal(await id(p,'3d-canvas').getAttribute('data-hz'),'20')
  return {...m,device:renderer}
}

// Sample only while the canvas and network simulation both make progress.
// rAF is the presentation cadence. The separate isolated benchmark measures
// actual renderer CPU submission and GPU time via WebGL timer queries.
// Only retain tick numbers and times. Observe incoming WebSocket events before
// application decoding, then the matching renderer's completed frame task.
function markFrames(delayMove){
  const times=new Map()
  const Native=window.WebSocket
  window.WebSocket=class extends Native {
    send(data){
      if(typeof data==='string'&&data.startsWith('{')&&new URL(this.url).pathname==='/api/arena'){
        const {move,seq}=JSON.parse(data)
        const canvas=document.querySelector('[data-testid=arena-3d-canvas]')
        if(move&&seq&&canvas&&!window.probe){
          const start=performance.now()
          const sample=window.probe={seq}
          const observer=new MutationObserver(()=>{
            if(+canvas.dataset.predicted===seq&&sample.predictedMs===undefined)sample.predictedMs=performance.now()-start
            if(+canvas.dataset.ack>=seq){
              sample.ackMs=performance.now()-start
              observer.disconnect()
            }
          })
          observer.observe(canvas,{attributes:true,attributeFilter:['data-predicted','data-ack']})
          // Optional, explicitly labelled latency injection on the FIRST
          // move in this browser only. The hosted server is unmodified.
          if(delayMove){
            setTimeout(()=>super.send(data),150)
            return
          }
        }
      }
      return super.send(data)
    }
    constructor(...args){
      super(...args)
      if(new URL(this.url).pathname!=='/api/arena')return
      this.addEventListener('message',event=>{
        const t=performance.now()
        if(!window.canvasDelivery||typeof event.data!=='string')return
        const m=JSON.parse(event.data)
        if(m.type==='packed'||m.type==='delta')times.set(m.tick,t)
      })
    }
  }
  window.startTiming=node=>{
    window.canvasDelivery=[]
    const observer=new MutationObserver(()=>{
      const tick=+node.dataset.tick
      const sent=times.get(tick)
      if(sent!==undefined)window.canvasDelivery.push(performance.now()-sent)
      times.delete(tick)
    })
    observer.observe(node,{attributes:true,attributeFilter:['data-tick']})
    return ()=>{
      observer.disconnect()
      const result={delivery:window.canvasDelivery,unpainted:times.size}
      window.canvasDelivery=null
      times.clear()
      return result
    }
  }
}
async function liveFrames(p){
  const r=await id(p,'3d-canvas').evaluate(async node=>{
    const done=window.startTiming(node)
    const frames=[],samples=[],scales=[]
    const frame=()=>new Promise(r=>requestAnimationFrame(r))
    let t=await frame(),start=t
    const first=+node.dataset.tick
    do{
      const next=await frame()
      frames.push(next-t)
      t=next
      if(+node.dataset.fps>0)samples.push(+node.dataset.fps)
      scales.push(+node.dataset.scale)
    }while(t-start<6000)
    return {ticks:+node.dataset.tick-first,frames,samples,scales,...done()}
  })
  assert(r.ticks>=40&&r.samples.length&&r.frames.length>=60,'Stalled live rendering')
  const frameMs=stats(r.frames)
  assert(r.delivery.length>=70,'3D client stopped painting new WebSocket frames')
  return {ticks:r.ticks,receiveToRenderMs:stats(r.delivery),unpainted:r.unpainted,frameMs,fps:+(1000/frameMs.avg).toFixed(1),rendererFPS:stats(r.samples).p50,minScale:Math.min(...r.scales)}
}
async function inside(p,scope){
  const failed=await p.locator(scope).evaluate(el=>[...el.querySelectorAll('button,input')].filter(b=>{
    const r=b.getBoundingClientRect()
    return r.width>0&&(r.x< -1||r.right>innerWidth+1||r.y< -1||r.bottom>innerHeight+1)
  }).map(b=>b.getAttribute('aria-label')||b.textContent))
  assert.deepEqual(failed,[])
}
await arenaLab(staging,async({origin,context,publish,issues})=>{
  if(quick){
    const guest=await context()
    try{
      const p=await guest.newPage()
      p.on('pageerror',e=>issues.push(e.message.slice(0,140)))
      await p.setViewportSize({width:1280,height:720})
      await p.goto('/play/frostveil?online=1')
      await id(p,'quick').click()
      await id(p,'queue').waitFor()
      await view(p)
      assert.equal(await id(p,'rating-status').getAttribute('data-rated'),'false')
      await button(p,'Match scoreboard').click()
      await p.locator('.rf-breakdown .rf-member').first().waitFor()
      assert.equal(await p.locator('.rf-breakdown .rf-member').count(),10)
      await capture(p,'quick-board')
      await button(p,'Close').click()
      await capture(p,'quick')
      await id(p,'3d-canvas').evaluate(canvas=>canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
      await p.locator('.rf-match[data-view="2d"]').waitFor()
      await id(p,'board').waitFor()
      assert.deepEqual(issues,[])
      console.log('Frostveil 3D guest matchmaking, scoreboard and automatic 2D recovery passed')
    }finally{await guest.close()}
    return
  }
  for(const demo of [true,false]){
    const prefix=demo?'frostveil':'generated'
    const path=demo?'/play/frostveil':(await publish(ember)).path
    const players=[],messages=new Map()
    let phase='load'
    async function open(url,mobile=false){
      const ctx=await context()
      players.push(ctx)
      const p=await ctx.newPage()
      if(fullRoom)await p.addInitScript(()=>{
        localStorage.setItem('jotcade.muted','true')
        localStorage.setItem('jotcade.frostveil.quality','Medium')
      })
      await p.setViewportSize(fullRoom?{width:960,height:600}:mobile?{width:390,height:844}:{width:1366,height:768})
      p.setDefaultTimeout(21000)
      p.on('pageerror',e=>issues.push(e.message.slice(0,140)))
      p.on('console',m=>{if(/GL_INVALID|shader error|context lost/i.test(m.text()))issues.push(m.text().slice(0,100))})
      const actions=[]
      messages.set(p,actions)
      p.on('websocket',ws=>ws.on('framesent',e=>{if(typeof e.payload==='string'&&e.payload.startsWith('{'))actions.push(JSON.parse(e.payload))}))
      if(hardware)await p.addInitScript(markFrames,delayMove&&mobile)
      await p.goto(url)
      return p
    }
    try{
      const host=await open(path)
      if(demo){
        await host.getByTestId('frost-online').click()
        await button(host,'Orrun').click()
        await capture(host,prefix+'-menu')
        await inside(host,'.fv-draft')
      }else await button(host,'Orin').click()
      phase='lobby'
      await id(host,'private').click()
      const invite=await host.getByLabel('Room invite link').inputValue()
      assert.equal(new URL(invite).pathname,path)
      assert.equal(new URL(invite).origin,origin)
      assert.match(new URL(invite).search,/^\?room=[A-F0-9]{12}$/)
      const guest=await open(invite,true)
      await id(guest,'join').waitFor()
      if(demo)await button(guest,'Vaeli').click()
      else await button(guest,'Azur').click()
      await capture(guest,prefix+'-invite')
      await id(guest,'join').click()
      await guest.getByText('The host will start the match.').waitFor()
      await host.getByText('Ready',{exact:false}).first().waitFor()
      await capture(host,prefix+'-room')
      if(fullRoom){
        phase='ten GPU clients'
        const participants=[host,guest]
        const names=demo?['Selyth','Kaiv','Meiri','Tharro','Brynja','Veyro','Nyvra','Hallowe']:
          ember.customHeroes.slice(2).map(h=>h.name)
        for(let i=0;i<names.length;i+=2){
          const peers=await Promise.all(names.slice(i,i+2).map(async name=>{
            const p=await open(invite)
            await id(p,'join').waitFor()
            await button(p,name).click()
            await id(p,'join').click()
            await p.getByText('The host will start the match.').waitFor()
            return p
          }))
          participants.push(...peers)
        }
        await id(host,'start').click()
        const views=await Promise.all(participants.map(view))
        assert.equal(views.length,10)
        const seats=await Promise.all(participants.map(p=>p.locator('.rf-match').getAttribute('data-seat')))
        assert.equal(new Set(seats).size,10)
        assert(!seats.includes('watch'))
        await Promise.all(participants.map(async p=>{
          const b=id(p,'board')
          const size=await b.boundingBox()
          await b.click({position:{x:.55*size.width,y:.4*size.height}})
        }))
        await host.waitForTimeout(3500)
        for(const p of participants)assert(messages.get(p).some(m=>m.move||m.target||m.chop),'Missing input')
        const samples=await Promise.all(participants.map(liveFrames))
        console.log(prefix,'full GPU room',JSON.stringify({device:views[0].device,clients:samples.length,
          fps:stats(samples.map(s=>s.fps)),minScale:Math.min(...samples.map(s=>s.minScale)),
          worstP95:Math.max(...samples.map(s=>s.receiveToRenderMs.p95)),minTicks:Math.min(...samples.map(s=>s.ticks)),
          unpainted:samples.reduce((n,s)=>n+s.unpainted,0)}))
        assert.deepEqual(issues,[])
        continue
      }
      phase='two live views'
      await id(host,'start').click()
      const views=await Promise.all([view(host),view(guest)])
      assert.equal(await host.locator('.rf-match').getAttribute('data-seat'),'0')
      assert.equal(await guest.locator('.rf-match').getAttribute('data-seat'),'5')
      await inside(guest,'.rf-match')
      await capture(guest,prefix+'-phone')
      await capture(host,prefix+'-desktop')
      if(hardware){
        const [desktop,phoneViewport]=await Promise.all([liveFrames(host),liveFrames(guest)])
        console.log(prefix,'live presentation',JSON.stringify({desktop,phoneViewport}))
      }
      phase='scoreboard'
      await button(host,'Match scoreboard').click()
      await host.locator('.rf-breakdown .rf-member').first().waitFor()
      assert.equal(await host.locator('.rf-breakdown .rf-member').count(),10)
      assert.equal(await host.locator('.rf-breakdown .rf-member[data-local=true]').count(),1)
      await button(host,'Close').click()
      phase='trade'
      await id(host,'shop').click()
      if(hardware)await id(host,'buy-armor-1').evaluate(el=>{
        el.addEventListener('click',()=>{
          const t=performance.now()
          const observer=new MutationObserver(()=>{
            if(document.querySelector('.rf-bag button')){
              window.purchaseMs=performance.now()-t
              observer.disconnect()
            }
          })
          observer.observe(document.querySelector('.rf-match'),{subtree:true,childList:true})
        },{capture:true,once:true})
      })
      await id(host,'buy-armor-1').click()
      await host.locator('.rf-bag button').first().waitFor()
      if(hardware){
        const elapsed=await host.evaluate(()=>window.purchaseMs)
        assert(elapsed>0&&elapsed<2000,'Missing or late inventory confirmation')
        console.log(prefix,'click to inventory update (ms)',elapsed.toFixed(1))
      }
      await button(host,'Close shop').click()
      assert(messages.get(host).some(i=>i.buy==='armor-1'))
      if(demo){
        await host.keyboard.press('w')
        await host.waitForTimeout(500)
        assert(messages.get(host).some(i=>i.cast===1))
      }
      phase='controls'
      const board=id(guest,'board')
      const size=await board.boundingBox()
      await board.click({position:{x:size.width*.37,y:size.height*.63}})
      await guest.waitForTimeout(600)
      assert(messages.get(guest).some(i=>i.move||i.target||i.chop),'Missing guest action')
      if(hardware){
        if(!messages.get(guest).some(i=>i.move)){
          await board.click({position:{x:size.width*.58,y:size.height*.44}})
        }
        await guest.waitForFunction(()=>window.probe?.ackMs>0,null,{timeout:5000})
        const probe=await guest.evaluate(()=>window.probe)
        assert(probe.seq>=1&&probe.ackMs<2000)
        if(delayMove)assert(probe.predictedMs>=0&&probe.predictedMs<150&&probe.ackMs>=150,'Missing immediate prediction')
        console.log(prefix,'movement',JSON.stringify({...probe,addedDelayMs:delayMove?150:0}))
      }
      await button(guest,'Zoom in').click()
      await button(guest,'Follow hero').click()
      phase='switch without disconnect'
      const before=Number(await host.locator('.rf-match').getAttribute('data-tick'))
      await id(host,'view').click()
      await host.locator('.rf-match[data-view="2d"]').waitFor()
      await guest.setViewportSize({width:844,height:390})
      await inside(guest,'.rf-match')
      await capture(guest,prefix+'-landscape')
      await id(host,'view').click()
      await view(host)
      assert.equal(await host.locator('.rf-match').getAttribute('data-seat'),'0')
      assert(Number(await host.locator('.rf-match').getAttribute('data-tick'))>before)
      assert.equal(await host.locator('.rf-loadout button[aria-label^="Free slot"]').count(),5)
      if(demo){
        phase='delayed spectator'
        const observer=await open(invite)
        await id(observer,'watch').click()
        await view(observer)
        assert.equal(await observer.locator('.rf-match').getAttribute('data-seat'),'watch')
        assert.equal(await observer.locator('.rf-hud').count(),0)
        const diff=Number(await host.locator('.rf-match').getAttribute('data-tick'))-Number(await observer.locator('.rf-match').getAttribute('data-tick'))
        assert(diff>=120,'Spectator delay '+diff)
        assert.equal(messages.get(observer).length,0)
        await capture(observer,prefix+'-watch')
        await observer.context().close()
      }
      phase='leave'
      await id(guest,'leave').click()
      await id(guest,'confirm').click()
      await id(guest,'join').waitFor()
      assert.deepEqual(issues,[])
      console.log(prefix,'two 3D guests on opposite teams, controls, inventory and switch OK',JSON.stringify(views))
    }catch(e){
      console.error(prefix,phase,issues.slice(0,2))
      for(const [i,c] of players.entries())if(c.pages()[0])await capture(c.pages()[0],prefix+'-error-'+i).catch(()=>{})
      throw e
    }finally{await Promise.all(players.map(ctx=>ctx.close()))}
  }
},hardware?hardwareLaunch:{})
