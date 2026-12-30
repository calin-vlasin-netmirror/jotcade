import {expect,test} from 'vitest'
import type {CreativeProject} from '../types'
import {projectDirection,setDirection,artStyles} from '../../graphicsDirector'
import {changeModels,keepModels,modelSwaps,modelsIn} from './castModels'
import {createFree} from './game'
import {changeLook,inspectLook} from './look'
import {swapsOf} from './modelSwaps'
import {usedModels} from './usedModels'

const file=(id:string,source:string)=>({id,source})
const game={version:2,title:'Village',objective:'Walk',format:'3d',audio:'none',scripts:[
  file('init',"s.x=0;s.foes=[{k:'skeleton',x:3},{k:'car',x:5}];"),
  file('update','if(i.right)s.x+=.1;if(i.a)win();'),
  file('draw',"sky('#88aaff','#ffffff');camera(0,6,9,0,0,0,50);box(0,-.1,0,20,.2,20,'#55aa66');model('knight',s.x,.5,0,1,'#ff0000',0);\n// the wizard: model('mage')\nfor(let f of s.foes)model(f.k,f.x,.5,0,1,'#00ff00',0);"),
]} as unknown as CreativeProject
const drawn=(project:CreativeProject)=>createFree(project).frame().commands.filter(c=>c.op==='model').map(c=>c.args)
test('the list has every model that a game can draw',()=>{
  expect(modelsIn(game)).toEqual(['knight','skeleton','car'])
  expect(modelsIn({...game,format:'2d'})).toEqual([])
})
test('another model stands on the same floor and the rules stay the same',()=>{
  const next=changeModels(game,new Map([['knight','ranger'],['car','taxi'],['skeleton','skeleton']]))
  expect(modelSwaps(next)).toEqual(new Map([['knight','ranger'],['car','taxi']]))
  expect(next.scripts.slice(0,2)).toEqual(game.scripts.slice(0,2))
  const [hero,foe,car]=drawn(next)
  expect([hero[0],hero[2],foe[0],car[0]]).toEqual(['ranger',.5,'skeleton','taxi'])
  // An older car has its wheels closer to its middle.
  expect(car[2]).toBeCloseTo(.805)
  expect(usedModels(next).sort()).toEqual(['ranger','skeleton','taxi'])
  expect(modelsIn(next)).toEqual(modelsIn(game))
  expect(changeModels(next,modelSwaps(next))).toBe(next)
  expect(changeModels(next,new Map()).scripts[2].source).toBe(game.scripts[2].source)
})
test('light, colours and models live side by side',()=>{
  const helper={...game,scripts:[...game.scripts.slice(0,2),file('draw',game.scripts[2].source.replace("'#ff0000'",'s.paint')),file('extra','function unused(){return 1}')]} as CreativeProject
  helper.scripts[0]=file('init',game.scripts[0].source+"s.paint='#ff0000';")
  const lit=changeModels(setDirection(helper,artStyles[1]),new Map([['knight','mage']]))
  expect(projectDirection(lit)?.id).toBe(artStyles[1].id)
  const look=inspectLook(lit),at=look.groups.findIndex(group=>group.label==='Mage')
  expect(at).toBeGreaterThan(-1)
  const painted=changeLook(lit,look,undefined,look.groups.map((group,k)=>k===at?{...group,color:'#0000ff'}:group))
  expect(drawn(painted)[0].slice(0,1).concat(drawn(painted)[0][5])).toEqual(['mage','#0000ff'])
  const again=changeModels(painted,new Map([['knight','barbarian']]))
  expect(drawn(again)[0][0]).toBe('barbarian')
  expect(drawn(again)[0][5]).toBe('#0000ff')
  expect(projectDirection(setDirection(again,artStyles[2]))?.id).toBe(artStyles[2].id)
  expect(modelSwaps(setDirection(again,undefined)).get('knight')).toBe('barbarian')
})
test('choices survive an edit by the AI while the model is still there',()=>{
  const prior=changeModels(game,new Map([['knight','ranger'],['skeleton','barbarian']]))
  const edited={...game,scripts:game.scripts.map(item=>item.id==='init'?file('init',"s.x=1;s.foes=[];"):item)} as CreativeProject
  expect(modelSwaps(keepModels(edited,prior))).toEqual(new Map([['knight','ranger']]))
  expect(keepModels(edited)).toBe(edited)
  // A service that does not know one of the models gives back only the others.
  const partly=changeModels(edited,new Map([['skeleton','rogue']]))
  expect(modelSwaps(keepModels(partly,prior))).toEqual(new Map([['knight','ranger'],['skeleton','rogue']]))
  expect(keepModels(prior,prior)).toBe(prior)
})
test('a damaged line changes nothing',()=>{
  for(const text of ['knight:nothing','nothing:mage','knight:mage:rogue','knight:knight','constructor:mage'])expect(swapsOf("model('knight')\n// @jotcade-models-v1 "+text).size).toBe(0)
  expect(swapsOf('// @jotcade-models-v1 '+'knight:mage '.repeat(900)).size).toBe(0)
})
