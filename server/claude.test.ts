import {expect,it,vi} from 'vitest'
import {transformJSONSchema} from '@anthropic-ai/sdk/lib/transform-json-schema'
import {allowTime,claudeRoute,withClaude} from './claude'
import {requestStructured,structuredBody} from './openai'
import {modelCost} from './staging/modelRates'
import {prepareCreative} from './creative'
import {componentPlan} from './creativeComponents'
import {designGame} from './director/design'

const schema={type:'object',properties:{title:{type:'string',maxLength:40},lives:{type:'integer',minimum:1,maximum:9}},
  required:['title','lives'],additionalProperties:false}
const body=structuredBody({name:'fixture',schema,instructions:'Build a game.',input:'{"request":"Pong"}',maxOutput:1000})
const usage={input_tokens:900,cache_read_input_tokens:0,cache_creation_input_tokens:0,output_tokens:0}
function stream(text:string,{stop='end_turn',model='claude-opus-5-6',output=530,thinking=400,iterations,cut=false}:
  {stop?:string;model?:string;output?:number;thinking?:number;iterations?:object[];cut?:boolean}={}){
  const events:object[]=[
    {type:'message_start',message:{id:'msg_1',type:'message',role:'assistant',model,content:[],stop_reason:null,stop_sequence:null,usage}},
    {type:'content_block_start',index:0,content_block:{type:'text',text:''}},
    {type:'content_block_delta',index:0,delta:{type:'text_delta',text}},
  ]
  if(!cut)events.push({type:'content_block_stop',index:0},
    {type:'message_delta',delta:{stop_reason:stop,stop_sequence:null},usage:{...usage,output_tokens:output,output_tokens_details:{thinking_tokens:thinking},iterations}},
    {type:'message_stop'})
  return new Response(events.map(e=>'event: '+(e as {type:string}).type+'\ndata: '+JSON.stringify(e)+'\n\n').join(''),
    {headers:{'Content-Type':'text/event-stream'}})
}
const openai=()=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"title":"Backup","lives":3}'}]}],
  usage:{input_tokens:700,output_tokens:90,input_tokens_details:{cached_tokens:0}}})
function network(...claude:(()=>Response|Promise<Response>)[]){
  const calls:{url:string;init:RequestInit;body:Record<string,any>}[]=[]
  const send=(async(url:string|URL|Request,init?:RequestInit)=>{
    calls.push({url:String(url),init:init!,body:JSON.parse(String(init!.body))})
    if(String(url).includes('openai.com'))return openai()
    const next=claude.shift()
    if(!next)throw Error('Unexpected Claude request')
    return next()
  }) as typeof fetch
  return {send,calls}
}

it('sends a complex build to Opus with the schema, effort and room to think',async()=>{
  const {send,calls}=network(()=>stream('{"title":"Pong","lives":3}'))
  const route=withClaude(send,'fixture-key','complex',true),report=vi.fn()
  expect(await requestStructured(body,60_000,'openai-key',route,report)).toEqual({title:'Pong',lives:3})
  expect(calls).toHaveLength(1)
  const [{url,init,body:sent}]=calls
  expect(url).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/)
  expect(JSON.stringify([...new Headers(init.headers)])).not.toContain('openai-key')
  // 1,000 tokens of code, counted by Claude, with room for a complex game and for reasoning.
  expect(sent).toMatchObject({model:'claude-opus-5-6',max_tokens:26_080,stream:true,system:'Build a game.',fallbacks:'default',
    messages:[{role:'user',content:'{"request":"Pong"}'}],output_config:{effort:'medium',format:{type:'json_schema'}}})
  // Unsupported limits become guidance. The game validators still enforce them.
  expect(sent.output_config.format.schema.properties.lives).toEqual({type:'integer',description:'{minimum: 1, maximum: 9}'})
  // The build pool counts the answer in its own units. The bill keeps every token.
  expect(report).toHaveBeenCalledWith({inputTokens:900,cachedTokens:0,outputTokens:63})
  expect(claudeRoute(route)!.usage()).toEqual([{model:'claude-opus-5-6',inputTokens:900,cachedTokens:0,cacheWriteTokens:0,outputTokens:530}])
})
it.each([['simple',true,'claude-haiku-5-5','medium'],['medium',true,'claude-sonnet-5-6','medium'],['complex',false,'claude-opus-5-6','low']] as const)(
  'maps a %s job to its model',async(tier,background,model,effort)=>{
  const {send,calls}=network(()=>stream('{}',{model}))
  await requestStructured(body,1000,'k',withClaude(send,'fixture-key',tier,background))
  expect(calls[0].body).toMatchObject({model,output_config:{effort}})
  expect('fallbacks' in calls[0].body).toBe(tier!=='simple')
})
it('thinks less when the answer before was cut off, and keeps the hint from OpenAI',async()=>{
  const {send,calls}=network(()=>stream('{}'),()=>Response.json({type:'error',error:{type:'overloaded_error',message:'busy'}},{status:529}))
  const route=withClaude(send,'fixture-key','medium',true),short=JSON.stringify({...JSON.parse(body),compact:true})
  await requestStructured(short,1000,'k',route)
  await requestStructured(short,1000,'k',route)
  expect(calls[0].body.output_config.effort).toBe('low')
  expect(calls.at(-1)!.url).toContain('openai.com')
  expect(calls.at(-1)!.body).not.toHaveProperty('compact')
})
it('falls back to OpenAI when the key is refused, and does not ask again in the same build',async()=>{
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{})
  const {send,calls}=network(()=>Response.json({type:'error',error:{type:'authentication_error',message:'invalid fixture-key'}},{status:401}))
  const route=withClaude(send,'fixture-key','medium',true)
  for(let i=0;i<2;i++)expect(await requestStructured(body,1000,'k',route)).toEqual({title:'Backup',lives:3})
  expect(calls.map(c=>new URL(c.url).hostname)).toEqual(['api.anthropic.com','api.openai.com','api.openai.com'])
  expect(claudeRoute(route)!.usage()).toEqual([{model:'gpt-5.4-mini',inputTokens:1400,cachedTokens:0,cacheWriteTokens:0,outputTokens:180}])
  expect(JSON.stringify(warn.mock.calls)).not.toContain('fixture-key')
  warn.mockRestore()
})
it('records why a request was refused, without the key',async()=>{
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{})
  const {send}=network(()=>Response.json({type:'error',error:{type:'invalid_request_error',message:'Schema is too complex for compilation. fixture-key'}},{status:400}))
  await requestStructured(body,1000,'k',withClaude(send,'fixture-key','simple',true))
  expect(warn.mock.calls[0][1]).toMatchObject({status:400,reason:'Schema is too complex for compilation. '})
  expect(JSON.stringify(warn.mock.calls)).not.toContain('fixture-key')
  warn.mockRestore()
})
it('uses OpenAI for one busy moment and then returns to Claude',async()=>{
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{})
  const {send}=network(()=>Response.json({type:'error',error:{type:'overloaded_error',message:'busy'}},{status:529}),()=>stream('{"title":"Pong","lives":1}'))
  const route=withClaude(send,'fixture-key','medium',true)
  expect(await requestStructured(body,1000,'k',route)).toMatchObject({title:'Backup'})
  expect(await requestStructured(body,1000,'k',route)).toMatchObject({title:'Pong'})
  expect(claudeRoute(route)!.usage().map(u=>u.model)).toEqual(['gpt-5.4-mini','claude-opus-5-6'])
  warn.mockRestore()
})
it('never pays a second provider after an answer has started',async()=>{
  const {send,calls}=network(()=>stream('{"title":"Po',{cut:true}))
  const report=vi.fn()
  await expect(requestStructured(body,1000,'k',withClaude(send,'fixture-key','complex',true),report)).rejects.toThrow('stopped before it finished')
  expect(calls).toHaveLength(1)
  expect(report).not.toHaveBeenCalled()
})
it('reports a timeout without a second request',async()=>{
  const {send,calls}=network(()=>new Promise<Response>(()=>{}))
  const slow=((url:string,init:RequestInit)=>Promise.race([send(url,init),new Promise((_,fail)=>
    init.signal!.addEventListener('abort',()=>fail(init.signal!.reason)))])) as typeof fetch
  await expect(requestStructured(body,40,'k',withClaude(slow,'fixture-key','complex',true))).rejects.toMatchObject({issue:'timeout'})
  expect(calls).toHaveLength(1)
})
it.each([['refusal',{status:422,issue:'declined'}],['max_tokens',{status:502,issue:'incomplete'}],['schema_enforcement_failed',{status:502,issue:'incomplete'}]])(
  'keeps the usage of an answer that ended with %s',async(stop,error)=>{
  const report=vi.fn()
  await expect(requestStructured(body,1000,'k',withClaude(network(()=>stream('{',{stop})).send,'fixture-key','complex',true),report)).rejects.toMatchObject(error)
  expect(report).toHaveBeenCalledOnce()
})
it('sends a request once more when the answer ignored the schema, and reports both',async()=>{
  const {send,calls}=network(()=>stream('{"ti',{stop:'schema_enforcement_failed'}),()=>stream('{"title":"Pong","lives":3}'))
  const route=withClaude(send,'fixture-key','complex',true),report=vi.fn()
  expect(await requestStructured(body,60_000,'k',route,report)).toEqual({title:'Pong',lives:3})
  expect(calls).toHaveLength(2)
  expect(calls[1].body).toEqual(calls[0].body)
  expect(report.mock.calls).toEqual([[{inputTokens:1800,cachedTokens:0,outputTokens:126}]])
  expect(claudeRoute(route)!.usage()).toMatchObject([{inputTokens:1800,outputTokens:1060}])
  // One more try is all. The build queue decides about the rest.
  const again=network(...Array(3).fill(()=>stream('{',{stop:'schema_enforcement_failed'})))
  await expect(requestStructured(body,60_000,'k',withClaude(again.send,'fixture-key','complex',true))).rejects.toMatchObject({issue:'incomplete'})
  expect(again.calls).toHaveLength(2)
  // Without money for another answer the first one explains the stop.
  const poor=network(()=>stream('{',{stop:'schema_enforcement_failed',output:9000}))
  await expect(requestStructured(body,60_000,'k',withClaude(poor.send,'fixture-key','complex',true,{micros:200_000,cost:modelCost}))).rejects.toMatchObject({issue:'incomplete'})
  expect(poor.calls).toHaveLength(1)
})
it('bills every model that worked on a declined request',async()=>{
  const entry=(type:string,model:string,input:number,output:number)=>({type,model,input_tokens:input,output_tokens:output,cache_read_input_tokens:0,cache_creation_input_tokens:0})
  const {send}=network(()=>stream('{"title":"Safe","lives":1}',{model:'claude-opus-4-8',iterations:[
    entry('message','claude-opus-5-6',900,20),entry('fallback_message','claude-opus-4-8',950,530)]}))
  const route=withClaude(send,'fixture-key','complex',true)
  await requestStructured(body,1000,'k',route)
  expect(claudeRoute(route)!.usage()).toMatchObject([{model:'claude-opus-5-6',inputTokens:900,outputTokens:20},{model:'claude-opus-4-8',inputTokens:950,outputTokens:530}])
})
it('gives slower models more time and leaves other transports alone',()=>{
  expect(allowTime(fetch,65_000)).toBe(65_000)
  expect(allowTime(withClaude(fetch,'k','complex',true),65_000)).toBe(390_000)
  // A custom game with several hand-made levels ran out of its 195 seconds with nothing to show for it.
  expect(allowTime(withClaude(fetch,'k','medium',true),115_000)).toBeGreaterThan(360_000)
})
it('restates written limits in the units of the model that reads them',async()=>{
  const wire=JSON.stringify({...JSON.parse(body),instructions:'Stay below 1000 output tokens. Target 500 tokens. Never use 900 tokens as a score.'})
  for(const [tier,text] of [['complex','Stay below 2080 output tokens. Target 1040 tokens. Never use 900 tokens as a score.'],
    ['simple','Stay below 1300 output tokens. Target 650 tokens. Never use 900 tokens as a score.']] as const){
    const {send,calls}=network(()=>stream('{}'))
    await requestStructured(wire,1000,'k',withClaude(send,'fixture-key',tier,true))
    expect(calls[0].body.system).toBe(text)
  }
})
it('converts every schema used to plan and build a game',async()=>{
  const plan=async(input:Parameters<typeof designGame>[0])=>{
    let sent=''
    await designGame(input,'k',(async(_:unknown,init:RequestInit)=>{sent=String(init.body);throw Error('captured')}) as typeof fetch,()=>{}).catch(()=>{})
    return sent
  }
  const bodies=[await plan({prompt:'A 2D runner with coins',format:'auto',inferredPlan:true,autoRoute:true}),
    await plan({prompt:'A shooter in a warehouse',format:'3d'}),
    ...(['2d','3d','fps'] as const).map(format=>prepareCreative('Make a game about a fox that jumps',undefined,[],format).body),
    prepareCreative('Race karts around a course with three laps',undefined,[],'3d').body,
    prepareCreative('Press Left, Right, Space in order to open the vault',undefined,[],'2d').body]
  const allowed=new Set(['type','properties','required','additionalProperties','items','enum','const','anyOf','allOf','$ref','$defs','description','title','format','minItems'])
  const walk=(node:any)=>{
    for(const key of Object.keys(node))expect(allowed.has(key),key).toBe(true)
    if('anyOf' in node)expect(Object.keys(node).filter(k=>!['anyOf','description','title'].includes(k))).toEqual([])
    if(node.properties)Object.values(node.properties).forEach(walk)
    if(node.items)walk(node.items)
    node.anyOf?.forEach(walk)
  }
  for(const source of bodies)walk(transformJSONSchema(JSON.parse(source).text.format.schema))
})
it('opens both passes of a build with the same bytes, so the second one reads the cache',async()=>{
  const logic={title:'Pong',objective:'Win',memory:'',init:['s.x=1;'],composition:null,update:['s.x+=1;'],modules:[]}
  const {send,calls}=network(
    ()=>stream(JSON.stringify({result:'project',format:'2d',component:{part:'rules',...logic}})),
    ()=>stream(JSON.stringify({result:'project',format:'2d',component:{part:'view',draw:["clear('#112233');"]}})))
  const route=withClaude(send,'fixture-key','medium',true)
  const parts=componentPlan(prepareCreative('A calm game of pong',undefined,[],'2d').body)!
  const rules=parts.rules.read(await requestStructured(parts.rules.body,60_000,'k',route))
  expect(rules).toEqual({result:'project',format:'2d',...logic})
  const view=parts.view(rules)
  expect(view.read(await requestStructured(view.body,60_000,'k',route))).toEqual({result:'project',format:'2d',draw:["clear('#112233');"]})
  const [first,second]=calls.map(c=>c.body)
  expect(first.system[0]).toMatchObject({type:'text',cache_control:{type:'ephemeral'}})
  expect(second.system[0]).toEqual(first.system[0])
  expect(second.output_config).toEqual(first.output_config)
  expect(first.system[0].text.length).toBeGreaterThan(20_000)
  // Each pass keeps the advice that only it may read, after the shared text.
  expect(first.system[1].text).toContain('2d example {')
  expect(second.system.map((b:{text:string})=>b.text).join('')).not.toContain('2d example {')
  expect(second.system[1].text).toMatch(/part "view"\.$/)
})
it('keeps the cache hint away from OpenAI',async()=>{
  const {send,calls}=network()
  await requestStructured(componentPlan(prepareCreative('A calm game of pong',undefined,[],'2d').body)!.rules.body,1000,'k',send)
  expect(calls[0].body).not.toHaveProperty('cache')
  expect(calls[0].body.text.format.schema.properties).toHaveProperty('composition')
})
it('never starts a request that could pass the cost limit of the game',async()=>{
  const answer=()=>stream('{"title":"Pong","lives":3}')
  // A complex request may write 12,080 tokens. At $20 for a million that is about $0.24.
  const {send,calls}=network(answer,answer,answer)
  await requestStructured(body,60_000,'k',withClaude(send,'fixture-key','complex',true,{micros:1_000_000,cost:modelCost}))
  expect(calls[0].body.max_tokens).toBe(26_080)
  const tight=withClaude(send,'fixture-key','complex',true,{micros:120_000,cost:modelCost})
  await requestStructured(body,60_000,'k',tight)
  const limit=calls[1].body.max_tokens
  expect(limit).toBeGreaterThan(5_000)
  expect(limit*20).toBeLessThan(120_000)
  // The first answer is on the bill, so the second request has less.
  await requestStructured(body,60_000,'k',tight)
  expect(calls[2].body.max_tokens).toBeLessThan(limit)
  const empty=withClaude(send,'fixture-key','complex',true,{micros:50_000,cost:modelCost})
  await expect(requestStructured(body,60_000,'k',empty)).rejects.toMatchObject({issue:'budget'})
  expect(calls).toHaveLength(3)
  expect(claudeRoute(empty)!.usage()).toEqual([])
})

const spare=JSON.stringify({...JSON.parse(body),helper:true,spare:true})
it('gives a helper to the smallest model, whatever the size of the game',async()=>{
  const {send,calls}=network(()=>stream('{"title":"Bot","lives":1}',{model:'claude-haiku-5-5'}),()=>stream('{"title":"Pong","lives":3}'))
  const route=withClaude(send,'fixture-key','complex',true)
  await requestStructured(spare,60_000,'k',route)
  await requestStructured(body,60_000,'k',route)
  expect(calls.map(c=>[c.body.model,c.body.max_tokens])).toEqual([['claude-haiku-5-5',7300],['claude-opus-5-6',26_080]])
  expect(calls[0].body).not.toHaveProperty('fallbacks')
  expect(claudeRoute(route)!.usage().map(u=>u.model)).toEqual(['claude-haiku-5-5','claude-opus-5-6'])
})
it('counts the most a spare answer can cost when it is cut off, and nothing when it was refused',async()=>{
  const report=vi.fn(),route=withClaude(network(()=>stream('{"title":"Po',{cut:true,model:'claude-haiku-5-5'})).send,'fixture-key','complex',true)
  await expect(requestStructured(spare,1000,'k',route,report)).rejects.toThrow('stopped before it finished')
  expect(claudeRoute(route)!.usage()).toEqual([{model:'claude-haiku-5-5',inputTokens:Math.ceil(spare.length/2.5),cachedTokens:0,cacheWriteTokens:0,outputTokens:7300}])
  // All of it was for nothing, so the receipt tells how much the creator should not pay.
  expect(report).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({lost:modelCost(claudeRoute(route)!.usage())}))
  const cut=vi.fn(),sent=vi.fn(async()=>{throw new DOMException('Timeout','TimeoutError')})
  await expect(requestStructured(spare,1000,'k',sent as unknown as typeof fetch,cut)).rejects.toThrow('Timeout')
  expect(JSON.parse(String((sent.mock.calls as unknown as [string,RequestInit][])[0][1].body))).toEqual(JSON.parse(body))
  const input=Math.ceil(body.length/2.5)
  expect(cut).toHaveBeenCalledExactlyOnceWith({inputTokens:input,cachedTokens:0,outputTokens:1000,lost:Math.ceil(input*.75+4500)})
  const busy=vi.fn()
  await expect(requestStructured(spare,1000,'k',(async()=>new Response('',{status:429})) as typeof fetch,busy)).rejects.toMatchObject({issue:'rate'})
  expect(busy).toHaveBeenCalledExactlyOnceWith({inputTokens:0,cachedTokens:0,outputTokens:0})
})
it('keeps Claude for the build when only the helper was rejected',async()=>{
  const refused=()=>Response.json({type:'error',error:{type:'invalid_request_error',message:'No.'}},{status:400})
  const {send,calls}=network(refused,()=>stream('{"title":"Pong","lives":3}'))
  const route=withClaude(send,'fixture-key','complex',true)
  await requestStructured(spare,60_000,'k',route)
  expect(await requestStructured(body,60_000,'k',route)).toEqual({title:'Pong',lives:3})
  expect(calls.map(c=>new URL(c.url).host)).toEqual(['api.anthropic.com','api.openai.com','api.anthropic.com'])
})
