import {expect,test} from 'vitest'
import {
  createMaze, MAZE_LIMIT, MAZE_MAGAZINE, MAZE_RELOAD, packMazeInput, solveMaze,
  stepMaze, validMazeInput, type MazeState, type Point,
} from './maze'

const options={size:17,keys:3,enemies:4,ammo:36}
const seed=9271, forward=packMazeInput(1), shoot=packMazeInput(0,0,0,0,true)
const reload=packMazeInput(0,0,0,0,false,true)
function advance(s:MazeState,n:number,input=0){
  for(let i=0;i<n;i++)stepMaze(s,input)
}

// An independent reachability check treats every unopened door as a wall.
function reachable(s:MazeState,unlocked:number){
  const tile=(p:Point)=>Math.floor(p.x)+s.size*Math.floor(p.z)
  const closed=new Set(s.doors.slice(unlocked).map(tile))
  const reached=new Set([tile(s)])
  for(const i of reached)for(const n of [i+1,i-1,i+s.size,i-s.size]){
    if(s.walls[n]===false && !closed.has(n))reached.add(n)
  }
  return (p:Point)=>reached.has(tile(p))
}

test('every sector needs its own accessible card and no open chamber or shortcut can skip a gate',()=>{
  for(let size=11;size<=25;size+=2)for(let keys=1;keys<=3;keys++)for(const map of [1,seed,99999]){
    const s=createMaze({size,keys,enemies:8,ammo:12},map)
    expect(s.keys.length).toBe(keys)
    expect(s.doors.length).toBe(keys)
    expect(s.enemies.length).toBe(8)
    expect(s.walls).toHaveLength(size*size)
    expect(s.walls.every((wall,i)=>wall || (i>=size && i<size*(size-1) && i%size!==0 && i%size!==size-1))).toBe(true)
    const items=[s.exit,...s.keys,...s.doors,...s.ammoPacks,...s.enemies]
    expect(new Set(items.map(p=>Math.floor(p.x)+size*Math.floor(p.z))).size).toBe(items.length)
    for(let unlocked=0;unlocked<=keys;unlocked++){
      const canWalk=reachable(s,unlocked)
      expect(canWalk(s.exit)).toBe(unlocked===keys)
      for(let i=0;i<keys;i++)expect(canWalk(s.keys[i])).toBe(i<=unlocked)
      if(unlocked===keys)expect(items.every(canWalk)).toBe(true)
    }
  }
})

test('witness tapes beat minimum-ammo maps with all guards and replay exactly after a saved checkpoint',()=>{
  // Seed 56900 once overwhelmed a bot that ignored its flanks on an 11×11 map.
  for(const size of [11,17,21,25])for(let keys=1;keys<=3;keys++)for(const map of [1,seed,56900,99999]){
    const config={size,keys,enemies:8,ammo:12}
    const s=createMaze(config,map)
    const tape=solveMaze(config,map)
    expect(tape.length).toBeGreaterThan(0)
    expect(tape.length).toBeLessThan(MAZE_LIMIT)
    expect(tape.every(validMazeInput)).toBe(true)
    const restored=createMaze(config,map)
    for(const mask of tape.slice(0,tape.length>>1))stepMaze(restored,mask)
    expect(restored.status).toBe('playing')
    for(const mask of tape.slice(tape.length>>1))stepMaze(restored,mask)
    for(const mask of tape)stepMaze(s,mask)
    expect(restored).toEqual(s)
    expect(s.status).toBe('won')
    expect(s.tick).toBe(tape.length)
    expect(s.score).toBe(250+keys*100+s.enemies.filter(bot=>!bot.hp).length*50)
    expect(s.keys.every(k=>k.taken)).toBe(true)
    expect(s.doors.every(d=>d.open)).toBe(true)
    stepMaze(s,forward)
    expect(s.tick).toBe(tape.length)
  }
  expect(createMaze(options,seed).walls).not.toEqual(createMaze(options,seed+1).walls)
})

test('opposite movement codes, invalid rotations and malformed input cannot advance a frame',()=>{
  const s=createMaze(options,seed)
  for(const input of [3,12,16<<4,16<<9,-1,65536,.01,NaN,Infinity]){
    expect(validMazeInput(input)).toBe(false)
    stepMaze(s,input)
  }
  expect(s.tick).toBe(0)
  expect(packMazeInput()).toBe(0)
  const used=new Set<number>()
  for(let f=-1;f<=1;f++)for(let r=-1;r<=1;r++)for(let turn=-15;turn<=15;turn++)for(let look=-15;look<=15;look++)
    for(let flags=0;flags<4;flags++)used.add(packMazeInput(f,r,turn,look,!!(flags&1),!!(flags&2)))
  expect(used.size).toBe(3*3*31*31*4)
  expect([...used].every(validMazeInput)).toBe(true)
})

test('turn, strafe, clamp pitch and slide against solid walls without leaving the room',()=>{
  const s=createMaze({...options,enemies:0},seed)
  const {x,z}=s
  advance(s,6,packMazeInput(0,0,15,15))
  expect(s.yaw).toBeCloseTo(Math.PI/2)
  expect(s.pitch).toBeCloseTo(65*Math.PI/180)
  advance(s,30,forward)
  expect(s.x).toBeCloseTo(x+1.3)
  expect(s.z).toBe(z)
  advance(s,10,packMazeInput(1,-1,0,-15))
  expect(s.x).toBeCloseTo(x+1.3)
  expect(s.z).toBeCloseTo(z-Math.SQRT1_2)
  expect(s.pitch).toBeCloseTo(-65*Math.PI/180)
})

test('a locked door blocks walking and gunfire from either side, then opens for its own card',()=>{
  const s=createMaze({...options,enemies:1},seed)
  const {x,z}=s
  const bot=s.enemies[0]
  Object.assign(bot,{x,z:z-4})
  s.keys[0].x=x+1
  advance(s,50,forward)
  expect(s.z).toBeCloseTo(z-2.3)
  stepMaze(s,shoot)
  expect(s.ammo).toBe(11)
  expect(bot.hp).toBe(2)
  expect(bot.seenAt).toBe(-1)
  expect(s.hp).toBe(100)
  advance(s,13,packMazeInput(-1))
  advance(s,10,packMazeInput(0,1))
  expect(s.keys[0].taken).toBe(true)
  expect(s.doors.map(d=>d.open)).toEqual([true,false,false])
  advance(s,10,packMazeInput(0,-1))
  advance(s,6,shoot)
  expect(bot.hp).toBe(0)
  expect(s.score).toBe(150)
  advance(s,30,forward)
  expect(s.z).toBeCloseTo(z-4)
  expect(s.reserve).toBe(24+MAZE_MAGAZINE)
})

test('hitscan uses pitch, the closest visible target, fire cadence and a finite reload',()=>{
  const s=createMaze({...options,enemies:2},seed)
  const [behind,nearest]=s.enemies
  Object.assign(behind,{x:s.x,z:s.z-2})
  Object.assign(nearest,{x:s.x,z:s.z-1})
  stepMaze(s,packMazeInput(0,0,0,15,true))
  expect(nearest.hp).toBe(2)
  stepMaze(s,packMazeInput(0,0,0,-15,true))
  expect(s.ammo).toBe(11)
  advance(s,4,shoot)
  expect(nearest.hp).toBe(1)
  expect(behind.hp).toBe(2)
  stepMaze(s,reload)
  expect(s.reload).toBe(MAZE_RELOAD)
  advance(s,MAZE_RELOAD-1,shoot)
  expect(s.ammo).toBe(10)
  stepMaze(s,0)
  expect(s.ammo).toBe(12)
  expect(s.reserve).toBe(22)
})

test('empty magazines use reserves only, guards need sustained sight and timeouts are terminal',()=>{
  const s=createMaze({...options,enemies:0,ammo:12},seed)
  advance(s,90,shoot)
  expect(s.ammo+s.reserve).toBe(0)
  advance(s,40,forward)
  stepMaze(s,shoot)
  expect(s.reload).toBe(MAZE_RELOAD)
  advance(s,MAZE_RELOAD)
  expect(s.ammo).toBe(MAZE_MAGAZINE)
  expect(s.reserve).toBe(0)
  advance(s,MAZE_LIMIT)
  expect(s.tick).toBe(MAZE_LIMIT)
  expect(s.status).toBe('lost')
  const fight=createMaze({...options,enemies:1},seed)
  Object.assign(fight.enemies[0],{x:fight.x,z:fight.z-1})
  advance(fight,36)
  expect(fight.hp).toBe(100)
  stepMaze(fight,0)
  expect(fight.hp).toBe(90)
  advance(fight,48*9)
  expect(fight.hp).toBe(0)
  expect(fight.status).toBe('lost')
})
