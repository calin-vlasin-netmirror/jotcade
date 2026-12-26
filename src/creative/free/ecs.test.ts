import {describe,it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {checkProject,creativeWorld} from '../project'
import {verifyWorld} from '../../game2d/resume'
import {encode} from '../tape'
import type {CreativeProject} from '../types'
import {createFree,packFree} from './game'
import {skyforge} from './skyforge'
import {moduleTemplates} from './modules'
import {programGuide} from './guide'
import {prepareCreative} from '../../../server/creative'
import {creativeLimits} from '../limits'

function game(init:string,update='if(i.a)score(1)',draw="circle(100,100,10,'red')"):CreativeProject{
  return {...skyforge,scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw}]}
}
describe('Creative entities and systems',()=>{
  it('runs the four files in the creator guide unchanged',()=>{
    const guide=readFileSync(new URL('../../../docs/creative-systems.md',import.meta.url),'utf8')
    const [source,init,update,draw]=Array.from(guide.matchAll(/```js\r?\n([\s\S]+?)```/g),m=>m[1])
    const p=game(init,update,draw)
    p.scripts.push({id:'salvage',source})
    expect(checkProject(p)).toEqual([])
    const sim=createFree(p)
    for(let n=0;n<100;n++)sim.step(packFree(2))
    expect(sim.frame()).toMatchObject({status:'won',score:100})
  })
  it('uses stable IDs, tags and snapshots that stay independent of external references',()=>{
    const p=game(`let appearance={shade:'red',points:7,visible:true};
      ecsSpawn('red',{appearance:appearance,target:{}});
      appearance.points=90;
      ecsSpawn('green',{target:{}});
      ecsAttach('green','appearance',{shade:'blue',points:9});
      ecsSpawn('blue',{target:{}});
      ecsDetach('blue','target');`,
      `let total=0;
      for(let id of ecsQuery('appearance','target')){
        if(i.a&&id==='red'){ecsDestroy(id);continue;}
        total+=ecsGet(id,'appearance','points');
      }
      if(ecsHas('blue','target')||ecsGet('missing','appearance')!==null)lose();
      score(total);`,
      `for(let id of ecsQuery('appearance')){
        let data=ecsGet(id,'appearance');
        data.points=88;
        text(id,ecsGet(id,'appearance','points'),100,14,data.shade);
      }`)
    const sim=createFree(p),saved=sim.snapshot()
    expect(sim.frame().commands.map(c=>c.args.slice(0,2))).toEqual([['red',7],['green',9]])
    expect(sim.snapshot()).toEqual(saved)
    sim.step()
    expect(sim.state.score).toBe(16)
    sim.step(packFree(16))
    expect(sim.state).toMatchObject({score:9,status:'running'})
    expect(sim.frame().commands).toHaveLength(1)
    expect(createFree(p,'',saved).frame().commands).toHaveLength(2)
  })
  it('combines XYZ driving, velocity and expiring cooldowns with world scene saves',()=>{
    const p=game(`enterScene('hangar',1);sceneState().round=1;
      ecsSpawn('ship',{position:{x:0,y:0,z:0},motion:{speed:150,vz:30},cooldown:{},health:{max:9,hp:4}});
      ecsSpawn('beacon',{position:{x:3,y:4,z:2}})`,
      `if(i.a&&ecsUse('ship','boost',.1)){
        ecsDrive('ship',3,4,0);ecsDamage('ship',2);
      }
      ecsStep();
      if(ecsNear('ship','beacon',0))ecsHeal('ship',99);
      score(ecsGet('ship','health','hp')+sceneState().round);`,
      `let pos=ecsGet('ship','position'); model('ship',pos.x,pos.y,pos.z,2,ecsReady('ship','boost')?'green':'red')`)
    p.format='3d'
    const sim=createFree(p)
    sim.step(packFree(16))
    expect(sim.frame().commands[0].args).toEqual(['ship',3,4,1,2,'red'])
    expect(sim.state.score).toBe(3)
    const midway=sim.snapshot()
    expect(midway.hasWorld).toBe(true)
    const resumed=createFree(p,'',JSON.parse(JSON.stringify(midway)))
    for(const run of [sim,resumed]){
      run.step(packFree(16))
      expect(run.state.score).toBe(10)
      run.step(packFree(16))
      run.step(packFree(16))
      expect(run.frame().commands[0].args).toEqual(['ship',6,8,4,2,'red'])
      expect(run.state.score).toBe(8)
    }
    expect(resumed.snapshot()).toEqual(sim.snapshot())
  })
  it('keeps crafting, transfer and signed inventory operations atomic',()=>{
    const sim=createFree(game(`ecsSpawn('pilot',{inventory:{ore:4,gem:1}});ecsSpawn('base',{inventory:{}})`,
      `if(ecsGive('pilot','ore',-5)||ecsTransfer('pilot','base','ore',5)||ecsTransfer('pilot','pilot','ore',1))lose();
       if(ecsCraft('pilot',{ore:1,gem:2},{shield:1}))lose();
       if(i.a&&ecsCraft('pilot',{ore:3,gem:1},{shield:2})){
         ecsTransfer('pilot','base','shield',1);
         score(ecsStock('pilot','ore')*100+ecsStock('pilot','shield')*10+ecsStock('base','shield'));
       }`))
    sim.step(packFree(16))
    expect(sim.state).toMatchObject({score:111,status:'running'})
  })
  it('runs combat and crafting modules and replays same-tick events through draw only',()=>{
    const p=game(`ecsSpawn('pilot',{position:{x:0,y:0},inventory:{ore:2},cooldown:{}});
      ecsSpawn('rival',{position:{x:10,y:0},health:{hp:2,max:2}})`,
      `if(i.pressA){forgeShield('pilot',2);strikeTarget('pilot','rival',48,2);}
       if(i.pressB){reset();return;}
       score(ecsEvents('defeated').length);`,
      `for(let e of ecsEvents())text(e.topic+' '+e.id+' '+e.value,480,100,14,'red')`)
    for(const {id,source} of moduleTemplates)if(id==='duel'||id==='alchemy')p.scripts.push({id,source})
    const sim=createFree(p)
    sim.step(packFree(16))
    expect(sim.state.score).toBe(1)
    expect(sim.frame().commands.map(c=>c.args[0])).toEqual(['shieldReady pilot 1','defeated rival 0'])
    expect(createFree(p,'',sim.snapshot()).frame()).toEqual(sim.frame())
    sim.step()
    expect(sim.frame().commands).toHaveLength(0)
    sim.step(packFree(32))
    sim.step(packFree(16))
    expect(sim.state.score).toBe(1)
  })
  it('allows a custom seat HUD but keeps player identity out of simulation and snapshots',()=>{
    const p=game("s.init=i.customDuo&&i.viewer===0",
      "if(i.a)reset();if(i.customDuo&&s.init)emitEvent('duoP1',12+i.viewer);score(i.viewer)",
      "text(i.viewer,100,100,15,'white')")
    const sim=createFree(p,'',undefined,true,true)
    const noSeat=sim.snapshot()
    expect(noSeat).not.toHaveProperty('ecs')
    expect([sim.frame(1),sim.frame(2),sim.frame()].map(f=>f.commands[0].args[0])).toEqual(['1','2','0'])
    expect(sim.snapshot()).toEqual(noSeat)
    sim.step(packFree(16),packFree(0))
    expect(sim.state.score).toBe(0)
    expect(sim.eventValue('duoP1')).toBe(12)
    expect(createFree(p,'',sim.snapshot(),true,true).eventValue('duoP1')).toBe(12)
    expect(createFree(p).frame(2).commands[0].args[0]).toBe('0')
  })
  it.each([
    ["ecsSpawn('constructor')",/short name/],
    ["ecsSpawn('p',{custom:{a:{nested:1}}})",/scalar/],
    ["ecsSpawn('p',{health:{hp:9,max:3}})",/health/],
    ["ecsSpawn('p',{inventory:{coin:-1}})",/nonnegative/],
    ["ecsSpawn('p',{position:{x:4}})",/position/],
    ["ecsSpawn('p',{motion:{speed:5}});ecsSet('p','motion','speed',-1)",/nonnegative/],
    ["ecsSpawn('p');ecsSpawn('p')",/duplicate/],
    ["ecsStep();ecsStep()",/once/],
    ["for(let j=0;j<257;j++)ecsSpawn('e'+j)",/256/],
    ["for(let j=0;j<33;j++)ecsEmit('hit','p',j)",/32/],
    ["ecsSpawn('p');for(let j=0;j<13;j++)ecsAttach('p','c'+j,{})",/12/],
    ["ecsSpawn('p',{inventory:{}});for(let j=0;j<25;j++)ecsGive('p','item'+j,1)",/24/],
    ["for(let j=0;j<200;j++)ecsSpawn('e'+j);for(let j=0;j<500;j++)ecsQuery('a','b')",/Operation budget/],
    ["s.a=[];for(let j=0;j<7;j++)s.a.push(Array(1000).fill(0));for(let j=0;j<256;j++)ecsSpawn('e'+j,{position:{x:1,y:2}})",/state too large/],
  ] as const)('rejects invalid records and bounded resource overflow in %s',(init,message)=>{
    expect(()=>createFree(game(init))).toThrow(message)
  })
  it('enforces draw permissions inside shared modules and preserves existing helper names',()=>{
    const p=game("ecsSpawn('p')",undefined,"applyChange()")
    p.scripts.push({id:'bad',source:"function applyChange(){ecsDestroy('p')}"})
    expect(()=>createFree(p)).toThrow(/change entities/)
    const legacy=game("s.a=ecsSpawn(7)","score(i.a?s.a:0)")
    legacy.scripts.push({id:'old',source:'function ecsSpawn(n){return n+1}'})
    const sim=createFree(legacy)
    sim.step(packFree(16))
    expect(sim.state.score).toBe(8)
    expect(sim.snapshot()).not.toHaveProperty('ecs')
    for(const format of ['auto','2d','3d'] as const)expect(programGuide(format)).toContain('ecsSpawn')
  })
})
describe('Skyforge Station',()=>{
  it('keeps the configurable systems API and the full example in the worker request budget',()=>{
    const edit=prepareCreative('Schimbă ritmul atacurilor și adaugă un rival.',creativeWorld(skyforge))
    expect(edit.protectedIds).toEqual([])
    for(const request of [edit,prepareCreative('A space salvage game with trade, enemies and upgrades.'),
      prepareCreative('An orbital 3D fortress with inventory, weather and custom combat.',undefined,[],'3d')]){
      expect(request.body).toContain('ecsCraft')
      expect(new TextEncoder().encode(request.body).length).toBeLessThanOrEqual(creativeLimits.buildKiB*1024)
    }
  })
  it('is a playable, winnable game with verifiable score and exact resume',()=>{
    expect(checkProject(skyforge)).toEqual([])
    const sim=createFree(skyforge)
    let tape=''
    let resumed:ReturnType<typeof createFree>|undefined
    for(let t=0;t<456&&sim.state.status==='running';t++){
      const bits=packFree(16+((t+38)%152<76?1:2))
      tape+=encode(bits)
      sim.step(bits)
      resumed?.step(bits)
      if(t%12===0)sim.frame()
      if(t===112)resumed=createFree(skyforge,'',JSON.parse(JSON.stringify(sim.snapshot())))
    }
    expect(sim.state.status).toBe('won')
    expect(sim.state.score).toBeGreaterThanOrEqual(600)
    expect(sim.frame().commands.some(c=>c.args[0]==='Shields   3 / 3')).toBe(true)
    expect(resumed?.frame()).toEqual(sim.frame())
    expect(resumed?.snapshot()).toEqual(sim.snapshot())
    expect(createFree(skyforge,tape).snapshot()).toEqual(sim.snapshot())
    expect(verifyWorld(creativeWorld(skyforge),{schema:2,config:'v',tick:sim.state.tick,tape},'v')?.result)
      .toMatchObject({tick:sim.state.tick,status:'won',score:sim.state.score})
  })
  it('also supports a two-seat race against the swarm, loss on idle and mobile controls',()=>{
    const duo=createFree(skyforge,'',undefined,true,true),idle=createFree(skyforge)
    for(let t=0;t<600;t++){
      const zone=t%76<38
      duo.step(packFree(128,zone?100:480),packFree(128,zone?860:480))
      idle.step()
      if(t%20===0)duo.frame(2)
    }
    expect(duo.state.status).toBe('won')
    expect(duo.state.tick).toBeLessThan(230)
    expect(duo.eventValue('duoP1')).toBeGreaterThanOrEqual(300)
    expect(duo.eventValue('duoP2')).toBeGreaterThanOrEqual(300)
    expect(idle.state.status).toBe('lost')
  })
})
