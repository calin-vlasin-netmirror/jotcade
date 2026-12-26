import {describe,expect,it} from 'vitest'
import {Euler,Vector3} from 'three'
import {encode} from '../tape'
import type {CreativeProject} from '../types'
import {checkProject} from '../project'
import {createFree,packFree} from './game'
import {physicsDemo} from './physicsDemo'
import type {Fields,Value} from './language'
import type {Data} from './rigid3d/body'
import {body} from './rigid3d/body'
import {near} from './rigid3d/geometry'
import {native3D,physicsCall} from './physics3d'
import {applyProgram,programRequest,programSnapshot} from '../../../server/creativeProgram'

const call=(name:string,...a:Value[])=>physicsCall(name,a,()=>{})
const box=(...args:number[])=>call('boxBody3D',...args) as Data
const ball=(...args:number[])=>call('sphereBody3D',...args) as Data
const step=(b:Data[],g=-9.81,...options:Value[])=>call('stepBodies3D',b,g,...options)
const ray=(b:Data[],...args:number[])=>call('raycast3D',b,...args) as Fields
const patch=(a:Data,b:Data)=>call('contact3D',a,b) as Fields
const ground=()=>box(0,-.5,0,30,1,30,0)
function project(init:string,update='if(i.a)score(1)',draw="drawBody3D(s.b,'red')"):CreativeProject{
  return {...physicsDemo,scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw}]}
}

describe('Rigid body motion',()=>{
  it('integrates signed gravity at 120 Hz and kinematic velocity without moving static terrain',()=>{
    const wall=ground(),lift=box(5,3,1,2,.2,3,0),b=ball(0,12,4,1,2)
    lift.kinematic=true;lift.vx=2;lift.vz=3
    for(let i=0;i<30;i++)step([wall,lift,b])
    expect(wall).toEqual(ground())
    expect(lift.x).toBeCloseTo(7,6)
    expect(lift.z).toBeCloseTo(4,6)
    expect(lift.y).toBe(3)
    expect(b.y).toBeCloseTo(12-9.81*121/240,7)
    expect(b.vy).toBeCloseTo(-9.81,7)
  })
  it('conserves momentum and kinetic energy in a frictionless elastic collision',()=>{
    const a=ball(-.5,0,2,.5,2),b=ball(.5,0,2,.5,1)
    a.vx=6;a.bounce=b.bounce=1
    expect(step([a,b],0)).toBe(1)
    expect(a.vx).toBeCloseTo(2,6)
    expect(b.vx).toBeCloseTo(8,6)
    expect(a.vx*2+b.vx).toBeCloseTo(12)
    expect(a.vx**2*2+b.vx**2).toBeCloseTo(72)
    expect(a.impact).toBeCloseTo(6,6)
    expect(call('touches3D',b,0)).toBe(true)
    expect(step([a,b],0)).toBe(0)
    expect(call('touches3D',b,0)).toBe(false)
  })
  it('has rotational friction and supports an off-center world impulse in all three dimensions',()=>{
    const cube=box(0,0,0,2,2,2,2)
    call('impulse3D',cube,0,0,4,1,0,0)
    expect(cube.vz).toBeCloseTo(2)
    expect(cube.wy).toBeCloseTo(-3)
    step([cube],0)
    expect(cube.yaw).toBeLessThan(0)
    const floor=ground(),sticky=ball(-1,.5,0,.5,1),smooth=ball(1,.5,0,.5,1)
    sticky.vz=smooth.vz=-4;smooth.friction=0
    for(let i=0;i<15;i++)step([floor,sticky,smooth])
    expect(smooth.vz).toBeCloseTo(-4,7)
    expect(sticky.vz).toBeGreaterThan(smooth.vz)
    // Rolling without slip requires v + omega × (0,-radius,0) to vanish.
    expect(sticky.wx).toBeLessThan(-1)
    expect(sticky.vz-sticky.wx*sticky.radius).toBeCloseTo(0,3)
  })
  it('sleeps a supported island, wakes on force and wakes when support disappears',()=>{
    const floor=ground(),lo=box(0,.5,0,1,1,1,1),hi=box(0,1.5,0,1,1,1,1)
    for(let n=0;n<120;n++)step([floor,lo,hi],-18)
    expect([lo.sleeping,hi.sleeping,lo.grounded,hi.grounded]).toEqual([true,true,true,true])
    const before=structuredClone(hi)
    step([floor,lo,hi],-18)
    expect(hi).toEqual(before)
    call('impulse3D',hi,0,5,0)
    expect(hi.sleeping).toBe(false)
    step([lo,hi],-18)
    expect(lo.vy).toBeLessThan(0)
    expect(hi.vy).toBeGreaterThan(0)
  })
  it('carries a moving box on a powered platform and reports a sensor without rebound',()=>{
    const lift=box(0,0,0,6,.5,6,0),cube=box(0,.75,0,1,1,1,1)
    lift.kinematic=true;lift.vy=2
    for(let t=0;t<25;t++)step([lift,cube])
    expect(cube.y).toBeGreaterThan(2)
    const zone=box(0,0,0,2,2,2,0),shot=ball(0,0,0,.1,1)
    zone.sensor=true;shot.vz=3
    expect(step([shot,zone],0)).toBe(1)
    expect(shot.z).toBeCloseTo(.1)
    expect(shot.vz).toBe(3)
    expect(shot.grounded).toBe(false)
    expect(shot.impact).toBe(0)
  })
  it('uses buoyancy and horizontal current, and constrains the length of a swinging pendulum',()=>{
    const bob=ball(0,-1,0,.45,1)
    bob.buoyancy=2
    for(let i=0;i<150;i++)step([bob],-10,[],0,1,-2)
    expect(Math.abs(bob.y)).toBeLessThan(.07)
    expect(bob.wet).toBeCloseTo(.5,1)
    expect(bob.x).toBeGreaterThan(3)
    expect(bob.z).toBeLessThan(-6)
    const anchor=ball(0,4,0,.1,0),weight=ball(0,1,0,.2,1)
    const joint=call('distanceLink3D',0,1,3,1)
    weight.vz=3
    for(let t=0;t<60;t++){
      step([anchor,weight],-9.81,[joint])
      expect(Math.hypot(weight.x,weight.y-4,weight.z)).toBeCloseTo(3,2)
    }
    expect(Math.abs(weight.z)).toBeGreaterThan(.1)
    expect(anchor.y).toBe(4)
  })
})

describe('Oriented collision geometry',()=>{
  it('matches Three YXZ rotation and the draw commands for author-defined offsets',()=>{
    const c=box(0,3,6,1,2,4,1)
    c.yaw=.6;c.pitch=-.34;c.roll=.202
    const q=call('localPoint3D',c,1,2,3) as Fields
    const t=new Vector3(1,2,3).applyEuler(new Euler(c.pitch,c.yaw,c.roll,'YXZ'))
    expect(q.x).toBeCloseTo(t.x,9)
    expect(q.y).toBeCloseTo(t.y+3,9)
    expect(q.z).toBeCloseTo(t.z+6,9)
    const sim=createFree(project('s.b=boxBody3D(0,3,6,1,2,4,1);s.b.yaw=.6;s.b.pitch=-.34;s.b.roll=.202'))
    expect(sim.frame().commands[0]).toEqual({op:'box',args:[0,3,6,1,2,4,'red',.6,-.34,.202]})
  })
  it('separates skew edges despite overlapping bounding boxes and tests embedded spheres',()=>{
    const a=box(0,0,0,6,.3,.3,0),b=box(0,0,.7,6,.3,.3,1)
    b.roll=Math.PI/4;b.yaw=-Math.PI/4
    expect(near(body(a,0),body(b,1))).toBe(true)
    expect(patch(a,b).hit).toBe(false)
    b.z=0
    expect(patch(a,b).hit).toBe(true)
    const inner=ball(0,.1,0,.15,2)
    expect(patch(a,inner).ny).toBe(1)
    expect(patch(inner,a).ny).toBe(-1)
    expect(patch(inner,a).depth).toBeCloseTo(.2)
  })
  it('finds the nearest ray hit, supports self exclusion and misses a rotated corner',()=>{
    const b=box(0,0,0,2,2,2,0),s=ball(0,0,3,1,1)
    b.yaw=Math.PI/4
    expect(ray([b,s],0,0,8,0,0,-10,25)).toMatchObject({hit:true,index:1,distance:4,z:4,nz:1})
    const h=ray([b,s],0,0,8,0,0,-1,25,1)
    expect(h.index).toBe(0)
    expect(h.z).toBeCloseTo(Math.SQRT2)
    expect(ray([b],1.2,3,1.2,0,-1,0,5)).toMatchObject({hit:false,index:-1,distance:5})
    expect(ray([b],0,0,0,1,0,0,9)).toMatchObject({hit:true,distance:0,nx:-1})
  })
  it('sweeps fast spheres against thin boxes and spheres without filling rounded corners',()=>{
    for(const target of [box(0,0,0,4,4,.025,0),ball(0,0,0,.05,0)]){
      const shot=ball(0,0,1.5,.05,1)
      shot.vz=-290;shot.bounce=target.bounce=1
      step([target,shot],0)
      expect(shot.vz).toBeCloseTo(290)
      expect(shot.z).toBeGreaterThan(0)
    }
    const corner=box(0,0,0,1,1,1,0),shot=ball(.58,.58,1.5,.1,1)
    shot.vz=-290
    step([corner,shot],0)
    expect(shot.vz).toBe(-290)
    expect(shot.z).toBeLessThan(0)
  })
  it('uses all three angular axes on a glancing box collision and keeps finite state',()=>{
    const wall=box(0,0,0,1,2,1,0),b=box(.78,.7,1.25,.81,.91,1.3,1)
    wall.yaw=.35;b.pitch=.21;b.vz=-6
    for(let i=0;i<8;i++)step([b,wall],0)
    expect(Math.abs(b.wx)).toBeGreaterThan(.01)
    expect(Math.abs(b.wy)).toBeGreaterThan(.01)
    expect(Math.abs(b.wz)).toBeGreaterThan(.01)
    expect(Object.values(b).filter(v=>typeof v==='number').every(v=>Number.isFinite(v))).toBe(true)
  })
})

describe('Sandbox and editable 3D demo',()=>{
  it('rejects invalid numeric input, duplicate bodies, oversized scenes and over-budget calls',()=>{
    const a=ball(0,0,0,.5,2)
    expect(()=>step([a,a])).toThrow()
    expect(()=>step(Array.from({length:25},(_,i)=>ball(i,1,1,.1,1)))).toThrow()
    expect(()=>box(0,0,0,1,2,NaN,1)).toThrow()
    expect(()=>step([a],0,[call('distanceLink3D',0,2,1)])).toThrow()
    expect(()=>ray([a],0,0,0,0,0,0,1)).toThrow()
    expect(()=>step([{...a,vx:Infinity}])).toThrow()
    const dense=project('s.list=[];for(let j=0;j<24;j++)s.list.push(boxBody3D(0,0,0,1,1,1,1))',
      'if(i.a)score(stepBodies3D(s.list,0))',"drawBody3D(s.list[0],'red')")
    expect(()=>createFree(dense).step(packFree(16))).toThrow(/budget/i)
  })
  it('protects nested partner input and prevents draw helpers from changing simulation',()=>{
    const init='s.b=sphereBody3D(0,0,0,.5,1)'
    expect(()=>createFree(project(init,'if(i.paired)score(stepBodies3D([s.b,i.partner],0))')).step(0,0)).toThrow(/write/)
    expect(()=>createFree(project(init,undefined,'stepBodies3D([s.b],0)'))).toThrow(/physics/)
    expect(()=>createFree({...project(init),format:'2d'}).frame()).toThrow(/3D/)
    const p=project(init,undefined,'mutate()')
    p.scripts.push({id:'foo',source:'function mutate(){impulse3D(s.b,1,2,3)}'})
    expect(()=>createFree(p)).toThrow(/physics/)
  })
  it('round-trips the project through the provider structure and offers appropriate guide signatures',()=>{
    expect(checkProject(physicsDemo)).toEqual([])
    const p=applyProgram({result:'project',...programSnapshot(physicsDemo)},'3d')
    expect(p.scripts).toEqual(physicsDemo.scripts)
    const instructions=programRequest('3d','').instructions
    for(const fn of native3D)expect(instructions).toContain(fn)
    expect(programRequest('2d','').instructions).not.toContain('stepBodies3D')
  })
  it('clears three bridges with real throws and restores the identical simulation after a mid-flight save',()=>{
    const game=createFree(physicsDemo)
    const targets=[0,1.75,-1.75,0,-2.5,2.5],levels=new Set<number>()
    let tape='',copy:ReturnType<typeof createFree>|undefined
    for(let n=0;n<375&&game.state.status==='running';n++){
      const x=targets[n/48],input=x===undefined?packFree(0):packFree(128,480+x*40,265)
      game.step(input);copy?.step(input)
      tape+=encode(input)
      if(n===77)copy=createFree(physicsDemo,'',JSON.parse(JSON.stringify(game.snapshot())))
      if(n%12===0){
        levels.add(game.snapshot().level??1)
        expect(game.frame().commands.length).toBeLessThanOrEqual(600)
      }
    }
    expect([...levels]).toEqual([1,2,3])
    expect(game.state).toMatchObject({status:'won',score:1350,tick:288})
    expect(copy?.snapshot()).toEqual(game.snapshot())
    expect(createFree(physicsDemo,tape).snapshot()).toEqual(game.snapshot())
  })
  it('supports keyboard control, and actually loses after repeated misses',()=>{
    const game=createFree(physicsDemo)
    for(let i=0;i<24;i++)game.step(packFree(2))
    for(let n=0;n<144;n++)game.step(packFree(n%48===0?16:0))
    expect(game.state).toMatchObject({status:'lost',score:0})
  })
})
