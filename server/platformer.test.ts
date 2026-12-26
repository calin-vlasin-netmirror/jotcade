import { expect, test } from 'vitest'
import { createWorld, FRAME_RATE, tickWorld, timeLimitTicks, type WorldSpec } from '../src/game2d/rules'
import { generateWorld, prepareWorld } from './openaiWorld'
import { expandPlatformer } from './platformer'

const design = {
  kind:'platformer', title:'Giovanni in Rescue',heroName:'Giovanni',theme:'dusk',route:'terraces',
  heroColor:'cyan',goal:'rescue',pickup:'coin',hazard:'spikes',key:'required',lives:3,seconds:60,
}

// Drive only real controls. Stop over each next landing before jumping again.
function play(game:WorldSpec) {
  const world=createWorld(game)
  const paths=game.objects.filter(o=>o.id.startsWith('path'))
  for (const target of paths.slice(1)) {
    for (let tick=0;tick<44 && world.status==='running';tick++) {
      const hero=world.objects.find(o=>o.id==='hero')!
      const dx=target.x-hero.x
      const mask=(dx>3?2:dx< -3?1:0) | (tick===0?16:0)
      tickWorld(world,mask)
      if(hero.y===target.y-30 && hero.vy===1 && Math.abs(target.x-hero.x)<4)break
    }
  }
  return world
}

test.each(['terraces','canyon','summit'])('%s can be completed with one life and has a working clock',route=>{
  for (const key of ['required','none']) {
    const game=expandPlatformer({...design,route,key,lives:1})
    expect(timeLimitTicks(game)).toBe(60*FRAME_RATE)
    const result=play(game)
    expect(result.status).toBe('won')
    expect(result.variables.lives).toBe(1)
    expect(result.score).toBeGreaterThanOrEqual(key==='required'?150:100)
    const idle=createWorld({...game,rules:game.rules.map(r=>r.replace('tick>=1800','tick>=3600'))})
    for (let i=0;i<3600 && idle.status==='running';i++)tickWorld(idle,0)
    expect(idle.tick).toBe(3600)
    expect(idle.status).toBe('lost')
  }
})

test('a one-minute rescue stays playable from a blank conversation and times out on frame 1800',async()=>{
  const request=prepareWorld('Un joc de platforme de maximum un minut cu Giovanni',undefined,[])
  const config=await generateWorld(request,'fixture',async()=>Response.json({
    status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({game:design})}]}],
  }),()=>{})
  expect(config.title).toBe(design.title)
  expect(config.kind).toBe('world')
  expect(play(config).status).toBe('won')
  const idle=createWorld(config)
  for(let i=1;i<1800;i++) tickWorld(idle,0)
  expect(idle.status).toBe('running')
  tickWorld(idle,0)
  expect(idle.status).toBe('lost')
  const miss=createWorld(config)
  for(let i=0;i<45;i++)tickWorld(miss,2)
  expect(miss.variables.lives).toBeLessThan(3)
})

test('the compact format cannot replace a saved game or introduce arbitrary fields',async()=>{
  for(const extra of [{script:'unsafe'},{route:'constructor'},{seconds:0},{seconds:121},{lives:10}]){
    expect(()=>expandPlatformer({...design,...extra})).toThrow()
  }
  const request=prepareWorld('Turn the sky blue',expandPlatformer(design),[])
  await expect(generateWorld(request,'fixture',async()=>Response.json({
    status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({game:design})}]}],
  }),()=>{})).rejects.toMatchObject({status:422})
})
