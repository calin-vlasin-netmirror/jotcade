import {describe,expect,test} from 'vitest'
import {compatibilitySource} from '../catalog'
import {createWorld,tickWorld,validateWorld} from '../game2d/rules'
import {encodeMazeInput,verifyWorld} from '../game2d/resume'
import {bunkerScene,mazeAdventure} from './adventure'
import {createMaze,packMazeInput,solveMaze,stepMaze,type MazeState} from './maze'

const loadout={size:17,keys:3,enemies:4,ammo:48,behavior:'patrol' as const}
const patrolSpec=()=>mazeAdventure({...bunkerScene,maze:{...loadout}})
function advance(s:MazeState,n:number,mask=0){
  for(let i=0;i<n;i++)stepMaze(s,mask)
}

// A straight hallway with a bolted entrance and two right-angle turns.
// Use the generated guard's real state machine on a controlled layout.
function hallway(){
  const s=createMaze({...loadout,size:11,enemies:1,keys:1},45)
  const tile=(x:number,z:number)=>z*s.size+x
  s.walls.fill(true)
  for(let x=1;x<=6;x++)s.walls[tile(x,5)]=false
  for(const [x,z] of [[6,6],[6,7],[7,7],[8,7]])s.walls[tile(x,z)]=false
  s.x=6.5;s.z=5.5;s.yaw=-Math.PI/2
  s.keys=[{x:8.5,z:7.5,taken:false}]
  s.doors=[{x:3.5,z:5.5,axis:'z',open:true,openedAt:0}]
  s.exit={x:1.5,z:5.5}
  const g=s.enemies[0]
  g.x=1.5;g.z=5.5;g.yaw=Math.PI/2
  g.patrol!.path=[tile(1,5),tile(2,5)]
  Object.assign(g.patrol!,{index:0,direction:1,next:tile(2,5)})
  return {s,g,tile}
}

describe('guard behavior',()=>{
  test('closed doors block patrols, detection, pursuit and shots in either direction',()=>{
    const {s,g}=hallway()
    s.doors[0].open=false
    advance(s,20)
    expect(g.x).toBeCloseTo(2)
    advance(s,50)
    expect(g.x).toBeLessThan(2)
    advance(s,90,packMazeInput(0,0,0,0,true))
    expect([g.hp,s.hp,g.mode,g.seenAt]).toEqual([2,100,'patrol',-1])
    s.doors[0].open=true
    advance(s,38)
    expect(g.mode).toBe('chase')
    expect(g.x).toBeGreaterThan(3.5)
    expect(s.hp).toBe(90)
  })

  test('a player beyond the vision cone can pass behind a guard until it turns or is hit',()=>{
    const {s,g}=hallway()
    g.yaw=-Math.PI/2
    stepMaze(s,0)
    expect(g.mode).toBe('patrol')
    g.yaw=-Math.PI/2
    stepMaze(s,packMazeInput(0,0,0,0,true))
    expect(g.mode).toBe('chase')
    expect(g.hp).toBe(1)
    advance(s,5,packMazeInput(0,0,0,0,true))
    expect(g.hp).toBe(0)
    const x=g.x
    advance(s,200)
    expect(g.x).toBe(x)
    expect(s.hp).toBe(100)
  })

  test('after sight is lost a guard only remembers the last visible tile and returns to patrol',()=>{
    const {s,g,tile}=hallway()
    advance(s,5)
    expect(g.mode).toBe('chase')
    s.x=8.5;s.z=7.5
    advance(s,60)
    expect(g.seenAt).toBe(-1)
    expect(g.patrol!.lastTile).toBe(tile(6,5))
    expect(g.z).toBe(5.5)
    expect(g.x).toBeGreaterThan(4.5)
    advance(s,25)
    expect(g.mode).toBe('search')
    const heading=g.yaw
    advance(s,15)
    expect(g.yaw).not.toBe(heading)
    advance(s,245)
    expect(g.mode).toBe('patrol')
    expect(g.x).toBeLessThanOrEqual(2.5)
    expect(s.hp).toBe(100)
  })

  test('a guard can reacquire around a corner and stop at a safe firing distance',()=>{
    const {s,g}=hallway()
    stepMaze(s,0)
    s.x=8.5;s.z=7.5
    advance(s,89)
    expect(g.mode).toBe('search')
    s.x=6.5
    advance(s,60)
    expect(g.mode).toBe('chase')
    expect(g.seenAt).toBeGreaterThan(90)
    advance(s,50)
    expect(g.x).toBe(6.5)
    expect(g.z).toBeCloseTo(6.4,0)
    expect(s.hp).toBeLessThan(100)
  })

  test('all patrols stay in the correct sector until the first card is taken',()=>{
    for(const size of [11,17,25]){
      const s=createMaze({...loadout,size,enemies:8},2317)
      const origin=s.enemies.map(g=>[g.x,g.z])
      const moved=new Set<number>()
      let illegal=false
      for(let t=0;t<360;t++){
        stepMaze(s,0)
        for(const [i,g] of s.enemies.entries()){
          const x=Math.floor(g.x),z=Math.floor(g.z)
          if(g.x!==origin[i][0]||g.z!==origin[i][1])moved.add(i)
          if(s.walls[z*size+x] || s.doors.some(d=>Math.floor(d.x)===x && Math.floor(d.z)===z) ||
             g.mode!=='patrol' || g.z>=size-5 && Math.abs(g.x-s.x)<1.45)illegal=true
        }
      }
      expect(illegal).toBe(false)
      expect(moved.size).toBe(8)
      expect(s.hp).toBe(100)
    }
  })
})

test('only validated patrol settings change save compatibility and old sentries keep their exact positions',()=>{
  const normal=mazeAdventure(),mobile=patrolSpec()
  const fixed=createWorld(normal).maze!
  const moving=createWorld(mobile).maze!
  expect(moving.walls).toEqual(fixed.walls)
  expect(moving.keys).toEqual(fixed.keys)
  expect(moving.doors).toEqual(fixed.doors)
  const start=structuredClone(fixed.enemies)
  advance(fixed,300)
  expect(fixed.enemies).toEqual(start)
  expect(compatibilitySource(normal)).toBe('["maze-fps",1,2317,[["ammo",48],["enemies",4],["keys",3],["size",17]]]')
  expect(compatibilitySource(mobile)).not.toBe(compatibilitySource(normal))
  expect(validateWorld(mobile)).toBeNull()
  for(const change of [{behavior:'tracking'},{enemies:0},{behavior:null},{patrol:{speed:500}}]){
    const spec=patrolSpec()
    Object.assign(spec.scene3d!.maze!,change)
    expect(validateWorld(spec)).toBeTruthy()
  }
})

test('a checkpoint during a chase and the final victory replay identically from inputs alone',()=>{
  const spec=patrolSpec()
  const moves=solveMaze(loadout,2317)
  let tape='',alert=false
  const state=createWorld(spec)
  for(const input of moves){
    tickWorld(state,input)
    tape+=encodeMazeInput(input)
    if(alert || !state.maze!.enemies.some(g=>g.mode==='chase'))continue
    alert=true
    const copy=createWorld(spec)
    for(const mask of moves.slice(0,state.tick))tickWorld(copy,mask)
    expect(copy.maze).toEqual(state.maze)
    expect(verifyWorld(spec,{schema:2,tick:state.tick,tape,config:'a'},'a')?.result.status).toBe('running')
  }
  expect(alert).toBe(true)
  expect(verifyWorld(spec,{schema:2,tick:state.tick,tape,config:'a'},'a')?.result)
    .toMatchObject({score:state.score,tick:moves.length,status:'won'})
})
