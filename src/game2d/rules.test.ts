import { describe, expect, test } from 'vitest'
import {
  checkWorld, createWorld, frame, isWorldSpec, MAX_TICKS, MAX_WORLD_BYTES, RULES_GUIDE,
  tickWorld, timeLimitTicks, validateWorld, WORLD_SCHEMA, type WorldSpec,
} from './rules'
import { puzzleSample, spaceSample } from './samples'

const ship=spaceSample.objects[0]
const spec=(...rules:string[]):WorldSpec=>({ ...spaceSample,objects:[ship],variables:[],rules })
const solution=[2,0,2,0,2,0,1,0,8,0,8,0,1,0,1,0,1]
const shoot=[
  [17,16],[17,17],[3,16],[1,18],[3,16],[1,18],[3,16],[1,18],[4,16],[22,18],[3,16],
  [1,17],[4,16],[1,17],[3,16],[1,17],[1,16],[10,18],[21,16],[16,18],[17,16],[62,17],[11,16],[18,18],
].flatMap(([repeat,mask])=>Array<number>(repeat).fill(mask))
function replay(game:WorldSpec,moves:number[]) {
  const w=createWorld(game)
  for (const mask of moves) tickWorld(w,mask)
  return w
}

describe('2D worlds',()=>{
  test('a four-way collection game scores exactly once per star and wins with the third pickup',()=>{
    const collect:WorldSpec={...spec(
      'ship => add x (right-left)*6; add y (down-up)*6; clamp',
      'ship touch star1 => add score 1; destroy other',
      'ship touch star2 => add score 1; destroy other',
      'ship touch star3 => add score 1; destroy other',
      'ship if score>=3 => win',
    ),objects:[{...ship,x:100,y:100},...[ [400,100],[400,340],[100,340] ].map(([x,y],i)=>({
      ...ship,id:'star'+(i+1),shape:'star' as const,color:'#FFCD49',x,y,w:32,h:32,
    }))]}
    expect(checkWorld(collect)).toEqual({ok:true})
    const run=replay(collect,[...Array(50).fill(2),...Array(40).fill(8),...Array(50).fill(1)])
    expect(frame(run)).toMatchObject({status:'won',score:3,objects:[{id:'ship'}]})
  })

  test('two different rule sets accept regular controls and reproduce the same successful replay',()=>{
    for (const [game,moves,points] of [[puzzleSample,solution,2],[spaceSample,shoot,12]] as const) {
      expect(checkWorld(game)).toEqual({ok:true})
      expect(isWorldSpec(game)).toBe(true)
      const w=replay(game,moves)
      const result=frame(w)
      expect(result).toMatchObject({tick:moves.length,status:'won',score:points})
      tickWorld(w,63)
      expect(frame(w)).toEqual(result)
      expect(frame(replay(JSON.parse(JSON.stringify(game)),moves))).toEqual(result)
      const before=frame(createWorld(game))
      expect(before).toMatchObject({tick:0,score:0})
      expect(before.objects.every(o=>!('group' in o))).toBe(true)
      expect(new TextEncoder().encode(JSON.stringify(game)).length).toBeLessThan(MAX_WORLD_BYTES)
    }
  })

  test('uses new press edges on the puzzle, including reset and blocked pushes',()=>{
    const w=replay(puzzleSample,[2,2,2])
    const player=()=>frame(w).objects.find(o=>o.id==='player')!
    expect(player().x).toBe(400)
    tickWorld(w,8)
    expect(player().y).toBe(160)
    for (const mask of [2,0,2,0,2]) tickWorld(w,mask)
    expect(player().x).toBe(560)
    expect(w.score).toBe(1)
    tickWorld(w,16)
    expect(player().x).toBe(320)
    expect(w.score).toBe(0)
    for (const mask of solution) tickWorld(w,mask)
    expect(w.status).toBe('won')
  })

  test('idling loses a shooter and a grid game respects the round cap',()=>{
    const masks=Array(MAX_TICKS+1).fill(0)
    const idle=replay(spaceSample,masks)
    expect(idle.status).toBe('lost')
    expect(idle.variables.lives).toBe(0)
    expect(idle.tick).toBeLessThan(300)
    const puzzle=replay(puzzleSample,masks)
    expect(puzzle.status).toBe('lost')
    expect(puzzle.tick).toBe(MAX_TICKS)
  })

  test('the HUD uses the earliest persistent tick deadline and the simulation ends at that tick',()=>{
    const game=spec('ship => add x right','ship if tick>=2700 => lose',
      '  ship  if  tick >= 1800  =>  lose;  ','ship touch coin => add score 1; destroy other')
    game.objects.push({...ship,id:'coin'})
    expect(timeLimitTicks(game)).toBe(1800)
    const run=replay(game,Array(1799).fill(0))
    expect(run.status).toBe('running')
    tickWorld(run,0)
    expect(run.tick).toBe(1800)
    expect(run.status).toBe('lost')
  })

  test('the HUD ignores conditional losses, removable actors, templates and deadlines beyond the round cap',()=>{
    expect(timeLimitTicks(puzzleSample)).toBe(MAX_TICKS)
    for (const rules of [
      ['ship if tick>=1800 && score==0 => lose'],
      ['ship if tick>=1800 => win'],
      ['ship touch mine if tick>=1800 => lose'],
      ['mine if tick>=1800 => lose','mine if action => add score 1; destroy'],
      ['mine if tick>=1800 => lose','ship touch mine => destroy other'],
      ['template if tick>=1800 => lose','ship if pressAction => spawn template'],
      ['ship if tick>=4000 => lose'],
    ]) {
      const game=spec('ship if secondary => win',...rules)
      game.objects.push({...ship,id:'mine'},{...ship,id:'template',start:false})
      expect(validateWorld(game)).toBeNull()
      expect(timeLimitTicks(game)).toBe(MAX_TICKS)
    }
  })

  test('precedence, integer expressions and restricted state include the second button',()=>{
    const game=spec(
      'ship => add a 1; set b (tick%3)*2; add score 1+2*3',
      'ship if secondary && !action && abs(-3)==3 && sign(-2)==-1 => add score 2',
      'ship if pressSecondary => add score 5',
      'ship if a>=3 && b==0 && (age-1)/2==1 => win',
    )
    const w=replay(game,[32,32,48])
    expect(w.score).toBe(30)
    expect(w.status).toBe('won')
    const snapshot=frame(w)
    snapshot.objects[0].x=5
    expect(frame(w).objects[0].x).toBe(ship.x)
  })

  test('non-recursive spawn, contact, instance fields and destruction are evaluated in order',()=>{
    const game=spec(
      'ship if pressAction => spawn token x,y-1,0,1',
      'ship touch token => set other.a 4; add score other.a; destroy other',
      'ship if count.token==0 && score==4 => win',
    )
    game.objects.push({...ship,id:'token',start:false})
    const w=replay(game,[16])
    expect(w.objects).toHaveLength(2)
    expect(w.score).toBe(0)
    tickWorld(w,0)
    expect(w.objects).toHaveLength(1)
    expect(w.status).toBe('won')
  })

  test('seeded spawns replay exactly, numbers never escape bounds and velocity can bounce',()=>{
    const game=spec(
      'ship => set y rand%480; set x 790; set vx 200; bounce; add score 1000000*1000000',
      'ship if action => set score 1/0; set x -1; wrap',
      'ship if secondary => lose',
    )
    const w=replay(game,[0])
    expect(frame(w).objects[0]).toMatchObject({vx:-60,x:770})
    expect(w.score).toBe(1_000_000)
    tickWorld(w,16)
    expect(w.score).toBe(0)
    expect(frame(w).objects[0].x).toBe(799)
    expect(frame(replay(game,[0,16]))).toEqual(frame(w))
  })

  test('work limits stop dense collision fanout, runaway spawning and invalid inputs',()=>{
    const busy=spec('ship => spawn ship x,y,0,0','ship touch ship => add a 1','ship if action => win')
    expect(checkWorld(busy).ok).toBe(false)
    const expanding=spec('ship => spawn ship','ship if action => win')
    const saturated=replay(expanding,Array(20).fill(0))
    expect(saturated.objects).toHaveLength(72)
    expect(saturated.tick).toBe(20)
    tickWorld(saturated,64)
    expect(saturated.status).toBe('error')
    const long=replay(expanding,Array(MAX_TICKS).fill(0))
    expect(long.tick).toBeLessThan(MAX_TICKS)
    expect(long.status).toBe('error')
    expect(checkWorld(spec('ship if left => lose','ship => win')).ok).toBe(false)
  })

  test('structural bounds and strict versioning are enforced at the parser boundary',()=>{
    const sample=spec('ship if action => win')
    const invalid:unknown[]=[
      null, [], {}, {...sample,kind:'runner'}, {...sample,schema:2}, {...sample,unexpected:5},
      {...sample,title:'<em>unsafe</em>'}, {...sample,description:' '}, {...sample,instructions:'x'.repeat(181)},
      {...sample,background:'url(test)'}, {...sample,theme:'outer'},
      {...sample,objects:[]}, {...sample,objects:[ship,ship]},
      ...[{x:Infinity},{vy:0.1},{x:NaN},{w:0},{h:481},{shape:'unknown'},{id:'hero!'},
        {color:'red'},{start:false},{vx:61},{image:'demo'}].map(change=>({...sample,objects:[{...ship,...change}]})),
      ...[['score=1'],['speed=3','speed=4'],['left=5'],['constructor=9'],['lives=3000000'],
        ['abc'],Array.from({length:13},(_,i)=>'v'+i+'=0')].map(variables=>({...sample,variables})),
      {...sample,rules:[]}, {...sample,rules:Array(49).fill('ship if action => win')},
      {...sample,objects:Array.from({length:40},(_,i)=>({...ship,id:'o'+i})),
        rules:Array(48).fill('o0 if action => win'+' '.repeat(300))},
    ]
    for (const bad of invalid) {
      expect(isWorldSpec(bad)).toBe(false)
      expect(validateWorld(bad)).toBeTruthy()
    }
    expect(new TextEncoder().encode(JSON.stringify(WORLD_SCHEMA)+RULES_GUIDE).length).toBeLessThan(6144)
  })

  test('rejects unknown objects, field traversal, unsupported commands, malformed and costly expressions',()=>{
    for (const text of [
      'ship => set document.title 0','ship => set other.x 0','ship => add a other.y',
      'ship => set uid 4','ship => set w 0','ship => set x (1+2','ship => destroy other',
      'ship => set x (constructor)','ship => set x right()','ship => set x 2 2',
      'ship => set x 1.5','ship => set x 1+','ship => set x foo','ship => set x vars.lives',
      'ship => spawn ghost','ship => spawn ship 1,2,3','ship => add score count.ghost',
      'ghost => win','ship touch ghost => lose','ship if () => lose','ship => set score 1000001',
      'ship => set x '+'('.repeat(17)+'1'+')'.repeat(17),'ship => set x '+'1+'.repeat(40)+'1',
      'ship => '+'wrap;'.repeat(13),'ship => lose => win','ship => repeat 10',
    ]) expect(validateWorld(spec(text,'ship if action => win')),text).toMatch(/^Rule 1/)
  })
})
