import type {BrowserWorker,Browser,Page,HTTPRequest} from '@cloudflare/puppeteer'
import {Buffer} from 'node:buffer'
import {isModelSlot} from '../../src/artwork'
import {dedicatedEngine} from '../../src/director/engines'
import type {BrowserEvidence,ResponseProbe} from '../../src/director/jobs'
import type {CreativeProject} from '../../src/creative/types'
import type {AnimationPair,AnimationProbe} from '../../src/qaAnimation'
import {inputs} from '../../src/creative/interactions'
import type {Draft} from '../../src/projects'
import {expectedRenderer,isBrowserEvidence} from './validation'
import {validArt} from './art'

export type ViewGame=Omit<Draft,'prompt'>
export type PlayerAssets={fetch:(request:Request)=>Promise<Response>}
export type PlayerRun={
  game:ViewGame; files?:Record<string,string>; alternate?:boolean
  assets:PlayerAssets; binding:BrowserWorker; responseProbe?:ResponseProbe
  animationProbe?:AnimationProbe
  directionPrior?:CreativeProject
}
export type Capture={images:string[];browser:BrowserEvidence;browserMs:number;animation?:AnimationPair[]}
type State={
  ready:boolean;renderer:string;status:string;error?:string;tick:number
  x:number;y:number;width:number;height:number;keys?:number;ammo?:number;z?:number
  jumps?:number;heroX?:number;heroY?:number;drawCalls?:number;lastInput?:number
}

export class PlayerError extends Error {}
const origin='https://game.invalid'
const policy="default-src 'none'; script-src 'self'; worker-src 'self' blob:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'"

// A throwaway origin with no credentials. No URL supplied by a creator can
// turn into an upstream request, not even for images or an imported model.
export async function resource(url:string,method:string,{game,files,assets}:Pick<PlayerRun,'assets'|'game'|'files'>){
  const u=new URL(url)
  if(method!=='GET'||u.origin!==origin||u.search||u.username||u.password)return
  if(u.pathname.startsWith('/api/artwork/')){
    const id=u.pathname.slice('/api/artwork/'.length)
    const match=Object.entries(game.artwork??{}).find(([,asset])=>asset===id)
    if(!match||!files||!Object.hasOwn(files,id))return
    return {body:Buffer.from(files[id],'base64'),contentType:isModelSlot(match[0])?'application/json':'image/webp'}
  }
  if(!/^\/(?:(?:assets|art|brand|models)\/[a-zA-Z0-9%_./@-]+|qa-player\.html|jotcade\.svg)$/.test(u.pathname))return
  const res=await assets.fetch(new Request(origin+u.pathname))
  if(!res.ok)return
  return {contentType:res.headers.get('content-type')??'application/octet-stream',body:new Uint8Array(await res.arrayBuffer())}
}

export async function playInBrowser(page:Page,run:PlayerRun){
  const {game,alternate}=run
  const engine=dedicatedEngine(game.config)
  const renderer=expectedRenderer(game.config)
  const started=Date.now()
  let invalid=false
  page.on('pageerror',()=>{invalid=true})
  page.setDefaultTimeout(18000)
  await page.setViewport({width:960,height:720,deviceScaleFactor:1})
  await page.setRequestInterception(true)
  const serve=async(req:HTTPRequest)=>{
    try{
      const file=await resource(req.url(),req.method(),run)
      if(!file){
        if(req.url().startsWith(origin+'/assets/')||req.url().startsWith(origin+'/api/artwork/'))invalid=true
        return await req.abort('blockedbyclient')
      }
      await req.respond({...file,status:200,headers:{'cache-control':'no-store',
        'content-security-policy':policy,'x-content-type-options':'nosniff'}})
    }catch{
      invalid=true
      await req.abort().catch(()=>{})
    }
  }
  page.on('request',serve)
  await page.goto(origin+'/qa-player.html',{waitUntil:'domcontentloaded'})
  if(!await page.evaluate('typeof window.mountJotcadeTest==="function"'))throw new PlayerError('The browser could not load the game player.')
  await page.evaluate((value:ViewGame)=>(window as unknown as {mountJotcadeTest:(g:ViewGame)=>Promise<void>}).mountJotcadeTest(value),game)
  const samples:State[]=[],images:string[]=[]
  const snap=async()=>{
    const tick=samples.at(-1)?.tick??-1
    await page.waitForFunction('window.jotcadeFrame().error || (window.jotcadeFrame().ready && window.jotcadeFrame().tick > '+tick+')',
      {polling:80,timeout:tick<0?30000:10000})
    const state=await page.evaluate('window.jotcadeFrame()') as State
    if(invalid||state.error||!state.ready)throw new PlayerError('The player encountered a runtime or asset error.')
    if(state.renderer!==renderer)throw new PlayerError('The required '+renderer+' renderer was unavailable in the test browser.')
    const x=Math.max(0,Math.round(state.x)),y=Math.max(0,Math.round(state.y))
    const width=Math.min(960-x,Math.round(state.width)),height=Math.min(720-y,Math.round(state.height))
    if(!(width>=240&&height>=135))throw new PlayerError('The game viewport was too small to assess.')
    const bytes=await page.screenshot({type:'jpeg',quality:82,clip:{x,y,width,height},captureBeyondViewport:false})
    if(bytes.length>512*1024||bytes.length<1000||bytes[0]!==255||bytes[1]!==216||bytes.at(-1)!==217)
      throw new PlayerError('The browser returned an incomplete game frame.')
    images.push('data:image/jpeg;base64,'+Buffer.from(bytes).toString('base64'))
    samples.push({...state,width,height})
  }
  await snap()
  const first=samples[0]
  if(first.status!=='running')throw new PlayerError('The game ended before the browser could play.')
  const probe=run.responseProbe
  const creative='kind' in game.config?game.config.creative:undefined
  const horizontal=creative?.keyboard?.horizontal==='letters',vertical=creative?.keyboard?.vertical==='letters'
  const keys=[horizontal?'KeyA':'ArrowLeft',horizontal?'KeyD':'ArrowRight',vertical?'KeyW':'ArrowUp',
    vertical?'KeyS':'ArrowDown','Space','KeyE','KeyQ'] as const
  const moves=probe&&probe.actions.length<=200?inputs(probe.actions):undefined
  const command=moves?.find(move=>move.bits&255)
  if(probe&&(!command||engine||!Number.isSafeInteger(probe.tick)||probe.tick<1||probe.tick>600))
    throw new PlayerError('Invalid playfield response probe.')
  const directions=run.directionPrior
  const bits=directions?(command?command.bits&255:1):command?.bits??0
  if(directions&&(engine||!creative?.format||creative.format!==directions.format||horizontal||
      bits!==1&&bits!==2))
    throw new PlayerError('This replay requires two horizontal arrow controls.')
  const input=bits&128?'Tap':keys.filter((_,i)=>bits&(1<<i)).join(' + ')
  const key=engine==='runner'?'ArrowUp':engine==='fps'?'KeyW':engine==='arena'?'KeyA':keys[alternate?0:1]
  if(alternate&&engine)await new Promise(resolve=>setTimeout(resolve,450))
  const held:(typeof keys[number]|typeof key)[]=[]
  try{
    if(bits&128){
      await page.mouse.click(first.x+Math.min(first.width-1,first.width*((bits>>8)&255)/255),
        first.y+Math.min(first.height-1,first.height*((bits>>16)&255)/255))
    }else{
      for(const button of probe||directions?keys.filter((_,i)=>bits&(1<<i)):[key] as const){
        await page.keyboard.down(button)
        held.push(button)
      }
    }
    if(engine==='fps')await page.keyboard.press('KeyF',{delay:alternate?250:100})
    if(!engine&&!probe&&!directions)await page.keyboard.press('Space',{delay:140})
    if(engine==='arena')await new Promise(resolve=>setTimeout(resolve,alternate?750:320))
    if(probe||directions)await page.waitForFunction('window.jotcadeFrame().error || window.jotcadeFrame().lastInput',{polling:40,timeout:5000})
    await snap()
  }finally{for(const button of held.reverse())await page.keyboard.up(button)}
  const middle=samples[1]
  if(directions){
    if(middle.status!=='running'||middle.lastInput!==bits)throw new PlayerError('The first arrow was not received during play.')
    const other=bits===1?'ArrowRight':'ArrowLeft'
    await page.keyboard.down(other)
    try{
      await page.waitForFunction('window.jotcadeFrame().error || window.jotcadeFrame().lastInput === '+(3-bits),{polling:40,timeout:5000})
      await snap()
    }finally{await page.keyboard.up(other)}
    if(samples[2].lastInput!==3-bits)throw new PlayerError('The opposite arrow was not received during play.')
  }else if(!['won','lost','win','loss','finished'].includes(middle.status)){
    if(!engine&&!probe)await page.keyboard.press(alternate?'KeyQ':'KeyE',{delay:70})
    if(engine==='runner'&&'jumpCount' in game.config&&game.config.jumpCount===2)await page.keyboard.press('ArrowUp',{delay:60})
    await snap()
  }
  if(invalid)throw new PlayerError('The game reported an error during the browser test.')
  const changed=(field:keyof State)=>samples.some(s=>typeof first[field]==='number'&&typeof s[field]==='number'&&Number.isFinite(s[field])&&s[field]!==first[field])
  if(engine==='fps'&&!changed('z')&&!changed('keys')&&!changed('ammo'))throw new PlayerError('The browser could not verify FPS input.')
  if(engine==='runner'&&!changed('jumps'))throw new PlayerError('The browser could not verify a jump.')
  if(engine==='arena'&&!changed('heroX')&&!changed('heroY'))throw new PlayerError('The browser could not verify a hero move.')
  if(!engine&&'kind' in game.config&&game.config.creative?.format&&!samples.slice(1).some(s=>
      !!s.lastInput&&(!probe||(s.lastInput&(bits&255))===(bits&255))))
    throw new PlayerError('The game did not receive the browser controls.')
  // Live delivery and deterministic pixel comparison are separate checks.
  // A real-time screenshot alone cannot tell input apart from idle animation.
  const browser:BrowserEvidence={renderer,width:first.width,height:first.height,ticks:samples.map(s=>s.tick),
    input:engine==='arena'?'A · push lane':engine==='fps'?'W + F · move and fire':engine==='runner'?'↑ · jump':
      directions?input+' then '+(bits===1?'ArrowRight':'ArrowLeft'):
      input||(alternate?'Left':'Right')+' + Space'+(samples.length>2?(alternate?' · Q':' · E'):'')}
  if(!isBrowserEvidence(browser,game.config,images.length))throw new PlayerError('Browser ticks did not advance.')
  if(probe){
    const response=await page.evaluate((p:ResponseProbe)=>
      (window as unknown as {jotcadeResponse:(p:ResponseProbe)=>{tick:number;pixels:number}}).jotcadeResponse(p),probe)
    if(invalid||response?.tick!==probe.tick||!Number.isInteger(response.pixels)||response.pixels<0||response.pixels>480*222)
      throw new PlayerError('The browser could not verify the response replay.')
    browser.response=response
  }
  if(directions){
    const leftInput=samples[bits===1?1:2].lastInput!,rightInput=samples[bits===1?2:1].lastInput!
    browser.direction=await page.evaluate((prior:CreativeProject,left:number,right:number)=>
      window.jotcadeDirections?.(prior,left,right),directions,leftInput,rightInput)
    if(invalid)throw new PlayerError('The browser failed to render a direction comparison.')
  }
  let animation:AnimationPair[]|undefined
  if(run.animationProbe){
    const plan=run.animationProbe
    animation=await page.evaluate((p:AnimationProbe)=>window.jotcadeAnimation?.(p),plan)
    const jpeg=(s:string)=>typeof s==='string'&&s.length<192*1024&&s.length>500&&
      s.startsWith('data:image/jpeg;base64,/9j/')&&/^[A-Za-z0-9+/]+={0,2}$/.test(s.slice(23))
    if(invalid||!Array.isArray(animation)||animation.length!==3||animation.some((pair,i)=>
      pair?.tick!==plan.ticks[i]||!jpeg(pair.active)||!jpeg(pair.idle)))
      throw new PlayerError('The browser did not return paired animation frames.')
  }
  if(creative?.format&&await page.evaluate('typeof window.jotcadeArt')==='function'){
    const art=await page.evaluate(()=>window.jotcadeArt?.())
    if(invalid||art!==undefined&&!validArt(art))throw new PlayerError('The browser returned invalid visibility measurements.')
    if(art)browser.art=art
  }
  return {images,browser,browserMs:Date.now()-started,animation}
}

// Never let a stalled renderer hold a paid ticket beyond its lease. A late
// launch still closes itself, and we do not retry an uncertain provider call.
export async function capturePlayer(run:PlayerRun):Promise<Capture>{
  const {launch}=await import('@cloudflare/puppeteer')
  let active:Browser|undefined,expired=false,timer:ReturnType<typeof setTimeout>|undefined
  async function play(){
    const start=()=>launch(run.binding,{lab:expectedRenderer(run.game.config)==='webgl2',
      recording:false,guardrails:{allowedDomains:[]}})
    const started=Date.now()
    // One retry only while acquiring Chromium, before loading any game or
    // sending any frames to the model. Respect access and quota failures.
    const browser=await start().catch(async error=>{
      if(expired||Date.now()-started>24000||/401|403|429|concurren|limit|unauthori|denied|quota|forbidden/i.test(String(error)))
        throw error
      await new Promise(resolve=>setTimeout(resolve,1200))
      if(expired)throw error
      return start()
    })
    if(expired){await browser.close();throw new PlayerError('The browser started too late.')}
    active=browser
    const page=await browser.newPage()
    return playInBrowser(page,run)
  }
  try{
    return await Promise.race([play(),new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(new PlayerError('Browser playtest timed out. Retry the review.')),55000)
    })])
  }catch(error){
    if(error instanceof PlayerError)throw error
    const message=error instanceof Error?error.message:''
    if(/429|concurren|rate limit/i.test(message))throw new PlayerError('All test browsers are busy. Retry the review later.')
    if(!active)throw new PlayerError('Could not launch the test browser. Retry the review.')
    if(/timeout/i.test(message))throw new PlayerError('The game did not start or advance in the browser in time.')
    throw new PlayerError('The test browser could not complete the game session.')
  }finally{
    clearTimeout(timer)
    expired=true
    if(active)await active.close().catch(()=>{})
  }
}
