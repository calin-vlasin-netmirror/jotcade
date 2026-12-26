import {readFileSync} from 'node:fs'
import {test,expect,vi} from 'vitest'
import {suggestEngine} from '../src/development/route'
import {turnBody} from '../src/studioChat'
import {createCreative} from '../src/creative/physics'
import {checkProject,creativeWorld} from '../src/creative/project'
import {prepareCreative,generateCreative} from './creative'
import {missionIntent,compileMission,missionRuns} from './creativeMission'
import {playScenarios} from './creativeScenarios'

const prompt=readFileSync('server/fixtures/command-bunker.txt','utf8').trim()
const blueprint={result:'project',title:'Operation Night Ledger',seed:195,size:'medium',patrols:5,
  medkits:3,ammo:3,objective:'documents',music:true,automatic:true,material:'stone',light:'amber',pulse:true}

test('Auto keeps the full Romanian 3D brief on the FPS runtime, including confirmation turns',()=>{
  const body=turnBody('thread',0,'build',prompt)
  expect(body).toMatchObject({format:'fps',dimension:'creative',prompt})
  const request=prepareCreative(body.prompt)
  expect(request).toMatchObject({format:'fps',intent:prompt,mission:true,scenery:false})
  expect(JSON.parse(request.body).text.format.name).toBe('jotcade_fps_mission_v1')
  expect(prepareCreative('Build the game we just planned.',undefined,[{role:'user',text:prompt},{role:'assistant',text:'Format: FPS'}]).mission).toBe(true)
  expect(suggestEngine('3D puzzle la 60 FPS. '+'.'.repeat(550))?.format).toBe('3d')
  expect(suggestEngine('Nu vreau FPS. Vreau 3D. '+'.'.repeat(550))?.format).toBe('3d')
  expect(suggestEngine('First person shooter 3D with crafting. '+'.'.repeat(550))?.format).toBe('3d')
  expect(turnBody('id',0,'build',prompt,undefined,'creative','3d').format).toBe('3d')
  expect(missionIntent('Single level FPS maze, command room documents then exit')).toBe(true)
  expect(missionIntent('Maze with three levels, command room documents then exit')).toBe(false)
  expect(prepareCreative('FPS with a key and door in a 3D bunker').mission).toBe(false)
  expect(prepareCreative(prompt,creativeWorld(compileMission(blueprint,prompt))).mission).toBe(false)
})

test('real input reaches the central plans, opens extraction and replays the weapon pickup',()=>{
  const p=compileMission(blueprint,prompt)
  expect(checkProject(p)).toEqual([])
  expect(p.scenes).toHaveLength(1)
  const scene=p.scenes[0],sim=createCreative(p)
  expect(scene.entities.filter(e=>e.kind==='guard')).toHaveLength(5)
  expect(scene.entities.find(e=>e.id==='archive')).toMatchObject({x:11.5,z:11.5})
  expect(scene.entities.some(e=>e.id==='westFlag')).toBe(true)
  expect(sim.state).toMatchObject({weapon:'pistol',music:'battle',hp:100})
  const tests=missionRuns(p)
  const run=(step:string)=>{
    const [key,amount='1']=step.split(' ')
    for(let i=0;i<Number(amount);i++)sim.step({forward:+(key==='up'),right:+(key==='right')-+(key==='left'),use:key==='use'})
  }
  const actions=tests[1].actions.split(';')
  actions.slice(0,5).forEach(run)
  expect(sim.state).toMatchObject({weapon:'automatic',focus:'archive',status:'running'})
  expect(sim.state.entities.find(e=>e.id==='evac')?.color).toBe('#FF3838')
  run('use')
  expect(sim.state.variables.cleared).toBe(1)
  expect(sim.state.entities.find(e=>e.id==='evac')?.color).toBe('#5DFFAB')
  actions.slice(6).forEach(run)
  expect(sim.state.status).toBe('won')
  expect(createCreative(p,sim.save()).state).toEqual(sim.state)
  expect(playScenarios(p,tests)[0]).toMatchObject({status:'running',result:'matched'})
})

test('patrol combat can end the run at zero health',()=>{
  const sim=createCreative(compileMission({...blueprint,objective:'officer'},prompt))
  const patrol=sim.state.entities.find(e=>e.id==='patrol0')!
  const first=[patrol.x,patrol.z]
  for(let i=0;i<18;i++)sim.step({forward:1})
  expect([patrol.x,patrol.z]).not.toEqual(first)
  for(let i=0;i<36;i++)sim.step({right:1})
  for(let i=0;i<55;i++)sim.step({forward:1})
  for(let i=0;i<36;i++)sim.step({right:-1})
  for(let i=0;i<800;i++)sim.step()
  expect(sim.state).toMatchObject({status:'lost',hp:0})
})

test('all map sizes and both goals support locked exit and actual victory across seeds',()=>{
  const failed:string[]=[]
  for(const size of ['small','medium','large'])for(const objective of ['documents','officer']){
    for(const seed of [0,1,19,757,3888,65535]){
      const p=compileMission({...blueprint,objective,seed,size,patrols:8,medkits:4,ammo:4,automatic:!!(seed%2)},prompt)
      const {map,entities}=p.scenes[0]
      const seen=new Set([map.length+1])
      for(const i of seen)for(const j of [i+1,i-1,i+map.length,i-map.length]){
        if(map[Math.floor(j/map.length)][j%map.length]==='.')seen.add(j)
      }
      expect(seen.size).toBe(map.join('').split('.').length-1)
      expect(new Set(entities.map(e=>[e.x,e.y,e.z].join(','))).size).toBe(entities.length)
      for(const t of playScenarios(p,missionRuns(p)))if(t.result!=='matched')failed.push([size,objective,seed,t.test.name,t.outcome].join(' '))
    }
  }
  expect(failed).toEqual([])
})
test('reject malformed blueprints and preserve upstream refusals',()=>{
  for(const change of [{seed:65536},{ammo:5},{objective:'win'},{title:'<script>'},{patrols:-1},{music:'on'}]){
    expect(()=>compileMission({...blueprint,...change},prompt)).toThrow()
  }
  for(const result of ['rights','unsafe','unsupported']){
    expect(()=>compileMission({result},prompt)).toThrow(expect.objectContaining({issue:result}))
  }
})
test('the build and independent review both see the original brief and measured extraction',async()=>{
  const send=vi.fn<typeof fetch>()
  for(const answer of [blueprint,{checks:[{requirement:'Extraction',status:'matched',evidence:'Measured victory'}],problems:[],tests:[]}]){
    send.mockResolvedValueOnce(Response.json({status:'completed',
      usage:{input_tokens:121,output_tokens:100,input_tokens_details:{cached_tokens:0}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answer)}]}]}))
  }
  const record=vi.fn()
  const result=await generateCreative(prepareCreative(prompt),'mock',send,record)
  expect(result.playtest).toMatchObject({won:true,repaired:false})
  expect(record).toHaveBeenCalledWith({inputTokens:242,outputTokens:200,cachedTokens:0})
  const review=JSON.parse(JSON.parse(String(send.mock.calls[1][1]?.body)).input)
  expect(review).toMatchObject({format:'fps',request:prompt,measured:[{status:'running'},{status:'won'}]})
})
