import {expect,test} from 'vitest'
import type {CreativeProject} from '../../src/creative/types'
import {runInteractions,type Interaction} from '../../src/creative/interactions'
import {readComposition} from '../creativeComposition'
import {controlFailure,directionSamples} from './controlRegression'
import {directionPatch,directionPatchRequest} from './directionPatch'

const request='Ai inversat săgețile. Corectează-le.'
const fixed='Corectează săgețile stânga/dreapta'
const originalChecks:Interaction[]=[
  {actions:'left',field:'s.heroX',op:'lt',value:0},
  {actions:'a',field:'s.heroZ',op:'eq',value:1},
  {actions:'wait 21',field:'lost',op:'eq',value:1},
  {actions:'a 20',field:'won',op:'eq',value:1},
]
function chase(tests=originalChecks):CreativeProject{
  const systems=[
    ['steer','if(i.pressLeft)s.lane--;if(i.pressRight)s.lane++;s.heroX+=(s.lane*2-s.heroX)*0.28;'],
    ['burst','if(i.pressA)s.speed=1;'],
    ['drive','s.heroZ+=s.speed;'],
    ['hazard','if(tick>20)lose();'],
    ['finish','if(s.heroZ>=20)win();'],
  ]
  const header={systems:systems.map(([id])=>({id,label:id,dependsOn:[]})),tests}
  return {title:'Glacier run',format:'3d',version:1,memory:'original',objective:'Escape',scenes:[],scripts:[
    {id:'init',source:'s.lane=0;s.heroX=0;s.heroZ=0;s.speed=0.1;'},
    {id:'update',source:'// @jotcade-composition-v1 '+JSON.stringify(header)+'\n'+systems.map(([id])=>'step_'+id+'();').join('\n')},
    {id:'draw',source:"camera(s.heroX-0.25,5,s.heroZ-8,s.heroX,1,s.heroZ+6,55);sphere(s.heroX,0.5,s.heroZ,0.5,'#fff');box(0,0,s.heroZ+5,1,1,1,'#aaa');"},
    ...systems.map(([id,source])=>({id,source:'function step_'+id+'(){\n'+source+'\n}'})),
  ]}
}

test.each([request,fixed,'Fix my reversed arrow keys.', 'Fix inverted left/right controls.',
  'Repară comenzile greșite pe stânga și dreapta.',
  'Corectează direcțiile inversate. Când apăs săgeata stânga, ursul trebuie să meargă la stânga, iar la dreapta să meargă la dreapta. Păstrează restul jocului.',
  'Corectează săgețile stânga/dreapta fără să schimbi burst-ul de pe Space, coioții sau finish-ul.',
])('recognizes one requested correction: %s',prompt=>{
  expect(directionPatchRequest(prompt)).toBe(true)
})

test.each(['Make left/right intentionally reversed.', 'Fix the camera.', 'Fix inverted arrow keys and add more hazards.',
  'Fix inverted arrow keys and make the player jump higher.', 'Fix the up/down arrows.', 'Inversează săgețile stânga/dreapta.',
  'Fix inverted left/right controls and change Space to E.', 'Corectează săgețile stânga/dreapta și adaugă salt.',
  'Corectează săgețile stânga/dreapta. Păstrează viteza și adaugă un om de zăpadă.', 'Fix arrow keys.',
  "Don't fix the inverted left/right controls.",'Nu corecta săgețile inversate.',
])('leaves remaps, ambiguous corrections, and mixed edits to the normal workflow: %s',prompt=>{
  expect(directionPatch(chase(),prompt)).toBeUndefined()
})

test('a chase camera facing positive Z reverses world X, including at both feedback ticks',()=>{
  const original=chase(),initial=structuredClone(original)
  expect(controlFailure(original,original,request)).toMatch(/reversed/)
  const fix=directionPatch(original,request)!
  expect(fix.file).toBe('steer')
  expect(fix.revisedTests).toBe(1)
  expect(fix.before.map(row=>row.tick)).toEqual([3,9])
  for(const [i,old] of fix.before.entries()){
    expect(old.tracking).toBe(true)
    expect(old.left).toBeGreaterThan(50)
    expect(old.right).toBeLessThan(-50)
    expect(fix.after[i]).toEqual({...old,left:old.right,right:old.left})
  }
  const next=fix.project
  expect(original).toEqual(initial)
  expect(next.scripts.filter((file,i)=>file.source!==original.scripts[i].source).map(f=>f.id)).toEqual(['update','steer'])
  const tests=readComposition(next)!.tests
  expect(tests).toEqual([{...originalChecks[0],op:'gt'},...originalChecks.slice(1)])
  expect(runInteractions(next,tests).every(t=>t.passed)).toBe(true)
  expect(controlFailure(original,next,request)).toBeUndefined()
  expect(directionPatch(next,request)).toBeUndefined()
})

test('does not change a prior score, hazard, threshold or composite check to make a patch pass',()=>{
  for(const test of [
    {actions:'left',field:'score',op:'gt',value:5},
    {actions:'left',field:'s.heroX',op:'lt',value:-0.25},
    {actions:'left;a',field:'s.heroX',op:'lt',value:0},
    {actions:'left',field:'lost',op:'eq',value:1},
  ] as Interaction[]){
    expect(directionPatch(chase([test]),request)).toBeUndefined()
  }
})

test('handles held 2D controls without rewriting comments, strings or other bindings',()=>{
  const project:CreativeProject={title:'Path',objective:'Reach camp',format:'2d',memory:'',scenes:[],version:1,
    scripts:[{id:'init',source:'s.x=480;'},
      {id:'update',source:'// i.left\nif(i.left)s.x+=5;if(i.right)s.x-=5;if(i.pressA)score(4);'},
      {id:'draw',source:"circle(s.x,270,10,'#fff');text('i.left',20,20,16,'#aaa');"}]}
  const patch=directionPatch(project,fixed)!
  expect(patch.project.scripts[1].source).toBe('// i.left\nif(i.right)s.x+=5;if(i.left)s.x-=5;if(i.pressA)score(4);')
  expect(patch.project.scripts[2]).toEqual(project.scripts[2])
  expect(patch.after.at(-1)).toEqual({tick:9,left:-45,right:45,tracking:false})
  expect(directionPatch({...project,keyboard:{horizontal:'letters'}},fixed)).toBeUndefined()
  project.scripts[1].source+='if(i.left)score(6);'
  expect(directionPatch(project,fixed)).toBeUndefined()
})

test('panning a camera over static scenery or changing camera orientation cannot establish travel',()=>{
  for(const draw of [
    "camera(s.heroX,5,-8,s.heroX,1,6,55);sphere(0,0.5,1,0.5,'#fff');",
    "camera(s.heroX,5,-8,0,1,6,55);sphere(s.heroX,0.5,1,0.5,'#fff');",
    "camera(s.heroX,5,-8,s.heroX,1,6,55+s.heroX);sphere(s.heroX,0.5,1,0.5,'#fff');",
  ]){
    const project=chase()
    project.scripts[2].source=draw
    expect(directionSamples(project)).toBeUndefined()
    expect(directionPatch(project,fixed)).toBeUndefined()
  }
})
