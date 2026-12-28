import {expect,it,vi} from 'vitest'
import type {Page} from '@cloudflare/puppeteer'
import {baseConfig} from '../../src/game/engine'
import {creativeWorld} from '../../src/creative/world'
import {pearlbound} from '../../src/creative/free/pearlbound'
import {mazeAdventure} from '../../src/game3d/adventure'
import {arenaWorld} from '../../src/arena/project'
import {capturePlayer,playInBrowser,resource,type PlayerRun} from './browser'
import {reviewVisuals} from './index'
import {actionAnimation} from './animation'

const device=vi.hoisted(()=>({launch:vi.fn()}))
vi.mock('@cloudflare/puppeteer',()=>device)
function setup(config:PlayerRun['game']['config']=baseConfig){
  const fetch=vi.fn(async()=>new Response('buffer',{headers:{'Content-Type':'text/javascript'}}))
  const run:PlayerRun={game:{title:'Test',description:'Local',config},binding:{} as PlayerRun['binding'],assets:{fetch}}
  const jpeg=new Uint8Array(1800)
  jpeg.set([255,216]);jpeg.set([255,217],1798)
  const states=[1,6,14].map((tick,i)=>({tick,ready:true,lastInput:i?128:0,
    renderer:'kind' in config&&config.creative?.format!=='2d'?'webgl2':'canvas2d',status:'running',x:0,y:20,
    width:960,height:540,jumps:i?1:0,heroX:100+i,z:10-i}))
  const keyboard={down:vi.fn(),press:vi.fn(),up:vi.fn()}
  let index=0
  const shot=vi.fn(async()=>jpeg)
  const page={mouse:{click:vi.fn()},on:vi.fn(),setDefaultTimeout:vi.fn(),setViewport:vi.fn(),setRequestInterception:vi.fn(),goto:vi.fn(),keyboard,
    evaluate:vi.fn(async(expr:unknown)=>expr==='window.jotcadeFrame()'?states[index++]:true),
    waitForFunction:vi.fn(),screenshot:shot} as unknown as Page
  const close=vi.fn(async()=>{})
  device.launch.mockResolvedValue({newPage:async()=>page,close})
  return {run,page,fetch,keyboard,shot,states,close,jpeg}
}

it('selects a replay for requested movement, excluding unrelated scenery or removed animation',()=>{
  expect(actionAnimation('Pe Space, să dea din bețe.')).toEqual({actions:'wait 6;a;wait 13',ticks:[7,11,16]})
  expect(actionAnimation('Animate a sword swing on E.',undefined,true)).toEqual({actions:'wait 6;b;wait 13',ticks:[8,13,19]})
  expect(actionAnimation('Animate walking left.',{actions:'wait 1;left 24',tick:8})?.actions).toBe('wait 6;left 14')
  expect(actionAnimation('Remove the animation on Space.')).toBeUndefined()
  expect(actionAnimation('Accelerate on Space to escape.')).toBeUndefined()
})

it.each(['visible','defect','uncertain','absent','static','wrong tick'] as const)(
  'checks paired animation replay before granting a browser pass (%s)',async mode=>{
  const {run,page,jpeg,close}=setup(creativeWorld(pearlbound))
  const intent='Animate a swing on Space.'
  run.animationProbe=actionAnimation(intent)
  function uri(value:number){
    const data=jpeg.slice()
    data[2]=255
    data[4]=value
    return 'data:image/jpeg;base64,'+btoa(String.fromCharCode(...data))
  }
  const original=vi.mocked(page.evaluate).getMockImplementation()!
  const frames=run.animationProbe!.ticks.map((tick,i)=>({tick:mode==='wrong tick'?tick+1:tick,idle:uri(1),active:uri(mode==='static'?1:2+i)}))
  vi.mocked(page.evaluate).mockImplementation(async(expr:unknown,...args:unknown[])=>
    args[0]===run.animationProbe?frames:Reflect.apply(original,page,[expr,...args]))
  const send=vi.fn(async(_url:RequestInfo|URL,_init?:RequestInit)=>Response.json({
    status:'completed',usage:{input_tokens:123,output_tokens:10,input_tokens_details:{cached_tokens:0}},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({status:'passed',summary:'Good layout.',issues:[],
      animation:mode==='absent'?undefined:{status:mode,observation:'Grip sweeps back.'}})}]}],
  }))
  const result=await reviewVisuals({player:run,project:pearlbound,key:'test',send,intent})
  expect(close).toHaveBeenCalledOnce()
  expect(JSON.stringify(result)).not.toContain('base64')
  if(mode==='wrong tick'||mode==='static'){
    expect(send).not.toHaveBeenCalled()
    expect(result.status).toBe(mode==='static'?'repair':'unverified')
    return
  }
  expect(send).toHaveBeenCalledOnce()
  const body=JSON.parse(String(send.mock.calls[0][1]?.body))
  expect(body.input[0].content.slice(4).map((p:{image_url:string})=>p.image_url)).toEqual(frames.flatMap(f=>[f.idle,f.active]))
  expect(result.status).toBe(mode==='visible'?'passed':mode==='defect'?'repair':'unverified')
  if(mode==='visible')expect(result.browser?.animation).toEqual({...run.animationProbe,observation:'Grip sweeps back.'})
  else expect(result.browser?.animation).toBeUndefined()
})

it('never forwards credentials, other artwork or arbitrary URLs to the private player assets',async()=>{
  const {run,fetch}=setup()
  const base='https://game.invalid'
  for(const url of ['https://example.org/assets/x.js',base+'/api/session',base+'/assets/x.js?key=foo',base+'/assets/../api/session',base+'/api/artwork/other']){
    expect(await resource(url,'GET',run)).toBeUndefined()
  }
  expect(await resource(base+'/assets/a.js','POST',run)).toBeUndefined()
  run.game.artwork={background:'private'}
  run.files={private:btoa('picture'),other:btoa('private file')}
  expect(await resource(base+'/api/artwork/other','GET',run)).toBeUndefined()
  expect((await resource(base+'/api/artwork/private','GET',run))?.body.toString()).toBe('picture')
  expect(fetch).not.toHaveBeenCalled()
  expect((await resource(base+'/assets/a.js','GET',run))?.contentType).toBe('text/javascript')
  expect(fetch).toHaveBeenCalledOnce()
})

it.each([['runner',baseConfig,'ArrowUp'],['fps',mazeAdventure(),'KeyW'],['arena',arenaWorld(),'KeyA']] as const)(
  'presses and releases real keys and samples the game rectangle for %s',async(_,config,key)=>{
    const {run,page,keyboard,shot}=setup(config)
    const review=await playInBrowser(page,run)
    expect(keyboard.down).toHaveBeenCalledWith(key)
    expect(keyboard.up).toHaveBeenCalledWith(key)
    expect(review.browser.ticks).toEqual([1,6,14])
    expect(shot).toHaveBeenCalledWith(expect.objectContaining({clip:{x:0,y:20,width:960,height:540}}))
    expect(review.images).toHaveLength(3)
  })

it('rejects a game that ignores the controls, a damaged capture and a wrong renderer',async()=>{
  const {run,page,states}=setup()
  states.forEach(s=>s.jumps=0)
  await expect(playInBrowser(page,run)).rejects.toThrow('jump')
  const broken=setup()
  broken.jpeg[0]=0
  await expect(playInBrowser(broken.page,broken.run)).rejects.toThrow('incomplete')
  const fallback=setup(mazeAdventure())
  fallback.states[0].renderer='canvas2d'
  await expect(playInBrowser(fallback.page,fallback.run)).rejects.toThrow('webgl2')
})

it('sends actual individual frames for vision, stores only the review, and closes the session',async()=>{
  const {run,close}=setup(mazeAdventure())
  run.files={unused:'never-send-these-bytes'}
  const send=vi.fn(async(_url:RequestInfo|URL,_init?:RequestInit)=>Response.json({
    status:'completed',usage:{input_tokens:123,output_tokens:10,input_tokens_details:{cached_tokens:0}},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({status:'repair',
      issues:[{frame:2,code:'clipping',observation:'The HUD clips the health gauge.'}],summary:'Gauge clipped.'})}]}],
  }))
  const output=await reviewVisuals({player:run,native:{engine:'fps',config:run.game.config},key:'no-leak',send,intent:'Explore'})
  expect(close).toHaveBeenCalledOnce()
  expect(device.launch).toHaveBeenCalledWith(run.binding,{lab:true,recording:false,guardrails:{allowedDomains:[]}})
  expect(output).toMatchObject({frames:3,status:'repair',browser:{renderer:'webgl2',ticks:[1,6,14]}})
  expect(output.issues[0]).toContain('Tick 6.')
  const body=String(send.mock.calls[0][1]?.body)
  expect(body).not.toMatch(/never-send-these-bytes|no-leak/)
  expect(JSON.parse(body).input[0].content.slice(1)).toEqual(Array(3).fill(expect.objectContaining({
    type:'input_image',detail:'high',image_url:expect.stringMatching(/^data:image\/jpeg;base64,/)})))
  expect(JSON.stringify(output)).not.toContain('base64')
})

it('sends the measured tap, rejects a visually inert game before paying for vision, and closes Chromium',async()=>{
  const {run,page,close,keyboard}=setup(creativeWorld(pearlbound))
  run.responseProbe={actions:'tap 480 270;wait 6',tick:4}
  const original=vi.mocked(page.evaluate).getMockImplementation()!
  vi.mocked(page.evaluate).mockImplementation(async(expr:unknown,...args:unknown[])=>
    args[0]===run.responseProbe?{tick:4,pixels:0}:Reflect.apply(original,page,[expr,...args]))
  const send=vi.fn()
  const result=await reviewVisuals({player:run,project:pearlbound,key:'test',send,intent:'Tap the pearl'})
  expect(page.mouse.click).toHaveBeenCalledWith(expect.closeTo(482,0),expect.closeTo(291,0))
  expect(keyboard.down).not.toHaveBeenCalled()
  expect(result).toMatchObject({status:'repair',reason:'response',providerAttempted:false,browser:{input:'Tap',response:{tick:4,pixels:0}}})
  expect(send).not.toHaveBeenCalled()
  expect(close).toHaveBeenCalledOnce()
})

it('can recover a transient launch failure but respects explicit capacity and access errors',async()=>{
  const {run,close}=setup()
  device.launch.mockClear().mockRejectedValueOnce(Error('temporary connection reset'))
  const capture=await capturePlayer(run)
  expect(capture.images).toHaveLength(3)
  expect(device.launch).toHaveBeenCalledTimes(2)
  expect(close).toHaveBeenCalledOnce()
  for(const status of [403,429]){
    device.launch.mockClear().mockRejectedValueOnce(Error(String(status)))
    await expect(capturePlayer(run)).rejects.toThrow()
    expect(device.launch).toHaveBeenCalledOnce()
  }
})

it('never pays for vision or substitutes a layout if capture fails, and releases held keys',async()=>{
  const {run,close,keyboard,shot}=setup()
  shot.mockResolvedValueOnce(new Uint8Array([255,216,...Array(1600).fill(0),255,217])).mockRejectedValueOnce(Error('blocked'))
  const send=vi.fn()
  const output=await reviewVisuals({player:run,native:{engine:'runner',config:baseConfig},key:'test',send,intent:'Jump'})
  expect(output).toMatchObject({status:'unverified',reason:'capture',providerAttempted:false})
  expect(keyboard.up).toHaveBeenCalledWith('ArrowUp')
  expect(close).toHaveBeenCalledOnce()
  expect(send).not.toHaveBeenCalled()
})
