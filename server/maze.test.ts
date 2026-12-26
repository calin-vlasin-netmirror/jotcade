import { expect, test } from 'vitest'
import { isWorldSpec } from '../src/game2d/rules'
import { bunkerScene, mazeAdventure, moonlitAdventure } from '../src/game3d/adventure'
import { compatibilitySource } from '../src/catalog'
import { prepareAdventure, wantsAdventure, applyAdventure } from './openai3D'
import { prepareDiscussion } from './openaiChat'

const starter=mazeAdventure()
const proposal={result:'maze',title:'Iron Bunker Maze',seed:2317,size:17,keys:3,enemies:4,ammo:48,behavior:'stationary'}
const prompt='Creează un FPS numit Iron Bunker Maze, cu un labirint 19×19, pereți, 2 uși, 2 chei, 6 gardieni și 60 de cartușe.'
const apply='Apply the changes we just discussed.'
const history=[{role:'user' as const,text:prompt},{role:'assistant' as const,text:'Vrei o idee de hartă?'}]

test('maze requests select a first person maze in Romanian or English, preserving explicit 2D requests',()=>{
  for(const text of [prompt,'un labirint 3D','maze','FPS','First-person shooter','shooter la persoana întâi','uși și chei']){
    expect(wantsAdventure(text)).toBe(true)
    expect(JSON.parse(prepareAdventure(text).body).text.format.name).toBe('jotcade_maze_v2')
  }
  expect(wantsAdventure('a maze in 2D')).toBe(false)
  expect(wantsAdventure('platformer fără labirint')).toBe(false)
  expect(wantsAdventure('Optimize to 60 FPS')).toBe(false)
  expect(wantsAdventure('Build the game we just planned.',history)).toBe(true)
  expect(JSON.parse(prepareAdventure('give it 2 guards',undefined,history).body).text.format.name).toBe('jotcade_maze_v2')
  expect(JSON.parse(prepareAdventure('a new 3D platformer',undefined,history).body).text.format.name).toBe('jotcade_3d_v1')
  expect(JSON.parse(prepareAdventure('add another platform',moonlitAdventure(),history).body).text.format.name).toBe('jotcade_3d_v1')
})

test('bounded maze plan compiles an FPS mission with real key counts, no platformer stages and no untrusted scripts',()=>{
  const request=prepareAdventure(prompt)
  const body=JSON.parse(request.body)
  expect(body.store).toBe(false)
  expect(body.text.format).toMatchObject({strict:true,schema:{additionalProperties:false}})
  expect(body.text.format.schema.required.sort()).toEqual(Object.keys(proposal).sort())
  expect(JSON.parse(body.input).request).toBe(prompt)
  const game=applyAdventure(request,{...proposal,title:'Bunker run'})
  expect(game.title).toBe('Iron Bunker Maze')
  expect(game.scene3d).toEqual({...bunkerScene,maze:{size:19,keys:2,enemies:6,ammo:60}})
  expect(game.stages).toBeUndefined()
  expect(game.rules).toEqual([])
  expect(isWorldSpec(game)).toBe(true)
  for(const bad of [{size:14},{size:27},{keys:0},{keys:4},{enemies:-1},{enemies:9},{ammo:11},{ammo:97},
    {behavior:null},{behavior:'teleport'},{seed:1.5},{seed:100000},{title:'<svg>'},{script:'x'},{route:'zigzag'},{result:'unsafe'},{result:'rights'},{result:'unsupported'}])
    expect(()=>applyAdventure(request,{...proposal,...bad})).toThrow()
  expect(()=>prepareAdventure('Bring me a maze with 10 keycards')).toThrow()
})

test('discussion and apply replace an old zigzag mission without carrying over its boss or overwriting the previous version',()=>{
  const old=moonlitAdventure()
  old.title='Iron Bunker Maze'
  old.scene3d!.route='zigzag'
  const original=JSON.stringify(old)
  const body=JSON.parse(prepareDiscussion('Deci mi-ai făcut ceva gen maze?',[],old))
  expect(body.instructions).toContain('zigzag route is still a platformer')
  expect(JSON.parse(body.input).current.scene3d.route).toBe('zigzag')
  const request=prepareAdventure(apply,old,history)
  expect(JSON.parse(JSON.parse(request.body).input).current).toEqual({title:old.title,mode:'platformer'})
  const next=applyAdventure(request,{...proposal,title:'Other'})
  expect(JSON.stringify(old)).toBe(original)
  expect(next.title).toBe(old.title)
  expect(next.scene3d?.route).toBe('maze')
  expect(next.scene3d?.maze?.keys).toBe(2)
  expect(next.quests).toBeUndefined()
  expect(next.npcChat).toBeUndefined()
  expect(compatibilitySource(next)).not.toEqual(compatibilitySource(old))
})

test('existing maze edits, discussion and no-change detection use the actual settings',()=>{
  const current=JSON.parse(JSON.parse(prepareDiscussion('Ce am de făcut?',[],starter)).input).current
  expect(current.scene3d).toEqual(bunkerScene)
  expect(current.stages).toBeUndefined()
  expect(current.progression).toMatch(/keycards/)
  const edit=prepareAdventure('Fără inamici',starter)
  expect(JSON.parse(JSON.parse(edit.body).input).current).toMatchObject({mode:'maze',keys:3,seed:2317})
  const next=applyAdventure(edit,{...proposal,title:'New game',enemies:0})
  expect(next.title).toBe(starter.title)
  expect(next.scene3d?.maze).toEqual({...bunkerScene.maze,enemies:0})
  expect(compatibilitySource(next)).not.toEqual(compatibilitySource(starter))
  expect(()=>applyAdventure(prepareAdventure('Fără inamici',next),proposal)).toThrow(/No maze settings changed/)
  const renamed=applyAdventure(prepareAdventure('Rename it Shifting Sands',starter),{...proposal,title:'Shifting Sands'})
  expect(renamed.title).toBe('Shifting Sands')
  expect(compatibilitySource(renamed)).toEqual(compatibilitySource(starter))
})

test('explicit quantities override stale model fields without replacing edited lighting, metadata, scenery or audio',()=>{
  const game=mazeAdventure({...bunkerScene,sky:'sunset',heroColor:'#FEFE01'})
  game.audio='both'
  game.description='A different story'
  game.background='#091806'
  game.theme='dusk'
  for(const text of ['Set guards to 6','Pune 6 gardieni','Schimbă numărul de inamici la 6']){
    const edited=applyAdventure(prepareAdventure(text,game),proposal)
    expect(edited).toEqual({...game,scene3d:{...game.scene3d,maze:{...bunkerScene.maze,enemies:6}}})
  }
  const quantities=applyAdventure(prepareAdventure('Set keys to 1 and ammo to 36.',game),proposal)
  expect(quantities.scene3d?.maze).toEqual({...bunkerScene.maze,keys:1,ammo:36})
  const relative=applyAdventure(prepareAdventure('Adaugă 2 gardieni',game),{...proposal,enemies:6})
  expect(relative.scene3d?.maze?.enemies).toBe(6)
})

test('patrol, detection and pursuit from Studio apply to actual guards while the old revision and map stay intact',()=>{
  const old=mazeAdventure({...bunkerScene,seed:70001,maze:{size:13,keys:2,enemies:5,ammo:32}})
  const original=JSON.stringify(old)
  const movement='Adaugă inamici care patrulează, mă detectează și mă urmăresc prin labirint.'
  const conversation=[{role:'user' as const,text:movement},{role:'assistant' as const,text:'Pot adăuga patrule.'}]
  const discussion=JSON.parse(prepareDiscussion(movement,[],old))
  expect(JSON.parse(discussion.input).current.guardBehavior).toBe('stationary')
  expect(discussion.instructions).toMatch(/last known position/)
  for(const text of [movement,apply,'Make enemies patrol and chase me on sight','Gardienii să mă urmărească']){
    const request=prepareAdventure(text,old,conversation)
    const body=JSON.parse(request.body)
    expect(JSON.parse(body.input).specified.behavior).toBe('patrol')
    const next=applyAdventure(request,proposal)
    expect(next).toEqual({...old,scene3d:{...old.scene3d,maze:{...old.scene3d!.maze,behavior:'patrol'}}})
    expect(compatibilitySource(next)).not.toEqual(compatibilitySource(old))
    expect(JSON.stringify(old)).toBe(original)
    expect(JSON.parse(JSON.parse(prepareDiscussion('Ce fac acum?',[],next)).input).current.guardBehavior).toBe('patrol')
    expect(()=>applyAdventure(prepareAdventure(movement,next),proposal)).toThrow(/No maze settings changed/)
    for(const off of ['Keep guards stationary','Nu mă mai urmăriți','Oprește patrularea','Fără patrule','Change patrolling guards to stationary ones']){
      const reverted=applyAdventure(prepareAdventure(off,next),{...proposal,behavior:'patrol'})
      expect(reverted).toEqual(old)
      expect(compatibilitySource(reverted)).toEqual(compatibilitySource(old))
    }
  }
})

test('maze guard counts remain bounded, an empty maze can gain patrols, and clearing guards removes their behavior',()=>{
  const active=applyAdventure(prepareAdventure('Build an FPS maze with 6 patrolling guards'),proposal)
  expect(active.scene3d!.maze).toEqual({...bunkerScene.maze,enemies:6,behavior:'patrol'})
  const fewer=applyAdventure(prepareAdventure('Set guards to 2',active),proposal)
  expect(fewer.scene3d!.maze).toEqual({...bunkerScene.maze,enemies:2,behavior:'patrol'})
  expect(()=>prepareAdventure('Set 9 patrolling guards',active)).toThrow()
  for(const text of ['Fără inamici','Set guards to 0','Remove all guards']){
    const empty=applyAdventure(prepareAdventure(text,active),{...proposal,behavior:'patrol'})
    expect(empty.scene3d!.maze).toEqual({...bunkerScene.maze,enemies:0})
    expect(Object.hasOwn(empty.scene3d!.maze!,'behavior')).toBe(false)
    const resumed=applyAdventure(prepareAdventure('Adaugă patrule',empty),{...proposal,enemies:0})
    expect(resumed.scene3d!.maze?.behavior).toBe('patrol')
    expect(resumed.scene3d!.maze!.enemies).toBeGreaterThan(0)
  }
  const mixed=applyAdventure(prepareAdventure('Pune 2 gardieni mobili și 60 de gloanțe, harta 19x19',starter),proposal)
  expect(mixed.scene3d!.maze).toEqual({size:19,keys:3,enemies:2,ammo:60,behavior:'patrol'})
})
