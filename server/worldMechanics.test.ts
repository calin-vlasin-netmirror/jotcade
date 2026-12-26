import { expect, test } from 'vitest'
import { createWorld, isWorldSpec, tickWorld, type WorldSpec } from '../src/game2d/rules'
import { generateWorld, prepareWorld } from './openaiWorld'
import { resolveCollisions } from './worldMechanics'
import stars from './fixtures/2d/stars.json'
import catcher from './fixtures/2d/catch.json'
import shooter from './fixtures/2d/shooter.json'

// Original staging responses, including the two valid-but-broken games.
// Use the normal generation path with no real provider calls or credentials.
async function generate(game:unknown, base?:WorldSpec) {
  let calls=0
  const result=await generateWorld(prepareWorld('Make an arcade game',base),'fixture',async()=>{
    calls++
    return Response.json({status:'completed',output:[{type:'message',content:[
      {type:'output_text',text:JSON.stringify({game})},
    ]}]})
  },()=>{})
  expect(calls).toBe(1)
  return result
}

test('the original Romanian prompt produces an unchanged playable three-star definition',async()=>{
  const spec=await generate(stars)
  expect(spec).toEqual(stars)
  const world=createWorld(spec)
  for (const point of spec.objects.filter(o=>o.shape==='star')){
    for(let i=0;i<200 && world.objects.some(o=>o.id===point.id);i++){
      const ship=world.objects[0]
      const dx=point.x-ship.x,dy=point.y-ship.y
      tickWorld(world, Math.abs(dx)>Math.abs(dy) ? (dx>0?2:1) : (dy>0?8:4))
    }
  }
  expect(world).toMatchObject({status:'won',score:3})
})

test('falling pickups reset at the top on each catch and the player stays in its lane',async()=>{
  const game=await generate(catcher)
  expect(game.rules[3]).toContain('set other.y 0; set other.x')
  expect(resolveCollisions(game)).toEqual(game)
  const world=createWorld(game)
  const [paddle,gem]=world.objects
  for(let i=0;i<1800 && world.status==='running';i++){
    const score=world.score
    tickWorld(world,Math.abs(gem.x-paddle.x)<6 ? 0 : gem.x>paddle.x?2:1)
    expect(paddle.y).toBe(448)
    if(world.score>score)expect(gem.y).toBe(0)
  }
  expect(world).toMatchObject({status:'won',score:5})
})

test('repeated hits can win a game with a single moving target and a separate hits counter',async()=>{
  const game=await generate(shooter)
  expect(game.rules[2]).toBe('shot touch drone => destroy; add score 1; add hits 1')
  const world=createWorld(game)
  for(let i=0;i<1000&&world.status==='running';i++)tickWorld(world,16)
  expect(world).toMatchObject({status:'won',score:3})
})

test('keep intentional destruction, alternative objectives, other score sources and explicit edits intact',async()=>{
  for(const rules of [
    [...shooter.rules,'ship if tick%90==0 => spawn drone'],
    [...shooter.rules,'ship if tick>=600 => win'],
    [...shooter.rules,'ship if tick%30==0 => add hits 1'],
    shooter.rules.map(rule=>rule.replace('hits>=3','hits>=1')),
    catcher.rules.map(rule=>rule.replace('gem if y>480 => set y 0; set x 32+rand%736','gem if y>480 => lose')),
  ]){
    const game={...(rules[0].startsWith('paddle')?catcher:shooter),rules}
    expect(await generate(game)).toEqual(game)
  }
  if(!isWorldSpec(shooter))throw Error('Bad fixture')
  const edit={...shooter,background:'#ABCDEF'}
  expect(await generate(edit,shooter)).toEqual(edit)
})
