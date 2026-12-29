import {expect,test} from 'vitest'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {CreativeProject} from '../../src/creative/types'
import {applyProgram} from '../creativeProgram'
import {proveVictory} from './victoryProof'

const report=():PlaytestReport=>({checks:[],runs:0,ticks:0,won:true,status:'partial',repaired:false})
const game=(update:string,format:'2d'|'3d'='2d'):CreativeProject=>({
  version:1,format,title:'Test',objective:'Reach the gate',scenes:[],memory:'',scripts:[
    {id:'init',source:'s.x=0;'},
    {id:'update',source:update},
    {id:'draw',source:format==='2d'?"circle(100+s.x,270,12,'white');":
      "camera(0,5,9,0,0,0);box(s.x,0,0,1,1,1,'white');"},
  ],
})

test('replays the embedded composition from spawn twice and compares to idle until the actual finish',()=>{
  const project=applyProgram({
    result:'project',title:'Test',format:'2d',objective:'Reach the gate',memory:'',
    init:['s.x=0;'],draw:["circle(100+s.x,270,12,'white');"],update:[],modules:[],
    composition:{systems:[{id:'gate',label:'Reach gate',dependsOn:[],update:[
      'if(i.right)s.x++;if(i.pressA&&s.x===7){score(80);win();}if(tick===15)win();',
    ]}],remove:[],tests:[{actions:'right 7;a;wait 40',field:'won',op:'eq',value:1}]},
  },'2d')
  const checks=report()
  expect(proveVictory(project,checks)).toMatchObject({ok:true,actions:'right 7;a;wait 40',tick:8,score:80})
  expect(checks).toMatchObject({runs:5,ticks:40,won:true,status:'partial'})
})

test.each(['2d','3d'] as const)('%s accepts timing after a wait and an idle defeat before the finish',format=>{
  const project=game('if(i.pressA&&tick===40)s.x=1;if(tick===41&&!s.x)lose();if(tick===51)win();',format)
  const result=proveVictory(project,report(),['wait 39;a;wait 11'])
  expect(result).toMatchObject({ok:true,tick:51})
  if(result.ok)expect(result.evidence).toContain('lost at tick 41')
})

test('accepts report routes without trusting their claimed outcome or stale victory flag',()=>{
  const checks=report()
  const actions='tap 93 70;tap 840 78'
  checks.combination={mechanics:[],tests:[{actions,field:'won',outcome:'Observed 1',passed:true,ticks:3}]}
  const project=game('if(i.tap&&i.x<150)s.x=1;if(i.tap&&i.x>800&&s.x)win();')
  expect(proveVictory(project,checks)).toMatchObject({ok:true,actions,tick:3})
  const broken=game("if(i.tap)score(200); // win()\nif(i.a)s.label='win()';")
  expect(proveVictory(broken,checks)).toMatchObject({ok:false,reason:'missing'})
  expect(checks.won).toBe(false)
})

test('a score and unreachable branch are insufficient, including after a prior successful run',()=>{
  const checks=report()
  const project=game('if(i.right)score(99);if(tick>600)win();')
  expect(proveVictory(project,checks,['right 601','right 600'])).toMatchObject({ok:false,reason:'unproven'})
  expect(checks.won).toBe(false)
})

test('a timer, cosmetic movement and inputs scheduled after victory cannot prove a win',()=>{
  const project=game('if(i.right)s.x++;if(tick===20)win();')
  for(const route of ['right 20','wait 50;a']){
    expect(proveVictory(project,report(),[route],true)).toMatchObject({ok:false,reason:'automatic'})
  }
})

test.each([
  ['if(i.pressA)win();','a 500'],
  ['if(i.pressA)s.x=1;if(s.x&&tick===40)win();','right 12;a;wait 40'],
  ['if(i.tap&&i.x>700)win();','wait 20;tap 750 270'],
  ['if(i.tap)s.x=1;if(s.x&&!i.click&&i.x>700)win();','tap 750 270'],
])('rejects an unrequested one-press shortcut even behind padding in %s',(source,route)=>{
  const project=game(source)
  expect(proveVictory(project,report(),[route])).toMatchObject({ok:false,reason:'trivial'})
  expect(proveVictory(project,report(),[route],true)).toMatchObject({ok:true})
})

test('independently finds a sustained move, a repeated press with release and a short continuation',()=>{
  expect(proveVictory(game('if(i.up)s.x++;if(s.x>=510)win();'),report())).toMatchObject({ok:true,tick:510})
  expect(proveVictory(game('if(i.pressA)s.x++;if(s.x===4)win();'),report())).toMatchObject({ok:true,tick:7})
  const project=game('if(i.left)s.x++;if(s.x===13&&i.pressB)win();')
  expect(proveVictory(project,report(),['left 13'])).toMatchObject({ok:true,actions:'left 13;b'})
})

test('never accepts a broken draw or leaks script data in the failure',()=>{
  const project=game('if(i.left)s.x++;if(s.x===19)win();')
  project.scripts[2].source+="if(s.x===19)circle(12,50,5,'hidden.data');"
  const result=proveVictory(project,report(),['left 50'])
  expect(result).toMatchObject({ok:false,reason:'simulation'})
  expect(JSON.stringify(result)).not.toContain('hidden.data')
})

test('a costly search stops at a deterministic budget without accepting partial evidence',()=>{
  const checks=report()
  const project=game('if(i.up)s.x++;for(let n=0;n<4000;n++){s.x++;}if(tick>600)win();')
  expect(proveVictory(project,checks,['up 600','up 599','up 598','up 597','up 596'])).toMatchObject({ok:false,reason:'budget'})
  expect(checks.won).toBe(false)
  expect(checks.ticks).toBeLessThanOrEqual(3000)
})
