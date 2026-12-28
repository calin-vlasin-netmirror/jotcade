import {expect,test} from 'vitest'
import type {CreativeProject} from '../../src/creative/types'
import type {PlaytestReport} from '../../src/creative/playtest'
import {expandComposition} from '../creativeComposition'
import {exploreGame} from './exploration'
import {proveVictory} from './victoryProof'

function game(update:string,format:'2d'|'3d'='2d'):CreativeProject{
  return {title:'Route',version:1,objective:'Deliver',format,scenes:[],memory:'',scripts:[
    {id:'init',source:'s.x=0;'},
    {id:'update',source:update},
    {id:'draw',source:format==='3d'?"camera(0,3,8,0,0,0,55);sphere(s.x,0,0,.5,'#fff');":"circle(480+s.x,260,20,'#fff');"},
  ]}
}
const report=():PlaytestReport=>({runs:0,ticks:0,won:false,status:'passed',repaired:false,checks:[]})
const delivery='if(i.right)s.x++;if(i.pressA&&s.x===8)win();if(tick>=35)lose();'

test.each(['2d','3d'] as const)('finds a gated action and an adverse route in %s, leaving completion to the independent replay',format=>{
  const project=game(delivery,format),checks=report()
  const first=exploreGame(project,checks)
  expect(first).toMatchObject({winning:'right 8;wait;a',losing:'wait 180',failure:''})
  expect(checks.won).toBe(false)
  expect(exploreGame(project,report())).toEqual(first)
  expect(proveVictory(project,checks,[first.winning!])).toMatchObject({ok:true,tick:10})
  expect(checks.checks[0].evidence).toContain('lost at tick 35')
})

test('samples rendered pointer targets and physically releases each tap',()=>{
  const project=game('if(i.tap&&i.x<150)s.x=1;else if(i.tap&&i.x>700&&s.x===1)win();')
  project.scripts[2].source="circle(100,150,14,'#fff');circle(800,220,14,'#000');"
  const checks=report()
  const result=exploreGame(project,checks)
  expect(result.winning).toBe('tap 100 150;tap 800 220')
  expect(proveVictory(project,checks,[result.winning!])).toMatchObject({ok:true,tick:3})
})

test('detects broken branches outside of the happy path without leaking source',()=>{
  const project=game(delivery)
  project.scripts[2].source+="if(s.x===8&&tick===9)circle(12,90,8,'private.data');"
  const result=exploreGame(project,report())
  expect(result.failure).toContain('right 8;wait;a')
  expect(JSON.stringify(result)).not.toContain('private.data')
})

test('compares player effects, excludes input metadata and protects existing input on unrelated chat edits',()=>{
  const prior=game('if(i.right)s.x++;if(i.pressA)score(2);')
  const changed=game('if(i.right)s.x++;if(s.x>35)win();')
  expect(exploreGame(changed,report(),prior,'Add a moon over the track.').failure).toContain('Edit regression')
  expect(exploreGame(changed,report(),prior,'Elimină tasta Space.').failure).toBe('')
  const control=game('if(i.right)s.x++;if(i.pressA&&s.x<0)score(2);')
  const checks=report()
  expect(exploreGame(changed,checks,control).failure).toBe('')
  expect(checks.checks).toContainEqual(expect.objectContaining({requirement:'Edit regression',status:'matched'}))
  expect(checks.checks[1].evidence).toContain('1 of 1')
})

test('search limits never assert a missing win, failed loss or a control that was not exercised',()=>{
  const checks=report()
  const result=exploreGame(game('if(i.left)s.x++;for(let k=0;k<600;k++)s.x++;if(tick>900)win();'),checks)
  expect(result).toMatchObject({unexplored:true,failure:'',winning:undefined,losing:undefined})
  expect(checks.ticks).toBeLessThan(1802)
  expect(checks.won).toBe(false)
})

test('replays both successful and adverse saved recipes, flagging changed timing for review without inventing a failure',()=>{
  const prior=game(delivery)
  const patch=expandComposition({result:'project',update:[],modules:[],composition:{
    remove:[],systems:[{id:'delivery',label:'Delivery',dependsOn:[],update:[delivery]}],
    tests:[{actions:'right 8;a',field:'won',op:'eq',value:1},{actions:'wait 35',field:'lost',op:'eq',value:1}],
  }}) as {update:string[];modules:{id:string;source:string[]}[]}
  prior.scripts[1].source=patch.update.join('\n')
  for(const file of patch.modules)prior.scripts.push({id:file.id,source:file.source.join('\n')})
  const checks=report()
  expect(exploreGame(game(delivery),checks,prior).failure).toBe('')
  expect(checks.checks.find(c=>c.requirement==='Edit regression')).toMatchObject({
    status:'matched',evidence:expect.stringContaining('3 of 3'),
  })
  const later=report()
  const result=exploreGame(game(delivery.replace('35','45')),later,prior,'Give me ten extra ticks to finish')
  expect(result).toMatchObject({failure:'',losing:'wait 180'})
  expect(later.status).toBe('partial')
  expect(later.checks.find(c=>c.requirement==='Edit regression')).toMatchObject({
    status:'unverified',evidence:expect.stringContaining('2 of 3'),
  })
})
