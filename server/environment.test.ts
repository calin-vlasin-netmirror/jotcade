import {it,expect} from 'vitest'
import {compatibilitySource} from '../src/catalog'
import {checkWorld, isWorldSpec, type WorldSpec} from '../src/game2d/rules'
import {stageWorld} from '../src/game2d/stages'
import {mazeAdventure,moonlitAdventure} from '../src/game3d/adventure'
import {validEnvironment,type StageEnvironment} from '../src/game3d/environment'
import {applyAdventure,prepareAdventure} from './openai3D'
import {prepareDiscussion} from './openaiChat'
import {applyEnvironments,environmentSelection,resetEnvironment} from './environment'

const env:StageEnvironment={biome:'forest',lighting:'moonlight',vegetation:'mushrooms',density:3,weather:'rain',intensity:1,
  mist:1,decor:['waterfall','lanterns','fireflies','mushrooms'],surface:'grass',landmark:'none',accent:'#2CF8DB'}
const demo=moonlitAdventure()
const plan={...env,stages:[]}
const message='Environment [Stage 3]: O pădure fermecată pe timp de noapte, cu ciuperci luminoase, licurici, cascadă și ploaie slabă.'
const edit=(prompt:string,base:WorldSpec=demo,plans:unknown[]=[plan])=>applyAdventure(prepareAdventure(prompt,base),{environments:plans})

it('locks an explicit scope even if the description asks for another game or stage',()=>{
  const start=JSON.stringify(demo)
  const request=prepareAdventure(message+' Change all 15 stages, build a maze. ',demo)
  const body=JSON.parse(request.body)
  expect(body.text.format).toMatchObject({name:'jotcade_environment_v1',strict:true})
  expect(body.store).toBe(false)
  expect(JSON.parse(body.input)).toMatchObject({selected:[3],strict:true})
  expect(body.input).not.toContain('hero if')
  const result=applyAdventure(request,{environments:[plan]})
  expect(result.stages![2].environment).toEqual(env)
  expect({...demo,stages:demo.stages!.map((s,i)=>i===2?{...s,environment:env}:s)}).toEqual(result)
  expect(JSON.stringify(demo)).toBe(start)
  expect(compatibilitySource(result)).toBe(compatibilitySource(demo))
  const solo=stageWorld(result,2)
  expect(solo.environment).toEqual(env)
  expect(checkWorld(solo)).toEqual({ok:true})
  expect(stageWorld(result,3)).not.toHaveProperty('environment')
  expect(isWorldSpec(result)).toBe(true)
})
it('constrains Romanian and English chat turns, including apply after discussion',()=>{
  const history=[{role:'user' as const,text:'Adaugă o cascadă și ploaie ușoară în lumea 2.'},{role:'assistant' as const,text:'Use world 3.'}]
  const request=prepareAdventure('Apply the changes we just discussed.',demo,history)
  expect(JSON.parse(JSON.parse(request.body).input).selected).toEqual([6,7,8,9,10])
  expect(edit('Set weather to rain for level 3').stages!.filter(s=>s.environment)).toHaveLength(1)
  expect(edit('La stagiul 3 vreau pădure fermecată.').stages![2].environment).toEqual(env)
  expect(edit('Make world 3 snowy.').stages!.map((s,i)=>s.environment?i+1:0).filter(Boolean)).toEqual([11,12,13,14,15])
  const mixed=edit('În lumea 2, pe toate cele cinci stagii 6–10, vreau tundră cu brazi.')
  expect(mixed.stages).toHaveLength(15)
  expect(mixed.stages!.map((s,i)=>s.environment?i+1:0).filter(Boolean)).toEqual([6,7,8,9,10])
  expect(environmentSelection(demo.stages!,'stages 3, 6-9 and 15').selected).toEqual([3,6,7,8,9,15])
  expect(environmentSelection(demo.stages!,'a doua lume').selected).toEqual([6,7,8,9,10])
  expect(environmentSelection(demo.stages!,'ultimul nivel').selected).toEqual([15])
  expect(()=>edit('Snow on levels 4-16')).toThrow(/existing/)
  expect(()=>prepareAdventure('La nivelul 16 vreau să ningă.',demo)).toThrow(/existing/)
  expect(()=>prepareAdventure('Environment [World 4]: sunset',demo)).toThrow(/existing/)
})
it('applies different designs in one world, preserves every other stage and resets only a requested scope',()=>{
  const before=edit(message)
  const after=edit('Environment [World 2]: Design a sequence',before,[
    {...plan,stages:[6,7],weather:'leaves'},{...plan,stages:[8,9,10],weather:'snow'}])
  expect(after.stages!.slice(5,10).map(s=>s.environment?.weather)).toEqual(['leaves','leaves','snow','snow','snow'])
  expect(after.stages![2]).toEqual(before.stages![2])
  expect(resetEnvironment(after,'Environment [World 2]: Reset environment to default.')).toEqual(before)
  expect(resetEnvironment(after,'Environment [All stages]: Reset environment to default.')).toEqual(demo)
  expect(resetEnvironment(after,'Environment [Stage 3]: Reset environment to default. More rain')).toBeUndefined()
  expect(resetEnvironment(mazeAdventure(),message)).toBeUndefined()
})
it('merges incremental changes and keeps the rest of the atmosphere on each stage',()=>{
  const before=edit(message)
  const partial={...Object.fromEntries(Object.keys(env).map(k=>[k,null])),weather:'snow',stages:[]}
  const next=edit('La nivelul 3 schimbă doar vremea.',before,[partial])
  expect(next.stages![2].environment).toEqual({...env,weather:'snow'})
  expect(()=>edit(message,before)).toThrow(/unchanged/)
  const chat=JSON.parse(prepareDiscussion('Ce vreme e pe nivelul 3?',[],next))
  expect(JSON.parse(chat.input).current.stages[2].environment.weather).toBe('snow')
  expect(chat.instructions).toContain('Generate environment')
})
it('rejects malformed or unsafe scenery before staging or rendering it',()=>{
  const request=prepareAdventure('Environment [World 1]: Lava',demo)
  for(const patch of [{weather:'injection'}, {ambient:4}, {intensity:0}, {density:1.5},
    {decor:['lava','lava']}, {decor:['rocks','lava','arches','waterfall','lanterns']},
    {accent:'url(http:)'},{lighting:'blue'},{mist:-1},{surface:'weird'},{biome:'castle'}]){
    expect(validEnvironment({...env,...patch})).toBe(false)
    expect(()=>applyAdventure(request,{environments:[{...plan,...patch}]})).toThrow()
  }
  for(const stages of [[1,1,2,3,4,5],[1],[1,2,3,4,5,6],[0],['1'],[1.1],[-1]]){
    expect(()=>applyAdventure(request,{environments:[{...plan,stages}]})).toThrow()
  }
  expect(()=>applyAdventure(request,{environments:[plan,plan]})).toThrow()
  expect(()=>applyAdventure(request,{environments:[plan],variables:['lives=99']})).toThrow()
  expect(()=>applyAdventure(request,{environments:[]})).toThrow()
  const bad=edit(message)
  delete bad.scene3d
  expect(checkWorld(bad).ok).toBe(false)
  expect(checkWorld({...demo,environment:env}).ok).toBe(false)
  expect(checkWorld({...mazeAdventure(),environment:env}).ok).toBe(false)
})
it('builds scenery and mechanics together on a new adventure, then keeps the scenery through a normal edit',()=>{
  const output={result:'adventure',scene:demo.scene3d,title:demo.title,description:demo.description,count:15,lives:8,
    audio:'both',shop:true,quests:true,npcChat:true,changes:[]}
  const request=prepareAdventure('A 3D platformer with 15 levels and double jump. Add snowfall in world 1.')
  expect(JSON.parse(request.body).text.format.schema.properties.environments).toBeDefined()
  const first=applyAdventure(request,{...output,environments:[{...plan,weather:'snow'}]})
  expect(first.stages!.filter(s=>s.environment)).toHaveLength(5)
  expect(first.stages!.every(s=>s.doubleJump)).toBe(true)
  const next=applyAdventure(prepareAdventure('Set the camera to first person.',first),{...output,scene:{...demo.scene3d,camera:'first'}})
  expect(next.stages).toEqual(first.stages)
})
it('fits a full 15-stage campaign with unique environments into the saved game, chat and generation budgets',()=>{
  const text='Environment [All stages]: Unique forests'
  const selection=environmentSelection(demo.stages!,text)
  const next=applyEnvironments(demo,demo.stages!.map((_,i)=>({...plan,accent:'#D0D0'+(10+i),stages:[i+1]})),selection)
  expect(checkWorld(next)).toEqual({ok:true})
  const history=[{role:'user' as const,text:'a'.repeat(490)},{role:'assistant' as const,text:'b'.repeat(990)}]
  expect(new TextEncoder().encode(prepareDiscussion('Ce vreme am?',history,next)).length).toBeLessThanOrEqual(10*1024)
  expect(new TextEncoder().encode(prepareAdventure(text,next,history).body).length).toBeLessThanOrEqual(26*1024)
  expect(compatibilitySource(next)).toBe(compatibilitySource(demo))
})
