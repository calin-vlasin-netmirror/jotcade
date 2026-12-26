import {expect,test} from 'vitest'
import {beaconRush} from '../../src/creative/duo/beaconRush'
import {customReplay,hasCustomDuo} from '../../src/creative/duo/custom'
import {packFree} from '../../src/creative/free/game'
import {orbit,rally} from '../../src/creative/free/examples'
import {blackout} from '../../src/creative/blackout'
import {checkProject} from '../../src/creative/project'
import {duoPlay} from './duoPlay'

function fixture(update:string){
  return {...orbit,scripts:[
    {id:'init',source:'s.a=0;s.b=0;s.ready=i.customDuo&&i.paired;'},
    {id:'update',source:'if(i.a)score(s.a);if(s.ready&&i.viewer===0){'+update+'}'},
    {id:'draw',source:"circle(s.a,s.b,20,'#729eba');text('P'+i.viewer,240,100,20,'#ffffff');"},
  ]}
}

test('custom rooms explicitly opt in, leaving older co-op and FPS projects alone',()=>{
  for(const project of [orbit,rally,blackout]){
    expect(hasCustomDuo(project)).toBe(false)
    expect(()=>duoPlay(project,'custom')).toThrow(/customDuo/)
  }
  const p=fixture('')
  p.scripts[0].source="s.a=0;s.b=0;s.ready=i.paired; // i.customDuo"
  p.scripts[1].source="let label='i.customDuo';if(i.a)score(1);"
  expect(hasCustomDuo(p)).toBe(false)
  expect(duoPlay(p,'coop').paired).toBe(true)
  p.scripts[1].source="s.a=i [ 'customDuo' ] ? 1 : 0;score(s.a);"
  expect(hasCustomDuo(p)).toBe(true)
  expect(duoPlay(p,'coop').paired).toBe(false)
})

test('each seat has a separate view and input edges, with independent score events and a deterministic replay',()=>{
  const p=fixture(`if(i.pressA){s.a+=2;emitEvent('duoP1',s.a);}
    if(i.partner.pressA){s.b+=3;emitEvent('duoP2',s.b);}
    if(i.partner.tap&&i.partner.x>700){emitEvent('duoWinner',2);win();}`)
  expect(checkProject(p)).toEqual([])
  const sim=duoPlay(p,'custom')
  const a=packFree(16),idle=sim.idle
  sim.step(a,idle)
  expect(sim.render(0).scores).toEqual([2,0])
  expect(sim.render(1).frame).not.toEqual(sim.render(0).frame)
  sim.step(a,a)
  const save=JSON.parse(JSON.stringify(sim.snapshot()))
  const resumed=duoPlay(p,'custom',save)
  for(const game of [sim,resumed]){
    game.step(a,a)
    expect(game.render(1).scores).toEqual([2,3])
    game.step(idle,packFree(128,902,101))
    expect(game.result).toBe(1)
    game.step(a,a)
    expect(game.tick).toBe(4)
  }
  expect(sim.snapshot()).toEqual(resumed.snapshot())
  const end=sim.snapshot()
  expect(duoPlay(p,'custom',end).render(1)).toEqual(sim.render(1))
  expect(save.custom.scores).toEqual([2,3])
  const replay=customReplay(p,end.custom!.tape)
  expect(replay.length).toBe(4)
  for(let n=1;n<4;n++)replay.next(1)
  expect(replay.next(1)).toEqual(sim.render(1))
  expect(()=>replay.next(1)).toThrow(/ended/)
  for(const input of ['','AAAA','!AAAAAAA','A'.repeat(432008)])expect(()=>customReplay(p,input)).toThrow(/Invalid/)
})

test('team outcomes, draws, malformed values and score bounds are resolved by the server',()=>{
  for(const [update,result] of [['win()','won'],['lose()','lost'],["emitEvent('duoWinner',0)",'draw'],
    ["emitEvent('duoWinner',1)",0],["emitEvent('duoWinner',3)",undefined],["emitEvent('duoWinner','2')",undefined]] as const){
    const game=duoPlay(fixture('score(45);'+update),'custom')
    game.step(0,0)
    expect(game.result).toBe(result)
    expect(game.render(1).scores).toEqual([45])
  }
  const game=duoPlay(fixture("emitEvent('duoP1',-7);emitEvent('duoP2',1234567890.5)"),'custom')
  game.step(0,0)
  expect(game.render(1).scores).toEqual([0,999999999])
})

test('Beacon Rush runs solo, uses a shared contested pad, and is winnable by either custom seat',()=>{
  expect(checkProject(beaconRush)).toEqual([])
  const on=packFree(2),off=packFree(0),left=packFree(1)
  const tied=duoPlay(beaconRush,'custom')
  for(let i=0;i<60;i++)tied.step(i<35?on:off,i<35?left:off)
  expect(tied.render(0).scores).toEqual([0,0])
  for(const seat of [0,1]){
    const game=duoPlay(beaconRush,'custom')
    for(let i=0;i<1800&&game.result===undefined;i++){
      const direction=i<35?seat===0?on:left:off
      game.step(seat===0?direction:off,seat===1?direction:off)
    }
    expect(game.result).toBe(seat)
    expect(game.render(seat).scores[seat]).toBe(1)
  }
})
