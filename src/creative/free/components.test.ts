import {describe,it,expect} from 'vitest'
import {createFree,packFree} from './game'
import {relay} from './relay'
import {checkProject,creativeWorld,projectFiles} from '../project'
import {encode} from '../tape'
import {changeFile,importProject} from '../source'
import {moduleTemplates,sourceBudget} from './modules'
import {component} from './components'
import type {Value,Fields} from './language'
import type {CreativeProject} from '../types'
import {applyProgram,programRequest,programSnapshot} from '../../../server/creativeProgram'
import {compatibilitySource} from '../../catalog'

function program(init='s.n=0',update='if(i.pressA)score(++s.n)',draw="circle(22,20,4,'white')",mod='function extra(){return 2}'):CreativeProject{
  return {...relay,scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw},{id:'extra',source:mod}]}
}
const patch={title:'',memory:'',objective:'',format:'2d',init:[],update:[],draw:[],result:'project'}
const invoke=(name:string,...args:Value[])=>component(name,args,()=>{})
describe('Creative modules',()=>{
  it('round-trips module files and supports targeted AI replacements without losing related code',()=>{
    const p=program('s.n=extra()','if(i.pressA)score(extra()+s.n)')
    const wire={result:'project',...programSnapshot(p)}
    expect(applyProgram(wire,'2d')).toEqual(p)
    const next=applyProgram({...patch,modules:[{id:'extra',source:['function extra(){return 5}']}]},'2d',p)
    expect(next.scripts.slice(0,3)).toEqual(p.scripts.slice(0,3))
    expect(projectFiles(next).at(-1)?.path).toBe('scripts/extra.js')
    expect(importProject(JSON.stringify(next))).toEqual(next)
    const sim=createFree(next)
    sim.step(packFree(16));expect(sim.state.score).toBe(10)
    expect(compatibilitySource(creativeWorld(p))).not.toBe(compatibilitySource(creativeWorld(next)))
    expect(()=>applyProgram({...patch,modules:[{id:'extra',source:[]}]},'2d',p)).toThrow()
    expect(()=>applyProgram({...patch,modules:[]},'2d',p)).toThrow()
    const changed=applyProgram({...patch,update:['if(i.tap)score(extra())'],modules:[]},'2d',p)
    expect(changed.scripts.at(-1)).toEqual(p.scripts.at(-1))
    const bare=applyProgram({...patch,modules:[{id:'extra',source:[]}]},'2d',program())
    expect(bare.scripts.length).toBe(3)
    const request=programRequest('3d','policy')
    expect(request.schema.required).toContain('modules')
    expect(request.instructions).toContain('i.partner')
    expect(request.instructions).toContain('nearbyChunks')
  })
  it('supports all starter modules and cross-file helpers under each caller’s own phase permissions',()=>{
    for(const t of moduleTemplates)expect(checkProject(program(undefined,undefined,undefined,t.source))).toEqual([])
    const p=program('s.n=doubleIt(5)','if(i.tap)score(doubleIt(s.n))',"circle(doubleIt(s.n),44,4,'red')",
      'function doubleIt(n){ return add(n,n) }')
    p.scripts.push({id:'maths',source:'function add(a,b){return a+b}'})
    const game=createFree(p)
    expect(game.frame().commands[0].args[0]).toBe(20)
    game.step(packFree(128))
    expect(game.state.score).toBe(20)
    expect(()=>changeFile(p,'scripts/maths.js','function add(a,b){s.n=10;return a+b}')).toThrow(/write game state/)
    expect(()=>changeFile(p,'scripts/maths.js','function add(a,b){return add(1,b)}')).toThrow(/recursive/)
  })
  it('keeps a finite source budget and checks unused, malformed, duplicate or forbidden helpers',()=>{
    const large=program()
    large.scripts[3].source+='\n//'+'x'.repeat(26000)
    expect(checkProject(large)).toEqual([])
    large.scripts[3].source+='x'.repeat(sourceBudget)
    expect(checkProject(large)).toHaveLength(1)
    for(const mod of ['/*empty*/','s.n=1','function extra(){fetch("x")}','function drive(){return 4}','function extra(){return s.constructor}']){
      expect(checkProject(program(undefined,undefined,undefined,mod))).toHaveLength(1)
    }
    const duplicate=program()
    duplicate.scripts.push({id:'other',source:'function extra(){return 2}'})
    expect(checkProject(duplicate)).toHaveLength(1)
    for(const id of ['init','draw','../bad','constructor','format']){
      expect(()=>applyProgram({...patch,modules:[{id,source:['function add(){return 1}']}]},'2d',program())).toThrow()
    }
  })
})
describe('Bodies, terrain and navigation',()=>{
  it('sweeps fast motion against thin walls, reflects velocity and supports permanent destruction',()=>{
    const a=invoke('body',5,40,10,10,4800,0) as Fields
    const wall=invoke('body',55,30,1,30) as Fields
    expect(invoke('moveBody',a,[wall],0,.5)).toBe(true)
    expect(a).toMatchObject({x:45,vx:-2400,hitX:true})
    expect(invoke('damageBody',wall,1)).toBe(true)
    expect(invoke('damageBody',wall,1)).toBe(false)
    a.vx=4800
    expect(invoke('moveBody',a,[wall],0,0)).toBe(false)
    expect(a.x).toBe(205)
    const floor=invoke('body',0,58,500,2)
    expect(invoke('moveBody',a,[floor],9000,0)).toBe(true)
    expect(a).toMatchObject({y:48,vy:0,grounded:true})
    expect(invoke('touching',a,floor)).toBe(false)
    expect(invoke('overlap3D',0,0,0,2,2,2,1,0,0,2,2,2)).toBe(true)
    expect(invoke('overlap3D',0,0,0,2,2,2,5,0,0,2,2,2)).toBe(false)
  })
  it('moves around a blocked corridor and explicitly reports unreachable goals',()=>{
    const grid=['.#.','.#.','...']
    const f=invoke('navField',grid,2,0)
    let x=0,y=0
    for(let i=0;i<6;i++){
      const step=invoke('followField',f,x,y) as Fields
      expect(step).toEqual(invoke('nextCell',grid,x,y,2,0))
      x=step.x as number;y=step.y as number
      expect(grid[y][x]).toBe('.')
    }
    expect([x,y]).toEqual([2,0])
    expect(invoke('nextCell',['.#.'],0,0,2,0)).toEqual({x:0,y:0,found:false})
    expect(()=>invoke('navField',['.','..'],1,1)).toThrow()
    expect(()=>invoke('nextCell',Array(33).fill('.'),0,0,0,0)).toThrow()
  })
  it('samples smooth heights and pages exactly one moving window without storing the rest of the world',()=>{
    expect(invoke('heightAt',[[0,2],[2,4]],.5,.5)).toBe(2)
    expect(invoke('terrainHeight',15.999,7,355)).toBeCloseTo(invoke('terrainHeight',16.001,7,355) as number,5)
    const near=invoke('nearbyChunks',-2,25,16,1) as Fields[]
    const far=invoke('nearbyChunks',86400,1504,16,1) as Fields[]
    expect(near).toHaveLength(9)
    expect(near[4]).toEqual({col:-1,row:1,x:-16,z:16})
    expect(far[4]).toEqual({col:5400,row:94,x:86400,z:1504})
    expect(()=>invoke('nearbyChunks',0,0,12,5)).toThrow()
  })
  it('meters native work against the existing VM and draw budgets',()=>{
    const grid=JSON.stringify(Array(32).fill('.'.repeat(32)))
    expect(checkProject(program('s.grid='+grid,'if(i.pressA)score(1); for(let k=0;k<40;k++)navField(s.grid,1,1)'))[0]).toMatch(/budget/)
    expect(checkProject(program(undefined,undefined,"for(let k=0;k<26;k++)burst(0,0,0,'red',10,24)"))[0]).toMatch(/draw calls/)
    expect(checkProject(program(undefined,undefined,'moveBody(s.p,[])'))).toHaveLength(1)
  })
})
describe('Stages, events and partners',()=>{
  it('preserves same-tick events and timed effects through snapshots and resets stage time',()=>{
    const p=program('s.n=0','if(i.tap){stage(2);emitEvent("star",4);sound("heal")} score(stage())',
      "circle(10,10,4,'gold');if(eventValue('star'))burst(10,10,stageTime(),'red',5,8); tutorial('Go',2)")
    const game=createFree(p)
    game.step(packFree(128))
    expect(game.takeCue()).toBe('heal')
    expect(game.state.score).toBe(2)
    expect(game.frame().commands.length).toBe(11)
    const saved=game.snapshot()
    expect(saved).toMatchObject({level:2,levelStart:1})
    const replay=createFree(p,'',saved)
    expect(replay.frame()).toEqual(game.frame())
    replay.step()
    expect(replay.frame().commands).toHaveLength(3)
    expect(checkProject(program(undefined,undefined,'stage(2)'))).toHaveLength(1)
  })
  it('restores both button edge histories and forbids partner mutation',()=>{
    const p=program('s.n=i.paired?1:0','if(i.partner.pressA)s.n+=10;if(i.pressA)s.n++;score(s.n)')
    const sim=createFree(p,'',undefined,true)
    sim.step(packFree(16),packFree(16))
    expect(sim.state.score).toBe(12)
    const resumed=createFree(p,'',sim.snapshot())
    resumed.step(packFree(16),packFree(16))
    expect(resumed.state.score).toBe(12)
    resumed.step(packFree(16),packFree(0))
    resumed.step(packFree(16),packFree(16))
    expect(resumed.state.score).toBe(22)
    expect(checkProject(program('s.n=0','i.partner.x=5;score(1)'))).toHaveLength(1)
  })
  it('drives Pulse Relay to victory from primary or partner controls and replays a solo game exactly',()=>{
    expect(checkProject(relay)).toEqual([])
    for(const partner of [false,true]){
      const g=createFree(relay,'',undefined,partner)
      let tape=''
      const visited=new Set()
      for(let k=0;k<600&&g.state.status==='running';k++){
        g.step(packFree(partner?0:20),partner?packFree(20):undefined)
        if(k%25===0){visited.add(g.snapshot().level??1);g.frame()}
        if(!partner)tape+=encode(packFree(20))
      }
      expect([...visited]).toEqual([1,2,3])
      expect(g.state.status).toBe('won')
      if(!partner)expect(createFree(relay,tape).snapshot()).toEqual(g.snapshot())
    }
  })
})
