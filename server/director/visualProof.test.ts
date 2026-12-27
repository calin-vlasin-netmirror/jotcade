import {expect,test} from 'vitest'
import {createFree} from '../../src/creative/free/game'
import {inputs} from '../../src/creative/interactions'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {CreativeProject} from '../../src/creative/types'
import {verifyVisualProof} from './visualProof'

const report=():PlaytestReport=>({checks:[],runs:0,ticks:0,won:false,status:'passed',repaired:false})
function game(update:string,draw:string,format:'2d'|'3d'='2d'):CreativeProject{
  return {format,version:1,title:'Target',objective:'Hit the target',memory:'',scenes:[],scripts:[
    {id:'init',source:'s.x=0;s.shot=0;'},
    {id:'update',source:update+"emitEvent('sandbox',s.x);"},
    {id:'draw',source:draw},
  ]}
}
const move='if(i.right)s.x+=3;if(i.pressA)s.x+=20;'
const board="circle(130,270,14,'#fff');"
const view='camera(0,2,8,0,2,0);'

test.each([
  ['unrendered movement',board],
  ['live score, text and independent motion',board+"text(s.x,200,210,24,'#fff');circle(300+tick,300,12,'red');"],
  ['palette, flash and meter',board+"clear(s.x?'red':'blue');circle(480,270,30,s.x?'#fff':'#aaa');meter(310,160,90,s.x,50,'blue');"],
  ['opaque overlay',board+"if(s.x)rect(0,0,960,540,'#fff');"],
  ['offscreen and transparent movement',board+"rect(1200+s.x,200,40,50,'red');circle(100+s.x,300,14,'#00ff0000');"],
  ['movement behind an opaque panel',"circle(100+s.x,270,20,'red');rect(0,0,960,540,'#fff');"],
  ['one tick cue',board+"if(s.shot)circle(200,270,12,'red');"],
  ['subpixel displacement',board+"circle(320+s.x/1000,270,12,'red');"],
  ['draw order only',"if(!s.x)circle(350,300,12,'red');"+board+"if(s.x)circle(350,300,12,'red');"],
])('rejects %s despite a state witness',(_,draw)=>{
  const project=game(move+'s.shot=i.pressA;score(s.x);',draw)
  const checks=report()
  expect(()=>verifyVisualProof(project,checks,['a','right 20'])).toThrow('Visual response missing')
  expect(checks.checks).toEqual([])
})

test('a hidden projectile, a timer and an ending never establish a live difference',()=>{
  const project=game('if(i.pressA)s.shot=1;if(s.shot)s.x+=6;if(s.x>90)win();',
    board+"if(s.x>90)circle(300,270,90,'#fff');text(s.x,70,50,20,'#fff');")
  expect(()=>verifyVisualProof(project,report(),['a;wait 40'])).toThrow('Visual response missing')
  const late=game('if(i.pressA)s.shot=1;if(tick===12&&!s.shot)lose();',board+"circle(50+tick,270,15,'red');")
  expect(()=>verifyVisualProof(late,report(),['a;wait 40'])).toThrow('Visual response missing')
})

test('a discrete launch has a reproducible live frame even when its original test just taps once',()=>{
  const project=game('if(i.pressA)s.shot=1;if(s.shot&&tick>4)s.x+=6;',
    "circle(130+s.x,270,14,'#fff');")
  const checks=report()
  checks.combination={mechanics:[],tests:[{actions:'a',field:'s.shot',outcome:'1',passed:true,ticks:1}]}
  const {actions,tick,evidence}=verifyVisualProof(project,checks)
  expect(actions.startsWith('a;wait')).toBe(true)
  expect(tick).toBeGreaterThan(7)
  expect(checks).toMatchObject({runs:2,ticks:2*tick,checks:[{origin:'proof',status:'matched',evidence}]})
  const active=createFree(project),idle=createFree(project)
  for(const {bits,duration} of inputs(actions)!)for(let i=0;i<duration&&active.state.tick<tick;i++){
    active.step(bits)
    idle.step()
  }
  expect(active.state.tick).toBe(tick)
  expect(active.frame().commands).not.toEqual(idle.frame().commands)
})

test('a reviewer can supply a precise tap sequence and a witness can supply a chord',()=>{
  const route='tap 127 255;tap 411 270'
  const puzzle=game('if(i.tap&&abs(i.x-127)<5)s.shot=1;if(i.tap&&s.shot&&abs(i.x-411)<5)s.x=1;',
    board+"if(s.x)line(127,255,411,270,'#fff',3);")
  expect(verifyVisualProof(puzzle,report(),['wait 3'],[route]).actions).toContain(route)
  const chord=game('if(i.left&&i.c)s.x+=2;',"sprite('hero',200+s.x,245,60,'#fff');")
  expect(verifyVisualProof(chord,report(),['left+c 24']).actions).toContain('left+c 24')
})

test('3D checks ignore screen overlays, world labels and objects outside the view',()=>{
  const project=game(move,view+"sphere(0,2,0,1,'red');box(s.x,2,20,1,1,1,'green');"+
    "rect(120+s.x,220,60,42,'white');worldLabel('Hit',s.x,3,0,12,'white');",'3d')
  expect(()=>verifyVisualProof(project,report())).toThrow('Visual response missing')
})

test.each([
  view+"box(s.x/100,2,0,1,1,1,'green');",
  view+"model('robot',0,2,0,1,'red',s.x/30);",
  "camera(s.x/100,2,8,s.x/100,2,0);sphere(0,2,0,1,'red');",
])('proves 3D playfield motion from generated commands %s',draw=>{
  expect(verifyVisualProof(game(move,draw,'3d'),report()).tick).toBeGreaterThan(1)
})

test('failed draws report a fixed public repair message and do not add proof',()=>{
  const project=game(move,board+"if(s.x>0)circle(20,270,4,'private.value');")
  const checks=report()
  expect(()=>verifyVisualProof(project,checks)).toThrow(/^Visual response could not be verified\.[^:]*spawn\.$/)
  expect(checks.checks).toEqual([])
})

test('large route lists and repeated invalid inputs cannot create unbounded replay work',()=>{
  const checks=report()
  const routes=Array.from({length:1000},(_,i)=>'left '+(i+1))
  expect(()=>verifyVisualProof(game(move,board),checks,routes,['right 999'])).toThrow('Visual response missing')
  expect(checks.runs).toBeLessThanOrEqual(32)
  expect(checks.ticks).toBeLessThanOrEqual(checks.runs*600)
})
