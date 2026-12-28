import {describe,expect,it,vi} from 'vitest'
import {pearlbound} from '../../src/creative/free/pearlbound'
import {checkProject} from '../../src/creative/project'
import type {CreativeProject} from '../../src/creative/types'
import {replay} from './capture'
import {reviewVisuals,type VisualBrowser} from './index'

const project:CreativeProject={
  version:1,title:'Test',objective:'Score',memory:'private-creator-planning',scenes:[],format:'2d',
  scripts:[
    {id:'init',source:'s.x=200;'},
    {id:'update',source:'if(i.right)s.x=s.x+1;if(s.x>=280)win();'},
    {id:'draw',source:`clear('#111111');text('</script><script>alert(1)</script>',s.x,40,18,'#ffffff');`},
  ],
}
const fixture={project,intent:'Move right',key:'do-not-render-this-key',actions:'right 40'}
// Only the JPEG frame header is read by this Worker. The offline Chromium
// check exercises full, decodable images and compares the actual pixels.
const bytes=(height:number)=>new Uint8Array([255,216,255,192,0,8,8,height>>8,height&255,2,128,3,255,217])
const jpeg=(height=1080)=>new Response(bytes(height),{headers:{'Content-Type':'image/jpeg','X-Browser-Ms-Used':'853'}})
const browser:VisualBrowser={quickAction:async(_,request)=>jpeg(request.viewport.height)}
const usage={input_tokens:343,input_tokens_details:{cached_tokens:30},output_tokens:21}
const answer=(reply:unknown)=>vi.fn(async(_url:RequestInfo|URL,_init?:RequestInit)=>Response.json({
  status:'completed',usage,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(reply)}]}],
}))
const passed={status:'passed',summary:'Visible player on a solid background.',issues:[]}

describe('Creative visual review',()=>{
  it('executes the visual reviewer’s bounded route without trusting a claim about the result',async()=>{
    const check=(play:string)=>reviewVisuals({...fixture,browser,send:answer({...passed,play})})
    expect((await check('right 120')).summary).toContain('80 ticks · won · 0 pts · different from idle')
    expect((await check('left 40')).summary).toContain('no visible difference')
    for(const invalid of ['wait 200','tap 999 900','a 90;a 90','unknown','https://bad'])expect((await check(invalid)).summary).not.toContain('Screen-guided')
  })
  it('requires repair even when the image was inconclusive if the chosen controls crash the game',async()=>{
    const next=structuredClone(project)
    next.scripts[1].source="if(i.left)s.x--;if(s.x===180&&i.a&&i.b)score('oops');"
    const failed=await reviewVisuals({...fixture,project:next,browser,send:answer({...passed,status:'unverified',play:'left 20;a+b'})})
    expect(failed.status,JSON.stringify(failed)).toBe('repair')
    expect(failed.issues[0]).toContain('left 20')
  })
  it('checks the named actor across the full winning route including a round trip',async()=>{
    const check=async(x:string,actor='hero')=>{
      const level=structuredClone(project)
      level.scripts[1].source="if(i.right)s.x++;if(i.left)s.x--;if(i.pressA)win();"
      level.scripts[2].source="sprite('hero',"+x+",120,35,'#ffffff');"
      return reviewVisuals({...fixture,project:level,actions:'right 2;left 2;a',browser,send:answer({...passed,movingActor:actor})})
    }
    expect((await check('200')).status).toBe('repair')
    expect((await check('s.x')).status).toBe('passed')
    expect((await check('200','')).status).toBe('passed')
    expect((await check('200','ship')).status).toBe('passed')
  })
  it.each([
    ['Trade at the harbor. Left buys salt, Right exchanges salt for silk, Space delivers silk. No other scoring or automatic movement. Make each transition visible.','passed'],
    ['Stânga cumpără sare. Dreapta o schimbă pe mătase. Fără mișcare automată.','passed'],
    ['Do not move the hero. The camera moves right.','passed'],
    ['Work in progress. Check visible requirements in the current part only. Scope hint: Move right\nLeft buys salt. Right trades.','passed'],
    ['Dreapta mă mută pe Luna și Stânga pe Sol, instantaneu.','repair'],
    ['Right moves from the depot to the dock.','repair'],
    ['Move the hero between platforms. No automatic movement.','repair'],
    ['The player moves right to the fixed platform and the camera follows.','repair'],
  ])('bounds a stationary actor defect by requested travel in %s',async(intent,status)=>{
    const level=structuredClone(project)
    level.scripts[1].source='if(i.left)s.x=1;if(i.right&&s.x===1)s.x=2;if(i.pressA&&s.x===2)win();'
    level.scripts[2].source="sprite('hero',200,120,35,'#ffffff');"
    const send=answer({...passed,movingActor:'hero'})
    const result=await reviewVisuals({...fixture,intent,project:level,actions:'left;right;a',browser,send})
    expect(result.status).toBe(status)
    const text=JSON.parse(String(send.mock.calls[0][1]?.body)).input[0].content[0].text
    expect(JSON.parse(text).motion).toEqual(status==='repair'?[{name:'hero',stationary:true}]:[])
    if(status==='repair')expect(result.issues[0]).toContain('replay left;right;a')
  })
  it('captures actual action ticks without leaking scripts or credentials, and counts usage once',async()=>{
    expect(checkProject(project)).toEqual([])
    const onUsage=vi.fn(),send=answer(passed),quickAction=vi.fn<VisualBrowser['quickAction']>(async()=>jpeg())
    const report=await reviewVisuals({...fixture,browser:{quickAction},send,onUsage})
    expect(report).toMatchObject({status:'passed',frames:3,ticks:[0,20,40],providerAttempted:true,browserMs:853})
    expect(report.summary).toContain('0, 20, 40')
    expect(quickAction).toHaveBeenCalledTimes(1)
    const [operation,request]=quickAction.mock.calls[0]
    expect(operation).toBe('screenshot')
    expect(request.cacheTTL).toBe(0)
    expect(request.viewport).toEqual({width:640,height:1080,deviceScaleFactor:1})
    expect(request).not.toHaveProperty('url')
    expect(request.html).toContain("default-src 'none'")
    for(const secret of [fixture.intent,fixture.key,project.memory,project.scripts[1].source,'</script><script>alert(1)']){
      expect(request.html.includes(secret)).toBe(false)
    }
    const json=request.html.match(/id="frames" type="application\/json">(.+?)<\/script>/)![1]
    const scene=JSON.parse(json)
    expect(scene.frames.map((f:{commands:{args:unknown[]}[]})=>f.commands.at(-1)!.args[1])).toEqual([200,220,240])
    expect(scene.frames[0].commands.at(-1).args[0]).toBe('</script><script>alert(1)</script>')
    const [url,init]=send.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/responses')
    const body=JSON.parse(String(init?.body))
    expect(body.store).toBe(false)
    expect(body.input[0].content[1]).toMatchObject({type:'input_image',detail:'high',image_url:'data:image/jpeg;base64,'+btoa(String.fromCharCode(...bytes(1080)))})
    expect(body.input[0].content[0].text).toContain(fixture.intent)
    expect(onUsage).toHaveBeenCalledExactlyOnceWith({inputTokens:343,cachedTokens:30,outputTokens:21})
    expect(JSON.stringify(report)).not.toContain('image')
  })

  it('grounds model observations in the replay without leaking code or trusting labels',async()=>{
    const candidate:CreativeProject={...project,format:'3d',scripts:[...project.scripts.slice(0,2),
      {id:'draw',source:"model('rabbit',0,0,0,1,'#ffffff');model('wolf',1,0,0,1,'#444444');text('robot',220,20,20,'#ffffff');"}]}
    const send=answer(passed)
    await reviewVisuals({...fixture,project:candidate,browser,send,onUsage:vi.fn()})
    const body=JSON.parse(String(send.mock.calls[0][1]?.body))
    const text=body.input[0].content[0].text
    expect(JSON.parse(text).sampledModels).toEqual(['rabbit','wolf'])
    expect(text).not.toContain('robot')
    expect(text).not.toContain(candidate.scripts[2].source)
  })

  it('follows an existing winning route for a composed game',()=>{
    const evidence=replay(pearlbound)
    expect(evidence.frames.at(-1)?.status).toBe('won')
    expect(evidence.frames).toHaveLength(3)
  })

  it('returns observed defects with their exact tick and a fixed repair suggestion',async()=>{
    const send=answer({status:'repair',summary:'Text spills over the edge.',issues:[
      {code:'clipping',frame:2,observation:'The timer is cut off on the right.'},
    ]})
    const report=await reviewVisuals({...fixture,send,browser})
    expect(report.status).toBe('repair')
    expect(report.issues).toEqual(['Tick 20. The timer is cut off on the right. Keep important game elements inside the viewport.'])
  })

  it.each([
    {status:'repair',summary:'No defects.',issues:[]},
    {status:'repair',summary:'Bad location.',issues:[{code:'camera',frame:3,observation:'Cropped.'}]},
    {status:'repair',summary:'Bad category.',issues:[{code:'invented',frame:1,observation:'Cropped.'}]},
    {status:'repair',summary:'Bad data.',issues:[{code:'mismatch',frame:1,observation:'<script>'}]},
    {status:'passed',summary:'Bad data.',issues:[{code:'mismatch',frame:1,observation:'Cropped.'}]},
    {status:'passed',summary:'',issues:[]},
    {status:'unverified',summary:'Unsure.',issues:[]},
  ])('never accepts unconfirmed or malformed review evidence %#',async reply=>{
    const onUsage=vi.fn()
    const result=await reviewVisuals({...fixture,actions:'a',browser,send:answer(reply),onUsage})
    expect(result).toMatchObject({status:'unverified',ticks:[0,1],issues:[],providerAttempted:true})
    expect(onUsage).toHaveBeenCalledTimes(1)
  })

  it('does not issue requests for unsupported, invalid, overlong or timed out replays',async()=>{
    const quickAction=vi.fn(async()=>jpeg()),send=answer(passed)
    const options={...fixture,browser:{quickAction},send}
    for(const changes of [
      {browser:undefined},{project:{...project,format:undefined}},{actions:'right 601'},{actions:'bad'},{timeoutMs:0},
      {project:{...project,scripts:[{id:'init',source:'invalid'}]}},{key:''},
    ]){
      const result=await reviewVisuals({...options,...changes})
      expect(result).toMatchObject({status:'unverified',frames:0,providerAttempted:false})
      expect(result.reason).toBeTruthy()
    }
    expect(send).not.toHaveBeenCalled()
    expect(quickAction).not.toHaveBeenCalled()
  })

  it('discards non-images, oversized and incomplete captures without making an OpenAI request',async()=>{
    const send=answer(passed)
    for(const response of [
      new Response('unexpected',{status:500}),new Response('not an image'),jpeg(360),
      new Response(new Uint8Array(512*1024+1),{headers:{'Content-Type':'image/jpeg'}}),
      new Response(new Uint8Array([255,216,0,0]),{headers:{'Content-Type':'image/jpeg'}}),
    ]){
      const report=await reviewVisuals({...fixture,browser:{quickAction:async()=>response},send})
      expect(report).toMatchObject({status:'unverified',frames:0,reason:'capture',providerAttempted:false})
    }
    expect(send).not.toHaveBeenCalled()
  })

  it('times out the browser even if its binding never resolves',async()=>{
    const send=answer(passed)
    const report=await reviewVisuals({...fixture,browser:{quickAction:()=>new Promise(()=>{})},timeoutMs:80,send})
    expect(report).toMatchObject({status:'unverified',frames:0,providerAttempted:false})
    expect(send).not.toHaveBeenCalled()
  })

  it('keeps token counts but omits provider payloads, images and user input on a refusal',async()=>{
    const onUsage=vi.fn()
    const reply={status:'completed',usage,output:[{type:'message',content:[{type:'refusal',refusal:'private-refusal'}]}]}
    const result=await reviewVisuals({...fixture,browser,onUsage,send:async()=>Response.json(reply)})
    expect(result).toMatchObject({status:'unverified',frames:3,reason:'provider',providerAttempted:true})
    expect(onUsage).toHaveBeenCalledOnce()
    for(const secret of ['private-refusal',fixture.key,fixture.intent,'base64'])expect(JSON.stringify(result)).not.toContain(secret)
  })
})
