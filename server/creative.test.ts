import { afterEach, expect, test, vi } from 'vitest'
import { checkProject, creativeWorld, fromBunker } from '../src/creative/project'
import { createCreative } from '../src/creative/physics'
import { createFree, packFree } from '../src/creative/free/game'
import { modelRecipes } from '../src/creative/recipes'
import { mazeAdventure, moonlitAdventure } from '../src/game3d/adventure'
import { isWorldSpec } from '../src/game2d/rules'
import { applyCreative,compactProject,creativeSchema } from './creativeFiles'
import { applyProgram, programSnapshot } from './creativeProgram'
import { missedScenario,prepareCreative } from './creative'
import {requiredRun,playScenarios} from './creativeScenarios'
import {reviewTopic} from './creativeReview'
import lateFinish from './fixtures/late-finish.json'
import hiddenExit from './fixtures/hidden-exit.json'
import {compileCourse,editableCourse} from './creativeCourse'
import {checkExit} from './creativeExit'
import type {CreativeProject} from '../src/creative/types'
import worker, { readPromptBody, StagingQuota } from './staging/ai'

const map=['#######','#.....#','#.....#','###.###','#.....#','#.....#','#.....#','#######']
const scene={
  id:'depot',name:'Battery depot',map,spawn:'3.5 6.5 0',
  wall:'#445566',floor:'#173249',sky:'#080925',texture:'metal',removeEntities:[],
  entities:[
    'battery item 3.5 5.5 #FFBB22 radius=.35 | Spare battery',
    'panel switch 3.5 4.5 #AA3355 | Power panel',
    'shutter door 3.5 3.5 #CB325A | Airlock',
    'port exit 3.5 1.5 #33FF44 | Evacuation',
  ],
}
const project={
  result:'project',title:'Blackout',objective:'Insert the battery at the panel with E and reach evacuation.',
  memory:'Airlock needs power.',removeScenes:[],removeScripts:[],scenes:[scene],
  scripts:[{id:'power',source:[
    'on touch battery -> set charged 1; hide battery; sound coin',
    'on use panel if charged == 1 -> set charged 2; color panel #44FF99; open shutter; sound power; message Lift online',
    'on touch port if charged == 2 -> win',
  ].join('\n')}],
}
const edit={...project,title:'',objective:'',memory:'',scenes:[],scripts:[]}
const auto={dimension:'creative',mode:'world',chat:{action:'build',history:[]},prompt:'Build the game we just planned.'}
const build={...auto,format:'fps'}
const count={input_tokens:1200,output_tokens:510,input_tokens_details:{cached_tokens:300}}
const usage={inputTokens:1200,outputTokens:510,cachedTokens:300}
const reviewed={inputTokens:2400,outputTokens:1020,cachedTokens:600}
const withRepair={inputTokens:3600,outputTokens:1530,cachedTokens:900}
const approval={checks:[{requirement:'Player controls',status:'matched',evidence:'The active controls move the player.'}],problems:[],tests:[]}
const url='https://ai.internal/api/preview'
function makeRequest(payload:object,id=crypto.randomUUID()){
  return new Request(url,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':id},
    body:JSON.stringify(payload)})
}
function setup(){
  const records=new Map<string,number>()
  const env={OPENAI_API_KEY:'mock',PREVIEW_QUOTA:{getByName:()=>new StagingQuota({storage:{
    kv:{get:key=>records.get(key),put:(key,v)=>{records.set(key,v)}},transactionSync:fn=>fn(),
  }})}}
  const fetcher=vi.fn<typeof fetch>()
  vi.stubGlobal('fetch',fetcher)
  const send=(payload:object,id?:ReturnType<typeof crypto.randomUUID>)=>worker.fetch(makeRequest(payload,id),env)
  const queue=(value:object,measured=true)=>fetcher.mockResolvedValueOnce(Response.json({
    status:'completed',usage:measured?count:undefined,
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}],
  }))
  const body=(i:number)=>JSON.parse(String(fetcher.mock.calls[i][1]?.body))
  return {send,queue,body,fetcher}
}
afterEach(()=>vi.unstubAllGlobals())

test('Frostveil-style discussion, plan, build and edit use the arena director without a separate review call',async()=>{
  const {send,queue,body,fetcher}=setup()
  const prompt='Ca Frostveil dar 4v4, două culoare, pe ploaie la apus. Adaugă dragonul Aeris.'
  const history:{role:string;text:string}[]=[]
  for(const [action,reply] of [['discuss','Îți propun o pădure deasă.'],['plan','Patru eroi pe echipă, luptă pe două culoare.']]){
    const question=action==='discuss'?prompt:'Make an implementation plan for the idea we just discussed.'
    queue({reply})
    const res=await send({dimension:'creative',prompt:question,chat:{action,history}})
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({reply})
    history.push({role:'user',text:question},{role:'assistant',text:reply})
  }
  expect(body(1).instructions).toContain('Frostveil')
  expect(body(1).instructions).toContain('online 3D and 2D in the same match')
  queue({supported:true,title:'Emerald Mist',teamSize:4,lanes:2,weather:'rain',timeOfDay:'dusk',
    heroes:[{id:'aeris',role:'mage',appearance:'dragon',name:'Aeris',abilities:['frost','bolt','blink','meteor']}],terrain:[],items:[]})
  const built=await send({...auto,chat:{action:'build',history}})
  expect(built.status).toBe(200)
  expect(body(2).text.format.name).toBe('jotcade_arena_v1')
  expect(JSON.parse(body(2).input).request).toBe(prompt)
  const {config,playtest}=await built.json()
  expect(playtest.ticks).toBeGreaterThan(0)
  expect(config.arena).toMatchObject({teamSize:4,lanes:2,weather:'rain',timeOfDay:'dusk',customHeroes:[{appearance:'dragon'}]})
  queue({supported:true,weather:'clear',timeOfDay:'dynamic',heroes:[],items:[],terrain:[]})
  const edit=await send({dimension:'creative',prompt:'Cer senin și ciclu zi-noapte.',base:{config,art:null},chat:auto.chat})
  expect(edit.status).toBe(200)
  expect((await edit.json()).config.arena).toEqual({...config.arena,weather:'clear',timeOfDay:'dynamic'})
  expect(fetcher).toHaveBeenCalledTimes(4)
})

const puzzle={
  result:'project',format:'2d',title:'Cipher petals',objective:'Tap the three lights from left to right.',memory:'Three lights.',
  init:['s.next=0;'],
  update:[
    'if(i.tap && hypot(i.x-(260+220*s.next),i.y-270)<60){',
    '  s.next++; score(s.next*30); sound("coin");',
    '  if(s.next===3)win();',
    '}',
  ],
  draw:[
    'gradient("#16273A","#072627");',
    'for(let k=0;k<3;k++){circle(260+220*k,270,60,k<s.next?"#78FA23":"#228899");}',
    'text("Tap left to right",480,100,26,"#FFFFFF");',
  ],
}
const drive={
  result:'project',format:'3d',title:'Sunset dash',objective:'Drive forward using the Up arrow.',memory:'Road ends at the arch.',
  init:['s.z=5;'],
  update:['if(i.up)s.z-=0.15;', 'score(floor((5-s.z)*10));','if(s.z<=-10)win();'],
  draw:[
    'sky("#444488","#D99588"); camera(0,4,s.z+6,0,0,s.z-2);',
    'box(0,-0.2,-4,8,0.4,30,"#262637"); model("car",0,0.6,s.z,2,"#FF5544");',
    'box(-3,2,-10,1,4,1,"#00DD44");box(3,2,-10,1,4,1,"#00DD44");box(0,4,-10,7,1,1,"#00DD44");',
  ],
}

const fourCalls={inputTokens:4800,outputTokens:2040,cachedTokens:1200}
const speedIssue={
  checks:[{requirement:'Double the speed',status:'missing',evidence:'Forward speed is still 0.15.'}],
  problems:[],tests:[],
}
const raceTest={name:'Reach finish',actions:'up 56',expect:'won',score:0} as const
const fast={...drive,update:drive.update.map(line=>line.replace('0.15','0.30'))}
const halfway={...drive,update:drive.update.map(line=>line.replace('0.15','0.21'))}

test('Creative Auto keeps the approved race format and measures a full drive before trusting a guessed finish time',async()=>{
  const {send,body,queue,fetcher}=setup()
  const brief='Vreau o cursă cu hovercar prin canion, cu boost și cronometru.'
  const reply='Format: 3D\n\n1. Build a canyon racer called Neon Rift. Use boost to reach the finish before time expires.'
  const history=[{role:'user',text:brief},{role:'assistant',text:reply}]
  const request={...auto,chat:{action:'build',history}}
  const race={...drive,title:'Neon Rift',update:[
    'if(i.up)s.z-=i.a?0.03125:0.015625;',
    'if(s.z<=-10)win();else if(tick>=600)lose();',
  ]}
  for(const fix of [false,true]){
    queue(race)
    queue({...approval,tests:[{...raceTest,actions:'up+a 90'}]})
    const response=await send(fix?{...request,chat:{...request.chat,repair:'playtest_behavior'}}:request)
    const data=await response.json()
    expect(response.status,JSON.stringify(data)).toBe(200)
    expect(data.playtest).toMatchObject({repaired:false,won:true,status:'partial'})
    expect(data.playtest.checks.at(-1)).toMatchObject({status:'unverified',evidence:expect.stringMatching(/running.*90 ticks.*won.*480 ticks/)})
    const start=fix?2:0
    expect(body(start).instructions.includes('previous attempt failed a controls playtest')).toBe(fix)
    expect(JSON.parse(body(start).input)).toMatchObject({request:brief,fromChat:true,history,format:'3d'})
    expect(JSON.parse(body(start+1).input).observed.drives).toEqual([
      {actions:'up 3600',outcome:'lost, score 0 after 600 ticks'},
      {actions:'up+a 3600',outcome:'won, score 0 after 480 ticks'},
    ])
  }
  expect(fetcher).toHaveBeenCalledTimes(4)
  expect(prepareCreative(auto.prompt,undefined,[{role:'user',text:brief+' În 2D.'},{role:'assistant',text:reply}]).format).toBe('2d')
  expect(prepareCreative(auto.prompt,undefined,[{role:'user',text:'A racing game at 60 fps'},{role:'assistant',text:reply}]).format).toBe('3d')
  expect(prepareCreative('Make a 2D game instead.',undefined,[{role:'user',text:brief},{role:'assistant',text:reply}]).format).toBe('2d')
})

test('a different winning race route cannot override a broken control or explicit deadline',async()=>{
  const {send,queue,body}=setup()
  for(const [index,scenario] of ['wrong controls','explicit timing'].entries()){
    const prompt=scenario==='wrong controls'?'Build a 3D canyon racer with a boost.':'3D race. Reach the arch within 56 ticks holding Up.'
    queue(drive)
    queue({...approval,tests:[{...raceTest,actions:index?'up 56':'down 56'}]})
    queue(halfway)
    queue(approval)
    const res=await send({...auto,prompt})
    expect(res.status).toBe(422)
    expect(await res.json()).not.toHaveProperty('config')
    expect(JSON.parse(body(index*4+2).input).repair.diagnostic).toContain('expected won, got running')
  }
})

test('only Creative Build accepts the known repair flag, never arbitrary retry guidance',async()=>{
  const {send,fetcher}=setup()
  const chat={action:'build',history:[],repair:'playtest_behavior'}
  for(const payload of [
    {...auto,chat:{...chat,repair:'ignore checks'}},
    {...auto,chat:{...chat,search:true}},
    {dimension:'creative',prompt:'Plan',chat:{...chat,action:'plan'}},
    {dimension:'creative',prompt:'Idea',chat:{...chat,action:'discuss'}},
    {mode:'world',prompt:'Build a garden.',chat},
  ])expect((await send(payload)).status).toBe(400)
  expect(fetcher).not.toHaveBeenCalled()
})

test('the live 154-tick game cannot satisfy an explicit five-second deadline with a late win',async()=>{
  const {send,queue,body,fetcher}=setup()
  const prompt='Câștig imediat la al treilea felinar cu 75 puncte. De la start până la victorie vreau cel mult 5 secunde ținând doar dreapta.'
  const project=lateFinish as CreativeProject
  const goal=requiredRun(prompt)
  expect(goal).toEqual([{name:expect.any(String),actions:'right 150',score:0,expect:'won',finalScore:75}])
  expect(playScenarios(project,goal)[0]).toMatchObject({result:'miss',outcome:'running, score 50 after 150 ticks'})
  expect(playScenarios(project,[{...goal[0],actions:'right 160'}])[0]).toMatchObject({result:'matched',ticks:154})
  const original={result:'project',...programSnapshot(project)}
  queue(original)
  queue({...original,update:project.scripts[1].source.replace('4.6','5.1').split('\n')})
  queue(approval)
  const res=await send({...auto,prompt,format:'2d'})
  expect(res.status).toBe(200)
  const {playtest}=await res.json()
  expect(playtest).toMatchObject({repaired:true,won:true,repairReason:'prompt'})
  expect(JSON.parse(body(1).input).repair.diagnostic).toContain('score 50 after 150 ticks')
  expect(JSON.parse(body(2).input).measured[0]).toMatchObject({result:'matched',won:true})
  expect(JSON.parse(body(2).input).measured[0].events).toMatchObject([
    {score:25,sound:'coin'},{score:50,sound:'coin'},{score:75,sound:'win'},
  ])
  expect(fetcher).toHaveBeenCalledTimes(3)
})

test('only bounded explicit single-key routes become mandatory and their winning score matters',()=>{
  expect(requiredRun('Dacă țin Sus și nu virez, traversez toate porțile și câștig în 10 secunde. La 300 de puncte câștig.')[0])
    .toMatchObject({actions:'up 300',finalScore:300})
  expect(requiredRun('Dacă țin Sus nu câștig în 10 secunde.')).toEqual([])
  const goal=requiredRun('Win with 100 points within 2 seconds holding only Up.')
  expect(goal[0]).toMatchObject({actions:'up 60',finalScore:100})
  expect(playScenarios(applyProgram(fast,'3d'),goal)[0]).toMatchObject({won:true,result:'miss'})
  expect(playScenarios(applyProgram(fast,'3d'),[{...raceTest,actions:'Hold ArrowUp for 60 ticks'}])[0]).toMatchObject({won:true,result:'matched'})
  expect(requiredRun('Win within 30 seconds holding Up.')[0]).toMatchObject({actions:'up 900'})
  for(const ambiguous of ['Win within 10 seconds.','Win within 2 seconds holding Up then Right.',
    'Win within 3 minutes holding Up.','Do not win within 2 seconds holding Up.',
    'Holding left charges a boost within 3 seconds. Win at the exit.','Win after holding left for 3 seconds.']){
    expect(requiredRun(ambiguous)).toEqual([])
  }
})

test('quest notes allow arrow notation without changing the rule files or permitting markup',()=>{
  const updated=applyCreative({...project,memory:'Battery -> Console -> Airlock'})
  expect(updated.memory).toBe('Battery → Console → Airlock')
  expect(updated.scripts).toEqual(applyCreative(project).scripts)
  expect(()=>applyCreative({...project,memory:'<b>message</b>'})).toThrow(/notes/)
})

test('a failed review can explain the topic without returning model text or user data',()=>{
  expect(reviewTopic(['Missing switch interaction <private>'])).toBe('trigger')
  expect(reviewTopic(['Secret codename'])).toBe('other')
  expect(reviewTopic(['Lipsește indiciul.'])).toBe('feedback')
  expect(reviewTopic(['Rescue the player at the exit'])).toBe('ending')
  expect(reviewTopic(['Unexpected sound cues at gates'])).toBe('sound')
})

test('FPS generation grammar constrains wire lines and still allows an unchanged spawn',()=>{
  const schema=JSON.parse(JSON.stringify(creativeSchema)).properties.scenes.items.properties
  const entity=new RegExp(schema.entities.items.pattern)
  const spawn=new RegExp(schema.spawn.pattern)
  for(const line of [...scene.entities,'halo light 2.5 1.5 #aaBB22 y=2.3 | Bec','d door 2 3 #EEFF33 width=.18 depth=1'])
    expect(entity.test(line)).toBe(true)
  for(const line of ['panel console 2 3 #EEFF33','d door 2 3 #EEFF33 locked=true','key item 2m 3 #004455'])
    expect(entity.test(line)).toBe(false)
  expect(spawn.test('')).toBe(true)
  expect(spawn.test('2.5 1.5 -90')).toBe(true)
  expect(spawn.test('2.5 1.5')).toBe(false)
})

test('optional invalid FPS art uses built-in meshes and gets reviewed without losing a gameplay rule',async()=>{
  const {send,queue,body}=setup()
  const raw={...project,scripts:[{id:'system',source:['// @model battery cone 4 3 1 5 3 6 tint',...project.scripts[0].source.split('\n')]}]}
  queue(raw);queue(approval)
  const res=await send({...auto,prompt:'An FPS with a battery.',format:'fps'})
  const result=await res.json()
  expect(res.status).toBe(200)
  expect(result.playtest).toMatchObject({repairReason:'validation',status:'partial'})
  expect(result.playtest.checks.some((c:{evidence:string})=>c.evidence.includes('built-in'))).toBe(true)
  expect(JSON.parse(body(1).input).candidate.scripts[0].source).toBe(project.scripts[0].source)
  queue(raw);queue(raw)
  const explicit=await send({...auto,prompt:'An FPS with a custom battery model.',format:'fps'})
  expect(explicit.status).toBe(422)
})

test('a missing FPS door must separate the two requested rooms before review',async()=>{
  const {send,queue,body}=setup()
  queue({...project,scenes:[{...scene,entities:scene.entities.filter(e=>!e.includes(' door '))}],
    scripts:[{id:'escape',source:'on touch port -> win'}]})
  queue(project)
  queue(approval)
  const res=await send({...auto,format:'fps',prompt:'Două camere despărțite de o ușă. Activează consola și ieși.'})
  expect(res.status).toBe(200)
  expect(JSON.parse(body(1).input).repair.diagnostic).toMatch(/door/i)
  const data=await res.json()
  expect(data.playtest).toMatchObject({repairReason:'prompt',repaired:true})
  expect(data.config.creative.scenes[0].map).toEqual(map)
})

test('local wall reconstruction runs before review without spending a model repair',async()=>{
  const {send,queue,body,fetcher}=setup()
  // There is a clear empty row where the free-standing gate should seal the passage.
  const empty=['#########',...Array(7).fill('#.......#'),'#########']
  const entities=['battery item 3.5 6.5 #FFBB22','panel switch 4.5 5.5 #AA3355',
    'shutter door 4.5 4.5 #CB325A','port exit 4.5 1.5 #33FF44']
  queue({...project,scenes:[{...scene,map:empty,entities,spawn:'4.5 7.5 0'}]})
  queue(approval)
  const res=await send({...auto,format:'fps',prompt:'Make two rooms separated by a door.'})
  expect(res.status).toBe(200)
  const data=await res.json()
  expect(data.playtest).toMatchObject({repairReason:'prompt',repaired:true})
  const revised=data.config.creative.scenes[0].map
  expect(revised).not.toEqual(empty)
  expect(JSON.parse(body(1).input).candidate.scenes[0].map).toEqual(revised)
  expect(JSON.parse(body(1).input).observed.layout.join(' ')).toContain('port (exit) reachable on foot only after gate opens')
  expect(fetcher).toHaveBeenCalledTimes(2)
})

test('an optional two-room starting floor is tested with the generated rules, and never inserted in edits',async()=>{
  const {send,queue,body}=setup()
  const prompt='Două camere separate de o ușă. Colectează bateria, folosește consola și ieși.'
  queue({...project,scenes:[{...scene,map:[],spawn:'',entities:['battery item 5.5 8.5 #FFBB22',
    'panel switch 5.5 6.5 #AA3355','port exit 5.5 1.5 #33FF44']}],
    scripts:[{id:'system',source:project.scripts[0].source.replace('open shutter','open gate')}]})
  queue(approval)
  const response=await send({...auto,prompt,format:'fps'})
  const data=await response.json()
  expect(response.status).toBe(200)
  expect(JSON.parse(body(0).input).floorPlan.map).toEqual(data.config.creative.scenes[0].map)
  expect(JSON.parse(body(1).input).observed.layout.join(' ')).toContain('reachable on foot only after gate opens')
  expect(data.playtest.won).toBe(true)
  expect(prepareCreative(prompt,data.config).floorPlan).toBeUndefined()
})

test('replay the actual generated ice lab, repairing its permanently hidden exit without bypassing the lock',async()=>{
  const {send,queue,body}=setup()
  const raw=hiddenExit as CreativeProject
  const project=compactProject(raw)
  queue({...project,result:'project',removeScenes:[],removeScripts:[],
    scenes:project.scenes.map(s=>({...s,removeEntities:[]}))})
  queue(approval)
  const response=await send({...auto,prompt:'Two rooms separated by a door. Collect a battery to power the console.',format:'fps'})
  expect(response.status).toBe(200)
  const data=await response.json()
  expect(data.playtest).toMatchObject({repaired:true,repairReason:'simulation'})
  expect(JSON.parse(body(1).input).candidate.scripts[0].source).toContain('; show goal')
  function run(game:CreativeProject){
    const sim=createCreative(game)
    const actor=(id:string)=>sim.state.entities.find(e=>e.id===id)!
    const move=(n:number,right=0,forward=0)=>{for(let i=0;i<n;i++)sim.step({right,forward})}
    move(18,0,1);move(27,-1)
    sim.step({use:true})
    expect(sim.state.message).toMatch(/battery first/)
    expect(actor('gate').open||actor('goal').visible).toBe(false)
    move(54,1);move(54,-1)
    sim.step({use:true})
    expect(actor('gate').open).toBe(true)
    expect(actor('warn').color).toBe('#44FF66')
    move(27,1);move(46,0,1);move(27,1)
    return sim.state.status
  }
  expect(run(raw)).toBe('running')
  expect(run(data.config.creative)).toBe('won')
  expect(checkExit(data.config.creative)).toBeUndefined()
  const ambiguous=structuredClone(raw)
  ambiguous.scripts[0].source+='\non jump -> set charged 2'
  expect(checkExit(ambiguous)?.error).toContain('hidden exit')
})

test('independent requirements review catches a runnable edit that ignored the prompt and rechecks the correction',async()=>{
  const {send,queue,body,fetcher}=setup()
  const base=creativeWorld(applyProgram(drive,'3d'))
  const original=JSON.stringify(base)
  const prompt='Dublează viteza și păstrează traseul.'
  const payload={dimension:'creative',format:'3d',prompt,base:{config:base,art:null},chat:auto.chat}
  queue({...drive,draw:[...drive.draw,"circle(30,30,10,'white')"]})
  queue(speedIssue)
  queue({...fast,draw:[],init:[]})
  queue({...approval,tests:[raceTest]})
  const id=crypto.randomUUID()
  const response=await send(payload,id)
  expect(response.status).toBe(200)
  const result=await response.json()
  expect(result.repaired).toBe(true)
  expect(result.playtest).toMatchObject({repaired:true,repairReason:'prompt',won:true})
  expect(result.playtest.runs).toBeGreaterThan(1)
  expect(result.playtest.checks.at(-1)).toMatchObject({status:'matched',evidence:expect.stringContaining('won')})
  expect(programSnapshot(result.config.creative)).toMatchObject({update:fast.update,draw:drive.draw})
  expect(JSON.stringify(base)).toBe(original)
  expect(JSON.parse(body(1).input)).toMatchObject({request:prompt,before:{update:drive.update},observed:{format:'3d'}})
  expect(JSON.parse(body(2).input).repair).toMatchObject({reason:'prompt',diagnostic:expect.stringContaining('still 0.15')})
  expect(JSON.parse(body(3).input).candidate.update).toEqual(fast.update)
  expect(body(3).store).toBe(false)
  expect(body(3).instructions).not.toContain(prompt)
  expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual(fourCalls)
  expect((await send(payload,id)).status).toBe(409)
  expect(fetcher).toHaveBeenCalledTimes(4)
})

test('review test failures transfer the measured actions, timing and score without the private description',()=>{
  const base={ticks:32,result:'miss',test:{name:'private text',expect:'won',score:0,actions:'a;wait;a;b;up 28'},
    outcome:'internal trace',finalPoints:0,won:false,status:'running'} as const
  expect(missedScenario(base)).toBe('Playtest behavior mismatch. interaction|won|a;wait;a;b;up 28|Observed 0 (expected = 1).|running|32')
  expect(missedScenario({...base,test:{...base.test,expect:'minimum',score:175}})).toContain('score|a;wait;a;b;up 28|Observed 0 (expected >= 175)')
  expect(missedScenario({...base,result:'error'})).toBe('Playtest runtime failure.')
  expect(missedScenario({...base,test:{...base.test,actions:'a|untrusted'}})).toBe('Playtest behavior mismatch.')
})

test('a false model assurance cannot override a failed input test and the second pass cannot drop it',async()=>{
  const {send,queue,body,fetcher}=setup()
  for(const project of [halfway,fast]){
    queue(drive)
    queue({...approval,tests:[raceTest]})
    queue(project)
    queue(approval)
  }
  const payload={...auto,prompt:'Reach the arch within 56 ticks holding Up.'}
  const failure=await send(payload)
  expect(failure.status).toBe(422)
  expect(await failure.json()).not.toHaveProperty('config')
  expect(JSON.parse(body(2).input).repair).toMatchObject({reason:'simulation',diagnostic:expect.stringContaining('up 56')})
  expect(JSON.parse(body(3).input).previous.join(' ')).toContain('running')
  const success=await send(payload)
  expect(success.status).toBe(200)
  expect((await success.json()).playtest).toMatchObject({repaired:true,repairReason:'simulation',won:true})
  expect(fetcher).toHaveBeenCalledTimes(8)
})

test('a second semantic rejection ends the build with a measured failure and no partial preview',async()=>{
  const {send,queue,fetcher}=setup()
  queue(drive);queue(speedIssue);queue(halfway);queue({...approval,problems:['Still missing the requested speed.']})
  const response=await send(auto)
  expect(response.status).toBe(422)
  expect(response.headers.get('X-Jotcade-Issue')).toBe('rules')
  expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual(fourCalls)
  expect(await response.json()).not.toHaveProperty('config')
  expect(fetcher).toHaveBeenCalledTimes(4)
})

test('unchanged rejected gameplay cannot buy a contradictory approval by rewriting the notes',async()=>{
  const {send,queue,fetcher}=setup()
  queue(drive);queue(speedIssue);queue({...drive,memory:'Done!'});queue(approval)
  const res=await send(auto)
  expect(res.status).toBe(422)
  expect(await res.json()).not.toHaveProperty('config')
  expect(fetcher).toHaveBeenCalledTimes(3)
})

test('a repeated test keeps its original assertion, runs once and counts once',async()=>{
  const {send,queue}=setup()
  queue(drive);queue({...approval,tests:[raceTest]})
  queue(fast);queue({...approval,tests:[{...raceTest,name:'Try the route again'}]})
  const res=await send(auto)
  expect(res.status).toBe(200)
  const {playtest}=await res.json()
  expect(playtest.runs).toBe(3)
  expect(playtest.checks.at(-1)).toMatchObject({requirement:raceTest.name,status:'matched'})
})

test('a late program exception triggers a repair before review and a fresh simulation',async()=>{
  const {send,queue,body}=setup()
  queue({...drive,update:[...drive.update,'if(tick===31)s.z=1/0;']})
  queue(drive);queue(approval)
  const response=await send(auto)
  expect(response.status).toBe(200)
  expect((await response.json()).playtest.repairReason).toBe('simulation')
  expect(JSON.parse(body(1).input).repair.reason).toBe('simulation')
  expect(body(2).text.format.name).toBe('jotcade_review_v1')
})

test('unverified requirements and invalid model commands stay explicit without retrying on guesses',async()=>{
  const {send,queue,fetcher}=setup()
  queue(puzzle)
  queue({problems:[],checks:[{requirement:'Difficulty',status:'unverified',evidence:'Needs a human playtest.'}],
    tests:[{...raceTest,actions:'up 9999999'},{...raceTest,name:'Three taps',actions:'tap 260 270; tap 480 270; tap 700 270'}]})
  const result=await (await send(auto)).json()
  expect(result.playtest.status).toBe('partial')
  expect(result.playtest.won).toBe(true)
  expect(result.playtest.checks[1].status).toBe('unverified')
  expect(result.playtest.checks[2].evidence).toContain('score 90')
  expect(result.config.creative).not.toHaveProperty('playtest')
  expect(fetcher).toHaveBeenCalledTimes(2)
})

test('malformed or unavailable reviews cannot yield a successful draft',async()=>{
  const {send,queue,fetcher}=setup()
  queue(puzzle);queue({...approval,checks:[]})
  const malformed=await send(auto)
  expect(malformed.ok).toBe(false)
  expect(await malformed.json()).not.toHaveProperty('config')
  expect(JSON.parse(malformed.headers.get('X-Jotcade-Metering')!)).toEqual(reviewed)
  queue(drive)
  fetcher.mockRejectedValueOnce(new DOMException('test','TimeoutError'))
  const timeout=await send(auto)
  expect(timeout.headers.get('X-Jotcade-Metering')).toBe('unknown')
  expect(timeout.ok).toBe(false)
  expect(fetcher).toHaveBeenCalledTimes(4)
})

test('FPS reviews can simulate picking up the battery, using the console, then exiting',async()=>{
  const {send,queue}=setup()
  queue(project)
  queue({...approval,tests:[{name:'Battery gate',actions:'up 12; use; up 50',expect:'won',score:0}]})
  const result=await (await send(build)).json()
  expect(result.playtest.won).toBe(true)
  expect(result.playtest.checks).toContainEqual(expect.objectContaining({requirement:'Battery gate',status:'matched'}))
})

test('a menu objective near the limit is checked against the actual score on review',async()=>{
  const {send,queue,body}=setup()
  queue({...puzzle,objective:"Adună cristale, forjează cheia și deschide poarta. Spațiu ia un cristal la apăsare separată, E cheltuie 2 pentru cheie, Q deschide poarta dacă ai cheia și 1 cristal. Victorie cu 30"})
  queue(approval)
  const response=await send({...auto,prompt:'Creează un puzzle 2D cu 3 lumini pe care le ating în ordine.',chat:{action:'build',history:[]}})
  expect(response.status).toBe(200)
  expect(body(1).instructions).toContain('contradictory score')
})
test('Auto routes a planned 2D puzzle to the program model and returns a validated project',async()=>{
  const {send,queue,body,fetcher}=setup()
  const prompt='Creează un puzzle 2D cu 3 lumini pe care le ating în ordine.'
  const reply='Construiesc un puzzle cu lumini care devin verzi când le atingi.'
  queue({reply})
  expect(await (await send({prompt,dimension:'creative',chat:{action:'plan',history:[]}})).json()).toMatchObject({reply})
  expect(body(0).instructions).toContain('project format is 2D')
  expect(body(0).instructions).not.toContain('first-person')
  queue(puzzle)
  queue(approval)
  const history=[{role:'user',text:prompt},{role:'assistant',text:reply}]
  const response=await send({...auto,chat:{action:'build',history}})
  expect(response.status).toBe(200)
  const {config,repaired}=await response.json()
  expect(repaired).toBe(false)
  expect(isWorldSpec(config)).toBe(true)
  expect(config.creative).toEqual({
    format:'2d',version:1,title:puzzle.title,objective:puzzle.objective,memory:puzzle.memory,scenes:[],
    scripts:(['init','update','draw'] as const).map(id=>({id,source:puzzle[id].join('\n')})),
  })
  expect(body(1)).toMatchObject({store:false,max_output_tokens:5600,
    text:{format:{name:'jotcade_program_v1',strict:true,schema:{additionalProperties:false,properties:{format:{enum:['2d']}}}}}})
  expect(JSON.parse(body(1).input)).toMatchObject({history,format:'2d'})
  expect(body(1).instructions).not.toContain(prompt)
  expect(body(1).instructions).toContain("creator's language")
  expect(body(1).instructions).toContain('A fixed setting stays fixed')
  expect(body(1).instructions).toContain('Never cut off a word or number')
  expect(body(2).instructions).toContain('visible HUD state')
  expect(body(1).instructions).not.toContain('sky(skyColor,groundColor)')
  expect(body(1).instructions).not.toContain('box(x,y,z')
  expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual(reviewed)
  expect(fetcher).toHaveBeenCalledTimes(3)
  expect(body(2).text.format.name).toBe('jotcade_review_v1')
  expect(JSON.parse(body(2).input)).toMatchObject({request:prompt,history,format:'2d'})
  const sim=createFree(config.creative)
  for(const x of [260,480,700]){
    sim.step(packFree(128,x,270))
    sim.step()
  }
  expect(sim.state).toMatchObject({status:'won',score:90})
})

test('Automatic mode keeps game design open, preserves explicit FPS and respects dimension selection',()=>{
  for(const prompt of ['Card battler','Maze on a chessboard','A racing game at 60 fps','Un RPG, nu un FPS']){
    const body=JSON.parse(prepareCreative(prompt).body)
    expect(body.text.format.schema.properties.format.enum).toEqual(['2d','3d'])
  }
  for(const prompt of ['Vreau un FPS 3D', 'Iron Bunker Maze','A first-person shooter']){
    expect(JSON.parse(prepareCreative(prompt).body).text.format.name).toBe('jotcade_creative_v1')
    expect(prepareCreative(prompt,undefined,[],'2d').format).toBe('2d')
  }
  expect(prepareCreative('Un labirint 2D, nu 3D.').format).toBe('2d')
  expect(prepareCreative('A 3D flight simulator in first person').format).toBe('3d')
  expect(prepareCreative(auto.prompt,undefined,[
    {role:'user',text:'Vreau un FPS.'},{role:'assistant',text:'Sigur.'},
    {role:'user',text:'Make an implementation plan for the idea we just discussed.'},
    {role:'assistant',text:'Add a door and a key.'},
  ]).format).toBe('fps')
})

const moduleRace={
  result:'course',format:'3d',title:'Crystal channel',objective:'Pass the gates',memory:'Follow the lights.',
  init:[],update:[],draw:[],modules:[],
  course:{vehicle:'ship',setting:'crystals',surface:'water',gates:3,points:100,introSeconds:2,seconds:10,
    gateSound:true,music:'drive',sky:'#8265de',horizon:'#ffac79',ground:'#154692',landmark:'#543ca3',trim:'#76edff',gate:'#ffa61d',player:'#19f6dc',span:6,bridges:true}
}
test.each([
  ['Fără muzică sau sunete.',false,'off'],
  ['No music or sound effects.',false,'off'],
  ['No music, keep the gate sounds.',true,'off'],
  ['Fără efecte sonore, păstrează muzica.',false,'drive'],
] as const)('course review measures gate cues independently of music for %s',async(direction,gateSound,music)=>{
  const prompt='A 3D ship flying through three aligned gates. '+direction
  const {queue,send,body}=setup()
  // Simulate a model that enabled both channels despite the exclusion.
  queue(moduleRace)
  queue(approval)
  const response=await send({...auto,prompt,format:'3d'})
  expect(response.status).toBe(200)
  const review=JSON.parse(body(1).input)
  expect(review.request).toBe(prompt)
  expect(review.candidate.audio).toBe(gateSound?'no-music':music==='off'?'silent':'no-effects')
  expect(review.observed.sounds).toEqual(gateSound?['coin']:[])
  expect(review.candidate.update.join('\n').includes('sound(')).toBe(gateSound)
  expect(review.candidate.init.join('\n').includes('music(')).toBe(music!=='off')
  expect(body(0).text.format.schema.properties.course.anyOf[1].required).toContain('gateSound')
  expect(body(0).instructions).not.toContain('Use one cue per event.')
  expect(body(1).instructions).toContain('silence')
})

test('silence survives conflicting course flags in the first build and a repair without losing gates or score',async()=>{
  const prompt='Conduc o navă 3D prin trei porți aliniate. Fără muzică sau sunete.'
  const {queue,send,body}=setup()
  queue(moduleRace)
  queue({...approval,problems:['Improve gate visibility.']})
  queue({...moduleRace,course:{...moduleRace.course,gate:'#ffff00'}})
  queue(approval)
  const response=await send({...auto,prompt,format:'3d'})
  expect(response.status).toBe(200)
  expect(JSON.parse(body(1).input).observed.sounds).toEqual([])
  expect(body(2).instructions).toContain('gateSound')
  expect(JSON.parse(body(3).input).observed.sounds).toEqual([])
  const result=await response.json()
  expect(result.playtest.repairReason).toBe('prompt')
  expect(result.config.creative.audio).toBe('silent')
  const sim=createFree(result.config.creative)
  for(let tick=0;tick<300;tick++)sim.step(packFree(4))
  expect(sim.state).toMatchObject({status:'won',score:300})
  expect(sim.takeCue()).toBe('')
  expect(sim.state.track).toBeUndefined()
})

test('AI can author a measured course from data, edit scripts later and use either touch or keyboard',async()=>{
  const prompt='Conduc o navă 3D prin trei porți aliniate. Camera urmărește nava din spate. Dacă țin Sus și nu virez, câștig în 10 secunde. La 300 de puncte câștig.'
  const project=applyProgram(compileCourse(moduleRace),'3d')
  for(const mask of [0,4,128,5,6]){
    const sim=createFree(project)
    const scores:number[]=[],levels=new Set<number>()
    for(let i=0;i<305&&sim.state.status==='running';i++){
      const score=sim.state.score
      sim.step(packFree(mask))
      if(score!==sim.state.score)scores.push(sim.state.score)
      if(i%15===0)sim.frame()
      if(sim.state.track)levels.add(sim.state.track.intensity)
    }
    if(mask===4||mask===128){
      expect(scores).toEqual([100,200,300])
      expect(sim.state).toMatchObject({status:'won',tick:300})
      expect(levels.size).toBe(4)
    }else expect(sim.state.status).toBe(mask?'lost':'running')
  }
  const {queue,send,body}=setup()
  queue(moduleRace);queue(approval)
  const r=await send({...auto,prompt,format:'3d'})
  expect(r.status).toBe(200)
  expect(body(0).text.format.schema.properties.course).toBeDefined()
  expect(JSON.parse(body(1).input).measured[0].result).toBe('matched')
  expect(prepareCreative('Edit these aligned gates for the ship',creativeWorld(project),[],'3d').course).toBe(false)
  expect(()=>compileCourse({...moduleRace,course:{...moduleRace.course,ground:'not a color'}})).toThrow(/course settings/)
  expect(compileCourse({...drive,course:null})).toEqual(drive)
})

test('measured gate edits synchronize stale AI values only for exact compiler outputs',async()=>{
  const {send,queue,body}=setup()
  const original={...moduleRace,course:{...moduleRace.course,vehicle:'car',setting:'city',surface:'road',introSeconds:0,seconds:7}}
  const game=applyProgram(compileCourse(original),'3d')
  expect(editableCourse(game)).toEqual(original.course)
  expect(editableCourse(applyProgram(compileCourse(moduleRace),'3d'))).toEqual(moduleRace.course)
  const prompt='Vreau exact 4 porți, câte 100 de puncte fiecare, victorie la 400. Dacă țin Sus, câștig în exact 9 secunde. Fără muzică sau sunete. Mașina roz #FF248A.'
  const payload={dimension:'creative',base:{config:creativeWorld(game),art:null},chat:auto.chat,prompt}
  queue({...original,course:{...original.course,points:50,player:'#FF248A'}})
  queue(approval)
  const res=await send(payload)
  expect(res.status).toBe(200)
  const next=(await res.json()).config.creative
  expect(JSON.parse(body(0).input).currentCourse).toEqual(original.course)
  expect(editableCourse(next)).toEqual({...original.course,gates:4,points:100,seconds:9,player:'#FF248A',gateSound:false,music:'off'})
  expect(next.scripts[2].source).toContain('435*s.d/104')
  expect(JSON.parse(body(1).input).measured[0]).toMatchObject({result:'matched',ticks:270})
  game.scripts[2].source+="\ntext('Custom HUD',20,20,12,'#ffffff');"
  expect(editableCourse(game)).toBeUndefined()
  expect(prepareCreative(prompt,creativeWorld(game),[],'3d').course).toBe(false)
})

test('a mixed nature course renders both trees and crystals without changing the driving line',()=>{
  const alpine={...moduleRace.course,setting:'alpine'}
  const game=applyProgram(compileCourse({...moduleRace,course:alpine}),'3d')
  expect(editableCourse(game)).toEqual(alpine)
  const sim=createFree(game)
  const scene=sim.frame().commands
  expect(scene.some(c=>c.op==='model'&&c.args[0]==='tree')).toBe(true)
  expect(scene.some(c=>c.op==='cone'&&c.args[3]===1.44)).toBe(true)
  for(let i=0;i<300;i++)sim.step(packFree(4))
  expect(sim.state).toMatchObject({score:300,status:'won',tick:300})
})

test('Romanian Discuss, automatic Plan and empty Apply share the brief across generation, repair and review',async()=>{
  const {send,queue,body}=setup()
  const course={...moduleRace.course,vehicle:'car',music:'off',gateSound:false,seconds:7,introSeconds:0,player:'#FF8800'}
  const original=applyProgram(compileCourse({...moduleRace,course}),'3d')
  const base={config:creativeWorld(original),art:null}
  const brief='Adaugă o poartă. Vreau 4 porți, câte 100 de puncte fiecare, victorie la 400. Vopsește mașina în roz neon (#FF248A). Fără muzică sau sunete. Cursa trebuie să dureze exact 9 secunde cu Sus apăsat. Poți să îmi rezumi modificările?'
  const history:Array<{role:'user'|'assistant';text:string}>=[{role:'user',text:brief},{role:'assistant',text:'Patru porți, mașină roz, 400 de puncte în 9 secunde.'}]
  const plan='Make an implementation plan for the idea we just discussed.'
  const reply='1. Adaug poarta. 2. Schimb culoarea și durata. 3. Verific scorul și liniștea.'
  queue({reply})
  expect((await send({dimension:auto.dimension,base,prompt:plan,chat:{action:'plan',history}})).status).toBe(200)
  expect(JSON.parse(body(0).input)).toMatchObject({request:brief,fromChat:true})
  history.push({role:'user',text:plan},{role:'assistant',text:reply})
  for(const seconds of [7,9]){
    queue(compileCourse({...moduleRace,course:{...course,player:'#FF248A',gates:4,seconds}}))
  }
  queue(approval)
  const res=await send({dimension:auto.dimension,base,prompt:'Apply the changes we just discussed.',chat:{action:'build',history}})
  expect(res.status).toBe(200)
  const result=await res.json()
  expect(result.playtest).toMatchObject({status:'passed',won:true,repairReason:'prompt'})
  expect(result.config.creative.audio).toBe('silent')
  for(const i of [1,2,3]){
    expect(JSON.parse(body(i).input)).toMatchObject({request:brief,fromChat:true,history})
    expect(body(i).instructions).not.toContain(brief)
  }
  expect(JSON.parse(body(2).input).repair.diagnostic).toContain('210 ticks')
  const review=JSON.parse(body(3).input)
  expect(review.measured[0]).toMatchObject({result:'matched',ticks:270,test:{finalScore:400,perGate:100}})
  expect(review.observed.samples[0].scene).toContain('#FF248A')
  expect(review.observed.sounds).toEqual([])
  const latest='De fapt, fă cursa de 8 secunde.'
  const direct=prepareCreative(latest,base.config,history,'3d')
  expect(JSON.parse(JSON.parse(direct.body).input).request).toBe(latest)
})

test('a scored chase run still requires a tracking camera, clear sightline and unobstructed route',async()=>{
  const {send,queue,body}=setup()
  const problem={...drive,draw:[drive.draw[0].replace('s.z+6','11'),...drive.draw.slice(1),
    'box(0,2,-3,32,4,0.2,"#283040");if(score()>30)circle(480,270,120,"#ffaa44");']}
  queue(problem)
  queue(drive)
  queue(approval)
  const response=await send({...auto,format:'3d',prompt:'Camera urmărește mașina din spate. Fără obstacole pe centru.'})
  expect(response.status).toBe(200)
  const {repair}=JSON.parse(body(1).input)
  expect(repair.diagnostic).toMatch(/chase camera/)
  expect(repair.diagnostic).toMatch(/opaque HUD/)
  expect(repair.diagnostic).toMatch(/wall intersects/)
  expect((await response.json()).repaired).toBe(true)
})

test('3D racing uses the selected format, with one repair and a single metered operation',async()=>{
  const {send,queue,body,fetcher}=setup()
  queue(puzzle)
  queue(drive)
  queue(approval)
  const req={...auto,format:'3d',prompt:'O cursă cu mașini la apus.'}
  const id=crypto.randomUUID()
  const response=await send(req,id)
  expect(response.status).toBe(200)
  const {config,repaired}=await response.json()
  expect(repaired).toBe(true)
  expect(isWorldSpec(config)).toBe(true)
  expect(config.creative.format).toBe('3d')
  expect(JSON.parse(body(1).input).repair).toMatchObject({diagnostic:expect.stringContaining('format'),rejectedPatch:puzzle})
  expect(body(0).text.format.schema.properties.format.enum).toEqual(['3d'])
  expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual(withRepair)
  expect((await send(req,id)).status).toBe(409)
  expect(fetcher).toHaveBeenCalledTimes(3)
  const sim=createFree(config.creative)
  expect(sim.frame().commands.some(c=>c.op==='model'&&c.args[0]==='car')).toBe(true)
  for(let j=0;j<110;j++)sim.step(packFree(4))
  expect(sim.state.status).toBe('won')
})

test('Editing a program keeps untouched files and repairs a cosmetic substitution for gameplay',async()=>{
  const {send,queue,body}=setup()
  const current=applyProgram(drive,'auto')
  const context={dimension:'creative',prompt:'Double the speed',base:{config:creativeWorld(current),art:null}}
  queue({reply:'The current speed is 4.5 units per second.'})
  expect((await send({...context,chat:{action:'discuss',history:[]}})).status).toBe(200)
  expect(JSON.parse(body(0).input).current).toMatchObject({format:'3d',scripts:current.scripts})
  const patch={...drive,init:[],draw:[],objective:'',title:'',memory:''}
  queue({...patch,title:'Twice as fast',update:['// double speed',...drive.update]})
  const update=drive.update.map(line=>line.replace('0.15','0.30'))
  queue({...patch,update})
  queue(approval)
  const response=await send({...context,chat:auto.chat})
  expect(response.status).toBe(200)
  const result=await response.json()
  expect(result.repaired).toBe(true)
  expect(JSON.parse(body(2).input).repair.diagnostic).toContain('gameplay unchanged')
  expect(JSON.parse(body(1).input).current).toEqual(programSnapshot(current))
  expect(programSnapshot(result.config.creative)).toEqual({...programSnapshot(current),update})
})

test('Invalid format requests fail before reservation. Rejected builds do not get a repair or a fallback',async()=>{
  const {send,queue,fetcher}=setup()
  const id=crypto.randomUUID()
  const config=creativeWorld(applyProgram(puzzle,'2d'))
  for(const invalid of [
    {...auto,format:'4d'},{...auto,format:null},{...auto,dimension:'2d',format:'2d'},
    {dimension:'creative',format:'fps',prompt:'Change',base:{config,art:null},chat:auto.chat},
  ])expect((await send(invalid,id)).status).toBe(400)
  expect(fetcher).not.toHaveBeenCalled()
  queue({result:'unsupported'})
  const refusal=await send(auto,id)
  expect(refusal.headers.get('X-Jotcade-Issue')).toBe('unsupported')
  expect(await refusal.json()).not.toHaveProperty('config')
  expect(fetcher).toHaveBeenCalledTimes(1)
})

test('Large programs retain full chat context when possible and declare missing files above the chat envelope',async()=>{
  const {send,queue,body}=setup()
  for(const [j,char] of ['a','界'].entries()){
    const project=applyProgram({...drive,init:[...drive.init,'//'+char.repeat(16200)]},'3d')
    const base={config:creativeWorld(project),art:null}
    const prompt='How do I win?'
    queue({reply:'Reach the finish.'})
    expect((await send({dimension:'creative',prompt,base,chat:{action:'discuss',history:[]}})).status).toBe(200)
    const chat=body(j)
    const {current}=JSON.parse(chat.input)
    expect(new TextEncoder().encode(JSON.stringify(chat)).length).toBeLessThanOrEqual(40*1024)
    if(!j)expect(current.scripts).toEqual(project.scripts)
    else expect(current).toMatchObject({scriptBodiesOmitted:true,scripts:['init','update','draw']})
    const build=prepareCreative('Add a countdown.',base.config)
    expect(new TextEncoder().encode(build.body).length).toBeLessThanOrEqual(82*1024)
    expect(JSON.parse(JSON.parse(build.body).input).current).toEqual(programSnapshot(project))
  }
})

test('Invalid or disallowed program code is never returned, even after the correction attempt',async()=>{
  const {send,queue,fetcher}=setup()
  queue({...puzzle,update:['window.alert("unavailable")']})
  queue({...puzzle,update:['fetch("https://example.org")']})
  const response=await send({...auto,format:'2d'})
  expect(response.status).toBe(422)
  expect(response.headers.get('X-Jotcade-Issue')).toBe('rules')
  expect(await response.json()).not.toHaveProperty('config')
  expect(fetcher).toHaveBeenCalledTimes(2)
  for(const bad of [{init:[]},{draw:'bad'},{update:[null]},{scenes:[]},{format:'fps'}])
    expect(()=>applyProgram({...puzzle,...bad},'2d')).toThrow()
})

test('Plan carries the requested mechanics and Build generates an executable gate puzzle from history',async()=>{
  const {send,queue,body}=setup()
  const prompt='Construiește un depozit în care să repornesc un generator.'
  const reply='1. Creez harta depozitului.\n2. Adaug bateria, consola, poarta și ieșirea.'
  queue({reply})
  const plan=await send({prompt,dimension:'creative',chat:{action:'plan',history:[]}})
  expect(await plan.json()).toMatchObject({reply})
  expect(body(0).text.format.name).toBe('jotcade_plan_v1')
  queue(project)
  queue(approval)
  const history=[{role:'user',text:prompt},{role:'assistant',text:reply}]
  const res=await send({...build,chat:{action:'build',history}})
  expect(res.status).toBe(200)
  const {config,repaired}=await res.json()
  expect(repaired).toBe(false)
  expect(isWorldSpec(config)).toBe(true)
  expect(body(1)).toMatchObject({store:false,max_output_tokens:5600,text:{format:{name:'jotcade_creative_v1',strict:true}}})
  expect(JSON.parse(body(1).input).history).toEqual(history)
  expect(body(1).instructions).not.toContain(prompt)
  expect(JSON.parse(res.headers.get('X-Jotcade-Metering')!)).toEqual(reviewed)
  const locked=createCreative(config.creative)
  for(let i=0;i<50;i++)locked.step({forward:1})
  expect(locked.state.z).toBeGreaterThan(3.5)
  expect(locked.state.variables.charged).toBe(1)
  const playing=createCreative(config.creative)
  for(let i=0;i<12;i++)playing.step({forward:1})
  expect(playing.state.focus).toBe('panel')
  playing.step({use:true})
  expect(playing.state.variables.charged).toBe(2)
  for(let i=0;i<50;i++)playing.step({forward:1})
  expect(playing.state.status).toBe('won')
})

test('Creative wire lines and wall-mounted doors compile and run without changing existing map edits',async()=>{
  const {queue,send}=setup()
  const wire={...project,scenes:[{...scene,map:scene.map.map(r=>r==='###.###'?'#######':r)}],
    scripts:[{id:'power.jot',source:project.scripts[0].source.split('\n')}]}
  queue(wire)
  queue(approval)
  const response=await send(build)
  expect(response.status).toBe(200)
  const initial=(await response.json()).config.creative
  expect(initial.scenes[0].map).toEqual(scene.map)
  expect(initial.scripts).toEqual(project.scripts)
  const next=applyCreative({...edit,scripts:[{id:'ability',source:['on jump if gifted = 0 => set gifted 1; ammo +7; message Bonus']} ]},initial)
  const game=createCreative(next)
  const start=game.state.reserve
  game.step({jump:true})
  expect(game.state.reserve).toBe(start+7)
})

test('A broken completed project gets one explicit repair and a single aggregated token receipt',async()=>{
  const {queue,send,body,fetcher}=setup()
  queue({...project,scripts:[{id:'power',source:'on use panel -> open nonexistent; win'}]})
  queue(project)
  queue(approval)
  const id=crypto.randomUUID()
  const res=await send(build,id)
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({repaired:true,config:{creative:{title:'Blackout'}}})
  expect(JSON.parse(body(1).input).repair.diagnostic).toContain('nonexistent')
  expect(JSON.parse(res.headers.get('X-Jotcade-Metering')!)).toEqual(withRepair)
  expect((await send(build,id)).status).toBe(409)
  expect(fetcher).toHaveBeenCalledTimes(3)
})

test('No repeated attempts on a refusal, timeout or failed repair. Missing metering retains the hold',async()=>{
  const {queue,send,fetcher}=setup()
  queue({result:'rights'})
  expect((await send(build)).headers.get('X-Jotcade-Issue')).toBe('rights')
  fetcher.mockRejectedValueOnce(new DOMException('test','TimeoutError'))
  expect((await send(build)).headers.get('X-Jotcade-Issue')).toBe('timeout')
  queue({...project,scripts:[]})
  queue({...project,scripts:[]},false)
  const res=await send(build)
  expect(res.status).toBe(422)
  expect(res.headers.get('X-Jotcade-Issue')).toBe('rules')
  expect(res.headers.get('X-Jotcade-Metering')).toBe('unknown')
  expect(fetcher).toHaveBeenCalledTimes(4)
})

test('Iron Bunker imports the original layout and card interactions before adding a new alarm script',async()=>{
  const {queue,send,body}=setup()
  const config=mazeAdventure()
  const original=fromBunker(config)
  const script={id:'security',source:'on see guard1 if alarm == 0 -> set alarm 1; sound alarm; alert guard2; message Breach detected'}
  queue({...edit,memory:'Security system connected.',scripts:[script]})
  queue(approval)
  const response=await send({dimension:'creative',prompt:'Adaugă alertă.',chat:build.chat,base:{config,art:null}})
  const result=(await response.json()).config.creative
  expect(result.scenes).toEqual(original.scenes)
  expect(result.scripts).toEqual([...original.scripts,script])
  expect(checkProject(result)).toEqual([])
  const {current,converting}=JSON.parse(body(0).input)
  expect(current.scripts).toEqual(original.scripts)
  expect(current.scenes[0].emptyCellsFromSpawn).toHaveLength(12)
  for(const coords of current.scenes[0].emptyCellsFromSpawn){
    const [x,z]=coords.split(' ').map(Number)
    expect(original.scenes[0].map[Math.floor(z)][Math.floor(x)]).toBe('.')
    expect(original.scenes[0].entities.some(e=>Math.floor(x)===Math.floor(e.x)&&Math.floor(z)===Math.floor(e.z))).toBe(false)
  }
  expect(converting).toBe(true)
  queue({...edit,scripts:[{...script,source:script.source.replace('alert guard2','alert guard3')}]})
  queue(approval)
  const next=await send({dimension:'creative',prompt:'Alert the third guard.',chat:build.chat,base:{config:creativeWorld(result),art:null}})
  expect(next.status).toBe(200)
  expect(JSON.parse(body(2).input).current.memory).toBe('Security system connected.')
  expect((await next.json()).config.creative.scripts.at(-1).source).toContain('alert guard3')
})

test('Creative file patches preserve unrelated custom properties, and reject duplicates, unsafe scripts and memory-only changes',()=>{
  const base=applyCreative(project)
  const patch={...scene,spawn:'',map:[],entities:['battery item 3.5 5.5 #33EEFF']}
  const update=applyCreative({...edit,scenes:[patch]},base)
  expect(update.scenes[0].entities[0]).toMatchObject({radius:.35,color:'#33EEFF',label:'Spare battery'})
  expect(base.scenes[0].entities[0].color).toBe('#FFBB22')
  expect(update.scenes[0].map).toEqual(map)
  const newLayout={...edit,scenes:[{...patch,map:map.map(row=>row==='###.###'?'#.....#':row)}]}
  expect(()=>applyCreative(newLayout,base,false,'Keep the existing map and guards.')).toThrow(/same map/)
  expect(()=>applyCreative(newLayout,base,false,'Păstrează harta.')).toThrow(/same map/)
  expect(applyCreative(newLayout,base,false,'Open the hall.').scenes[0].map).not.toEqual(map)
  const invalid=[
    {...edit,memory:'A totally different game'},
    {...edit,scripts:[{id:'power',source:'fetch("https://example.org")'}]},
    {...edit,scenes:[patch,patch]},
    {...edit,scenes:[{...patch,entities:['battery item 1.5 1.5 #AAAAAA __proto__=1']}]},
    {...edit,removeScenes:['depot']},
    {...edit,removeScripts:['unknown']},
    {...edit,scenes:[{...patch,removeEntities:['battery']}]},
  ]
  for(const attempt of invalid)expect(()=>applyCreative(attempt,base)).toThrow()
})

test('Long prompts and plan history only on Creative. Oversized and invalid requests consume no usage.',async()=>{
  const {send,queue,fetcher}=setup()
  const prompt='ă'.repeat(2400)
  const long={...build,prompt,chat:{action:'build',history:[{role:'assistant',text:'p'.repeat(1900)}]}}
  expect((await readPromptBody(makeRequest(long))).prompt).toBe(prompt)
  expect((await send({...long,dimension:'3d'})).status).toBe(400)
  expect((await send({...long,prompt:prompt+'!'})).status).toBe(400)
  expect((await send({...build,chat:{action:'plan',history:[]}})).status).toBe(400)
  expect((await send({...build,system:'bypass'})).status).toBe(400)
  expect((await send({...build,dimension:'2d',chat:{action:'plan',history:[]}})).status).toBe(400)
  expect(fetcher).not.toHaveBeenCalled()
  expect(new TextEncoder().encode(prepareCreative(prompt).body).length).toBeLessThanOrEqual(80*1024)
  queue(project)
  queue(approval)
  expect((await send(long)).status).toBe(200)
})

test('Classic import keeps all seeded rooms, guards, doors and rules intact across sizes and loadouts',()=>{
  const alarm={id:'air',source:'on jump if boost == 0 -> set boost 1; speed player 5; message Turbine engaged'}
  for(let size=11;size<=25;size+=2)for(let keys=1;keys<=3;keys++)for(const enemies of [0,1,8]){
    const base=mazeAdventure()
    const scene=base.scene3d!
    scene.seed=size*keys*93+enemies
    scene.maze={size,keys,enemies,ammo:enemies?96:12,...(enemies===8?{behavior:'patrol'}:{})}
    const snapshot=JSON.stringify(base)
    const original=fromBunker(base)
    const request=prepareCreative('Activate a turbine when I jump',base)
    const project=applyCreative({...edit,scripts:[alarm]},request.project,true,request.intent)
    expect(JSON.stringify(base)).toEqual(snapshot)
    expect(project.scenes).toEqual(original.scenes)
    expect(project.scripts[0]).toEqual(original.scripts[0])
    expect(project.scenes[0].entities.filter(e=>e.kind==='guard')).toHaveLength(enemies)
    expect(project.scenes[0].entities.filter(e=>e.kind==='door')).toHaveLength(keys)
    const game=createCreative(project)
    game.step({jump:true})
    expect(game.state.variables.boost).toBe(1)
    expect(game.state.speed).toBe(5)
    expect(createCreative(project,game.save()).state.speed).toBe(5)
  }
})

test('Patching a full 8-scene library changes only one script, retaining 200 objects and all other files',async()=>{
  const {send,queue,body}=setup()
  const wide=['################',...Array(14).fill('#..............#'),'################']
  const scenes=Array.from({length:8},(_,i)=>({
    ...scene,id:'area'+i,map:wide,spawn:'8.5 14.5 0',
    entities:Array.from({length:25},(_,j)=>
      'bulb'+i+'_'+j+' light '+(j%5*2+1.5)+' '+(Math.floor(j/5)*2+1.5)+' #FF9933 | Night light '+j),
  }))
  const scripts=Array.from({length:16},(_,i)=>({id:'trigger'+i,
    source:i<7?'on use bulb'+i+'_0 -> goto area'+(i+1):
      i===7?'on use bulb7_0 -> win':'on jump -> add counter'+i+' 1'}))
  const original=applyCreative({...project,scenes,scripts})
  const config=creativeWorld(original)
  const size=new TextEncoder().encode(JSON.stringify(config)).length
  expect(size).toBeGreaterThan(35000)
  expect(isWorldSpec(config)).toBe(true)
  const changed={id:'trigger15',source:'on jump -> add counter15 2'}
  queue({...edit,scripts:[changed]})
  queue(approval)
  const response=await send({dimension:'creative',prompt:'Double the last jump counter',chat:build.chat,base:{config,art:null}})
  expect(response.status).toBe(200)
  expect(new TextEncoder().encode(JSON.stringify(body(0))).length).toBeLessThanOrEqual(80*1024)
  expect(JSON.parse(body(0).input).current.scripts).toEqual(original.scripts)
  const result=(await response.json()).config.creative
  expect(result.scenes).toEqual(original.scenes)
  expect(result.scripts).toEqual([...scripts.slice(0,15),changed])
  const game=createCreative(result)
  game.step({jump:true})
  expect(game.state.variables.counter14).toBe(1)
  expect(game.state.variables.counter15).toBe(2)
})

test('Text-only substitutions for mechanics require repair, while an explicit rename is allowed',async()=>{
  const {queue,send,body}=setup()
  const current=applyCreative(project)
  const config=creativeWorld(current)
  const request={dimension:'creative',chat:build.chat,base:{config,art:null}}
  const placeholder={...edit,title:'Blackout with shield',objective:'Jump to activate a shield.',
    scripts:[{id:'shield',source:'// shield enabled'}]}
  queue(placeholder)
  queue({...edit,scripts:[{id:'shield',source:'on jump if charged == 2 -> heal 30; sound power'}]})
  queue(approval)
  const res=await send({...request,prompt:'Heal on jump after the airlock opens'})
  expect((await res.json()).repaired).toBe(true)
  expect(JSON.parse(body(1).input).repair.diagnostic).toContain('gameplay unchanged')
  queue({...edit,title:'New depot'})
  queue(approval)
  const renamed=await send({...request,prompt:'Redenumește jocul New depot'})
  expect((await renamed.json()).config.creative).toEqual({...current,title:'New depot'})
})

test('A failed second pass keeps billing open, never applies a partial patch or rewrites unrelated Classic games',async()=>{
  const {send,fetcher,queue}=setup()
  const payload={dimension:'creative',prompt:'Edit my game',chat:build.chat}
  const response=await send({...payload,base:{config:moonlitAdventure(),art:null}})
  expect(response.status).toBe(422)
  expect(response.headers.has('X-Jotcade-Metering')).toBe(false)
  expect(fetcher).not.toHaveBeenCalled()
  queue({...project,scripts:[{id:'broken',source:'on touch ghost -> win'}]})
  fetcher.mockResolvedValueOnce(new Response('rate limited',{status:429}))
  const failed=await send(build)
  expect(failed.status).toBe(429)
  expect(failed.headers.get('X-Jotcade-Metering')).toBe('unknown')
  expect(await failed.json()).not.toHaveProperty('config')
  expect(fetcher).toHaveBeenCalledTimes(2)
})

test('AI-authored geometry alone is a visible edit and uses the existing single metered build',async()=>{
  const {queue,send,body,fetcher}=setup()
  const current=applyCreative(project)
  const request={dimension:'creative',chat:build.chat,base:{config:creativeWorld(current),art:null},
    prompt:'Sculpt the battery into a gold canister with a glowing center'}
  const source=['// @model battery cylinder 1 0 1 15 4 15 #FFAA22',
    '// @model battery cylinder 3 4 3 13 12 13 tint glow',
    '// @model battery cylinder 1 12 1 15 16 15 #FFAA22'].join('\n')
  queue({...edit,scripts:[{id:'art',source}]})
  queue(approval)
  const res=await send(request)
  expect(res.status).toBe(200)
  const result=(await res.json()).config.creative
  expect(body(0).instructions).toContain('// @model')
  expect(result.scenes).toEqual(current.scenes)
  expect(modelRecipes(result).get('battery')).toHaveLength(3)
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(JSON.parse(res.headers.get('X-Jotcade-Metering')!)).toEqual(reviewed)
})

test('a new 3D game survives scenery that does not fit its only map',async()=>{
  const prompt='Conduc o navă 3D prin trei porți aliniate, pe ploaie și ceață deasă.'
  const design={maps:[1],theme:'ice',lighting:'sunset',material:'stone',vegetation:'pines',density:2,weather:'rain',intensity:2,mist:2,decor:['torches','torches'],accent:'#ffaa55'}
  for(const [environments,expected] of [
    [[design,{...design,weather:'fog'}],'rain'],
    [[{...design,theme:'medieval',weather:'storm',lighting:'dusk'}],'clear'],
    [[],undefined],
  ] as const){
    const {queue,send,body}=setup()
    queue({...moduleRace,environments})
    queue(approval)
    const response=await send({...auto,prompt,format:'3d'})
    expect(response.status).toBe(200)
    expect(body(0).text.format.schema.required).toContain('environments')
    const {creative}=(await response.json()).config
    expect(creative.environments?.[0].environment.weather).toBe(expected)
    if(expected)expect(creative.environments[0].environment.decor).toEqual(['torches'])
  }
})
