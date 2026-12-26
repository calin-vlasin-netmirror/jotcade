import {describe,expect,it} from 'vitest'
import {checkProject,creativeWorld} from '../project'
import {verifyWorld} from '../../game2d/resume'
import {encode} from '../tape'
import {createFree,packFree,testProgram} from './game'
import type {Fields,Value} from './language'
import {installPack,removeModule} from './moduleSdk'
import {moduleTemplates} from './modules'
import {supportsSharedWorld} from '../duo/custom'
import {tideFoundry} from './tideFoundry'
import {worldCall} from './worldRules'

function at(t:number,name:string,...args:Value[]){
  return worldCall(name,args,t,()=>{})
}
describe('Persistent mechanics',()=>{
  it('wires the guild module through Studio hooks and keeps the unlock after a restore',()=>{
    const guild=moduleTemplates.find(m=>m.id==='guild')!
    const base=[
      {id:'init',source:'s.p=0'},
      {id:'update',source:"if(i.a)score(++s.p); // worldData()"},
      {id:'draw',source:"circle(80,80,14,'#66ffff')"},
    ]
    expect(supportsSharedWorld({...tideFoundry,scripts:base})).toBe(false)
    const scripts=installPack(base,[{id:guild.id,source:guild.source}],true)
    const p={...tideFoundry,scripts}
    expect(checkProject(p)).toEqual([])
    expect(supportsSharedWorld(p)).toBe(true)
    const game=createFree(p)
    for(let n=0;n<3;n++)game.step(packFree(16))
    const restored=createFree(p,'',JSON.parse(JSON.stringify(game.snapshot())))
    expect(restored.frame().commands.at(-1)?.args[0]).toBe('Guild pass earned')
    expect(removeModule(scripts,guild.id)).toEqual(base)
  })
  it('preserves record identity when reopening, isolates namespaces and validates schemas',()=>{
    const book={}
    const sol=at(1,'worldData',book,'npc','sol',{known:false,mood:'happy'}) as Fields
    sol.known=true
    expect(at(2,'worldData',book,'npc','sol',{known:false,mood:'neutral'})).toBe(sol)
    expect(at(2,'worldValue',book,'npc','sol','known',false)).toBe(true)
    expect(at(2,'worldValue',book,'building','sol','known',false)).toBe(false)
    expect(()=>at(3,'worldData',book,'npc','sol',{known:0,mood:'happy'})).toThrow(/type/)
    expect(()=>at(3,'worldData',book,'npc','sol',{known:false})).toThrow(/schema/)
    expect(()=>at(3,'worldData',book,'npc','__proto__',{known:true})).toThrow(/identifiers/)
    for(let n=0;n<127;n++)at(4,'worldData',book,'npc','npc'+n,{known:false})
    expect(()=>at(4,'worldData',book,'npc','extra',{known:true})).toThrow(/too many/)
  })
  it('commits multiple changes or none, including aliases and invalid operations',()=>{
    const shop={ore:0},bag={ore:3}
    const moves=[[bag,'ore','-',2],[shop,'ore','+',2],[shop,'ore','*',3]]
    expect(at(0,'worldRule',[[bag,'ore','>=',4]],moves)).toBe(false)
    expect(()=>at(0,'worldRule',[],[...moves,[shop,'ore','=',true]])).toThrow(/type/)
    expect(shop.ore).toBe(0)
    expect(bag.ore).toBe(3)
    expect(at(0,'worldRule',[[bag,'ore','==',3]],moves)).toBe(true)
    expect(shop.ore).toBe(6)
    expect(bag.ore).toBe(1)
    expect(at(0,'marketQuote',8,0,6,0)).toBeGreaterThan(at(0,'marketQuote',8,6,6,0) as number)
    expect(at(0,'marketQuote',8,6,6,100)).toBeLessThan(8)
  })
  it('does not allow inputs as nested write targets',()=>{
    const scripts=tideFoundry.scripts.map(s=>s.id==='update'?{...s,source:"if(i.a)score(1);worldRule([],[[i,'left','=',true]])"}:s)
    expect(()=>createFree({...tideFoundry,scripts}).step()).toThrow(/input|read.only|writ/i)
  })
  it('maintains cadence without bursts, cancels scheduled events and caps queue size',()=>{
    const both={}
    at(0,'worldData',both,'event','arrival',{points:4})
    at(0,'scheduleEvent',both,'arrival',1)
    expect(at(1,'takeEvent',both,'arrival')).toBe(true)
    expect(at(1,'worldValue',both,'event','arrival','points',0)).toBe(4)
    const q={}
    expect(at(2,'scheduleEvent',q,'rain',8,10)).toBe(true)
    expect(at(3,'scheduleEvent',q,'rain',5)).toBe(false)
    expect(at(9,'takeEvent',q,'rain')).toBe(false)
    expect(at(10,'takeEvent',q,'rain')).toBe(true)
    expect(at(33,'takeEvent',q,'rain')).toBe(true)
    expect(at(33,'takeEvent',q,'rain')).toBe(false)
    expect(at(33,'eventIn',q,'rain')).toBe(7)
    expect(at(34,'cancelEvent',q,'rain')).toBe(true)
    expect(at(40,'eventIn',q,'rain')).toBe(-1)
    for(let n=0;n<64;n++)at(42,'scheduleEvent',q,'mission'+n,3)
    expect(()=>at(44,'scheduleEvent',q,'extra',4)).toThrow(/too many/)
    expect(at(45,'takeEvent',q,'mission1')).toBe(true)
    expect(at(45,'takeEvent',q,'mission1')).toBe(false)
  })
  it.each(['2d','3d'] as const)('verifies %s solo cloud checkpoints and resumes only the trusted prefix',format=>{
    const scripts=tideFoundry.scripts.map(s=>s.id!=='draw'||format==='2d'?s:
      {id:'draw',source:"camera(0,4,8,0,0,0);box(0,0,0,1,1+s.grid.lit,1,'#108ECB')"})
    const config=creativeWorld({...tideFoundry,format,scripts})
    const moves=[16,0,16,0,32,0,64,0].map(mask=>encode(packFree(mask))).join('')
    const checkpoint={schema:2 as const,config:'foundry',tick:8,tape:moves}
    const checked=verifyWorld(config,checkpoint,'foundry')!
    expect(checked.result).toMatchObject({score:100,status:'running'})
    const previous={checkpoint,free:JSON.parse(JSON.stringify(checked.free))}
    const next={...checkpoint,tick:16,tape:moves+moves}
    expect(verifyWorld(config,next,'foundry',previous)).toMatchObject({result:{score:200},replayedTicks:8})
    const branch={...next,tape:encode(packFree(0)).repeat(8)+moves}
    expect(verifyWorld(config,branch,'foundry',previous)).toMatchObject({result:{score:100},replayedTicks:16})
    expect(verifyWorld(config,{...next,score:999},'foundry',previous)).toBeNull()
    expect(verifyWorld(config,next,'other-version',previous)).toBeNull()
  })
  it('resumes a playable settlement with the same inventory, permits, deadlines, score and NPC memory',()=>{
    expect(checkProject(tideFoundry)).toEqual([])
    expect(()=>testProgram(tideFoundry)).not.toThrow()
    const game=createFree(tideFoundry)
    const taps=[16,0,16,0,32,0,64,0]
    let tape=''
    for(const mask of taps){game.step(packFree(mask));tape+=encode(packFree(mask))}
    expect(game.state.score).toBe(100)
    const recovered=createFree(tideFoundry,tape,JSON.parse(JSON.stringify(game.snapshot())))
    expect(recovered.frame()).toEqual(game.frame())
    for(const mask of [...Array(188).fill(0),...taps,...taps.slice(0,-1)]){
      game.step(packFree(mask));recovered.step(packFree(mask))
      tape+=encode(packFree(mask))
    }
    expect(recovered.state).toMatchObject({status:'won',score:300})
    expect(createFree(tideFoundry,tape).frame()).toEqual(game.frame())
    expect(recovered.frame()).toEqual(game.frame())
    const idle=createFree(tideFoundry)
    for(let t=0;t<1800;t++)idle.step()
    expect(idle.state.status).toBe('lost')
  })
})
