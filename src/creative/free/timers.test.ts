import {describe,expect,it} from 'vitest'
import {checkProject} from '../project'
import {encode,MAX_TICKS} from '../tape'
import type {CreativeProject} from '../types'
import {createFree,packFree} from './game'
import {resourceCall} from './resources'
import {programGuide} from './guide'

function project(format:'2d'|'3d',init:string,update:string,draw:string):CreativeProject{
  const board=format==='3d'?"camera(0,0,5,0,0,0);box(0,0,0,1,1,1,'red');":"circle(100,100,10,'red');"
  return {version:1,format,title:'Relay',objective:'Find the signal before time runs out.',memory:'',scenes:[],
    scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:board+draw}]}
}
const countdown="s.t={};startTimer(s.t,'limit',90);"
const hud="text(String(ticksLeft(s.t,'limit')),80,40,20,timerExpired(s.t,'limit')?'red':'green')"
const update="if(i.pressA){score(80);win();}if(timerExpired(s.t,'limit'))lose();"
const idle=encode(packFree(0))

describe('Creative simulation deadlines',()=>{
  it.each(['2d','3d'] as const)('%s expires on tick 90 without input, identical after replay or checkpoint',format=>{
    const p=project(format,countdown,update,hud)
    expect(checkProject(p)).toEqual([])
    const game=createFree(p)
    const label=()=>game.frame().commands.at(-1)?.args
    expect(label()).toEqual(['90',80,40,20,'green'])
    for(let n=1;n<=89;n++)game.step()
    expect(game.state).toMatchObject({tick:89,status:'running'})
    const checkpoint=JSON.parse(JSON.stringify(game.snapshot()))
    for(let n=0;n<5;n++)expect(label()).toEqual(['1',80,40,20,'green'])
    expect(game.snapshot()).toEqual(checkpoint)
    game.step()
    expect(label()).toEqual(['0',80,40,20,'red'])
    expect(game.state).toMatchObject({tick:90,status:'lost'})
    expect(createFree(p,idle.repeat(90)).state).toEqual(game.state)
    expect(createFree(p,idle.repeat(90),checkpoint).state).toEqual(game.state)
    const lastChance=createFree(p,idle.repeat(89)+encode(packFree(16)),checkpoint)
    expect(lastChance.state).toMatchObject({tick:90,score:80,status:'won'})
  })

  it('uses the continuous clock after reset, even when init sees tick zero',()=>{
    const p=project('2d',countdown,"if(i.pressB){reset();return;}"+update,hud)
    const game=createFree(p,idle.repeat(57))
    game.step(packFree(32))
    expect(game.frame().commands.at(-1)?.args[0]).toBe('90')
    for(let j=0;j<89;j++)game.step()
    expect(game.state.status).toBe('running')
    game.step()
    expect(game.state).toMatchObject({tick:148,status:'lost'})
  })

  it('keeps separate deadlines for partners, repeated starts refresh only the chosen clock',()=>{
    const game=createFree(project('2d','s.t={};s.alias=s.t;',`
      if(i.pressA)startTimer(s.t,'left',3);
      if(i.partner.pressA)startTimer(s.t,'right',3);
      if(i.pressB)cancelTimer(s.alias,'left');
      score((timerExpired(s.t,'left')?10:0)+(timerExpired(s.t,'right')?1:0));`,
      "text(String(ticksLeft(s.alias,'left')),30,40,18,'white')"),'',undefined,true)
    const step=(a=0,b=0)=>game.step(packFree(a),packFree(b))
    step(16,16)
    step()
    step(16)
    step()
    expect(game.state.score).toBe(1)
    expect(game.frame().commands.at(-1)?.args[0]).toBe('2')
    step()
    step()
    expect(game.state.score).toBe(11)
    step(32)
    expect(game.state.score).toBe(1)
  })

  it('distinguishes a disarmed deadline from an elapsed one and preserves cooldown semantics',()=>{
    const t:Record<string,number>={}
    const call=(name:string,tick:number,...args:number[])=>resourceCall(name,[t,'door',...args],tick,()=>{})
    expect(call('ready',0)).toBe(true)
    expect(call('ticksLeft',0)).toBe(0)
    expect(call('timerExpired',0)).toBe(false)
    expect(call('cooldown',0,20)).toBe(true)
    expect(call('cooldown',1,1)).toBe(false)
    expect(call('ticksLeft',1)).toBe(19)
    expect(call('startTimer',1,1)).toBe(true)
    expect(call('timerExpired',2)).toBe(true)
    expect(call('timerExpired',3)).toBe(true)
    expect(call('cancelTimer',4)).toBe(true)
    expect(call('cancelTimer',4)).toBe(false)
    expect(call('timerExpired',5)).toBe(false)
    expect(call('ticksLeft',5)).toBe(0)
    expect(Object.keys(t)).toEqual([])
  })

  it.each(["startTimer(s.t,'x',3)","cancelTimer(s.t,'x')"])('rejects %s and indirect timer writes from draw',source=>{
    const direct=project('3d',countdown,update,source)
    expect(()=>createFree(direct)).toThrow(/change game resources/)
    const indirect=project('3d',countdown,update,'edit()')
    indirect.scripts.push({id:'helper',source:'function edit(){'+source+'}'})
    expect(()=>createFree(indirect)).toThrow(/change game resources/)
  })

  it('bounds keys and lengths and never alters an armed deadline on invalid calls',()=>{
    const t={armed:12}
    for(const duration of [0,-1,1.2,MAX_TICKS+1,NaN,Infinity,'5',false,{}]){
      expect(()=>resourceCall('startTimer',[t,'armed',duration],4,()=>{})).toThrow(/ticks/)
    }
    expect(t).toEqual({armed:12})
    for(const name of ['startTimer','cancelTimer','timerExpired','ticksLeft']){
      const args=name==='startTimer'?[3]:[]
      expect(()=>resourceCall(name,[t,'constructor',...args],1,()=>{})).toThrow(/short name/)
      expect(()=>resourceCall(name,[t,'armed',...args,2],1,()=>{})).toThrow(/arguments/)
      for(const format of ['auto','2d','3d'] as const)expect(programGuide(format)).toContain(name)
    }
    expect(()=>createFree(project('2d',"s.t={};for(let k=0;k<129;k++)startTimer(s.t,'t'+k,1)",update,hud))).toThrow(/128 fields/)
    expect(()=>createFree(project('2d',"startTimer(i,'counter',3)",update,hud))).toThrow(/Only write/)
  })

  it('preserves projects that already declared helpers under the same names',()=>{
    const p=project('2d','s.value=startTimer(5);','if(i.a)score(ticksLeft(s.value));','')
    p.scripts.push({id:'legacy',source:'function startTimer(x){return x+4} function ticksLeft(x){return x*2}'})
    const game=createFree(p)
    game.step(packFree(16))
    expect(game.state.score).toBe(18)
  })
})
