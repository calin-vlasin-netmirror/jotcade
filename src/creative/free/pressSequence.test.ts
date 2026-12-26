import {describe,expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import type {CreativeProject} from '../types'
import {checkProject} from '../project'
import {runInteractions} from '../interactions'
import {encode} from '../tape'
import {allControls,controlGuide} from './controlGuide'
import {createFree,packFree} from './game'
import {readPressSequence} from './pressSequence'

function project(notes="'up right down'",update='s.n=pressSequence(s.n,'+notes+');score(s.n);'):CreativeProject{
  return {title:'Signal',version:1,format:'2d',memory:'',objective:'Enter the signal.',scenes:[],scripts:[
    {id:'init',source:'s.n=0;'},
    {id:'update',source:update},
    {id:'draw',source:"circle(480,270,10+s.n,'#44ffee');"},
  ]}
}
function scores(game:CreativeProject,keys:number[]){
  const sim=createFree(game)
  return keys.map(key=>{sim.step(packFree(key));return sim.state.score})
}

describe('pressSequence',()=>{
  it('runs the documented lock example and its five sample routes',()=>{
    const docs=readFileSync('docs/creative-sequences.md','utf8')
    const scripts=[...docs.matchAll(/```js\r?\n([\s\S]*?)```/g)].map(block=>block[1])
    expect(scripts).toHaveLength(2)
    const game=project()
    game.scripts[0].source=scripts[0]
    game.scripts[1].source=scripts[1]
    game.scripts[2].source="circle(480,270,10+s.matched,'#44ffee');"
    expect(checkProject(game)).toEqual([])
    const routes=[...docs.matchAll(/\| `([^`]+)` \| (Win at tick (\d+)|Still locked) \|/g)]
    expect(routes).toHaveLength(5)
    for(const [,actions,,ticks] of routes){
      const [result]=runInteractions(game,[{actions,field:ticks?'won':'s.open',op:'eq',value:ticks?1:0}])
      expect(result.passed,actions).toBe(true)
      if(ticks)expect(result.ticks).toBe(Number(ticks))
    }
  })
  it('works as the only game input, ignores waits and actions, resets on wrong directions and latches',()=>{
    const game=project()
    expect(checkProject(game)).toEqual([])
    expect(controlGuide(game).mask).toBe(4|2|8)
    expect(scores(game,[4,4,0,16,1,4,2,8,0,1,4])).toEqual([1,1,1,1,0,1,2,3,3,3,3])
  })
  it('counts new presses, blocks chords and ignores other input groups',()=>{
    expect(scores(project(),[4,2|8,0,4|16,4|2,128,8])).toEqual([1,0,0,1,2,2,3])
    expect(scores(project("'a b c'"),[16,8,32,16|64,0,16|1,32,64])).toEqual([1,1,2,0,0,1,2,3])
    expect(scores(project("'up b'"),[4|32,4,0,4,64,4,32])).toEqual([0,0,0,1,0,1,2])
  })
  it('requires a physical release for repeated keys and resumes in the middle of a held key',()=>{
    const game=project("'up up right'")
    const sim=createFree(game)
    let tape=''
    function step(key:number){
      const input=packFree(key)
      sim.step(input)
      tape+=encode(input)
      return sim.state.score
    }
    expect(step(4)).toBe(1)
    const saved=JSON.parse(JSON.stringify(sim.snapshot()))
    expect([step(4),step(4),step(0),step(4),step(2)]).toEqual([1,1,1,2,3])
    expect(createFree(game,tape,saved).snapshot()).toEqual(sim.snapshot())
    expect(createFree(game,tape).snapshot()).toEqual(sim.snapshot())
  })
  it('can explicitly restart a completed sequence and shares no progress between independent players',()=>{
    const game=project('',"if(i.pressC)s.n=0;else s.n=pressSequence(s.n,'up down');score(s.n);")
    expect(scores(game,[4,8,8,16,64,0,4,8])).toEqual([1,2,2,2,0,0,1,2])
    expect(scores(game,[8,4,8])).toEqual([0,1,2])
    expect(controlGuide(game).mask).toBe(4|8|64)
  })
  it('combines 3D module inputs with existing tests and independent action bindings',()=>{
    const game=project('',"signal();if(i.pressB&&s.n===3)win();")
    game.format='3d'
    game.scripts[2].source="camera(0,0,5,0,0,0);box(0,0,0,1,1,1,'#44ffee');"
    game.scripts.push({id:'tune',source:"function signal(){s.n=pressSequence(s.n,'left a a');}"})
    expect(checkProject(game)).toEqual([])
    expect(controlGuide(game).mask).toBe(1|16|32)
    const rows=runInteractions(game,['left;a 15;b','left;a+a;b','left+a;a;b','left;a;a;b']
      .map(actions=>({actions,field:'won',op:'eq',value:1})))
    expect(rows.map(r=>r.passed)).toEqual([false,false,false,true])
    expect(rows[3].ticks).toBe(5)
  })
  it('keeps pre-existing module helpers with the same name working',()=>{
    const game=project('',"if(i.pressB)score(pressSequence(4));")
    game.scripts.push({id:'legacy',source:'function pressSequence(n){return n+5;}'})
    expect(scores(game,[0,32])).toEqual([0,9])
  })
  it('supports dynamic sequences without guessing which touch buttons to hide',()=>{
    const game=project('s.pattern')
    game.scripts[0].source+="s.pattern='UP  right Down';"
    expect(scores(game,[4,2,8])).toEqual([1,2,3])
    expect(controlGuide(game).mask).toBe(allControls)
    expect(controlGuide(project('',"s.n=pressSequence(s.index.n,'a c');score(s.n);")).mask).toBe(16|64)
    expect(controlGuide(project('',"s.n=pressSequence(i.left?1:0,'a c');score(s.n);")).mask).toBe(allControls)
    expect(controlGuide(project('',"// pressSequence(s.n,'up')\nif(i.b)score(2);")).mask).toBe(32)
  })
  it.each(['', 'up right+down','north','a,b','__proto__','a '.repeat(33),' '.repeat(193),null,4,[]])(
    'rejects malformed or unbounded note strings (%j)',value=>{
      expect(()=>readPressSequence(value)).toThrow(/pressSequence/)
    })
  it('rejects invalid cursor values, invalid arity and use outside update',()=>{
    for(const index of ['-1','1.5','4','true','null','{}',"'0'"]){
      const game=project('',"score(pressSequence("+index+",'up right down'));")
      expect(()=>createFree(game).step()).toThrow(/integer index/)
    }
    expect(()=>createFree(project('',"score(pressSequence(0));"))).toThrow(/index, notes/)
    expect(()=>createFree(project("'left+right'"))).toThrow(/spaces/)
    for(const index of [0,2]){
      const game=project()
      game.scripts[index].source="pressSequence(0,'up');"
      expect(()=>createFree(game)).toThrow(/in update/)
    }
  })
  it('charges the script budget for runtime parsing',()=>{
    const game=project('',"for(let j=0;j<500;j++)score(pressSequence(0,s.notes));")
    game.scripts[0].source+="s.notes='"+"right ".repeat(32)+"';"
    expect(()=>createFree(game).step()).toThrow(/Operation budget/)
  })
})
