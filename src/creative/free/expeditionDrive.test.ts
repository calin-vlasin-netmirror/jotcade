import {describe,expect,it} from 'vitest'
import {checkProject} from '../project'
import {encode} from '../tape'
import type {CreativeProject} from '../types'
import {expeditionDrive} from './expeditionDrive'
import {createFree,packFree} from './game'
import {mechanicCall} from './mechanics'
import type {Fields,Value} from './language'

const call=(tick:number,name:string,...args:Value[])=>mechanicCall(name,args,tick,()=>{})
const start=[[32,1],[4,35],[32,1],[16,27],[64,1]]
function simulate(sequence:number[][]){
  const game=createFree(expeditionDrive)
  let tape=''
  for(const [bits,ticks] of sequence)for(let t=0;t<ticks&&game.state.status==='running';t++){
    const input=packFree(bits)
    game.step(input);tape+=encode(input)
    if(game.state.tick%10===0)game.frame()
  }
  return {game,tape}
}
describe('Duskline Outpost hybrid campaign',()=>{
  it('runs a full playable driving, gathering, construction and night defense loop with deterministic replay',()=>{
    expect(checkProject(expeditionDrive)).toEqual([])
    const {game,tape}=simulate([...start,[16,520]])
    expect(game.state).toMatchObject({status:'won',score:990})
    expect(createFree(expeditionDrive,tape).frame()).toEqual(game.frame())
  })
  it('cannot skip driving or mining, and loses without defense',()=>{
    expect(simulate([[4,42],[16,50],[64,1]]).game.state.score).toBe(0)
    expect(simulate([...start.slice(0,3),[64,1]]).game.state.score).toBe(100)
    expect(simulate([...start,[0,600]]).game.state.status).toBe('lost')
  })
  it('restores an occupied vehicle and preserves its physics after resuming',()=>{
    const {game}=simulate(start.slice(0,2))
    const resumed=createFree(expeditionDrive,'',game.snapshot())
    for(let i=0;i<20;i++){game.step(packFree(6));resumed.step(packFree(6))}
    expect(resumed.frame()).toEqual(game.frame())
  })
})
describe('Reusable mechanic primitives',()=>{
  it.each([false,true])('prevents hijacking, clips against walls and validates exit space in xyz=%s',xyz=>{
    const p:Fields={id:'a',x:0,y:0,...(xyz?{z:0,d:1}:{h:1}),w:1}
    const other={...p,id:'b'},car:Fields={...p,id:'van'}
    const wall=xyz?{x:-1,z:-2,w:3,d:1}:{x:-1,y:-2,w:3,h:1}
    expect(call(1,'boardVehicle',p,car,1)).toBe(true)
    expect(call(2,'boardVehicle',other,car,1)).toBe(false)
    expect(call(3,'pilotVehicle',other,car,1,0,100,[wall])).toBe(false)
    expect(call(4,'pilotVehicle',p,car,1,0,1000,[wall])).toBe(true)
    expect(car.hit).toBe(true)
    expect(p[xyz?'z':'y']).toBe(-1)
    const blocked=xyz?{x:-9,z:-9,w:20,d:20}:{x:-9,y:-9,w:20,h:20}
    expect(call(5,'leaveVehicle',p,car,[blocked])).toBe(false)
    expect(p.vehicle).toBe('van')
    expect(call(6,'leaveVehicle',p,car,[wall])).toBe(true)
    expect(p.vehicle).toBe('')
    expect(car.pilot).toBe('')
    expect(call(7,'boardVehicle',p,car,.5)).toBe(false)
  })
  it('does not overdraw shared deposits or charge for an unnecessary repair',()=>{
    const p={x:1,y:1},node={x:1,y:2,stock:2},base={x:1,y:1,hp:0,maxHp:5},bag={ore:0}
    const mine=(t:number)=>call(t,'harvestNode',p,node,bag,'ore',1,2,10)
    expect(mine(1)).toBe(true)
    expect(mine(2)).toBe(false)
    expect(mine(11)).toBe(true)
    expect(mine(21)).toBe(false)
    expect(call(21,'fortify',p,base,bag,{ore:1},8,2)).toBe(true)
    expect(call(22,'fortify',p,base,bag,{ore:1},8,2)).toBe(false)
    expect(bag.ore).toBe(1)
    expect(base.hp).toBe(5)
    expect(()=>call(24,'harvestNode',p,{x:1,y:2,stock:1},bag,'__proto__',1,2,10)).toThrow(/short name/)
  })
  it('allocates a fixed action budget to each seat across a full day',()=>{
    const state={}
    expect(call(1,'advanceTurn',state,1,2,2)).toBe(false)
    for(let n=0;n<4;n++){
      expect(call(n,'dayPhase',4)).toBe(['dawn','day','dusk','night'][n])
      expect(call(n,'advanceTurn',state,Math.floor(n/2),2,2)).toBe(true)
    }
    expect(state).toEqual({seat:0,round:2,left:2})
  })
  it('supports the same interaction sequence in a two-dimensional program',()=>{
    const game:CreativeProject={version:1,format:'2d',title:'Courier',memory:'',objective:'Drive north.',scenes:[],
      scripts:[{id:'init',source:"s.p={x:1,y:1,id:'pip'};s.v={x:1,y:1,w:1,h:2,id:'van'}"},
        {id:'update',source:"if(i.pressA)boardVehicle(s.p,s.v,4);if(pilotVehicle(s.p,s.v,1,0,200)&&s.p.y<0)win()"},
        {id:'draw',source:"circle(s.p.x,s.p.y,4,'red')"}]}
    const sim=createFree(game)
    for(let i=0;i<5;i++)sim.step(packFree(16))
    expect(sim.state.status).toBe('won')
  })
})
