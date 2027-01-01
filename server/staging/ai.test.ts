import { afterEach, expect, test, vi } from 'vitest'
import fixtures from '../../docs/qa/runner-prompts.json'
import settings from '../../src/staging-limits.json'
import { baseConfig } from '../../src/game/engine'
import { checkCourse } from '../../src/game/validator'
import { createWorld, tickWorld, WORLD_SCHEMA } from '../../src/game2d/rules'
import { prepareWorld } from '../openaiWorld'
import { platformSchema } from '../platformer'
import { spaceSample, puzzleSample } from '../../src/game2d/samples'
import { moonlitAdventure } from '../../src/game3d/adventure'
import worker, { readPromptBody, StagingQuota } from './ai'
import { arenaWorld } from '../../src/arena/project'
import { defaultArena } from '../../src/arena/spec'

const url = 'https://ai.internal/api/preview'
const limit = settings.stagingDailyAttempts
const prompt = 'Give the fox a double jump.'
const secret = 'mock-credential'
const example = JSON.stringify({
  supported: true, jumpCount: 2, speed: 'normal', obstacles: 'normal', pointsPerItem: 10, durationSeconds: 60,
})

const base = { config: baseConfig, art: null }
test('Game Director uses a single reservation, bills malformed AI output and rejects invented image evidence',async()=>{
  const {provider,send}=setup()
  const request=JSON.stringify({prompt:'Propune două îmbunătățiri.',base,dimension:'creative',
    chat:{action:'discuss',history:[]},director:{brief:'Keep the jumps',recent:[]}})
  const step={title:'Steady speed',prompt:'Reduce speed.',test:'Run to the first gap.'}
  const review={brief:'Keep jumps.',observations:'One jump.',steps:[step,{...step,title:'Next change'}],visual:''}
  provider.mockImplementationOnce(async()=>edited(review))
  const id=crypto.randomUUID(),result=await send(id,request)
  expect(result.status).toBe(200)
  expect(await result.json()).toMatchObject({review})
  expect(result.headers.get('X-Jotcade-Metering')).toBe(JSON.stringify(metering))
  const body=JSON.parse(String(provider.mock.calls[0][1]!.body))
  expect(JSON.parse(body.input).context.brief).toBe('Keep the jumps')
  expect((await send(id,request)).status).toBe(409)
  expect(provider).toHaveBeenCalledTimes(1)
  provider.mockImplementationOnce(async()=>edited({...review,visual:'I see the game.'}))
  const malformed=await send(crypto.randomUUID(),request)
  expect(malformed.status).toBe(502)
  expect(malformed.headers.get('X-Jotcade-Metering')).toBe(JSON.stringify(metering))
  expect(await malformed.text()).not.toContain('I see the game.')
})
const unchanged = {
  supported: true, jumpCount: null, speed: null, obstacles: null, pointsPerItem: null, durationSeconds: null, scenery: null,
}
const metering = { inputTokens: 500, cachedTokens: 45, outputTokens: 85 }
function edited(patch: object) {
  return Response.json({
    status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(patch) }] }],
    usage: { input_tokens: 500, input_tokens_details: { cached_tokens: 45 }, output_tokens: 85 },
  })
}

function setup() {
  const provider = vi.fn<typeof fetch>(async () => Response.json({
    status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: example }] }],
  }))
  vi.stubGlobal('fetch', provider)
  const db = new Map<string, number>()
  const storage = {
    kv: { get: (key: string) => db.get(key), put: (key: string, value: number) => db.set(key, value) },
    transactionSync<T>(fn: () => T) { return fn() },
  }
  const env = {
    STAGING_TEST_MODE: 'metered',
    OPENAI_API_KEY: secret,
    JOTCADE_PAUSED: 'false',
    PREVIEW_QUOTA: {
      getByName(name: string) {
        expect(name).toBe('staging-global')
        // Recreate the object on every call to exercise persistence beyond an isolate's lifetime.
        return new StagingQuota({ storage }, {STAGING_TEST_MODE:env.STAGING_TEST_MODE})
      },
    },
  }
  const status = () => worker.fetch(new Request(url), env).then(res => res.json())
  const send = (id: string = crypto.randomUUID(), body = JSON.stringify({ prompt }), type = 'application/json') =>
    worker.fetch(new Request(url, {
      method: 'POST', headers: { 'Content-Type': type, 'Idempotency-Key': id }, body,
    }), env)
  return { env, db, provider, status, send }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('native Runner uses a scoped plan, measured controls and a winning replay in the cloud worker',async()=>{
  const {provider,env}=setup()
  const step={title:'Jump',prompt:'Double jump above the rooftops.',acceptance:'Jump twice and reach the finish.',check:'win',roles:['gameplay','qa']}
  const design={title:'Sky',concept:'Jump over gaps',controls:'Space',goal:'Reach finish',format:'2d',audio:'Quiet',
    art:'Rooftops',constraints:[],roles:[{role:'gameplay',brief:'Jump'},{role:'qa',brief:'Win'}],steps:[step]}
  const send=(kind:string,extra={})=>worker.fetch(new Request('https://ai.internal/internal/cloud-build',{
    method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({kind,prompt:'Runner with double jump',engine:'runner',index:0,format:'2d',...extra})
  }),env)
  provider.mockResolvedValueOnce(edited({result:'design',...design}))
  expect(await (await send('design')).json()).toMatchObject({design})
  expect(JSON.parse(String(provider.mock.calls[0][1]?.body)).instructions).toContain('Native 2D')
  provider.mockResolvedValueOnce(edited({...unchanged,jumpCount:2,scenery:'moonlight'}))
  const result=await send('build',{design})
  expect(JSON.parse(result.headers.get('X-Jotcade-Metering')!)).toEqual(metering)
  expect(await result.json()).toMatchObject({candidate:{art:2,config:{jumpCount:2},playtest:{won:true},memory:{format:'2d',verified:expect.any(Array)}}})
  expect((await send('build',{design,engine:'arena'})).status).toBe(400)
  expect(provider).toHaveBeenCalledTimes(2)
})

test('the private worker splits rendering from metered independent checks and reuses the saved game',async()=>{
  const {provider,env}=setup()
  const prompt='Move right along the path and reach the finish.'
  const design={title:'Snow',concept:'Cross the road',format:'2d',controls:'Right',goal:'Reach finish',art:'Winter',audio:'Silent',
    constraints:[],roles:[{role:'gameplay',brief:'Move'},{role:'qa',brief:'Test'}],
    steps:[{title:'Escape',prompt,acceptance:'Reach the finish',check:'win',roles:['gameplay','qa']}],
    mechanics:[{quote:'Move right',control:'right',rule:'Move along the path',effect:'increase',field:'s.x'}]}
  const send=(kind:string,data={})=>worker.fetch(new Request('https://ai.internal/internal/cloud-build',{
    method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({kind,prompt,design,index:0,format:'auto',inferredPlan:true,...data})
  }),env)
  const logic={result:'project',format:'2d',title:'Snow',objective:'Move right to win',memory:'',
    init:['s.x=300;'],update:[],modules:[],composition:{remove:[],
      systems:[{id:'walk',label:'Move',dependsOn:[],update:['if(i.right)s.x+=4;if(s.x>=520)win();']}],
      tests:[{actions:['right 55'],field:'won',op:'eq',value:1}]}}
  const view={result:'project',format:'2d',draw:["circle(s.x,275,40,'#ffffff');"]}
  const review={goal:'win',checks:[{requirement:'Motion',status:'matched',evidence:'Crossed.',covers:[1]}],
    problems:[],tests:[],experiments:[{id:1,actions:'right 5',comparison:'wait 5'}]}
  for(const reply of [logic,view,review])provider.mockImplementationOnce(async()=>edited(reply))
  expect((await send('verify')).status).toBe(400)
  const receipt=await send('build',{preview:true})
  const data=await receipt.json() as {candidate:{config:object}}
  expect(data).toMatchObject({candidate:{provisional:true,playtest:{status:'partial'}}})
  expect(JSON.parse(receipt.headers.get('X-Jotcade-Metering')!)).toMatchObject({inputTokens:1000,outputTokens:170})
  expect(provider).toHaveBeenCalledTimes(2)
  const tested=await send('verify',{base:data.candidate.config})
  expect(await tested.json()).toMatchObject({candidate:{config:data.candidate.config,playtest:{won:true}}})
  expect(JSON.parse(tested.headers.get('X-Jotcade-Metering')!)).toEqual(metering)
  expect(provider).toHaveBeenCalledTimes(3)
})

test('cloud only flags a confirmed gameplay failure for rebuilding and never reuses a paid ticket',async()=>{
  const {provider,env}=setup()
  const design={title:'Launch',concept:'Launch the ship',controls:'Space',goal:'Reach orbit',format:'2d',audio:'Silent',
    art:'Sky',constraints:[],roles:[{role:'gameplay',brief:'Launch'},{role:'qa',brief:'Test'}],
    steps:[{title:'Flight',prompt:'Space launches the ship.',acceptance:'Press Space to win.',check:'win',roles:['gameplay','qa']}]}
  const idle={result:'project',format:'2d',title:'Launch',objective:'Press Space to win',memory:'',
    init:['s.reward=100;'],draw:["circle(500,200,80,'#ffcc00');"],update:[],modules:[],
    composition:{systems:[{id:'finish',label:'Flight',dependsOn:[],update:['if(i.pressA&&s.reward<0)s.reward=5; if(tick>=35)win();']}],
      tests:[{actions:['a','wait 34'],field:'won',op:'eq',value:1}],remove:[]}}
  const review={checks:[{requirement:'Win',status:'matched',evidence:'Reached orbit.'}],problems:[],tests:[]}
  const request=(id:string,extra={})=>worker.fetch(new Request('https://ai.internal/internal/cloud-build',{
    method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':id},
    body:JSON.stringify({kind:'build',prompt:'Press Space to win.',design,index:0,format:'2d',...extra})
  }),env)
  const {draw,...logic}=idle
  const {result,format,init,composition,update,modules}=logic
  for(const reply of [logic,{result,format,draw},review,{result,format,init,composition,update,modules}])
    provider.mockImplementationOnce(async()=>edited(reply))
  const id=crypto.randomUUID()
  const failed=await request(id)
  expect(failed.status).toBe(422)
  expect(await failed.json()).toMatchObject({diagnosis:'gameplay',rebuild:true,error:expect.stringMatching(/Waiting also reached victory/)})
  expect(JSON.parse(failed.headers.get('X-Jotcade-Metering')!)).toMatchObject({inputTokens:2000,outputTokens:340})
  expect((await request(id)).status).toBe(409)
  const malformed=await request(crypto.randomUUID(),{recovery:' '})
  expect(malformed.status).toBe(400)
  expect(await malformed.json()).not.toHaveProperty('rebuild')
  expect(provider).toHaveBeenCalledTimes(4)
  expect(provider.mock.calls.map(([,init])=>JSON.parse(String(init?.body)).text.format.name))
    .toEqual(['jotcade_rules_v1','jotcade_view_v1','jotcade_review_v1','jotcade_rules_v1'])
})

test.each(['cap','unknown-cost','content_filter','unknown','failure','invalid-review'])(
  'cloud build can retry metered generation limits but cannot authorize a rewrite on invalid review (%s)',async scenario=>{
    const {provider,env}=setup()
    const design={title:'Launch',concept:'Lift off',controls:'Space',goal:'Reach orbit',format:'2d',audio:'Silent',
      art:'Sky',constraints:[],roles:[{role:'gameplay',brief:'Launch'},{role:'qa',brief:'Test'}],
      steps:[{title:'Flight',prompt:'Space launches the ship.',acceptance:'Press Space to win.',check:'win',roles:['gameplay','qa']}]}
    if(scenario==='invalid-review'){
      provider.mockResolvedValueOnce(edited({result:'project',format:'2d',title:'Launch',objective:'Press Space to win',memory:'',
        init:['s.x=10;'],update:[],modules:[],
        composition:{systems:[{id:'finish',label:'Flight',dependsOn:[],update:['if(i.pressA){s.x=100;win();}']}],
          tests:[{actions:['a'],field:'won',op:'eq',value:1}],remove:[]}}))
        .mockResolvedValueOnce(edited({result:'project',format:'2d',draw:["circle(s.x,200,80,'#ffcc00');"]}))
        .mockResolvedValueOnce(edited({checks:[],problems:[],tests:[]}))
    }else provider.mockImplementation(async()=>Response.json({
      status:scenario==='failure'?'failed':'incomplete',
      incomplete_details:scenario==='unknown'?undefined:{reason:scenario==='content_filter'?'content_filter':'max_output_tokens'},
      usage:scenario==='unknown-cost'?undefined:{input_tokens:20,output_tokens:5600},
    }))
    const response=await worker.fetch(new Request('https://ai.internal/internal/cloud-build',{
      method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
      body:JSON.stringify({kind:'build',prompt:'Press Space to win.',design,index:0,format:'2d'})
    }),env)
    const data=await response.json()
    if(scenario==='invalid-review'){
      expect(response.status).toBe(422)
      expect(data).toMatchObject({diagnosis:'evaluator',error:expect.stringMatching(/playtest report/)})
      expect(data).not.toHaveProperty('rebuild')
    }else if(scenario==='cap'){
      expect(response.status).toBe(422)
      expect(data).toMatchObject({diagnosis:'implementation',rebuild:true,error:expect.stringMatching(/output limit/)})
    }else{
      expect(response.status).toBe(502)
      expect(data).not.toHaveProperty('rebuild')
    }
    if(scenario==='cap'){
      expect(data).toHaveProperty('outputLimit',true)
      expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toMatchObject({inputTokens:40,outputTokens:11200})
    }else expect(data).not.toHaveProperty('outputLimit')
    expect(provider).toHaveBeenCalledTimes(scenario==='invalid-review'?3:scenario==='cap'?2:1)
  })

test('production request ceiling is separate from open staging and fails closed',async()=>{
  const db=new Map<string,number>()
  const storage={kv:{get:db.get.bind(db),put:db.set.bind(db)},transactionSync<T>(fn:()=>T){return fn()}}
  const cfg={JOTCADE_ENV:'production',STAGING_TEST_MODE:'open'}
  const request=()=>new Request(url,{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()}})
  expect((await new StagingQuota({storage},cfg).fetch(request())).status).toBe(429)
  const quota=new StagingQuota({storage},{...cfg,AI_DAILY_REQUESTS:'1'})
  expect((await quota.fetch(request())).status).toBe(201)
  expect((await quota.fetch(request())).status).toBe(429)
})

test('Auto routes maze builds, old platform conversions and subsequent FPS edits to one metered structured request each',async()=>{
  const {send,provider}=setup()
  const prompt='Vreau un FPS cu labirint numit Iron Bunker Maze, cu pereți, uși și 3 chei.'
  const plan={result:'maze',title:'Iron Bunker Maze',seed:2317,size:17,keys:3,enemies:4,ammo:48,behavior:'stationary'}
  const build=async(payload:object,patch:object={})=>{
    provider.mockImplementationOnce(async()=>edited({...plan,...patch}))
    const result=await send(crypto.randomUUID(),JSON.stringify(payload))
    expect(result.status).toBe(200)
    expect(result.headers.get('x-jotcade-metering')).toBe(JSON.stringify(metering))
    const body=JSON.parse(String(provider.mock.calls.at(-1)![1]!.body))
    expect(body.text.format.name).toBe('jotcade_maze_v2')
    expect(body.store).toBe(false)
    const {config}=await result.json()
    expect(config.scene3d).toMatchObject({camera:'first',route:'maze'})
    return config
  }
  const initial=await build({mode:'world',prompt})
  expect(initial.scene3d.maze.keys).toBe(3)
  const old=moonlitAdventure()
  old.title='Iron Bunker Maze'
  const chat={action:'build',history:[{role:'user',text:prompt},{role:'assistant',text:'Da, putem.'}]}
  const converted=await build({prompt:'Apply the changes we just discussed.',base:{config:old,art:null},chat})
  expect(converted).toEqual(initial)
  const next=await build({prompt:'Use two keycards',base:{config:initial,art:null}},{keys:2})
  expect(next.scene3d.maze.keys).toBe(2)
  const discussion={action:'build',history:[
    {role:'user',text:'Adaugă inamici care patrulează și mă urmăresc prin labirint.'},
    {role:'assistant',text:'Putem schimba comportamentul celor patru gardieni.'},
  ]}
  const mobile=await build({prompt:'Apply the changes we just discussed.',base:{config:next,art:null},chat:discussion})
  expect(mobile.scene3d.maze).toEqual({...next.scene3d.maze,behavior:'patrol'})
  const unsupported=await send(crypto.randomUUID(),JSON.stringify({mode:'world',prompt:'FPS maze with 7 keys'}))
  expect(unsupported.status).toBe(422)
  expect(unsupported.headers.get('X-Jotcade-Issue')).toBe('maze_options')
  expect(provider).toHaveBeenCalledTimes(4)
})

test('guide offers use the exact playable list, retain recent dialogue and reject extraneous effects',async()=>{
  const {provider,send}=setup()
  const npc={guide:{name:'Nori',role:'Tide keeper',story:'My first boat was a walnut shell.'},stage:6,
    history:Array.from({length:10},(_,i)=>({stage:6,prompt:'p'.repeat(300),reply:'q'.repeat(599)+i,variant:null})),
    current:null,reward:{points:75,coins:4},available:[{variant:3,title:'First signal',objective:'Reach the first flag.'}]}
  const ask=()=>send(crypto.randomUUID(),JSON.stringify({npc,prompt:'I love exploring.'}))
  provider.mockImplementationOnce(async()=>edited({reply:'Find the first flag!',offer:'3'}))
  const response=await ask()
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({reply:'Find the first flag!',variant:3})
  const raw=String(provider.mock.calls[0][1]!.body)
  expect(new TextEncoder().encode(raw).length).toBeLessThanOrEqual(10240)
  const body=JSON.parse(raw)
  expect(body.store).toBe(false)
  expect(body.text.format.schema.properties.offer.enum).toEqual(['none','3'])
  expect(JSON.parse(body.input).history.at(-1)).toEqual(npc.history.at(-1))
  for(const bad of [{reply:'OK',offer:'4'},{reply:'OK',offer:'none',coins:8},{reply:'<link>',offer:'3'}]){
    provider.mockImplementationOnce(async()=>edited(bad))
    const failure=await ask()
    expect(failure.status).toBe(502)
    expect(failure.headers.get('x-jotcade-metering')).toBe(JSON.stringify(metering))
  }
})

test('guide writes original linked quests with numeric targets, rejects unreachable chains and never sets rewards',async()=>{
  const {provider,send,env}=setup()
  env.STAGING_TEST_MODE='open'
  const npc={guide:{name:'Pip',role:'Woodland scout',story:'I watch for fireflies.'},stage:1,
    current:null,reward:{points:50,coins:3},available:[{variant:1,title:'A little light',objective:'Collect 1 coin.'}],
    limits:{coins:16,flag:2,patrol:0,boss:0},history:[{stage:1,prompt:'I love star maps.',reply:'Watch the sky!',variant:null}]}
  const first={title:'Ink',story:'Buy a bottle of starlight.',kind:'coins',goal:2}
  const next={title:'Canvas',story:'Unfurl the star map at the lookout.',kind:'flag',goal:1}
  const last={title:'Constellation',story:'Fill the final stars with golden dots.',kind:'coins',goal:8}
  const chain=[first,next,last]
  const ask=async(value:unknown,offer='none')=>{
    provider.mockImplementationOnce(async()=>edited({reply:'Follow the stars.',offer,chain:value}))
    return send(crypto.randomUUID(),JSON.stringify({npc,prompt:'Can I have a story in three parts?'}))
  }
  const res=await ask(chain)
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({reply:'Follow the stars.',variant:null,chain})
  const body=JSON.parse(String(provider.mock.calls[0][1]!.body))
  expect(body.text.format.name).toBe('jotcade_guide_v2')
  expect(body.text.format.schema.properties.chain.items.properties.kind.enum).toEqual(['coins','flag'])
  expect(JSON.parse(body.input).limits).toEqual(npc.limits)
  expect(JSON.parse(body.input).history).toEqual(npc.history)
  expect(await (await ask([])).json()).toEqual({reply:'Follow the stars.',variant:null})
  expect(await (await ask([last])).json()).toMatchObject({chain:[last]})
  expect((await ask(chain,'1')).status).toBe(502)
  for(const invalid of [[last,first],[first,first],[...chain,last],null,...[
    {kind:'boss',goal:1},{kind:'patrol',goal:1},{kind:'flag',goal:3},{kind:'wallet'},
    {goal:0},{goal:17},{goal:1.2},{coins:100},{title:' '},{title:'a'.repeat(49)},
    {story:'<script>'},{story:'https://example.com'},{story:'a'.repeat(121)},
  ].map(p=>[{...first,...p}])]){
    const response=await ask(invalid)
    expect(response.status).toBe(502)
    expect(response.headers.get('x-jotcade-metering')).toBe(JSON.stringify(metering))
  }
})

test('no key and an emergency pause both disable generation, even with a valid request', async () => {
  const api = setup()
  api.env.JOTCADE_PAUSED = 'true'
  expect(await api.status()).toEqual({ enabled: false, remaining: 0 })
  expect((await api.send()).status).toBe(503)
  api.env.JOTCADE_PAUSED = 'false'
  api.env.OPENAI_API_KEY = ''
  expect(await api.status()).toEqual({ enabled: false, remaining: 0 })
  expect((await api.send()).status).toBe(503)
  expect(api.provider).not.toHaveBeenCalled()
  expect(api.db.size).toBe(0)
})

test('validates the endpoint, request ID, content type and bounded prompt before reserving', async () => {
  const api = setup()
  expect((await worker.fetch(new Request(url + '?ignored=1'), api.env)).status).toBe(404)
  expect((await worker.fetch(new Request(url, { method: 'PUT' }), api.env)).status).toBe(405)
  expect((await api.send('bad-id')).status).toBe(400)
  expect((await api.send(undefined, undefined, 'text/plain')).status).toBe(415)
  expect((await api.send(undefined, 'x'.repeat(4097))).status).toBe(413)
  for (const body of ['{', 'null', '{"prompt":" "}', JSON.stringify({ prompt: 'x'.repeat(501) }),
    JSON.stringify({ prompt, model: 'other' })]) {
    expect((await api.send(undefined, body)).status).toBe(400)
  }
  expect(await api.status()).toEqual({ enabled: true, painter: true, remaining: limit })
  expect(api.provider).not.toHaveBeenCalled()
  expect(api.db.size).toBe(0)
})

test('one concurrent submission wins, returns the verified config and stores no content', async () => {
  const api = setup()
  const id = crypto.randomUUID()
  const replies = await Promise.all([api.send(id), api.send(id.toUpperCase())])
  expect(replies.map(reply => reply.status).sort()).toEqual([200, 409])
  expect(await replies.find(reply => reply.ok)!.json()).toEqual({ config: { ...baseConfig, jumpCount: 2 }, remaining: limit - 1 })
  expect(api.provider).toHaveBeenCalledOnce()
  const rows = JSON.stringify([...api.db])
  expect(rows).not.toContain(secret)
  expect(rows).not.toContain(prompt)
})

test('open staging keeps recording beyond the shared cap, protects duplicates and can return to metered mode', async()=>{
  const api=setup()
  api.env.STAGING_TEST_MODE='open'
  const key='day:'+new Date().toISOString().slice(0,10)
  api.db.set(key,limit)
  const id=crypto.randomUUID()
  expect((await api.send(id)).status).toBe(200)
  expect((await api.send(id)).status).toBe(409)
  expect(api.db.get(key)).toBe(limit+1)
  api.env.JOTCADE_PAUSED='true'
  expect((await api.send()).status).toBe(503)
  api.env.JOTCADE_PAUSED='false'
  api.env.STAGING_TEST_MODE='metered'
  expect(await api.status()).toEqual({enabled:true,painter:true,remaining:0})
  expect((await api.send()).headers.get('X-Jotcade-Issue')).toBe('quota')
  expect(api.provider).toHaveBeenCalledOnce()
})

test('all creators share 30 UTC attempts, and request IDs remain spent after midnight', async () => {
  vi.setSystemTime(new Date('2026-04-01T23:59:59Z'))
  const api = setup()
  const id = crypto.randomUUID()
  expect((await api.send(id)).status).toBe(200)
  const replies = await Promise.all(Array.from({ length: limit - 1 + 5 }, () => api.send()))
  expect(replies.filter(reply => reply.ok)).toHaveLength(limit - 1)
  expect(replies.filter(reply => reply.status === 429)).toHaveLength(5)
  expect(await api.status()).toEqual({ enabled: true, painter: true, remaining: 0 })
  vi.setSystemTime(new Date('2026-04-02T00:00:00Z'))
  expect((await api.send(id)).status).toBe(409)
  expect(await api.status()).toEqual({ enabled: true, painter: true, remaining: limit })
  expect(api.provider).toHaveBeenCalledTimes(limit)
  expect((await api.send()).status).toBe(200)
})

test('a persisted day at the previous cap gains exactly ten attempts without resetting request IDs', async () => {
  vi.setSystemTime(new Date('2026-04-01T12:00:00Z'))
  const api = setup()
  const id = crypto.randomUUID()
  api.db.set('day:2026-04-01', 20)
  api.db.set('used:' + id, 1)
  expect(await api.status()).toEqual({ enabled: true, painter: true, remaining: 10 })
  expect((await api.send(id)).status).toBe(409)
  const replies = await Promise.all(Array.from({ length: 11 }, () => api.send()))
  expect(replies.filter(reply => reply.ok)).toHaveLength(10)
  expect(replies.filter(reply => reply.status === 429)).toHaveLength(1)
  expect(api.provider).toHaveBeenCalledTimes(10)
  expect(await api.status()).toEqual({ enabled: true, painter: true, remaining: 0 })
})

test('timeout and provider errors stay redacted, charged once, and never automatically retry', async () => {
  const api = setup()
  api.provider.mockRejectedValueOnce(new Error(secret)).mockResolvedValueOnce(new Response(secret, { status: 429 }))
  for (const code of [502, 429]) {
    const id = crypto.randomUUID()
    const result = await api.send(id)
    expect(result.status).toBe(code)
    expect(await result.text()).not.toContain(secret)
    expect((await api.send(id)).status).toBe(409)
  }
  expect(api.provider).toHaveBeenCalledTimes(2)
  expect(await api.status()).toEqual({ enabled: true, painter: true, remaining: limit - 2 })
})

test('a storage outage blocks paid requests', async () => {
  const api = setup()
  api.env.PREVIEW_QUOTA.getByName = () => { throw new Error(secret) }
  const response = await api.send()
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain(secret)
  expect(api.provider).not.toHaveBeenCalled()
})

test('rejects invalid edit envelopes and unbounded settings before reserving a request', async () => {
  const api = setup()
  for (const body of [
    { prompt, projectId: crypto.randomUUID(), version: 1 }, { prompt, base, key: secret },
    ...[null, false, {}, [], { config: baseConfig }, { ...base, title: 'Private' },
      ...[-1, 0.1, 4, '2', true, []].map(art => ({ ...base, art })),
      ...[{ seed: -1 }, { jumpCount: 3 }, { extra: 1 }, { script: secret }]
        .map(changes => ({ ...base, config: { ...baseConfig, ...changes } })),
    ].map(base => ({ prompt, base })),
  ]) {
    const result = await api.send(undefined, JSON.stringify(body))
    expect(result.status).toBe(400)
    expect(result.headers.has('X-Jotcade-Metering')).toBe(false)
  }
  expect(api.provider).not.toHaveBeenCalled()
  expect(api.db.size).toBe(0)
})

// Exercise the actual edit envelope and nullable patch parser. These mocked
// responses test merging and playability, independently of live model quality.
test.each(fixtures.edit)('applies the $id runner edit to its base and meters it once', async item => {
  const api = setup()
  const id = crypto.randomUUID()
  const body = JSON.stringify({ prompt: item.prompt, base })
  api.provider.mockResolvedValueOnce(edited({ ...unchanged, ...item.expect }))
  const result = await api.send(id, body)
  expect(result.status).toBe(200)
  expect(await result.json()).toEqual({ config: { ...fixtures.base, ...item.expect }, art: null, remaining: limit - 1 })
  expect(JSON.parse(result.headers.get('X-Jotcade-Metering')!)).toEqual(metering)
  expect((await api.send(id, body)).status).toBe(409)
  expect((await api.send(id)).status).toBe(409)
  expect(await api.status()).toEqual({ enabled: true, painter: true, remaining: limit - 1 })
  expect(api.provider).toHaveBeenCalledOnce()
})

test('uses the saved settings for relative edits without exposing the seed or other private data', async () => {
  const api = setup()
  const config = { ...baseConfig, durationSeconds: 90, pointsPerItem: 5, seed: 1234567, speed: 'slow', obstacles: 'sparse' }
  const edit = 'Cut the time in half, double the points and set the background to night.'
  const body = JSON.stringify({ prompt: '  ' + edit + '   ', base: { config, art: 0 } })
  api.provider.mockResolvedValueOnce(edited({ ...unchanged, durationSeconds: 45, pointsPerItem: 10, scenery: 'moonlight' }))
  const response = await api.send(undefined, body)
  const expected = { ...config, durationSeconds: 45, pointsPerItem: 10 } as typeof baseConfig
  expect(await response.json()).toEqual({ config: expected, art: 2, remaining: limit - 1 })
  expect(checkCourse(expected).ok).toBe(true)
  const [url, init] = api.provider.mock.calls[0]
  expect(url).toBe('https://api.openai.com/v1/responses')
  expect(init).toMatchObject({ method: 'POST', redirect: 'manual' })
  const payload = JSON.parse(String(init!.body))
  expect(payload).toMatchObject({
    store: false, input: edit, model: 'gpt-5.4-mini', max_output_tokens: 192,
    text: { format: { name: 'rooftop_runner_edit_v1', strict: true, type: 'json_schema', schema: {
      additionalProperties: false, required: Object.keys(unchanged),
      properties: { durationSeconds: { type: ['integer', 'null'], enum: [30, 45, 60, 90, 120, null] } },
    } } },
  })
  for (const field of ['"durationSeconds":90', '"pointsPerItem":5', '"scenery":"coast"', '"speed":"slow"']) {
    expect(payload.instructions).toContain(field)
  }
  expect(payload.instructions).not.toContain(edit)
  expect(init!.body).not.toContain(secret)
  expect(init!.body).not.toContain('1234567')
  expect(JSON.stringify([...api.db])).not.toContain(edit)
})

test('distinguishes keeping scenery from switching to sunset and supports combined edits', async () => {
  const api = setup()
  const settings = { ...baseConfig, seed: 100, durationSeconds: 30 }
  const request = (name: string) => JSON.stringify({ prompt: name, base: { config: settings, art: 1 } })
  api.provider.mockResolvedValueOnce(edited({ ...unchanged, jumpCount: 2 }))
  expect(await (await api.send(undefined, request(prompt))).json()).toEqual({
    config: { ...settings, jumpCount: 2 }, art: 1, remaining: limit - 1,
  })
  api.provider.mockResolvedValueOnce(edited({ ...unchanged, scenery: 'sunset' }))
  expect(await (await api.send(undefined, request('Switch to sunset.'))).json()).toEqual({
    config: settings, art: null, remaining: limit - 2,
  })
  api.provider.mockResolvedValueOnce(edited({ ...unchanged, jumpCount: 2, speed: 'fast', scenery: 'moonlight' }))
  expect(await (await api.send(undefined, request('Make it harder, add double jump and switch to night.'))).json())
    .toEqual({ config: { ...settings, jumpCount: 2, speed: 'fast' }, art: 2, remaining: limit - 3 })
})

test('declines unchanged or unsupported edits and rejects malformed or overbroad patches, preserving metering', async () => {
  const api = setup()
  const { speed: _, ...incomplete } = unchanged
  for (const [patch, status] of [
    [unchanged, 422], [{ ...unchanged, speed: 'normal', scenery: 'sunset' }, 422],
    [{ ...unchanged, supported: false }, 422], [{ ...unchanged, durationSeconds: 999 }, 502],
    [{ ...unchanged, scenery: 'alien' }, 502], [{ ...unchanged, jumpCount: '2' }, 502],
    [{ ...unchanged, jumpCount: 2, seed: 1 }, 502], [{ ...incomplete, script: secret }, 502],
  ] as const) {
    api.provider.mockResolvedValueOnce(edited(patch))
    const result = await api.send(undefined, JSON.stringify({ prompt, base }))
    expect(result.status).toBe(status)
    expect(JSON.parse(result.headers.get('X-Jotcade-Metering')!)).toEqual(metering)
    const reply = await result.json()
    expect(reply).not.toHaveProperty('config')
    expect(JSON.stringify(reply)).not.toContain(secret)
  }
  expect(await api.status()).toEqual({ enabled: true, painter: true, remaining: limit - 8 })
})

test('from-scratch instructions demonstrate a complete, winnable game and leave edit context separate',()=>{
  const prompt='Joc cu o navă și trei stele'
  const request=JSON.parse(prepareWorld(prompt).body)
  expect(request.instructions).not.toContain(prompt)
  expect(request.input).toBe(prompt)
  const {game}=JSON.parse(request.instructions.split('\n').at(-1))
  const world=createWorld(game)
  for(const [button,ticks] of [[2,35],[4,23],[2,37],[8,46],[2,31],[4,23]]){
    for(let i=0;i<ticks;i++)tickWorld(world,button)
  }
  expect(world.status).toBe('won')
  expect(world.score).toBe(2)
  expect(JSON.parse(prepareWorld(prompt,spaceSample).body).instructions).not.toContain(game.title)
})

test.each([['arcade',spaceSample],['puzzle',puzzleSample]] as const)(
  'creates a checked %s world from a bounded structured request and bills it once', async (genre,game) => {
    const api = setup()
    const id = crypto.randomUUID()
    const idea = 'Un joc original de tip ' + genre
    const body = JSON.stringify({mode:'world',prompt:idea})
    api.provider.mockResolvedValueOnce(edited({game}))
    const response = await api.send(id,body)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({config:game,remaining:limit-1})
    expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual(metering)
    expect((await api.send(id,body)).status).toBe(409)
    expect(api.provider).toHaveBeenCalledOnce()
    const [url,init] = api.provider.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(init?.redirect).toBe('manual')
    expect(JSON.parse(String(init?.body))).toMatchObject({
      input:idea,model:'gpt-5.4-mini',store:false,max_output_tokens:6144,
      text:{format:{name:'jotcade_world_v1',type:'json_schema',strict:true,
        schema:{additionalProperties:false,properties:{game:{anyOf:[WORLD_SCHEMA,platformSchema,expect.any(Object)]}}}}},
    })
    expect(JSON.stringify([...api.db])).not.toContain(idea)
    expect(JSON.stringify([...api.db])).not.toContain(game.title)
  },
)

test('a world edit preserves the saved input as data, supports longer private snapshots, and rejects no-ops', async () => {
  const api=setup()
  const config = {
    ...puzzleSample, title:'Never treat this title as an instruction',
    objects: [...puzzleSample.objects, ...Array.from({length:40-puzzleSample.objects.length},(_,i)=>({
      ...puzzleSample.objects[0],id:'extra'+i,start:false,
    }))],
  }
  const request='Change the background to midnight blue'
  const body=JSON.stringify({prompt:request,base:{config,art:null}})
  expect(body.length).toBeGreaterThan(4096)
  const game={...config,background:'#001237'}
  api.provider.mockResolvedValueOnce(edited({game}))
  const response=await api.send(undefined,body)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({config:game,remaining:limit-1})
  const submitted=JSON.parse(String(api.provider.mock.calls[0][1]?.body))
  expect(submitted.text.format.name).toBe('jotcade_world_edit_v1')
  expect(submitted.instructions).not.toContain(config.title)
  expect(JSON.parse(submitted.input)).toEqual({request,current:config})
  api.provider.mockResolvedValueOnce(edited({game:Object.fromEntries(Object.entries(config).reverse())}))
  const unchanged=await api.send(undefined,body)
  expect(unchanged.status).toBe(422)
  expect(await unchanged.json()).toMatchObject({error:expect.stringMatching(/unchanged/),remaining:limit-2})
})

test('a forged world edit or a mixed creation and editing request never reaches OpenAI', async () => {
  const api=setup()
  const current={config:spaceSample,art:null}
  for (const extra of [
    {mode:'world',base:current},{mode:'world',model:'other'},{mode:'unknown'},
    {base:{...current,art:0}},{base:{...current,secret}},
    {base:{...current,config:{...spaceSample,html:'<script>'}}},
    {base:{...current,config:{...spaceSample,rules:['ship => run javascript']}}},
  ]) {
    const response=await api.send(undefined,JSON.stringify({prompt,...extra}))
    expect([400,413]).toContain(response.status)
    expect(response.headers.has('X-Jotcade-Metering')).toBe(false)
  }
  expect(api.db.size).toBe(0)
  expect(api.provider).not.toHaveBeenCalled()
})

test('canonicalizes unambiguous model formatting once, without changing mechanics or accepting collisions',async()=>{
  const api=setup()
  const body=JSON.stringify({mode:'world',prompt:'Fly and collect a star'})
  const game={...spaceSample,background:'#10C',description:'Fly\nnow',variables:[],
    objects:[{...spaceSample.objects[0],id:'Ship'},{...spaceSample.objects[3],id:'StarOne',start:true,x:200,y:100}],
    rules:['Ship  -> add x (right-left)*6; add y (down-up)*6; clamp','Ship touch StarOne => add score 1; destroy other','Ship if score>=1 => win']}
  api.provider.mockResolvedValueOnce(edited({game}))
  const response=await api.send(undefined,body)
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({config:{background:'#1100CC',description:'Fly now',
    objects:[{id:'ship'},{id:'starone'}],rules:['ship => add x (right-left)*6; add y (down-up)*6; clamp',
      'ship touch starone => add score 1; destroy other','ship if score>=1 => win']}})
  expect(api.provider).toHaveBeenCalledOnce()
  for(const invalid of [{...game,objects:[...game.objects,{...game.objects[0],id:'ship'}]},
    {...game,objects:[...game.objects,{...game.objects[0],id:'x',script:'anything'}]},
    {...game,rules:[...game.rules,'Ship => execute something']}]){
    api.provider.mockResolvedValueOnce(edited({game:invalid}))
    expect((await api.send(undefined,body)).status).toBe(422)
  }
})

test('an upstream failure with zero tokens gives a safe error and cannot retry or charge a second attempt',async()=>{
  const api=setup()
  const id=crypto.randomUUID()
  const body=JSON.stringify({mode:'world',prompt:'Collect three stars'})
  api.provider.mockResolvedValueOnce(Response.json({status:'failed',error:{message:secret},usage:{input_tokens:0,output_tokens:0}}))
  const response=await api.send(id,body)
  expect(response.status).toBe(502)
  expect(await response.json()).toEqual({error:'OpenAI could not complete this generation. Your draft is unchanged.',remaining:limit-1})
  expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual({inputTokens:0,cachedTokens:0,outputTokens:0})
  expect((await api.send(id,body)).status).toBe(409)
  expect(api.provider).toHaveBeenCalledOnce()
})

test('a failed rule exposes its position and a safe diagnostic without leaking source or retrying',async()=>{
  const api=setup()
  const body=JSON.stringify({mode:'world',prompt:'Collect three stars'})
  const game={...spaceSample,rules:['ship => add x right','ship touch missing => destroy other; '+secret]}
  api.provider.mockResolvedValueOnce(edited({game}))
  const response=await api.send(undefined,body)
  expect(response.status).toBe(422)
  expect(await response.json()).toEqual({
    error:'Could not build this game. Rule 2. Reference to an unknown object type.',remaining:limit-1,
  })
  expect(api.provider).toHaveBeenCalledOnce()
})

test('invalid game rules, refusal categories and incomplete responses expose no generated fragments', async () => {
  const api=setup()
  const body=JSON.stringify({mode:'world',prompt:'Make an original game'})
  for(const item of [
    {game:'unsupported'},{game:'rights'},{game:'unsafe'},{game:null},
    {game:{...spaceSample,objects:[]}},
    // Syntactically valid, but the game ends on frame one for every player.
    {game:{...spaceSample,rules:['ship => add x right; lose']}},
    {game:{...spaceSample,rules:['ship => '+secret]}},
    {game:{...spaceSample,code:secret}},
    {game:spaceSample,external:[secret]},
  ]) {
    api.provider.mockResolvedValueOnce(edited(item))
    const response=await api.send(undefined,body)
    expect(response.status).toBe(422)
    expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual(metering)
    const result=await response.json()
    expect(result).not.toHaveProperty('config')
    expect(JSON.stringify(result)).not.toContain(secret)
  }
  api.provider.mockResolvedValueOnce(Response.json({status:'incomplete',output:[],usage:{input_tokens:711,output_tokens:6144}}))
  const incomplete=await api.send(undefined,body)
  expect(incomplete.status).toBe(502)
  expect(JSON.parse(incomplete.headers.get('X-Jotcade-Metering')!)).toMatchObject({inputTokens:711,outputTokens:6144})
  expect(api.provider).toHaveBeenCalledTimes(10)
})

const history = [
  { role: 'user', text: 'Vreau un joc cu o navă și drone.' },
  { role: 'assistant', text: 'Putem începe cu trei vieți.' },
]
const chat = { action: 'discuss', history }
const build = { action: 'build', history }

test('Studio can tell validation, rate, timeout and content errors apart without raw provider text',async()=>{
  const api=setup()
  const request=JSON.stringify({mode:'world',prompt,chat:build})
  for (const [code, response] of [
    ['rights',edited({game:'rights'})], ['unsafe',edited({game:'unsafe'})],
    ['unsupported',edited({game:'unsupported'})], ['rules',edited({game:{code:secret}})],
    ['playtest',edited({game:{...spaceSample,rules:['ship => add x right; lose']}})],
    ['incomplete',Response.json({status:'incomplete'})], ['rate',new Response(secret,{status:429})],
    ['provider',new Response(secret,{status:401})],
  ] as const) {
    api.provider.mockResolvedValueOnce(response)
    const result=await api.send(undefined,request)
    expect(result.ok).toBe(false)
    expect(result.headers.get('X-Jotcade-Issue')).toBe(code)
    expect(await result.text()).not.toContain(secret)
  }
  api.provider.mockRejectedValueOnce(new DOMException(secret,'TimeoutError'))
  expect((await api.send(undefined,request)).headers.get('X-Jotcade-Issue')).toBe('timeout')
  expect(api.provider).toHaveBeenCalledTimes(9)
})

test('discussion uses plain text in the user language and meters a duplicate request once', async () => {
  const api = setup()
  const question = 'Cum aș putea face primul nivel mai ușor?'
  const reply = 'Poți încetini dronele în primele 15 secunde.'
  const body = JSON.stringify({ prompt: question, chat: { ...chat, history: [...history, { role:'user', text:question }] } })
  const id = crypto.randomUUID()
  api.provider.mockResolvedValueOnce(edited({ reply }))
  const responses = await Promise.all([api.send(id, body), api.send(id.toUpperCase(), body)])
  expect(responses.map(result => result.status).sort()).toEqual([200, 409])
  const response = responses.find(result => result.ok)!
  expect(await response.json()).toEqual({ reply, remaining: limit - 1 })
  expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual(metering)
  expect(api.provider).toHaveBeenCalledOnce()
  const payload = JSON.parse(String(api.provider.mock.calls[0][1]?.body))
  expect(payload).toMatchObject({
    store:false, model:'gpt-5.4-mini', max_output_tokens:720,
    text:{ format:{ name:'jotcade_discuss_v1', strict:true, type:'json_schema',
      schema:{ required:['reply','suggestions'], additionalProperties:false, properties:{reply:{type:'string'},
        suggestions:{type:'array',maxItems:3,items:{required:['label','prompt'],additionalProperties:false}}} } } },
  })
  expect(payload).not.toHaveProperty('tools')
  expect(payload.instructions).toContain('language of the latest request')
  expect(payload.instructions).not.toContain(question)
  expect(payload.instructions).not.toContain(history[0].text)
  expect(JSON.parse(payload.input)).toEqual({ history, request:question })
  for (const text of [question, reply, history[0].text]) expect(JSON.stringify([...api.db])).not.toContain(text)
})

test('the bill of a quick arena change holds both questions, and the answer says what was left out', async () => {
  const api=setup(),current={config:arenaWorld({...defaultArena(),teamSize:2},'Arena'),art:null}
  const wishes=[{want:'poison for Flint',in:'weaponPowers',heroes:['flint']},{want:'talking animals',in:'unavailable',heroes:[]}]
  const answer={supported:true,weather:'rain',heroes:[],items:[],terrain:[],wishes}
  api.provider.mockResolvedValueOnce(edited(answer)).mockResolvedValueOnce(edited({...answer,heroes:[{id:'flint',attackEffect:'poison'}]}))
  const result=await api.send(undefined,JSON.stringify({prompt:'Poison for Flint, rain and talking animals',
    base:current,dimension:'creative',chat:{action:'build',history:[]}}))
  expect(result.status).toBe(200)
  const {config,playtest}=await result.json()
  expect(config.arena).toMatchObject({weather:'rain',customHeroes:[{id:'flint',attack:{effect:'poison'}}]})
  expect(playtest.checks.at(-1)).toMatchObject({requirement:'talking animals',evidence:'The battle engine cannot do this yet.'})
  expect(api.provider).toHaveBeenCalledTimes(2)
  expect(JSON.parse(result.headers.get('X-Jotcade-Metering')!)).toMatchObject({inputTokens:1000,cachedTokens:90,outputTokens:170})
})

test('a discussion sees only a brief game summary and can use empty history', async () => {
  const api = setup()
  const bases = [
    { config:spaceSample, art:null },
    { config:{...baseConfig,seed:12345678}, art:2 },
  ]
  for (const current of bases) {
    api.provider.mockResolvedValueOnce(edited({ reply:'Try a shorter first round.' }))
    const body = JSON.stringify({ prompt:'Review my game.', chat:{...chat, history:[]}, base:current })
    expect((await api.send(undefined, body)).status).toBe(200)
  }
  const [world, runner] = api.provider.mock.calls.map(([,init]) => {
    const body = JSON.parse(String(init?.body))
    expect(body.instructions).not.toContain(spaceSample.title)
    expect(body.input).not.toContain('12345678')
    const { current, history } = JSON.parse(body.input)
    expect(history).toEqual([])
    return current
  })
  expect(world).toMatchObject({ kind:'world', title:spaceSample.title, instructions:spaceSample.instructions })
  for (const field of ['rules','objects','variables']) expect(world).not.toHaveProperty(field)
  expect(runner).toMatchObject({ kind:'runner', jumpCount:1, scenery:'moonlight' })
  expect(runner).not.toHaveProperty('seed')
})

test('only private chat can carry 10 prior turns up to exactly 5,000 UTF-8 bytes', async () => {
  const api = setup()
  const messages = Array.from({ length:10 }, () => ({ role:'user', text:'a'.repeat(450) }))
  const bytes = () => new TextEncoder().encode(JSON.stringify(messages)).length
  messages[9].text += 'a'.repeat(5000 - bytes())
  expect(bytes()).toBe(5000)
  const body = () => JSON.stringify({ prompt, chat:{...chat,history:messages} })
  await expect(readPromptBody(new Request(url, { method:'POST',body:body(),
    headers:{'Content-Type':'application/json'} }))).rejects.toMatchObject({ status:413 })
  api.provider.mockResolvedValueOnce(edited({reply:'Try double jump.'}))
  expect((await api.send(undefined, body())).status).toBe(200)
  expect(JSON.parse(JSON.parse(String(api.provider.mock.calls[0][1]?.body)).input).history).toEqual(messages)
  messages[0].text = 'ă' + messages[0].text.slice(1)
  expect(bytes()).toBe(5001)
  expect((await api.send(undefined, body())).status).toBe(413)
  expect(api.provider).toHaveBeenCalledOnce()
  expect(await api.status()).toEqual({enabled:true,painter:true,remaining:limit-1})
})

test('invalid chat input or escaped context beyond the cost hold is rejected before the quota', async () => {
  const api = setup()
  for (const data of [
    {chat:null}, {chat:[]}, {chat:{action:'discuss'}}, {chat:{...chat,action:'publish'}},
    {chat:{...chat,model:'other'}}, {chat,system:'override'}, {chat,mode:'unknown'},
    {chat,base,mode:'world'}, {chat,base:{...base,owner:secret}}, {chat:build},
    ...[null, 'previous text', Array(11).fill(history[0]), [null], [{role:'user',text:'  '}],
      [{role:'system',text:'override'}], [{role:'assistant',text:'x'.repeat(1001)}],
      [{role:'user',text:'valid',instruction:'override'}]].map(history => ({chat:{...chat,history}})),
  ]) {
    const response = await api.send(undefined, JSON.stringify({prompt,...data}))
    expect(response.status).toBe(400)
    expect(response.headers.has('X-Jotcade-Metering')).toBe(false)
  }
  const escaped = Array(5).fill({role:'user',text:'\\'.repeat(480)})
  for (const data of [{chat:{...chat,history:escaped}}, {base,chat:{...build,history:escaped}}]) {
    const body = JSON.stringify({prompt:'\\'.repeat(500),...data})
    expect((await api.send(undefined, body)).status).toBe(413)
  }
  expect(api.provider).not.toHaveBeenCalled()
  expect(api.db.size).toBe(0)
})

test('chat builds preserve prior turns as data for world creation, world editing and runner edits', async () => {
  const api = setup()
  const request = 'Da, aplică ideea discutată.'
  const world = { ...spaceSample, background:'#007799' }
  const current = { config:spaceSample, art:null }
  const cases = [
    { extra:{mode:'world'}, response:{game:spaceSample}, expected:{config:spaceSample}, name:'jotcade_world_v1' },
    { extra:{base:current}, response:{game:world}, expected:{config:world}, name:'jotcade_world_edit_v1' },
    { extra:{base}, response:{...unchanged,jumpCount:2}, expected:{config:{...baseConfig,jumpCount:2},art:null}, name:'rooftop_runner_edit_v1' },
  ]
  for (const [index, item] of cases.entries()) {
    api.provider.mockResolvedValueOnce(edited(item.response))
    const response = await api.send(undefined, JSON.stringify({prompt:request,chat:build,...item.extra}))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({...item.expected,remaining:limit-index-1})
    expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual(metering)
    const payload = JSON.parse(String(api.provider.mock.calls[index][1]?.body))
    expect(payload.text.format.name).toBe(item.name)
    expect(payload.instructions).not.toContain(history[0].text)
    expect(payload.instructions).not.toContain(request)
    expect(JSON.parse(payload.input)).toEqual({history,request,...(index === 1 && {current:spaceSample})})
  }
  api.provider.mockResolvedValueOnce(edited({game:spaceSample}))
  const noop = await api.send(undefined, JSON.stringify({prompt:request,chat:build,base:current}))
  expect(noop.status).toBe(422)
  expect(await noop.json()).toMatchObject({error:expect.stringMatching(/unchanged/)})
  expect(api.provider).toHaveBeenCalledTimes(4)
})

test('discussion never forwards invalid replies, markup or generated games and never retries', async () => {
  const api = setup()
  const body = JSON.stringify({prompt,chat})
  for (const response of [
    {game:spaceSample}, {reply:'   '}, {reply:123}, {reply:'a'.repeat(1001)},
    {reply:'<script>'+secret+'</script>'}, {reply:'https://example.invalid/'+secret},
    {reply:'\x60\x60\x60js\nalert(1)\n\x60\x60\x60'}, {reply:'Done',config:secret},
  ]) {
    const id = crypto.randomUUID()
    api.provider.mockResolvedValueOnce(edited(response))
    const result = await api.send(id, body)
    expect(result.status).toBe(502)
    expect(JSON.parse(result.headers.get('X-Jotcade-Metering')!)).toEqual(metering)
    expect(await result.json()).toEqual({error:'No chat reply received. Check OpenAI usage before trying again.',remaining:expect.any(Number)})
    expect((await api.send(id, body)).status).toBe(409)
  }
  expect(api.provider).toHaveBeenCalledTimes(8)
})
