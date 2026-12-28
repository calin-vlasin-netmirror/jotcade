import {expect,test} from 'vitest'
import type {CreativeProject} from '../../src/creative/types'
import {boostEvidence,pursuitBoostRequest} from './boostEvidence'

const request='Press Space to get a temporary speed boost and outrun the pursuing wolves.'
const romanian='Vreau ca pe Space să pot să dau viteză jucătorului când se apropie urmăritorul.'
const normal='if(i.pressA)s.timer=12;'
function chase(boost=normal,fast=15,pursuer=11):CreativeProject{
  return {title:'Moon racer',format:'3d',version:1,objective:'Escape.',scenes:[],memory:'',scripts:[
    {id:'init',source:'s.player={z:0};s.hunters=[{z:55},{z:15}];s.timer=0;'},
    {id:'update',source:boost+'s.player.z-=(s.timer>0?'+fast+':9)*dt;'+
      'if(s.timer>0)s.timer--;for(let h of s.hunters){h.z-='+pursuer+'*dt;if(h.z<=s.player.z)lose();}'},
    {id:'draw',source:"camera(0,5,7,0,0,0,55);sphere(0,0,s.player.z,.5,'#ffeedd');"},
  ]}
}

test.each([request,romanian,'Apasă tasta spațiu pentru un boost scurt ca să scapi de inamici.',
  'Add a Spacebar turbo while being chased.','Give the runner a speed burst on Space with a cooldown to escape the pursuer.'])('recognizes a chase boost in %s',text=>{
  expect(pursuitBoostRequest(text)).toBe(true)
})

test.each(['Press Space to speed up the rocket.', 'Use Space to jump over wolves and collect a boost.',
  'Remove the boost on Space while being chased.', 'A temporary boost on Shift against pursuing wolves.',
  'A space runner with boosts, enemies and collectibles.', 'Reduce the cooldown for the Space boost in the pursuit.',
  'Adaugă pe Space un salt peste urmăritori.', 'Hold Space to accelerate away from the enemy.',
  'Keep the boost on Space and improve the wolf texture.','Schimbă viteza lupilor și culorile pistei.'])(
  'does not start a speed replay for %s',text=>expect(boostEvidence(chase(),text)).toBeUndefined())

test('measures signed world positions, nearest pursuer, increased separation and recovery after a single key press',()=>{
  const result=boostEvidence(chase(),romanian)
  expect(result?.status).toBe('measured')
  expect(result?.evidence).toContain('9 → 15 → 9')
  expect(result?.evidence).toContain('12 boosted ticks. Pursuer 11.')
  expect(result?.evidence).toContain('Gap 14.6 → 16.2 (+2.4 vs idle)')
})
test('supports a track-relative chase with a measured gap and no separate actor coordinate',()=>{
  const project=chase()
  project.format='2d'
  project.scripts[0].source='s.distance=0;s.gap=24;s.timer=0;'
  project.scripts[1].source=normal+'let v=s.timer>0?24:10;s.distance+=v*dt;s.gap+=(v-14)*dt;if(s.timer>0)s.timer--;if(s.gap<1)lose();'
  project.scripts[2].source="circle(300+s.distance,220,18,'#fff');"
  expect(boostEvidence(project,request)?.evidence).toContain('Pursuer 14 inferred')
})
test('an initially even pursuit also lets the runner open up a lead',()=>{
  expect(boostEvidence(chase(normal,15,9),request)?.status).toBe('measured')
})
test('reports time-varying action geometry separately from particles and forward travel',()=>{
  const game=chase()
  expect(boostEvidence(game,request)?.frames?.every(f=>!f.added.length)).toBe(true)
  game.scripts[2].source+="if(s.timer>0){line(0,1,s.player.z,1,0,s.player.z+s.timer*.1,'#cc3300',.05);sphere(0,2,s.player.z,.1,'#fff');}"
  const frames=boostEvidence(game,request)?.frames
  expect(frames?.map(f=>f.tick)).toEqual([7,11,16])
  expect(frames?.[0].added.map(s=>s.kind)).toEqual(['box','sphere'])
  expect(frames?.[0].added[0].rotation).not.toEqual(frames?.[1].added[0].rotation)
})
test('does not credit a label, fake speed field, teleport, or a boost slower than the closest hunter',()=>{
  for(const project of [chase('if(i.pressA){s.speed=99;score(1);}'),chase('if(i.pressA)s.player.z-=3;'),chase(normal,10)]){
    expect(boostEvidence(project,request)?.status).toBe('failed')
  }
})
test('unrecognized or truncated pursuit, divergent or never-ending speed effects remain unverified',()=>{
  const noPosition=chase()
  for(const script of noPosition.scripts)script.source=script.source.replaceAll('hunters','props')
  for(const project of [noPosition,chase(normal,15,8),chase('if(i.pressA)s.timer=999;'),chase(normal+'if(tick>11)lose();')]){
    expect(boostEvidence(project,request)?.status).toBe('inconclusive')
  }
})
