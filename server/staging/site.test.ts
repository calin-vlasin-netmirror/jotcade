import { createHash } from 'node:crypto'
import { expect, test, vi } from 'vitest'
import site from './site'
import { bunkerScene, mazeAdventure } from '../../src/game3d/adventure'

const origin = 'https://staging.jotcade.com'
const credentials = 'jotcade:mock-password'
test('parallel review rejects cross-origin, anonymous, unscoped or remote frame requests',async()=>{
  const {env}=setup()
  const request=(role:number,frame:string,authorization=auth,source=origin)=>site.fetch(new Request(origin+'/api/team/review',{
    method:'POST',headers:{authorization,origin:source,'content-type':'application/json'},
    body:JSON.stringify({role,frame,projectId:crypto.randomUUID(),version:1,prompt:'Inspect the light.'})
  }),env)
  const jpeg='data:image/jpeg;base64,/9j/'+('a'.repeat(160))
  expect((await request(3,jpeg,auth,'https://foreign.invalid')).status).toBe(403)
  expect((await request(3,jpeg,'')).status).toBe(401)
  expect((await request(6,jpeg)).status).toBe(400)
  expect((await request(3,'https://untrusted.invalid/test.jpg')).status).toBe(400)
  expect((await request(3,jpeg+'a'.repeat(129*1024))).status).toBe(400)
})
const auth = 'Basic ' + btoa(credentials)
test('Game Director rejects forged context, foreign origins, unauthenticated access and remote frames before reservation',async()=>{
  const {env,generate}=setup()
  const send=(patch:object,source=origin,authorization=auth)=>site.fetch(new Request(origin+'/api/director',{
    method:'POST',headers:{origin:source,authorization,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({projectId:crypto.randomUUID(),version:1,prompt:'Review this game',...patch}),
  }),env)
  for(const patch of [{frame:'https://example.com/game.jpg'},{role:3},{prompt:'a'.repeat(1201)},{brief:'untrusted'},
    {base:{}},{recent:[]},{plan:[]},{designBrief:'fake'},{frame:'data:image/png;base64,abc'},
    {playerResults:{starts:42}},{insightRelease:0},{insightRelease:true},{insightRelease:{release:1}}])
    expect((await send(patch)).status).toBe(400)
  expect((await send({},'https://example.org')).status).toBe(403)
  expect((await send({},origin,'')).status).toBe(401)
  expect(generate).not.toHaveBeenCalled()
})
test('Director shares only opted-in lab totals and declines a stale release before billing',async()=>{
  const paths:string[]=[],sent:Record<string,unknown>[]=[]
  const projectId=crypto.randomUUID()
  const env={...setup().env,STUDIO:{getByName:()=>({fetch:async(req:Request)=>{
    const path=new URL(req.url).pathname
    paths.push(path)
    if(path==='/api/games/insights'){
      expect(await req.json()).toEqual({action:'lab',project:projectId})
      return Response.json({release:4,groups:[{release:4,device:'touch',arm:'A',starts:20,verified:16,wins:3,seconds:160}],
        spots:[{stage:2,cell:33,losses:5}],retention:{guests:1}})
    }
    return Response.json(path==='/internal/reserve'?{base:{},brief:'Keep jumps'}:{usage:{costMicros:1}})
  }})},GENERATOR:{fetch:async(req:Request)=>{
    sent.push((await req.json()).director)
    const step={title:'Speed',prompt:'Reduce speed.',test:'Run.'}
    return Response.json({review:{brief:'Keep jumps',observations:'Speed',steps:[step,{...step,title:'Scoring'}],visual:''}})
  }}}
  const send=(insightRelease?:number)=>site.fetch(new Request(origin+'/api/director',{
    method:'POST',headers:{origin,authorization:auth,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({projectId,version:1,prompt:'Make it better',insightRelease}),
  }),env)
  expect((await send(3)).status).toBe(409)
  expect(paths.splice(0)).toEqual(['/api/games/insights'])
  expect((await send()).status).toBe(200)
  expect(paths.splice(0)).toEqual(['/internal/reserve','/internal/settle'])
  expect(sent[0]).not.toHaveProperty('playerResults')
  expect((await send(4)).status).toBe(200)
  expect(paths).toEqual(['/api/games/insights','/internal/reserve','/internal/settle'])
  expect(sent[1].playerResults).toEqual({release:4,starts:20,verified:16,wins:3,averageVerifiedSeconds:10,
    frequentLoss:{stage:2,losses:5,horizontalPercent:[30,40]}})
})
function setup(expiry = Date.now() + 60000) {
  const assets = vi.fn(async (req: Request) => new Response(req.url))
  const generate = vi.fn(async (req: Request) => Response.json({ method: req.method }))
  const env = {
    STUDIO: { getByName: () => ({ fetch: async () => Response.json({username:'alice'}) }) },
    ASSETS: { fetch: assets }, GENERATOR: { fetch: generate },
    STAGING_LOGIN: JSON.stringify({ expiresAt: expiry, digest: createHash('sha256').update(credentials).digest('hex') }),
  }
  const get = (path: string, authorization = auth) =>
    site.fetch(new Request(origin + path, { headers: { authorization } }), env)
  return { env, assets, generate, get }
}

test('the remix playground is a static page behind the existing staging gate',async()=>{
  const {get,generate}=setup()
  expect((await get('/try','')).status).toBe(401)
  expect(await (await get('/try')).text()).toBe(origin+'/index.html')
  expect((await get('/try/extra')).status).toBe(404)
  expect(generate).not.toHaveBeenCalled()
})

test('creator funds and admin refund endpoints require staging access and same origin', async () => {
  const {env}=setup()
  for(const p of ['games/connect','games/payouts','games/refund','admin/refund']){
    const request=(authorization:string,source:string)=>site.fetch(new Request(origin+'/api/'+p,{
      method:'POST',headers:{authorization,origin:source,'content-type':'application/json'},body:'{}'}),env)
    expect((await request('',origin)).status).toBe(401)
    expect((await request(auth,'https://example.org')).status).toBe(403)
  }
})

test('only game embeds permit framing and creator checkout is private', async () => {
  const {get,env}=setup()
  const embed=await get('/embed/rooftop-rush','')
  expect(embed.status).toBe(200)
  expect(embed.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'self' https:")
  for(const path of ['/play/rooftop-rush','/explore','/dashboard','/studio','/my-games','/embed/u/private']){
    expect((await get(path,'')).headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
  }
  const submit=(path:string)=>site.fetch(new Request(origin+path,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:'{}'}),env)
  expect((await submit('/api/creator/plans')).status).toBe(401)
  expect((await submit('/api/billing/studio-webhook')).status).toBe(404)
  expect((await submit('/api/games/remix')).status).toBe(401)
})

test('authentication covers the creator interface, account, games and AI APIs', async () => {
  const { get, env, assets, generate } = setup()
  for (const path of ['/', '/api/preview', '/api/login', '/api/session', '/api/games', '/my-games',
    '/studio','/studio/new','/studio/'+crypto.randomUUID(),'/api/studio-chat/'+crypto.randomUUID()]) {
    for (const value of ['', 'Basic xxx', 'Basic ' + btoa('guest:mock-password')]) {
      const r = await get(path, value)
      expect(r.status).toBe(401)
      expect(r.headers.get('cache-control')).toContain('no-store')
      expect(r.headers.get('www-authenticate')).toMatch(/^Basic/)
    }
  }
  for (const url of ['http://staging.jotcade.com/', 'https://other.example/']) {
    expect((await site.fetch(new Request(url, { headers: { authorization: auth } }), env)).status).toBe(404)
  }
  expect(assets).not.toHaveBeenCalled()
  expect(generate).not.toHaveBeenCalled()
})

test('Frostveil demo stays playable for guests even when the private staging password expires', async () => {
  const {get,assets,generate}=setup(Date.now()-100)
  for(const path of ['/play/frostveil','/play/frostveil/']){
    const page=await get(path,'')
    expect(page.status).toBe(200)
    expect(page.headers.has('www-authenticate')).toBe(false)
    expect(page.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
    expect(await page.text()).toBe(origin+'/index.html')
  }
  for(const path of ['/assets/Frostveil-A1.js','/assets/Frostveil-A1.css','/assets/cover-A1.png','/assets/cover-A1.webp','/assets/strike-A1.wav']){
    const file=await get(path,'')
    expect(file.status).toBe(200)
    expect(await file.text()).toBe(origin+path)
  }
  expect(assets).toHaveBeenCalledTimes(7)
  expect(generate).not.toHaveBeenCalled()
})

test('Studio simulation workers cannot connect to APIs or fetch scripts',async()=>{
  const {get}=setup()
  for(const type of ['free','lab','creative','balance','simulation']){
    const r=await get('/assets/'+type+'.worker-Ab_35.js','')
    expect(r.status).toBe(200)
    expect(r.headers.get('content-security-policy')).toMatch(/connect-src 'none'.*script-src 'none'/)
  }
})

test('Frostveil preview opens behind the staging gate and serves the built image and sound files', async () => {
  const {get,assets,generate}=setup()
  for(const path of ['/frostveil','/frostveil/']){
    expect((await get(path,'')).status).toBe(401)
    const response=await get(path)
    expect(await response.text()).toBe(origin+'/index.html')
    expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
  }
  for(const path of ['/assets/portraits-f75.webp','/assets/strike-A1.aac']){
    expect(await (await get(path,'')).text()).toBe(origin+path)
  }
  for(const path of ['/frostveil/other','/assets/strike-A1.dat','/assets/private/cover.png','/cover.png']){
    expect((await get(path)).status).toBe(404)
  }
  expect(assets).toHaveBeenCalledTimes(4)
  for(const [request] of assets.mock.calls)expect(request.headers.has('authorization')).toBe(false)
  expect(generate).not.toHaveBeenCalled()
})

test('guest routes never challenge a player or ask the AI service for a game', async () => {
  const { get, generate } = setup(Date.now()-100)
  for (const path of ['/explore', '/play/rooftop-rush', '/play/u/'+'a'.repeat(32), '/art/fox.webp','/assets/index.js','/api/explore']) {
    const response = await get(path, '')
    expect(response.status).toBe(200)
    expect(response.headers.has('www-authenticate')).toBe(false)
  }
  expect(generate).not.toHaveBeenCalled()
})

test('public creator albums pass only a bounded handle to the guest catalog',async()=>{
  const {env}=setup(Date.now()-100)
  const fetch=vi.fn(async (_req:Request)=>Response.json({games:[]}))
  const scoped={...env,STUDIO:{getByName:()=>({fetch})}}
  const request=(path:string,method='GET')=>site.fetch(new Request(origin+'/api/explore/'+path,{
    method,headers:{Origin:origin,Cookie:'private-cookie',Authorization:'Basic something'},
  }),scoped)
  const res=await request('fox_123')
  expect(res.status).toBe(200)
  expect(res.headers.get('X-Robots-Tag')).toContain('noindex')
  const sent=fetch.mock.calls[0][0]
  expect(sent.url).toBe('https://studio.internal/api/explore/fox_123')
  expect(sent.headers.has('Cookie')).toBe(false)
  expect(sent.headers.has('Authorization')).toBe(false)
  for(const path of ['ab','did/not','bad%2Fname','a'.repeat(25),'fox_123?q=foo'])expect((await request(path)).status).not.toBe(200)
  expect((await request('fox_123','POST')).status).not.toBe(200)
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('NPC conversations require private staging access and same-origin POST without a Basic challenge for guests',async()=>{
  const {env,generate}=setup()
  const post=(authorization:string,source=origin)=>site.fetch(new Request(origin+'/api/npc',{
    method:'POST',headers:{authorization,origin:source,'content-type':'application/json'},body:'{}',
  }),env)
  for(const res of [await post(''),await post(auth,'https://other.example')]){
    expect(res.status).toBe(403)
    expect(res.headers.has('www-authenticate')).toBe(false)
    expect(res.headers.get('cache-control')).toContain('no-store')
  }
  expect(generate).not.toHaveBeenCalled()
})

test('public player sessions require same-origin writes for saves, accounts, ratings and issues',async()=>{
  const {env,get,generate}=setup(Date.now()-1)
  const forward=vi.fn(async (request:Request)=>Response.json({path:new URL(request.url).pathname}))
  const siteEnv={...env,STUDIO:{getByName:()=>({fetch:forward})}}
  for (const path of ['/api/player/login','/api/player/signup','/api/player/logout','/api/player/account/delete',
    '/api/player/progress/rooftop-rush','/api/player/progress/u/'+'a'.repeat(32),
    ...['','/start','/finish','/claim','/issue'].map(suffix=>'/api/reviews/rooftop-rush'+suffix)]){
    const post=(source:string)=>site.fetch(new Request(origin+path,{
      method:'POST',body:'{}',headers:{origin:source,'content-type':'application/json',cookie:'player=fixture'},
    }),siteEnv)
    expect((await post('https://invalid.example')).status).toBe(403)
    const response=await post(origin)
    expect(response.status).toBe(200)
    expect(response.headers.has('www-authenticate')).toBe(false)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(forward.mock.calls.at(-1)?.[0].headers.get('cookie')).toBe('player=fixture')
  }
  expect(forward).toHaveBeenCalledTimes(11)
  for (const path of ['/api/reviews/u/'+'a'.repeat(32), '/api/reviews/rooftop-rush/admin',
    '/api/reviews/rooftop-rush?preview=true']) {
    expect((await get(path,'')).status).toBe(404)
  }
  for(const path of ['/api/player/admin','/api/player/preview','/api/player/games','/api/player/login?bypass=1',
    '/api/games/'+crypto.randomUUID()+'/releases','/api/games/'+crypto.randomUUID()+'/rollback']){
    expect((await get(path,'')).status).toBe(401)
  }
  expect(generate).not.toHaveBeenCalled()
})

test('expires and fails closed with missing credentials, malformed secrets or partial Access settings', async () => {
  expect((await setup(Date.now() - 10).get('/')).status).toBe(401)
  const { env } = setup()
  for (const changes of [{ STAGING_LOGIN: '' }, { STAGING_LOGIN: 'oops' },
    { ACCESS_AUD: 'test' }, { ACCESS_TEAM: 'test' }, { ACCESS_TEAM: 'test', ACCESS_AUD: 'test' }]) {
    const response = await site.fetch(new Request(origin, {
      headers: { authorization: auth, 'Cf-Access-Jwt-Assertion': 'bad-assertion' },
    }), { ...env, ...changes })
    expect([401, 403]).toContain(response.status)
  }
  expect(env.ASSETS.fetch).not.toHaveBeenCalled()
})

test('serves only known application paths and asset types without forwarding credentials', async () => {
  const { get, assets } = setup()
  for (const path of ['/', '/studio', '/studio/new', '/explore', '/play/rooftop-rush']) {
    expect(await (await get(path)).text()).toBe(origin + '/index.html')
  }
  for (const path of ['/assets/index-A1.js', '/assets/l.woff2', '/art/fox.webp', '/jotcade.svg']) {
    expect(await (await get(path)).text()).toBe(origin + path)
  }
  for (const path of ['/api/preview?x=1', '/.dev.vars', '/.dev.vars.staging-login.txt', '/assets/config.js.map']) {
    expect((await get(path)).status).toBe(404)
  }
  for (const [request] of assets.mock.calls) expect(request.headers.get('authorization')).toBeNull()
})

test('Studio rejects client history, mismatched projects and ambiguous chat actions before accounting', async () => {
  const {env,generate}=setup()
  const thread=crypto.randomUUID()
  const chat={thread,action:'discuss',after:0}
  const prompt='Which controls should I use?'
  for (const extra of [
    {chat:false},{chat:{}},{chat:{...chat,after:1}},{chat:{...chat,after:-2}},
    {chat:{...chat,action:'edit'}},{chat:{...chat,thread:'not-a-uuid'}},
    {chat:{...chat,history:[]}},{chat,history:[]},{chat,mode:'world'},
    {chat:{...chat,action:'build'}},{chat,projectId:crypto.randomUUID(),version:1},
    {chat,projectId:thread,version:1,mode:'world'},{chat,projectId:thread},
    {chat,prompt:'a'.repeat(501)},{chat,prompt:' '},
  ]) {
    const response=await site.fetch(new Request(origin+'/api/preview',{
      method:'POST',headers:{authorization:auth,origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
      body:JSON.stringify({prompt,...extra}),
    }),env)
    expect(response.status).toBe(400)
  }
  expect(generate).not.toHaveBeenCalled()
})

test('only same-origin paid actions can reach the private service, with no session headers', async () => {
  const { env, generate } = setup()
  const post = (source: string) => site.fetch(new Request(origin + '/api/preview', {
    method: 'POST', body: '{"prompt":"test"}',
    headers: { authorization: auth, origin: source, cookie: 'guest=test',
      'Content-Type': 'application/json', 'Idempotency-Key': 'abc', 'Cf-Access-Jwt-Assertion': 'ignored' },
  }), env)
  for (const source of ['', 'null', 'https://jotcade.com']) expect((await post(source)).status).toBe(403)
  expect(generate).not.toHaveBeenCalled()
  expect((await post(origin)).status).toBe(200)
  const request = generate.mock.calls[0][0]
  expect(request.url).toBe('https://ai.internal/api/preview')
  expect(Object.fromEntries(request.headers)).toEqual({ 'content-type': 'application/json', 'idempotency-key': 'abc' })
  expect(await request.json()).toEqual({ prompt: 'test' })
})

test('Studio accepts only a saved version and never forwards user-supplied model, billing or draft data', async () => {
  const {env,generate}=setup()
  const prompt='Double the value of coins.'
  const request={prompt,projectId:crypto.randomUUID(),version:1}
  for (const body of [
    {prompt,base:{}}, {prompt,config:{}}, {prompt,model:'other'}, {...request,usage:{}}, {...request,art:null},
    {...request,projectId:'missing'}, {...request,version:0}, {...request,version:'2'}, {...request,version:1.5},
    {prompt,version:1}, {prompt,projectId:request.projectId}, {...request,prompt:' '.repeat(30)},
  ]) {
    const response=await site.fetch(new Request(origin+'/api/preview',{
      method:'POST',headers:{authorization:auth,origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
      body:JSON.stringify(body),
    }),env)
    expect(response.status).toBe(400)
  }
  expect(generate).not.toHaveBeenCalled()
})

test('Studio explains tagged AI failures without exposing service errors or misreporting shared requests',async()=>{
  const {env}=setup()
  const usage={inputTokens:1000,cachedTokens:200,outputTokens:100}
  const secret='PRIVATE_PROVIDER_ERROR'
  const cases:[string|null,number,RegExp,boolean][]=[
    ['rights',422,/original characters.*exact copies/,true],
    ['unsafe',422,/suitable for players/,true],
    ['unsupported',422,/single-player 2D/,true],
      ['maze_options',422,/first-person bunker maze/,true],
    ['declined',422,/declined/,true],
    ['rules',422,/generated rules/,true],
    ['playtest',422,/playtest/,true],
    ['no_change',422,/unchanged/,true],
    ['painter',422,/Paint heroes, above the preview/,true],
    ['unavailable',422,/battle engine cannot do this yet/,true],
    ['roster_full',422,/up to ten new or changed heroes/,true],
    ['incomplete',502,/incomplete/,true],
    ['format',502,/could not read/,true],
    ['rate',429,/AI service reached/,true],
    ['timeout',502,/too long/,true],
    ['provider',502,/AI service could not/,true],
    ['quota',429,/midnight UTC/,false],
    ['context',413,/too large/,false],
    ['paused',503,/disabled/,false],
    ['duplicate',409,/already submitted/,false],
    ['constructor',502,/Studio could not/,false],
    [secret,502,/Studio could not/,false],
    [null,429,/Studio could not/,false],
  ]
  for (const [issue,status,hint,billed] of cases) {
    const id=crypto.randomUUID()
    const headers=new Headers()
    if (issue) headers.set('X-Jotcade-Issue',issue)
    if (billed) headers.set('X-Jotcade-Metering',issue==='timeout'?'unknown':JSON.stringify(usage))
    const remaining=issue==='quota'?0:12
    const settle=vi.fn(async(req:Request)=>{
      const body=await req.json()
      expect(body).toMatchObject({id,success:false})
      expect(body).not.toHaveProperty('chat')
      return Response.json({personalRemaining:4,usage:body.usage?.inputTokens ? {...usage,costMicros:1065}:undefined})
    })
    const studio=async(req:Request)=>{
      const path=new URL(req.url).pathname
      if (path==='/internal/settle') return settle(req)
      if (path==='/internal/reserve') return Response.json({chat:{action:'build',history:[]}})
      return Response.json({username:'alice'})
    }
    const generate=vi.fn(async()=>Response.json({error:secret,remaining,reply:secret},{status,headers}))
    const result=await site.fetch(new Request(origin+'/api/preview',{
      method:'POST',headers:{authorization:auth,origin,'Content-Type':'application/json','Idempotency-Key':id},
      body:JSON.stringify({mode:'world',prompt:'Un joc original de un minut',chat:{thread:crypto.randomUUID(),action:'build',after:0}}),
    }),{...env,STUDIO:{getByName:()=>({fetch:studio})},GENERATOR:{fetch:generate}})
    expect(result.status).toBe(status)
    expect(result.headers.has('X-Jotcade-Issue')).toBe(false)
    expect(result.headers.has('X-Jotcade-Metering')).toBe(false)
    const data=await result.json()
    expect(data.code).toBe(!issue || issue===secret || issue==='constructor'?'unknown':issue)
    expect(data).toMatchObject({personalRemaining:4,remaining})
    expect(data.error).toMatch(hint)
    expect(data.error.length).toBeLessThanOrEqual(300)
    expect(data.error).toContain('No generation credit used.')
    expect(data.error.includes('One shared request used.')).toBe(billed)
    if(issue!=='quota') expect(data.error).not.toContain('midnight UTC')
    expect(JSON.stringify(data)).not.toContain(secret)
    if (billed && issue!=='timeout') expect(data.receipt).toEqual({tokens:1100,costMicros:1065})
    expect(generate).toHaveBeenCalledOnce()
    expect(settle).toHaveBeenCalledOnce()
  }
})

test('Creative build failures distinguish the first FPS version from edits without exposing validator input',async()=>{
  const {env}=setup()
  const secret='PRIVATEMAP987'
  const cases:[unknown,string,RegExp][]=[
    [secret,'project',/map and one objective/],
    [null,'project',/map and one objective/],
    ['No path to exit '+secret+' even with doors open','exit_path',/exit is unreachable/],
    ['Game ends at spawn before the player can act','early_end',/before the player could act/],
    ['The player starts inside a wall or a solid object. Move the spawn to a clear floor cell.','spawn',/starting point/],
    ['Move '+secret+' onto a floor cell in bunker','placement',/walkable area/],
    ['Invalid object color on '+secret+'. Use #RRGGBB.','appearance',/material, color or object/],
    ['Use one valid environment per map','environment',/environment/],
    ['Invalid text list','scene_files',/scene data/],
    ['Invalid simulation state','simulation',/invalid game state/],
    ['Cannot save undefined state at '+secret,'runtime_state',/explicit starting values/],
    ['Game resources: '+secret,'runtime_capacity',/fewer repeated objects/],
    ['Game ends before the player can act','early_end',/before the player could act/],
    ['Too many linked Creative events','linked_events',/events triggered/],
    ['Playtest behavior mismatch.','playtest_behavior',/controls/],
    ['Playtest behavior mismatch. interaction|won|left 29|Observed 0 (expected = 1).|late|29','playtest_interaction',/One tick late/],
    ['Playtest behavior mismatch. interaction|score|left 29|Observed 0 (expected = 1).|won|29','playtest_interaction',/Tick 29 .won/],
    ['Playtest behavior mismatch. interaction|won|a;wait;a;b;up 30|Observed 0 (expected = 1).','playtest_interaction',/a → wait → a → b → up 30.*victory = 1, got 0/],
    ['Playtest behavior mismatch. interaction|counter|a+b|Missing numeric or boolean value (expected >= 4).','playtest_interaction',/counter at least 4, got missing/],
    ['Playtest behavior mismatch. interaction|won|'+secret+'|Observed 0 (expected = 1).','playtest_interaction',/A simulated action/],
    ['Playtest behavior mismatch. interaction|counter|a|'+secret,'playtest_interaction',/A simulated action/],
    ['Check model argument color: '+secret,'drawing_model_color',/drawing command/],
  ]
  for(const editing of [false,true])for(const [error,diagnostic,hint] of cases){
    const thread=crypto.randomUUID()
    const settle=vi.fn(async(req:Request)=>{
      expect(await req.json()).toMatchObject({success:false,usage:{inputTokens:6}})
      return Response.json({personalRemaining:4})
    })
    const studio=async(req:Request)=>{
      const path=new URL(req.url).pathname
      if(path==='/internal/settle')return settle(req)
      if(path==='/internal/reserve')return Response.json({chat:{action:'build',history:[]},...(editing&&{base:{config:mazeAdventure()}})})
      return Response.json({username:'alice'})
    }
    const provider=async()=>Response.json({error,reply:secret,remaining:5},{
      status:422,headers:{'X-Jotcade-Issue':'rules','X-Jotcade-Metering':'{"inputTokens":6,"outputTokens":2,"cachedTokens":0}'},
    })
    const response=await site.fetch(new Request(origin+'/api/preview',{
      method:'POST',headers:{authorization:auth,origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
      body:JSON.stringify({prompt:'Creează un FPS cu labirint și un singur obiectiv.',dimension:'creative',format:'fps',
        chat:{thread,action:'build',after:0},...(editing?{projectId:thread,version:1}:{mode:'world'})}),
    }),{...env,STUDIO:{getByName:()=>({fetch:studio})},GENERATOR:{fetch:provider}})
    expect(response.status).toBe(422)
    const data=await response.json()
    expect(data).toMatchObject({code:'rules',diagnostic,remaining:5,personalRemaining:4})
    expect(JSON.stringify(data)).not.toContain(secret)
    expect(data.error.length).toBeLessThanOrEqual(300)
    expect(data.error).toContain('No generation credit used. One shared request used.')
    expect(data.error).toContain(editing?'Your saved draft is unchanged.':'No game was saved.')
    if(!editing)expect(data.error).not.toMatch(/current game|saved draft/i)
    expect(data.error).not.toMatch(/[<>]/)
    expect(data.error).toMatch(editing&&diagnostic==='project'?/one change at a time/:hint)
    expect(settle).toHaveBeenCalledOnce()
  }
})

test('Studio describes verified guard behavior and ignores extra model replies',async()=>{
  const {env}=setup()
  const projectId=crypto.randomUUID()
  const user='Make my guards chase the player.'
  const base={config:mazeAdventure(),art:null}
  const config=mazeAdventure({...bunkerScene,maze:{...bunkerScene.maze!,behavior:'patrol'}})
  let reply=''
  const studio=async(req:Request)=>{
    const path=new URL(req.url).pathname
    if(path==='/internal/reserve')return Response.json({base,chat:{action:'build',history:[{role:'user',text:user}]}})
    if(path==='/internal/settle'){
      const data=await req.json()
      expect(data.success).toBe(true)
      reply=data.reply
      return Response.json({personalRemaining:4})
    }
    return Response.json({username:'alice'})
  }
  const generate=async()=>Response.json({config,remaining:9,reply:'Foiled! These guards can see through walls.'})
  const result=await site.fetch(new Request(origin+'/api/preview',{
    method:'POST',headers:{authorization:auth,origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({projectId,version:1,prompt:'Apply the changes we just discussed.',chat:{thread:projectId,action:'build',after:2}}),
  }),{...env,STUDIO:{getByName:()=>({fetch:studio})},GENERATOR:{fetch:generate}})
  expect(result.status).toBe(200)
  expect(reply).toContain('4 patrolling guards')
  expect(reply).toContain('chase you on sight')
  expect(reply).not.toContain('through walls')
})

test('admin and public preview metadata expose test mode only for the exact server binding',async()=>{
  const {env}=setup()
  for(const mode of [undefined,'true','Open','open ','open']) {
    const configured={...env,STAGING_TEST_MODE:mode,
      GENERATOR:{fetch:async()=>Response.json({enabled:true,remaining:22,unlimited:true})}}
    const get=(path:string)=>site.fetch(new Request(origin+path,{
      headers:{authorization:auth,'X-Staging-Test-Mode':'open'},
    }),configured)
    const preview=await (await get('/api/preview')).json()
    const admin=await (await get('/api/admin')).json()
    expect(preview.unlimited).toBe(mode==='open'?true:undefined)
    expect(admin.provider.unlimited).toBe(mode==='open'?true:undefined)
    if (mode==='open') expect(preview.personalRemaining).toBe(20)
    expect(admin.provider).toMatchObject({available:true,enabled:true,remaining:22})
  }
})
test('browsers keep files with a content name and ask again for everything else',async()=>{
  const {env}=setup(),served=(status:number,type:string)=>({...env,ASSETS:{fetch:async()=>new Response('x',{status,headers:{'Content-Type':type}})}}) as unknown as typeof env
  const cache=async(path:string,status=200,type='application/octet-stream')=>(await site.fetch(new Request(origin+path,{headers:{authorization:auth}}),served(status,type))).headers.get('Cache-Control')
  for(const path of ['/models/knight-0a1b2c3d.jcm','/assets/index-Bx_9-a1Z.js'])expect(await cache(path)).toBe('private, max-age=31536000, immutable')
  // A missing file or a page in its place must not stay in the browser.
  expect(await cache('/models/knight-0a1b2c3d.jcm',404)).toContain('no-store')
  expect(await cache('/assets/index-Bx_9-a1Z.js',200,'text/html; charset=utf-8')).toContain('no-store')
  for(const path of ['/explore','/jotcade.svg','/art/hero.webp'])expect(await cache(path)).toContain('no-store')
})
