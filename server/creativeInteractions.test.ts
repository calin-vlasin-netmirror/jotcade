import {expect,it} from 'vitest'
import {createFree,packFree} from '../src/creative/free/game'
import {encode} from '../src/creative/tape'
import type {CreativeProject} from '../src/creative/types'
import {interactionSchema,parseInteraction,runInteractions,providerInteractionSchema,readProviderInteraction,providerInteraction,type Interaction} from './creativeInteractions'

function demo(format:'2d'|'3d'='2d'):CreativeProject{
  return {
    version:1,format,title:'Foundry',objective:'Mine, forge and cross.',memory:'',scenes:[],
    scripts:[
      {id:'init',source:'s.bag={ore:0}; s.party=[{slots:[s.bag]}]; s.gate=false;'},
      {id:'update',source:'if(i.right)s.bag.ore++; if(i.pressA)forge(); if(i.up&&s.gate){score(40);win()} if(i.c)lose();'},
      {id:'draw',source:format==='3d'?"camera(0,6,8,0,0,0);box(0,0,0,1,2,1,'blue');":"circle(90,100,20,'green');"},
      {id:'forge',source:'function forge(){if(s.bag.ore>=3){s.bag.ore-=3;s.gate=true;stage(2)}}'},
    ],
  }
}
it('validates individual provider commands and round-trips them to executable checks',()=>{
  const {actions,field}=providerInteractionSchema.properties
  const command=new RegExp(actions.items.pattern)
  expect(['right 3','a','up+c','tap 20 30','wait 4'].every(a=>command.test(a))).toBe(true)
  expect(['Press E','a;up','up:3','a 0','tap 3'].some(a=>command.test(a))).toBe(false)
  expect(new RegExp(field.pattern).test('s.party[0].slots[0].ore')).toBe(true)
  const check=test('right 3;a;up','won',1)
  const typed=providerInteraction(check)
  expect(typed.actions).toEqual(['right 3','a','up'])
  const parsed=readProviderInteraction(typed)
  expect(parsed).toEqual(check)
  expect(runInteractions(demo(),[parsed!])[0].passed).toBe(true)
  for(const actions of [[],['a;up'],['up 601'],['tap 960 540'],[null],['e']]){
    expect(readProviderInteraction({...typed,actions})).toBeUndefined()
  }
})

it('separates repeated one-tick action presses and keeps holds continuous',()=>{
  const game=demo()
  game.scripts[1].source='if(i.pressA)s.bag.ore++;if(i.up)win()'
  const checks=runInteractions(game,[
    test('a;a','s.bag.ore',2),test('a 2','s.bag.ore',1),
    test('a 1;wait 1;a','s.bag.ore',2),test('a 1;a 1;a 1','s.bag.ore',3),
  ])
  expect(checks.map(r=>[r.ticks,r.passed])).toEqual([[3,true],[2,true],[3,true],[5,true]])
  expect(parseInteraction(test('wait 598;a;a','running',1))).toBeUndefined()
})

it('explains a single-tick loss delay without changing the expected deadline or counting a pass',()=>{
  const p=demo()
  p.scripts[1].source='if(i.up)win();if(tick>=91)lose();'
  const notes:boolean[]=[]
  const verdict=runInteractions(p,[test('wait 90','lost',1),test('wait 91','lost',1)],undefined,(_,d)=>notes.push(d.late))
  expect(verdict.map(t=>[t.passed,t.ticks])).toEqual([[false,90],[true,91]])
  expect(notes).toEqual([true])
})

function test(actions:string,field:string,value:number,op:Interaction['op']='eq'):Interaction{
  return {actions,field,value,op}
}

it.each(['2d','3d'] as const)('runs linked %s mechanics from fresh starts and agrees with input replay',format=>{
  const project=demo(format)
  const actions='Right 5;A 1;wait 3;Up 6'
  const runs=runInteractions(project,[
    test(actions,'s.party[0].slots[0].ore',2),
    test(actions,'won',1),
    test('a 1;up 1','s.gate',0),
    test(actions,'stage',2),
  ])
  expect(runs.map(r=>r.passed)).toEqual([true,true,true,true])
  expect(runs.map(r=>r.ticks)).toEqual([10,10,2,10])
  const tape=[2,2,2,2,2,16,0,0,0,4].map(mask=>encode(packFree(mask))).join('')
  const replay=createFree(project,tape)
  expect(replay.state).toMatchObject({status:'won',score:40,tick:runs[0].ticks})
  expect(runInteractions(project,[
    test(actions,'score',replay.state.score),test('c','lost',1),
    test('right 2;a;up 2','running',1),test('right 3;a','s.gate',1),
  ]).every(r=>r.passed)).toBe(true)
})

it('handles aliased object references, world wrappers, pointer edges and pressed buttons',()=>{
  const project=demo()
  project.scripts[0].source+="enterScene('city',1);s.taps=0;s.keys=0;"
  project.scripts[1].source='if(i.tap&&i.x>100&&i.y<100)s.taps++;if(i.pressB&&i.up)s.keys++;score(s.keys);'
  const actions='Tap 110 90;TAP 110 90;up+b 12;wait;B+UP'
  expect(runInteractions(project,[
    test(actions,'s.taps',2),test(actions,'s.keys',2),test(actions,'s.party[0].slots[0].ore',0),
    test(actions,'s.party.length',1),
  ]).map(t=>[t.passed,t.ticks])).toEqual([[true,18],[true,18],[true,18],[true,18]])
})

it('checks all comparisons and reports mismatches without coercing strings, tables or missing fields',()=>{
  const project=demo()
  project.scripts[0].source+="s.label='0';"
  const counts=runInteractions(project,[
    test('right 4','s.bag.ore',4,'gte'),test('right 4','s.bag.ore',4,'lte'),
    test('right 4','s.bag.ore',4,'gt'),test('right 4','s.bag.ore',5,'lt'),
  ])
  expect(counts.map(r=>r.passed)).toEqual([true,true,false,true])
  expect(counts[2].outcome).toBe('Observed 4 (expected > 4).')
  for(const field of ['s.label','s.party','s.bag.ore[0]','s.unknown','s.party[5]','s.bag[0]']){
    const [r]=runInteractions(project,[test('wait',field,0)])
    expect(r.passed).toBe(false)
    expect(r.outcome).toContain('Missing numeric')
  }
})

it('only accepts bounded structured input and numeric read paths',()=>{
  const valid=test('left+a 598;tap 959 539','s.party[0].slots[0].ore',-2.5)
  expect(parseInteraction(valid)).toEqual(valid)
  expect(interactionSchema.additionalProperties).toBe(false)
  expect([...interactionSchema.required].sort()).toEqual(['actions','field','op','value'])
  for(const actions of ['', '   ','a 0','a -1','a+a','a 601','wait 599;tap 3 4','a;','a;;b','tap 960 4','tap 3 540',
    'tap 3 -5','s.n=0','up*3','run','__proto__','wait+b','wait 1\nA','a;'.repeat(32)+'a','a'.padEnd(201)]){
    expect(parseInteraction({...valid,actions})).toBeUndefined()
  }
  for(const field of ['s','s.bag.ore()','s.bag.x+1','s.constructor','s.__proto__','s.items[0].prototype',
    's.valueOf','s.a[-1]','s.a[0001]','s.a[k]','s.a["x"]','s..a','s.0','s.game;','s.'+'a'.repeat(79),'status']){
    expect(parseInteraction({...valid,field})).toBeUndefined()
  }
  for(const raw of [null,undefined,false,1,[],{},Object.create(valid),{...valid,other:true},{...valid,op:'toString'},
    ...[NaN,Infinity,1e300,false,null,{},'1'].map(value=>({...valid,value}))]){
    expect(parseInteraction(raw)).toBeUndefined()
  }
})

it('caps the batch and fails closed on invalid, unsupported or expensive requests',()=>{
  const project=demo()
  const ordinary=test('wait 600','running',1)
  const four=runInteractions(project,Array(5).fill(ordinary))
  expect(four).toHaveLength(4)
  expect(four.every(r=>r.passed&&r.ticks===600)).toBe(true)
  expect(runInteractions({...project,format:undefined},[ordinary])[0].passed).toBe(false)
  expect(runInteractions(project,[test('wait 602','running',1)])[0]).toMatchObject({passed:false,ticks:0})
  project.scripts[1].source='for(let k=0;k<700;k++)s.bag.ore++;if(i.a)score(s.bag.ore);'
  const [first,next]=runInteractions(project,[ordinary,ordinary])
  expect(first).toMatchObject({passed:false,outcome:'Simulation budget reached.'})
  expect(first.ticks).toBeGreaterThan(0)
  expect(first.ticks).toBeLessThan(600)
  expect(next).toMatchObject({passed:false,ticks:0,outcome:'Simulation budget reached.'})
})

it('reports actual victories independently of proposed targets',()=>{
  let wins=0
  const result=runInteractions(demo(),[
    test('right 3;up+a','score',99),test('wait 5','won',1),test('c','lost',1),
  ],()=>{wins++})
  expect(wins).toBe(1)
  expect(result.map(r=>r.passed)).toEqual([false,false,true])
})

it('adds private changes only for failed numeric checks without changing the result',()=>{
  const notes:string[]=[]
  const checks=[
    test('right 3;a;up','s.party[0].slots[0].ore',2),
    test('right 3;a','s.gate',1),
    test('a','s.missing',5),
    test('bad','s.invalid',1),
  ]
  const game=demo('3d')
  game.scripts[0].source+="enterScene('dock',1);s.unrelated=100;"
  game.scripts[1].source+='s.unrelated++;'
  const traced=runInteractions(game,checks,undefined,note=>notes.push(note))
  expect(traced).toEqual(runInteractions(game,checks))
  expect(notes).toHaveLength(2)
  expect(notes[0]).toContain('1@3 running score=0 s.party[0].slots[0].ore=0→3')
  expect(notes[0]).toContain('s.gate=0→1')
  expect(notes[0]).toContain('3@5 won score=40')
  expect(notes[1]).toContain('s.missing')
  expect(notes.join(' ')).not.toContain('unrelated')
})

it('shows only changed, bounded counters for status checks, with one sample per real action',()=>{
  const notes:string[]=[]
  const game=demo()
  game.scripts[0].source+="s.ore=0;s.hidden='private text';s.secret=7;s.unchanged=42;"
  game.scripts[1].source+='if(i.pressA||i.tap)s.ore++;s.hidden="secret code";s.secret++;'
  runInteractions(game,[test('a;a;tap 16 14','won',1),test(Array(16).fill('a').join(';'),'score',10)],
    undefined,note=>notes.push(note))
  expect(notes).toHaveLength(2)
  expect(notes[0]).toContain('1@1 running score=0 s.ore=0→1')
  expect(notes[0]).toContain('2@3 running score=0 s.ore=1→2')
  expect(notes[0]).toContain('3@5 running score=0 s.ore=2→3')
  expect(notes[1]).toContain('16@31')
  expect(notes[1].length).toBeLessThanOrEqual(360)
  expect(notes.join(' ')).not.toMatch(/hidden|secret|private|code|unchanged|i\.pressA/)
})

it('fails closed on a broken draw after a winning input, without echoing runtime diagnostics',()=>{
  const project=demo()
  project.scripts[2].source+="if(s.gate)sprite('private',0,0,32,'red');"
  let won=false
  const [trial]=runInteractions(project,[test('right 3;up+a','won',1)],()=>{won=true})
  expect(won).toBe(false)
  expect(trial).toMatchObject({passed:false,ticks:4,outcome:'Simulation or drawing error near tick 4.'})
})
