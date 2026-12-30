import {expect,it} from 'vitest'
import {allBaseGames} from '../../server/staging/baseGames.fixture'
import {figureFits,retainedArtwork,takesFigures} from '../artwork'
import {arenaWorld} from '../arena/project'
import {castTable} from '../bases/desk'
import {createFree,packFree,testProgram} from '../creative/free/game'
import {creativeWorld} from '../creative/project'
import type {CreativeProject} from '../creative/types'
import {moonlitAdventure} from '../game3d/adventure'
import {castOf,giveModel,hasRoom,modelOf,targetsOf,withCast} from './targets'

const village=creativeWorld({version:2,title:'Village',objective:'Walk',format:'3d',audio:'none',memory:'',scenes:[],scripts:[
  {id:'draw',name:'Draw',phase:'draw',source:"camera(0,5,9,0,0,0);model('hero',0,0,0,2);model(s.night?'wolf':'enemy',2,0,0,1);model('treasureChest',4,0,0,1);"},
  {id:'start',name:'Start',phase:'init',source:"s.night=false;s.goal=1;"},
]} as unknown as Parameters<typeof creativeWorld>[0])
const a=crypto.randomUUID(),b=crypto.randomUUID(),c=crypto.randomUUID(),d=crypto.randomUUID()
it('gives every figure of a 3D game its own model and takes it back',()=>{
  expect(takesFigures(village)).toBe(true)
  const targets=targetsOf(village),find=(kind:string)=>targets.find(target=>target.kind===kind)!
  expect(targets.map(target=>target.kind).sort()).toEqual(['chest','enemy','hero','wolf'])
  let cast=giveModel(find('wolf'),castOf(village),a,village)
  cast=giveModel(find('chest'),cast,b,village)
  expect(cast).toEqual({artwork:{'figure-wolf':a,'figure-chest':b},slots:{},models:{}})
  expect(modelOf(find('wolf'),cast)).toBe(a)
  expect(retainedArtwork(village,cast.artwork)).toEqual(cast.artwork)
  expect([figureFits('figure-chest',village),figureFits('figure-dragon',village),figureFits('figure-wolf',moonlitAdventure())]).toEqual([true,false,false])
  expect(giveModel(find('wolf'),giveModel(find('chest'),cast,undefined,village),undefined,village).artwork).toEqual({})
})
it('uses the three free places of an arena, one for each hero',()=>{
  const arena=arenaWorld(),targets=targetsOf(arena)
  expect(targets.length).toBeGreaterThan(3)
  expect(targets.every(target=>target.hero&&target.label)).toBe(true)
  let cast=[a,b,c].reduce((now,id,i)=>giveModel(targets[i],now,id,arena),castOf(arena))
  expect(new Set(Object.values(cast.slots)).size).toBe(3)
  expect(targets.slice(0,3).map(target=>modelOf(target,cast))).toEqual([a,b,c])
  expect([hasRoom(targets[0],cast),hasRoom(targets[3],cast)]).toEqual([true,false])
  expect(giveModel(targets[3],cast,d,arena)).toEqual(cast)
  cast=giveModel(targets[1],cast,undefined,arena)
  expect(hasRoom(targets[3],cast)).toBe(true)
  cast=giveModel(targets[3],cast,d,arena)
  expect(targets.slice(0,4).map(target=>modelOf(target,cast))).toEqual([a,undefined,c,d])
})
it('offers the player, opponents and objects of the other 3D games',()=>{
  const game=moonlitAdventure(),targets=targetsOf(game)
  expect(targets.map(target=>target.id)).toEqual(['modelHero','modelEnemy','modelProp'])
  expect(giveModel(targets[1],castOf(game,{modelProp:b}),a,game)).toMatchObject({artwork:{modelProp:b,modelEnemy:a},slots:{}})
})
it('replaces heroes and enemies that a base draws from simple shapes, in every 3D sample, and puts them back',()=>{
  const seen={games:0,shown:0,heroes:0},missing:string[]=[]
  for(const [name,text] of allBaseGames()){
    const project=JSON.parse(text) as CreativeProject
    if(project.format!=='3d')continue
    const config=creativeWorld(project),table=castTable(config.creative)
    expect(table,name).toBeTruthy()
    const targets=targetsOf(config),actors=targets.filter(target=>target.named)
    expect(actors[0]?.role,name).toBe(table!.actors.some(actor=>actor.role==='player')?'player':actors[0]?.role)
    expect(new Set(targets.map(target=>target.id)).size,name).toBe(targets.length)
    let cast=castOf(config)
    for(const target of actors)cast=giveModel(target,cast,crypto.randomUUID(),config)
    expect(actors.every(target=>modelOf(target,cast)),name).toBe(true)
    expect(new Set(Object.keys(cast.artwork)).size,name).toBe(actors.length)
    const next=creativeWorld(withCast(config.creative!,cast))
    expect(testProgram(next.creative!),name).toBeUndefined()
    expect(retainedArtwork(next,cast.artwork),name).toEqual(cast.artwork)
    // The same people are listed, each with the model that it got.
    const again=castOf(next,cast.artwork)
    expect(targetsOf(next).filter(target=>target.named).map(target=>modelOf(target,again)),name).toEqual(actors.map(target=>modelOf(target,cast)))
    const game=createFree(next.creative!),kinds=new Set<string>()
    for(let tick=0;tick<150;tick++){
      game.step(packFree(tick%20===5?16|8:8))
      if(tick%30===29)for(const {op,args} of game.frame().commands)if(op==='model')kinds.add(String(args[0]))
    }
    const hero=actors[0].figure?again.models[actors[0].figure]:actors[0].kind!
    seen.games++;if(kinds.has(hero))seen.heroes++;else missing.push(name+':'+actors[0].label)
    if(Object.values(again.models).some(kind=>kinds.has(kind)))seen.shown++
    let back=again
    for(const target of targetsOf(next))back=giveModel(target,back,undefined,next)
    expect(back,name).toEqual({artwork:{},slots:{},models:{}})
    expect(withCast(next.creative!,back).scripts,name).toEqual(config.creative!.scripts)
  }
  expect(seen.games).toBeGreaterThan(50)
  // Only a game about building has no hero.
  expect(missing.filter(name=>!name.startsWith('build'))).toEqual([])
},120_000)
