import {expect,test} from 'vitest'
import type {CreativeProject} from '../../src/creative/types'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {Mechanic} from '../../src/director/mechanics'
import {verifyMechanics} from './mechanicProof'
import {replayWork} from './replayWork'

const report=():PlaytestReport=>({status:'passed',won:false,repaired:false,checks:[],runs:0,ticks:0})
const game=(update:string):CreativeProject=>({
  version:1,format:'2d',title:'Gate',objective:'Unlock the gate',scenes:[],memory:'',scripts:[
    {id:'init',source:'s.x=0;s.open=false;s.items=[{hp:3}];'},
    {id:'update',source:update+'if(i.down)score(0);'},
    {id:'draw',source:"circle(120+s.x,270,10,'white');"},
  ],
})
const rule=(control:Mechanic['control'],effect:Mechanic['effect'],field:string=effect):Mechanic=>
  ({quote:'Play',rule:[control,effect,field].join(' '),control,effect,field})
const probe=(actions:string,comparison:string,id=1)=>({id,actions,comparison})
const verify=(code:string,m:Mechanic,actions:string,comparison:string)=>{
  const result=report()
  const failures=verifyMechanics(game(code),result,[m],[probe(actions,comparison)])
  return {...result,failures}
}
const move=rule('right','increase','s.x')

test('each id replays from spawn, with separate measured evidence even for different effects of one button',()=>{
  const project=game('if(i.right)s.x++;if(i.pressA&&s.x===2){s.items[0].hp--;s.open=true;score(5);stage(2);}'+
    'if(i.b&&s.open)win();if(i.c)lose();')
  const rules=[move,rule('a','decrease','s.items[0].hp'),rule('a','change','s.open'),rule('a','increase','score'),
    rule('a','increase','stage'),rule('b','won'),rule('c','lost')]
  const tests=[probe('right 2','wait'),...[2,3,4,5].map(id=>probe('right 2;a','right 2',id)),
    probe('right 2;a;b','right 2;a',6),probe('c','wait',7)]
  const result=report()
  expect(verifyMechanics(project,result,rules,tests.reverse())).toEqual([])
  // Seven pairs plus the independent idle run for the four-tick victory.
  expect(result).toMatchObject({runs:15,ticks:42,won:true})
  expect(result.checks.map(c=>c.requirement)).toEqual(rules.map((m,i)=>'Mechanic '+(i+1)+' · '+m.effect))
  expect(result.checks.every(c=>c.origin==='proof'&&c.status==='matched')).toBe(true)
  expect(result.checks[1].evidence).toContain('s.items[0].hp 3 → 2 vs 3')
  expect(result.checks[6].evidence).toContain('lost vs running')
  project.scripts[1].source='if(i.right)s.x++;if(i.c)lose();'
  const changed=report()
  expect(verifyMechanics(project,changed,rules,tests)).toHaveLength(5)
  expect(changed.checks.map(c=>c.requirement)).toEqual(['Mechanic 1 · increase','Mechanic 7 · lost'])
  expect(changed.won).toBe(false)
})

test.each([
  ['s.x=tick;','right 5','wait'],
  ['if(i.right)s.x++;','left 3','wait'],
  ['if(i.right)s.x--;if(i.left)s.x-=2;','right','left'],
  ['if(i.a)s.x++;','right+a','wait'],
  ['if(i.right)s.x++;','right 2;left','right 2;wait'],
  ['if(i.right)s.x++;','right 2','right;RIGHT'],
  ['if(i.right)s.x++;','right','right;wait 30'],
  ['if(i.right)s.x++;','right 601','wait'],
  ['if(i.right)s.x++;','right',''],
  ['if(i.right)s.x++;','right','noop'],
  ['if(i.right)s.x++;','right','tap 960 300'],
])('requires a real increase from the named trigger in %s (%s vs %s)',(code,actions,comparison)=>{
  expect(verify(code,move,actions,comparison)).toMatchObject({checks:[],failures:[expect.any(String)]})
})

test('taps retain coordinates across release and require an actual click, including on the allowed branch',()=>{
  const touch=rule('tap','change','s.open')
  const release='if(i.tap&&i.x<300)s.x=1;if(s.x&&!i.click&&i.x<300)s.open=true;'
  const result=verify(release,touch,'tap 20 200','wait')
  expect(result).toMatchObject({failures:[],runs:3,ticks:6})
  expect(result.checks[0].evidence).toContain('tick 2')
  const hover='if(i.x<300)s.open=true;'
  expect(verify(hover,touch,'tap 20 200','wait').failures).toHaveLength(1)
  const miss=rule('tap','blocked','s.open')
  expect(verify(release,miss,'tap 820 200','tap 20 200').failures).toEqual([])
  expect(verify(hover,miss,'tap 820 200','tap 20 200').failures).toHaveLength(1)
  expect(verify(release,miss,'tap 0 0','tap 1 0').failures[0]).toContain('identical')
})

test('a blocked action must remain denied after setup and work when allowed',()=>{
  const blocked=rule('a','blocked','score')
  const cooldown='if(i.pressA&&(s.x===0||tick>=s.x+5)){s.x=tick;score(score()+1);}'
  const result=verify(cooldown,blocked,'a;a','a;wait 4;a')
  expect(result).toMatchObject({failures:[],ticks:18,runs:3})
  expect(result.checks[0].evidence).toContain('score 1 → 1 vs 2')
  const prerequisite='if(i.right)s.open=true;if(i.a&&s.open)score(1);'
  expect(verify(prerequisite,blocked,'a','right;a').failures).toEqual([])
  for(const update of ['if(i.right)score(1);','if(i.a)score(1);','score(0);','score(i.a?1:0);'])
    expect(verify(update,blocked,'a','right;a').failures).toHaveLength(1)
  expect(verify(prerequisite,blocked,'wait','right;a').failures).toHaveLength(1)
  expect(verify(prerequisite,blocked,'a','right').failures).toHaveLength(1)
})

test('loss requires a real avoidable defeat, including deadlines and the decisive move at a win boundary',()=>{
  const deadline=rule('idle','lost')
  const timed='if(tick===4)lose();if(i.right)win();'
  expect(verify(timed,deadline,'wait 4','right')).toMatchObject({failures:[],won:false})
  expect(verify(timed,deadline,'left 4','right').failures).toHaveLength(1)
  expect(verify(timed,deadline,'wait 4','wait 5;right').failures).toHaveLength(1)
  const fall=rule('left','lost')
  const code='if(i.up)s.x++;if(s.x===3&&i.left)lose();if(s.x===3)win();'
  expect(verify(code,fall,'up 2;up+left','up 3').failures).toEqual([])
  expect(verify(code,fall,'up 3;left','wait').failures).toHaveLength(1)
  expect(verify(timed,fall,'left 4','right').failures).toHaveLength(1)
  expect(verify('if(i.left)lose();if(tick===3)lose();',fall,'left','wait 4').failures).toHaveLength(1)
  expect(verify('if(i.left)score(0);',fall,'left','wait').failures).toHaveLength(1)
})

test('a different defeat cannot substitute for the requested threshold at the finish',()=>{
  const loss:Mechanic={...rule('a','lost'),condition:{field:'s.items[0].hp',op:'lt',value:4}}
  const code='if(i.right)s.items[0].hp++;if(i.a)lose();if(i.b)win();'
  const actual=verify(code,loss,'a','b')
  expect(actual.failures).toEqual([])
  expect(actual.checks[0].evidence).toContain('s.items[0].hp = 3')
  const wrong=verify(code,loss,'right 4;a','right 4;b')
  expect(wrong.failures[0]).toContain('expected s.items[0].hp < 4, observed 7')
  expect(wrong.checks).toEqual([])
  const missing:Mechanic={...loss,condition:{field:'s.missing',op:'lt',value:4}}
  expect(verify(code,missing,'a','b').failures[0]).toContain('missing')
})

test('checks the actual ending tick even when the numeric boundary is shared by both routes',()=>{
  const code='if(i.up){score(score()+1);stage(2);}if(score()===3){if(i.a)win();else lose();}'
  for(const [field,op,value] of [['score','eq',3],['stage','gte',2],['score','gt',2],['score','lte',3]] as const){
    const win:Mechanic={...rule('a','won'),condition:{field,op,value}}
    const actual=verify(code,win,'up 2;up+a;wait 10','up 3')
    expect(actual).toMatchObject({failures:[],won:true})
    expect(actual.checks[0].evidence).toContain('tick 3')
  }
  const impossible:Mechanic={...rule('a','won'),condition:{field:'score',op:'eq',value:2}}
  expect(verify(code,impossible,'up 2;up+a','up 3')).toMatchObject({won:false,checks:[],failures:[expect.any(String)]})
})

test.each([
  ['if(i.right)win();','right;a','wait'],
  ['if(i.right&&tick===2)win();','right 2;a','wait'],
  ['if(i.right&&tick===2)win();','right 2;a','left'],
  ['if(i.right)win();','a+right','wait'],
  ['if(i.right&&!i.a)lose();if(tick===3)win();','a+right 3','right 3'],
  ['if(tick===2)win();','a;wait','wait'],
  ['if(i.a)score(50);','a','wait'],
])('unrelated or automatic wins cannot stand in for a required button in %s (%s)',(code,actions,comparison)=>{
  expect(verify(code,rule('a','won'),actions,comparison)).toMatchObject({won:false,checks:[],failures:[expect.any(String)]})
})

test('an idle cycle must change and return, with no input or contrived comparison',()=>{
  const cycle=rule('idle','cycle','s.x'),code='s.x=tick%4;'
  expect(verify(code,cycle,'wait 6','')).toMatchObject({runs:1,ticks:6,failures:[]})
  for(const [source,actions,comparison] of [[code,'wait 3',''],[code,'a 4',''],[code,'wait 4','a'],['s.x=0;','wait 6','']])
    expect(verify(source,cycle,actions,comparison).failures).toHaveLength(1)
})

test('duplicate ids, unknown ids, missing pairs and recycled observations cannot create proof',()=>{
  const project=game('if(i.right)s.x++;')
  const a=probe('right 2','wait')
  for(const tests of [[],[a,a],[{...a,id:0}],[{...a,id:2}]]){
    const result=report()
    expect(verifyMechanics(project,result,[move],tests)).toHaveLength(1)
    expect(result.checks).toEqual([])
  }
  const result=report()
  expect(verifyMechanics(project,result,[move,{...move,rule:'Second rule'}],[a,probe('RIGHT;right','wait 2',2)])[0])
    .toContain('Duplicate')
  expect(result.checks).toHaveLength(1)
  const timer=game('if(i.a)win();if(tick===5)lose();')
  const deadline=rule('idle','lost')
  expect(verifyMechanics(timer,report(),[deadline,{...deadline,rule:'Another deadline'}],
    [probe('wait 5','a'),probe('wait 5','a;b 4',2)])[0]).toContain('Duplicate')
})

test.each(['s.constructor','s.__proto__','s.items[0].prototype','s.x()','s.missing','s.items','prior','won'])(
  'only safe observable scalar fields can prove a change, rejecting %s',field=>{
    expect(verify('if(i.right)s.x++;',{...move,field},'right','wait').failures).toHaveLength(1)
  })

test('simulation failures and work limits cannot yield partial evidence or leak scripts',()=>{
  const broken=game('if(i.right)s.x++;')
  broken.scripts[2].source+="if(s.x===0)circle(100,50,10,'private.value');"
  const result=report()
  const failure=verifyMechanics(broken,result,[move],[probe('right','wait')])
  expect(failure[0]).toContain('drawing failed')
  expect(failure[0]).not.toContain('private.value')
  expect(result.checks).toEqual([])
  const expensive=report()
  const stopped=verifyMechanics(game('if(i.right)s.x++;for(let n=0;n<600;n++){s.x++;}'),expensive,[move],
    [probe('right 600','wait')],{ticks:0,work:replayWork-4_000_000})
  expect(stopped[0]).toContain('budget')
  expect(expensive.checks).toEqual([])
  expect(expensive.ticks).toBeLessThan(1200)
})

test('the shared budget allows twelve independent 20-second field checks on a small game',()=>{
  const project=game('if(i.right&&tick===600)for(let n=0;n<12;n++)s.gates[n]=true;')
  project.scripts[0].source+='s.gates=[];for(let n=0;n<12;n++)s.gates.push(false);'
  const rules=Array.from({length:12},(_,i)=>rule('any','change','s.gates['+i+']'))
  const tests=rules.map((_,i)=>probe('right 600','wait',i+1))
  const result=report()
  expect(verifyMechanics(project,result,rules,tests)).toEqual([])
  expect(result).toMatchObject({ticks:14400,runs:24})
  expect(result.checks).toHaveLength(12)
})

test('a large game has room to prove every rule, and a runaway replay still stops',()=>{
  // About 2,000 units on each tick, like a battle with many units on screen.
  const busy=(rounds:number)=>'for(let n=0;n<'+rounds+';n++)s.sum=(s.sum||0)+n%3;if(i.right)for(let n=0;n<5;n++)s.gates[n]=true;if(tick>590&&i.a)win();if(i.down)score(0);'
  const large=(rounds:number)=>{
    const project=game(busy(rounds))
    project.scripts[0].source+='s.gates=[false,false,false,false,false];'
    return project
  }
  const rules=[...Array.from({length:5},(_,i)=>rule('right','change','s.gates['+i+']')),rule('a','won')]
  const tests=[...rules.slice(0,5).map((_,i)=>probe('right '+(560+i),'wait 580',i+1)),probe('wait 592;a','wait 600',6)]
  const result=report(),budget={ticks:0,work:0}
  expect(verifyMechanics(large(250),result,rules,tests,budget)).toEqual([])
  expect(budget.work).toBeGreaterThan(4_000_000)
  expect(result.won).toBe(true)
  expect(verifyMechanics(large(250),report(),rules,tests,{ticks:0,work:replayWork-1000}).join(' ')).toContain('budget exceeded')
})
