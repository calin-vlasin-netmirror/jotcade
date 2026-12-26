import {describe,expect,it} from 'vitest'
import type {CreativeProject} from '../types'
import {checkProject} from '../project'
import {encode} from '../tape'
import {createFree,packFree} from './game'
import {resourceCall,resourceCalls} from './resources'
import {programGuide} from './guide'

function project(init:string,update='if(i.a)score(1)',draw="circle(100,100,10,'red')"):CreativeProject{
  return {title:'Rift',memory:'',version:1,format:'2d',scenes:[],objective:'Collect ore, build cells and use both charges.',
    scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw}]}
}
describe('Composable gameplay resources',()=>{
  it.each(['2d','3d'] as const)('chains pickups, crafting, timed actions and scene changes in %s',format=>{
    const game=project(
      `s.bag={};s.inventory=s.bag;s.flags={};s.timers={};
      enterScene('mine',1);ecsSpawn('gate',{health:{hp:2,max:2}});`,
      `if(i.a)collect();
      if(i.b&&refine())enterScene('gate',1);
      if(i.c&&fire()){
        score(100*resource(s.bag,'spent'));
        if(ecsDamage('gate',1)===0)win();
      }`,
      (format==='2d'?"circle(100,100,10,'red');":"camera(0,0,5,0,0,0);box(0,0,0,1,1,1,'red');")+
      `text(String(resource(s.inventory,'charge')),80,40,20,armed()?'green':'red')`)
    game.format=format
    game.scripts.push(
      {id:'pickups',source:`function collect(){if(once(s.flags,'vein'))exchange(s.bag,{},{ore:3,gem:1})}`},
      {id:'factory',source:`function refine(){return exchange(s.inventory,{ore:3,gem:1},{charge:2})}`},
      {id:'skills',source:`function armed(){return ready(s.timers,'fire')&&canExchange(s.bag,{charge:1},{spent:1})}
        function fire(){
          if(!armed())return false;
          cooldown(s.timers,'fire',3);
          return exchange(s.bag,{charge:1},{spent:1})
        }`})
    expect(checkProject(game)).toEqual([])
    const sim=createFree(game)
    let tape=''
    function step(mask:number){
      const bits=packFree(mask)
      sim.step(bits);tape+=encode(bits)
    }
    step(32);step(64)
    expect(sim.state.score).toBe(0)
    step(16);step(16);step(32);step(32)
    const before=sim.snapshot()
    expect(sim.frame().commands.at(-1)?.args).toEqual(['2',80,40,20,'green'])
    expect(sim.snapshot()).toEqual(before)
    step(64)
    expect(sim.frame().commands.at(-1)?.args).toEqual(['1',80,40,20,'red'])
    const saved=JSON.parse(JSON.stringify(sim.snapshot()))
    step(64);step(64)
    expect(sim.state.score).toBe(100)
    step(64)
    expect(sim.state).toMatchObject({score:200,status:'won'})
    expect(createFree(game,tape,saved).snapshot()).toEqual(sim.snapshot())
    expect(createFree(game,tape).snapshot()).toEqual(sim.snapshot())
  })

  it('never pays costs, grants rewards or changes flags on a failed transaction',()=>{
    const bag={ore:7,coins:2,wood:999999999}
    const exchange=(cost:Record<string,number>,gain:Record<string,number>)=>
      resourceCall('exchange',[bag,cost,gain],0,()=>{})
    expect(exchange({ore:3,coins:3},{coins:8})).toBe(false)
    expect(exchange({ore:2},{wood:1})).toBe(false)
    expect(()=>exchange({ore:3},{coins:1,wood:-1})).toThrow(/whole amounts/)
    expect(()=>resourceCall('exchange',[bag,{ore:3},{coins:1}],0,n=>{
      if(n>8)throw Error('budget')
    })).toThrow(/budget/)
    expect(bag).toEqual({ore:7,coins:2,wood:999999999})
    expect(exchange({ore:7,coins:1},{ore:4})).toBe(true)
    expect(bag).toEqual({ore:4,coins:1,wood:999999999})
  })

  it('handles separate and shared resources for partner controls',()=>{
    const game=project(`s.energy={units:1};s.turns=[{},{}];`,
      `if(i.a&&once(s.turns[0],'try')&&exchange(s.energy,{units:1},{}))score(10);
      if(i.partner.a&&once(s.turns[1],'try')&&exchange(s.energy,{units:1},{}))score(20);`)
    const sim=createFree(game,'',undefined,true)
    sim.step(packFree(16),packFree(16))
    expect(sim.state.score).toBe(10)
    const second=createFree(game,'',undefined,true)
    second.step(packFree(0),packFree(16))
    expect(second.state.score).toBe(20)
  })

  it('starts cooldowns at the actual reset tick and clears one-shot actions on reset',()=>{
    const sim=createFree(project("s.t={};s.f={};cooldown(s.t,'skill',3)",
      `if(i.b){reset();return;}
       if(i.a&&cooldown(s.t,'skill',3)&&once(s.f,'started'))score(tick);`))
    for(let i=0;i<10;++i)sim.step(packFree(16))
    expect(sim.state.score).toBe(3)
    sim.step(packFree(32))
    sim.step(packFree(16));sim.step(packFree(16))
    expect(sim.state.score).toBe(0)
    sim.step(packFree(16))
    expect(sim.state.score).toBe(14)
  })

  it.each(["exchange(s.bag,{},{coin:1})","cooldown(s.bag,'skill',1)","once(s.bag,'claimed')"])(
    'blocks %s in draw, including indirect module calls',action=>{
      const game=project('s.bag={}',undefined,'act()')
      game.scripts.push({id:'ability',source:'function act(){'+action+'}'})
      expect(()=>createFree(game)).toThrow(/change game resources/)
    })

  it.each([
    ["exchange(i,{},{ore:1})",/Only write/],
    ["once(i.partner,'flag')",/Only write/],
    ["ready({},'__proto__')",/short name/],
    ["cooldown({},'constructor',1)",/short name/],
    ["once({},'prototype')",/short name/],
    ["once({k:1},'k')",/boolean/],
    ["exchange({},[],{})",/record/],
    ["exchange({},{ore:2.1},{})",/whole amounts/],
    ["exchange({},{ore:'2'},{})",/whole amounts/],
    ["cooldown({},'charge',0)",/ticks/],
    ["cooldown({},'charge',9999999)",/ticks/],
    ["resource({})",/arguments/],
    ["s.r={};for(let n=0;n<129;n++)once(s.r,'k'+n)",/128 fields/],
    ["let x={};for(let n=0;n<33;n++)x['k'+n]=1;exchange({},{},x)",/32 fields/],
    ["let x={};for(let n=0;n<32;n++)x['k'+n]=1;for(let j=0;j<500;j++)canExchange({},{},x)",/Operation budget/],
  ] as const)('guards %s',(source,error)=>{
    expect(()=>createFree(project(source))).toThrow(error)
  })

  it('lets older module declarations override new API names',()=>{
    const game=project('s.value=exchange(3)','if(i.a)score(ready(s.value))')
    game.scripts.push({id:'legacy',source:'function exchange(n){return n+2} function ready(n){return n+1}'})
    const sim=createFree(game)
    sim.step(packFree(16))
    expect(sim.state.score).toBe(6)
    for(const format of ['auto','2d','3d'] as const){
      for(const name of resourceCalls)expect(programGuide(format)).toContain(name)
    }
  })
})
