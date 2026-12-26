import {describe,expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {packData} from '../../pocket/export'
import {runLab} from '../lab'
import {checkProject} from '../project'
import {encode} from '../tape'
import type {CreativeProject} from '../types'
import {createFree,packFree,testProgram} from './game'
import {programGuide} from './guide'
import type {Value} from './language'
import {mechanicCall,mechanicCatalog,mechanicWrites,usedMechanics} from './mechanics'
import {moduleTemplates} from './modules'

function project(init:string,update='if(i.a)score(1)',draw="circle(20,20,10,'red')"):CreativeProject{
  return {version:1,title:'The last shelter',format:'2d',memory:'',scenes:[],
    objective:'Defeat the guard, trade for wood, build a wall and survive.',
    scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw}]}
}
function run(tick:number,name:string,...values:Value[]){
  return mechanicCall(name,values,tick,()=>{})
}

describe('Creative modular mechanics',()=>{
  it('executes the mission in the creator guide with real controls and independent negative checks',()=>{
    const doc=readFileSync('docs/modular-mechanics.md','utf8')
    const snippets=[...doc.matchAll(/\x60{3}js\r?\n([\s\S]*?)\x60{3}/g)].map(m=>m[1])
    expect(snippets).toHaveLength(3)
    const p=project(snippets[0],snippets[1],snippets[2])
    expect(checkProject(p)).toEqual([])
    const {rows}=runLab({project:p,summary:true,pins:[
      {actions:'a;b;c',field:'won',op:'eq',value:1},
      {actions:'a;c',field:'won',op:'eq',value:0},
      {actions:'a;b;b',field:'s.bag.wood',op:'eq',value:1},
      {actions:'wait 600',field:'lost',op:'eq',value:1},
    ]})
    expect(rows.map(r=>r.passed)).toEqual([true,true,true,true])
  })

  it.each(['2d','3d'] as const)('plays, resumes and replays a linked %s mission, including the offline package',format=>{
    const p=project(`
      s.hero={x:0,y:0,hp:4,hunger:1};s.guard={x:4,y:0,hp:2,solid:true}
      s.rows=['...','...','...'];s.lines=[['Help?',1,-1],['Build a wall',-1]]
      s.shop={wood:1};s.flags={};s.talk={line:0};s.bag={};s.sky=['sun','snow']
    `,`
      if(survivalTick(s.hero,30,weatherAt(0,5,s.sky)==='snow'?2:1)&&!s.hero.hp){lose();return}
      if(i.right)seekPoint(s.hero,3,0,30,0)
      if(i.a&&strike(s.hero,s.guard,1,1,2)&&!s.guard.hp){
        if(completeQuest(s.flags,'duel',s.bag,{},{gold:3}))score(10)
      }
      if(i.pressB&&hasFlag(s.flags,'duel')&&dialogueChoice(s.talk,s.lines,0)){
        if(s.talk.line===1&&trade(s.bag,s.shop,{gold:3},{wood:1}))score(20)
      }
      if(i.pressC)finishWall()
    `,(format==='2d'?"circle(20+s.hero.x,20,10,'red');":"camera(2,8,6,2,0,0);box(s.hero.x,.5,0,1,1,1,'red');")+
      `text(dialogueText(s.talk,s.lines)+' '+weatherAt(0,5,s.sky)+' '+s.rows[1],40,40,12,'white')`)
    p.format=format
    p.scripts.push({id:'building',source:`function finishWall(){
      if(!exchange(s.bag,{wood:1},{plank:2}))return
      if(!placeTile(s.rows,1,1,'#',s.bag,{plank:1}))return
      const next=nextCell(s.rows,0,1,2,1)
      if(next.found&&next.y!==1&&completeQuest(s.flags,'wall',s.bag,{plank:1},{food:3},'duel')){
        score(50);win()
      }
    }`})
    expect(checkProject(p)).toEqual([])
    expect(()=>testProgram(p)).not.toThrow()
    const game=createFree(p)
    let tape=''
    function step(mask:number){
      const bits=packFree(mask)
      tape+=encode(bits);game.step(bits)
    }
    step(64);step(2);step(2);step(2|16);step(16)
    expect(game.state.score).toBe(0)
    const save=JSON.parse(JSON.stringify(game.snapshot()))
    expect(game.frame().commands.at(-1)?.args[0]).toBe('Help? snow ...')
    expect(game.snapshot()).toEqual(save)
    step(16);expect(game.state.score).toBe(10)
    step(32);expect(game.state.score).toBe(20)
    step(64)
    expect(game.frame().commands.at(-1)?.args[0]).toBe('Build a wall snow .#.')
    expect(game.state).toMatchObject({score:50,status:'won'})
    const packed=JSON.parse(Buffer.from(packData(p),'base64').toString())
    expect(createFree(packed,tape).snapshot()).toEqual(game.snapshot())
    expect(createFree(p,tape,save).snapshot()).toEqual(game.snapshot())
    const idle=createFree(p)
    for(let k=0;k<150;k++)idle.step()
    expect(idle.state.status).toBe('lost')
  })

  it('runs the Studio library examples together in an actual script',()=>{
    const ids=['pursuit','driver','market','builder','conversation','exposure']
    const examples=moduleTemplates.filter(t=>ids.includes(t.id))
    expect(examples).toHaveLength(ids.length)
    const p=project(`
      s.hero={x:20,y:20,hp:10,hunger:3};s.guard={x:20,y:30,hp:3};s.bag={gold:4,food:2};s.flags={}
      s.rover=body(120,240,32,48);s.walls=[];s.shop={wood:2};s.rows=['...','...','...'];s.talk={line:0}
    `,examples.map(t=>t.use).join(';\n')+`;
      if(s.talk.hasPass&&s.rows[1]==='.#.'&&s.rover.y<240&&s.hero.hp===9&&s.hero.hunger===4&&s.sky==='sun'){
        score(resource(s.bag,'gold'));win()
      }`)
    p.scripts.push(...examples.map(({id,source})=>({id,source})))
    const game=createFree(p)
    game.step(packFree(4|16|32|64))
    expect(game.state).toMatchObject({score:3,status:'won'})
  })

  it('does not double-spend shared resources when both seats act in one tick',()=>{
    const game=createFree(project("s.p={ore:1};s.q={ore:1};s.shop={key:1}",
      `if(i.a&&trade(s.p,s.shop,{ore:1},{key:1}))score(10)
       if(i.partner.a&&trade(s.q,s.shop,{ore:1},{key:1}))score(20)`),'',undefined,true)
    game.step(packFree(16),packFree(16))
    expect(game.state.score).toBe(10)
  })

  it('uses actual XYZ distances, limits step length and cooldowns, and rejects attacking dead or self targets',()=>{
    const hero={x:0,y:0,z:0,hp:2},target={x:0,y:0,z:3,hp:2,solid:true}
    expect(run(0,'strike',hero,target,1,1,3)).toBe(false)
    expect(run(0,'seekPoint',hero,0,0,30,1,3)).toBe(false)
    expect(hero.z).toBe(1)
    expect(run(1,'seekPoint',hero,0,0,300,1,3)).toBe(true)
    expect(hero.z).toBe(2)
    expect(run(1,'strike',hero,hero,1,1,3)).toBe(false)
    expect(run(1,'strike',hero,target,1,1,3)).toBe(true)
    expect(run(3,'strike',hero,target,1,1,3)).toBe(false)
    expect(run(4,'strike',hero,target,4,1,3)).toBe(true)
    expect(target).toMatchObject({hp:0,solid:false})
    expect(run(7,'strike',target,hero,4,1,3)).toBe(false)
  })

  it('charges once at each survival deadline even with repeated calls and changes weather on the exact tick',()=>{
    const actor={hp:3,hunger:1}
    for(const tick of [1,2,3,3,4,5,6,6])run(tick,'survivalTick',actor,3,2)
    expect(actor).toEqual({hp:1,hunger:0,nextHunger:9})
    expect([0,9,10,20,30].map(tick=>run(tick,'weatherAt',1,10,['fog','rain','hail'])))
      .toEqual(['rain','rain','hail','fog','rain'])
  })

  it('keeps the attack boundary reachable on a diagonal and restarts hunger deadlines on reset',()=>{
    const guard={x:998000,y:998000,hp:1},hero={x:998001,y:998001,hp:2}
    expect(run(1,'seekPoint',guard,hero.x,hero.y,60,1)).toBe(true)
    expect(run(1,'strike',guard,hero,1,1,2)).toBe(true)
    const sim=createFree(project("s.p={hp:5,hunger:5};survivalTick(s.p,3,1)",
      "if(i.b){reset();return}survivalTick(s.p,3,1);score(s.p.hunger)"))
    for(let n=0;n<5;n++)sim.step()
    expect(sim.state.score).toBe(4)
    sim.step(packFree(32))
    sim.step();sim.step()
    expect(sim.state.score).toBe(5)
    sim.step()
    expect(sim.state.score).toBe(4)
  })

  it('handles repeatable branches and closure without executing data or touching state on invalid choices',()=>{
    const talk={},lines=[['Go?',1,2],['Stay',0],['Leave',-1]]
    expect(run(0,'dialogueChoice',talk,lines,2)).toBe(false)
    expect(talk).toEqual({})
    for(const choice of [0,0,1])expect(run(0,'dialogueChoice',talk,lines,choice)).toBe(true)
    expect(run(0,'dialogueText',talk,lines)).toBe('Leave')
    expect(run(0,'dialogueChoice',talk,lines,0)).toBe(true)
    expect(run(0,'dialogueText',talk,lines)).toBe('')
    expect(run(0,'dialogueChoice',talk,lines,0)).toBe(false)
  })

  it('preflights buyer, seller, stock limits, aliases and work budget before mutating either ledger',()=>{
    const bag={gem:1},shop={gold:1}
    expect(run(1,'trade',bag,bag,{gem:1},{gem:1})).toBe(false)
    expect(run(1,'trade',bag,shop,{gem:1},{gold:2})).toBe(false)
    expect(run(1,'trade',bag,shop,{gem:2},{gold:1})).toBe(false)
    expect(run(1,'trade',bag,{gold:1,gem:999999999},{gem:1},{gold:1})).toBe(false)
    let budget=50
    expect(()=>mechanicCall('trade',[bag,shop,{gem:1},{gold:1}],1,n=>{
      if((budget-=n)<0)throw Error('budget')
    })).toThrow(/budget/)
    expect(bag).toEqual({gem:1});expect(shop).toEqual({gold:1})
    expect(run(1,'trade',bag,shop,{gem:1},{gold:1})).toBe(true)
    expect(bag).toEqual({gem:0,gold:1});expect(shop).toEqual({gold:0,gem:1})
  })

  it('chains quests with non-repeatable rewards and places only affordable tiles on open ground',()=>{
    const flags={},bag={ore:1},map=['..','.#']
    expect(run(1,'completeQuest',flags,'forge',bag,{ore:1},{steel:1},'start')).toBe(false)
    expect(run(1,'completeQuest',flags,'start',bag,{ore:2},{})).toBe(false)
    expect(flags).toEqual({});expect(bag).toEqual({ore:1})
    expect(run(1,'completeQuest',flags,'start',bag,{},{})).toBe(true)
    expect(run(1,'completeQuest',flags,'forge',bag,{ore:1},{steel:1},'start')).toBe(true)
    expect(run(1,'completeQuest',flags,'forge',bag,{},{steel:1})).toBe(false)
    expect(run(1,'placeTile',map,-1,0,'#',bag,{steel:1})).toBe(false)
    expect(run(1,'placeTile',map,1,1,'#',bag,{steel:1})).toBe(false)
    expect(run(1,'placeTile',map,1,0,'#',bag,{steel:2})).toBe(false)
    expect(map).toEqual(['..','.#']);expect(bag).toEqual({ore:0,steel:1})
    expect(run(1,'placeTile',map,1,0,'#',bag,{steel:1})).toBe(true)
    expect(map).toEqual(['.#','.#']);expect(bag).toEqual({ore:0,steel:0})
  })

  it.each([
    ['strike({},i.partner,1,2,3)',/Only write/],
    ["completeQuest({},'get',i,{},{})",/Only write/],
    ["placeTile(['.'],0,0,'#',i.partner,{})",/Only write/],
    ['trade({},i,{},{})',/Only write/],
    ["completeQuest({},'constructor',{},{},{})",/short name/],
    ["completeQuest({},'a',{},{},{},'__proto__')",/short name/],
    ["placeTile(['..','.'],0,0,'#',{},{})",/rectangular/],
    ["placeTile(['.'],0,0,'.',{},{})",/ASCII/],
    ['survivalTick({hp:5,hunger:1},0,2)',/period/],
    ['seekPoint({x:2,y:3},1,2,-1,1)',/speed/],
    ['trade({},[],{},{})',/record/],
    ['trade({}, {}, {gold:-1}, {})',/whole/],
    ["dialogueChoice({},[['Start',1]],0)",/destination/],
    ["dialogueChoice({},[['Start',1],['bad']],0)",/dialogue rows/],
    ["weatherAt(1,20,['sun',{}])",/weather labels/],
    ["for(let n=0;n<1024;n++) weatherAt(0,1,Array(32).fill('sun'))",/Operation budget/],
  ] as const)('validates %s',(source,error)=>{
    expect(()=>createFree(project('','if(i.a)score(1);'+source)).step()).toThrow(error)
  })

  it('enforces phase permissions through helper modules, includes every API in planning and ignores comments',()=>{
    for(const [name,writes] of mechanicWrites){
      for(const format of ['auto','2d','3d'] as const)expect(programGuide(format)).toContain(name)
      if(!writes.length)continue
      const p=project('',undefined,'act()')
      p.scripts.push({id:'test',source:'function act(){'+name+'({})}'})
      expect(()=>createFree(p)).toThrow(/change game mechanics/)
    }
    expect(usedMechanics("// strike()\n'placeTile()';s.trade();function trade(){};trade();weatherAt(1,1,['a'])")).toEqual(['weather'])
    expect(usedMechanics(Object.values(mechanicCatalog).flat().map(n=>n+'()').join(';'))).toEqual(Object.keys(mechanicCatalog))
    const p=project('','if(i.a)score(strike(2))')
    p.scripts.push({id:'test',source:'function strike(n){return n+1}'})
    const game=createFree(p)
    game.step(packFree(16))
    expect(game.state.score).toBe(3)
  })
})
