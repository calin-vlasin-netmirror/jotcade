import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import type {CreativeProject} from '../types'
import {runInteractions} from '../interactions'
import {checkProject} from '../project'
import {encode} from '../tape'
import {controlGuide} from './controlGuide'
import {createFree,packFree} from './game'
import {readPattern} from './advancePattern'

function project(update:string):CreativeProject{
  return {title:'Tokens',version:1,format:'2d',objective:'Collect the four tokens.',memory:'',scenes:[],scripts:[
    {id:'init',source:'s.n=0;'},
    {id:'update',source:update},
    {id:'draw',source:"circle(480,270,15+s.n,'#55ffaa');"},
  ]}
}

describe('advancePattern',()=>{
  it.each(['2d','3d'] as const)('runs the documented module in %s and exposes just the actual controls',format=>{
    const docs=readFileSync('docs/creative-sequences.md','utf8')
    const game=project("if(i.pressA)collect(0);if(i.pressB)collect('jade');if(i.pressC)collect(2);")
    game.format=format
    if(format==='3d')game.scripts[2].source="camera(0,0,5,0,0,0);box(0,0,0,1,1,1,'#55ffaa');"
    game.scripts.push({id:'items',source:docs.match(/```javascript\r?\n([\s\S]*?)```/)![1]})
    expect(checkProject(game)).toEqual([])
    expect(controlGuide(game).mask).toBe(16|32|64)
    const runs=runInteractions(game,['a 15;b;c;b','a;c;b;c;b','a+b;c;b','c;a;b;c;b']
      .map(actions=>({actions,field:'won',op:'eq',value:1})))
    expect(runs.map(r=>r.passed)).toEqual([true,false,true,true])
    expect(runs[2].ticks).toBe(3)
  })
  it('uses exact token spelling, resets on mismatch, latches completion and never consumes idle ticks',()=>{
    const game=project("if(i.pressA)s.n=0;else if(i.pressB)s.n=advancePattern(s.n,s.ids[s.j++],s.pattern);score(s.n);")
    game.scripts[0].source+="s.pattern='  0  00 Sea-green_2 -1  ';s.ids=[0,0,'0','00','sea-green_2',0,'00','Sea-green_2',-1,'extra'];s.j=0;"
    const sim=createFree(game)
    const steps=Array.from({length:10},()=>{
      sim.step(packFree(32))
      sim.step()
      return sim.state.score
    })
    expect(steps).toEqual([1,0,1,2,0,1,2,3,4,4])
    sim.step(packFree(16))
    expect(sim.state.score).toBe(0)
  })
  it('keeps independent cursors through replay and resume, with repeated events in a single tick',()=>{
    const game=project("if(i.pressLeft){s.n=advancePattern(s.n,'reed','reed reed');s.n=advancePattern(s.n,'reed','reed reed');}"+
      "if(i.pressRight)s.m=advancePattern(s.m,0,'0 0');score(10*s.n+s.m);")
    game.scripts[0].source+='s.m=0;'
    const sim=createFree(game)
    const tape=[2,1,2].map(key=>encode(packFree(key))).join('')
    sim.step(packFree(2))
    const saved=JSON.parse(JSON.stringify(sim.snapshot()))
    sim.step(packFree(1))
    expect(sim.state.score).toBe(21)
    sim.step(packFree(2))
    expect(sim.state.score).toBe(22)
    expect(createFree(game,tape,saved).snapshot()).toEqual(sim.snapshot())
    expect(createFree(game,tape).snapshot()).toEqual(sim.snapshot())
  })
  it('can compute in init and draw without side effects or claims of player input',()=>{
    const game=project("if(i.left)score(s.n);")
    game.scripts[0].source="s.n=advancePattern(0,0,'0 1');"
    game.scripts[2].source="circle(0,0,advancePattern(s.n,1,'0 1'),'#33ffbb');"
    const sim=createFree(game),saved=sim.snapshot()
    expect(sim.frame().commands[0].args[2]).toBe(2)
    expect(sim.snapshot()).toEqual(saved)
    expect(()=>createFree(project("score(advancePattern(0,0,'0'));"))).toThrow(/needs player input/)
  })
  it('keeps existing user helpers with the same name working',()=>{
    const game=project('if(i.left)score(advancePattern(5));')
    game.scripts.push({id:'legacy',source:'function advancePattern(v){return v+1;}'})
    const sim=createFree(game)
    sim.step(packFree(1))
    expect(sim.state.score).toBe(6)
  })
  it('checks lengths, token safety, arity and static and dynamic patterns',()=>{
    expect(readPattern('alpha '.repeat(32))).toHaveLength(32)
    expect(readPattern('A'.repeat(32))).toHaveLength(1)
    for(const bad of ['', 'a '.repeat(33),'alpha '.repeat(32)+' ', 'x'.repeat(33), 'a,b', 'a+b','__proto__',
      'constructor','prototype','x.y','<tag>',null,4,[]])expect(()=>readPattern(bad)).toThrow(/advancePattern/)
    expect(()=>createFree(project('if(i.left)score(advancePattern(0,1));'))).toThrow(/index, symbol, pattern/)
    expect(()=>createFree(project("if(i.left)score(advancePattern(0,1,'x.y'));"))).toThrow(/advancePattern/)
    expect(()=>createFree(project("if(i.left)score(advancePattern(0,1,s.missing));")).step(packFree(1))).toThrow(/advancePattern/)
  })
  it('rejects invalid cursor and symbol values without coercing arbitrary data',()=>{
    for(const index of ['-1','1.5','2','true',"'0'",'null','{}'])
      expect(()=>createFree(project("if(i.left)score(advancePattern("+index+",0,'0'));")).step(packFree(1))).toThrow(/integer index/)
    for(const id of ["''","'x y'","'constructor'",'true','null','{}','[]','0.5','9007199254740992'])
      expect(()=>createFree(project("if(i.left)score(advancePattern(0,"+id+",'0'));")).step(packFree(1))).toThrow(/symbol/)
  })
  it('charges for parsing dynamic patterns while sharing compiled literals',()=>{
    const notes="'"+'alpha '.repeat(32)+"'"
    const make=(pattern:string)=>{
      const game=project("if(i.left)for(let j=0;j<500;j++)score(advancePattern(0,'alpha',"+pattern+"));")
      game.scripts[0].source+='s.pattern='+notes+';'
      return createFree(game)
    }
    expect(()=>make('s.pattern').step(packFree(1))).toThrow(/Operation budget/)
    const sim=make(notes)
    sim.step(packFree(1))
    expect(sim.state.score).toBe(1)
  })
})
