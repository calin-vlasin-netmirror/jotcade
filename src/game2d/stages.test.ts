import { expect, test } from 'vitest'
import { createWorld, tickWorld, timeLimitTicks, type Theme, type WorldSpec } from './rules'
import { stageMoves } from './stage-playtest'
import { campaignStages, stageWorld, validStages } from './stages'
import { expandPlatformer } from '../../server/platformer'

const game:WorldSpec={
  ...expandPlatformer({kind:'platformer',title:'Giovanni in Rescue',heroName:'Giovanni',
    theme:'garden',route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',
    lives:1,seconds:60,key:'none',goal:'rescue'}),
  style:'smooth',audio:'both',stages:campaignStages('garden'),
}

test('five distinct courses get progressively tighter and require more coins',()=>{
  const stages=game.stages!
  expect(validStages(stages)).toBe(true)
  expect(new Set(stages.map(s=>s.theme)).size).toBe(5)
  for(const [i,stage] of stages.entries()){
    if(!i)continue
    expect(stage.platforms.length).toBeGreaterThan(stages[i-1].platforms.length)
    expect(stage.spikes.length).toBeGreaterThan(stages[i-1].spikes.length)
    expect(stage.required).toBeGreaterThan(stages[i-1].required)
    expect(stage.seconds).toBeLessThan(stages[i-1].seconds)
    expect(stage.width).toBeLessThan(stages[i-1].width)
  }
})

test.each([0,1,2,3,4])('course %i is winnable on one life and the clock is enforced',index=>{
  const stage=game.stages![index]
  const spec=stageWorld(game,index)
  expect(spec.stages).toBeUndefined()
  expect(spec).toMatchObject({style:'smooth',audio:'both',title:game.title,theme:stage.theme})
  expect(spec.objects.find(o=>o.id==='hero')).toMatchObject({shape:'hero',color:'#FF9B49'})
  expect(spec.objects.find(o=>o.id==='goal')?.shape).toBe(index===4?'heart':'gate')
  const world=createWorld(spec)
  for(const mask of stageMoves(stage)){
    tickWorld(world,mask)
    if(world.status!=='running')break
  }
  expect(world.status,'tick '+world.tick+' pickups '+world.variables.collected).toBe('won')
  expect(world.variables).toMatchObject({lives:1,collected:stage.platforms.length-2})
  expect(world.score).toBe(100+10*(stage.platforms.length-2))
  expect(timeLimitTicks(spec)).toBe(stage.seconds*30)
  const idle=createWorld(spec)
  for(let i=0;i<stage.seconds*30;i++)tickWorld(idle,0)
  expect(idle.status).toBe('lost')
  expect(idle.tick).toBe(stage.seconds*30)
})

test('walk into an exit without enough coins and the level remains active',()=>{
  const spec=stageWorld(game,0)
  const start=spec.objects.find(o=>o.id==='hero')!
  Object.assign(spec.objects.find(o=>o.id==='goal')!,{x:start.x,y:start.y})
  const world=createWorld(spec)
  tickWorld(world,0)
  expect(world.status).toBe('running')
  expect(world.score).toBe(0)
})

test('the full course is playable on the tightest settings with an alternative hero',()=>{
  const hard={...game,stages:game.stages!.map(stage=>({...stage,width:60,seconds:15,required:stage.platforms.length-2})),
    rules:game.rules.map(rule=>rule.replace(/\bhero\b/g,'traveller')),
    objects:game.objects.filter(o=>o.id!=='hero').concat({
      ...game.objects.find(o=>o.id==='hero')!,id:'traveller',color:'#EFEAFE',w:96,h:120,vx:12,
    })}
  expect(stageWorld(hard,0).objects.find(o=>o.id==='hero')).toMatchObject({
    color:'#EFEAFE',shape:'hero',w:32,h:40,vx:0,
  })
  const world=createWorld(hard)
  for(const [i,stage] of hard.stages.entries()){
    expect(world.stage).toBe(i+1)
    for(const mask of stageMoves(stage)){
      tickWorld(world,mask)
      if(world.stage!==i+1 || world.status!=='running')break
    }
  }
  expect(world.status).toBe('won')
  expect(world.score).toBe(800)
  expect(world.variables.lives).toBe(1)
})

test('invalid stage lists are bounded and rejected before building objects',()=>{
  const first=game.stages![0]
  for(const invalid of [null,[],[first],Array(6).fill(first),Array(3)])expect(validStages(invalid)).toBe(false)
  for(const change of [{name:'<script>'},{theme:'constructor'},{platforms:[['x',1]]},{seconds:46},
    {seconds:14},{width:0},{required:5},{required:-1},{spikes:[9]},{spikes:[1,1]},{rules:[]},
    {platforms:Array(6).fill([90,200])}]){
    expect(validStages([first,{...first,...change}])).toBe(false)
  }
  for(const theme of ['space','garden','neon','ocean','dusk'] as Theme[]){
    for(let count=2;count<=5;count++){
      const stages=campaignStages(theme,count)
      expect(validStages(stages)).toBe(true)
      expect(stages).toHaveLength(count)
      expect(stages[0].theme).toBe(theme)
      expect(stageWorld({...game,stages},count-1).objects.some(o=>o.shape==='heart')).toBe(true)
    }
  }
})
