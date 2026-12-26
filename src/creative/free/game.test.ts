import {describe,it,expect} from 'vitest'
import {checkProject,creativeWorld} from '../project'
import {verifyWorld} from '../../game2d/resume'
import {encode,MAX_TICKS} from '../tape'
import {orbit,rally} from './examples'
import {createFree,packFree} from './game'
import type {CreativeProject} from '../types'

function game(init='s.n=0;',update='if(i.pressA)score(++s.n);',draw="circle(s.n,100,12,'#ff00aa')"):CreativeProject{
  return {...orbit,scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw}]}
}
describe('Creative program VM',()=>{
  it('preserves the full thirty-minute replay with an exact final tick and no overflow',()=>{
    const project=game('s.n=0','if(i.up)s.n++; score(s.n)')
    const hold=encode(packFree(4))
    expect(MAX_TICKS).toBe(30*60*30)
    const tape=hold.repeat(MAX_TICKS)
    const verified=verifyWorld(creativeWorld(project),{schema:2,config:'v',tick:MAX_TICKS,tape},'v')
    expect(verified?.result).toMatchObject({tick:MAX_TICKS,score:MAX_TICKS,status:'lost'})
    expect(()=>createFree(project,tape+hold)).toThrow(/input/)
  })
  it('treats sky as a background in either format and still requires visible gameplay',()=>{
    const sky="sky('#163840','#8844dd');"
    expect(checkProject(game(undefined,undefined,sky))).toHaveLength(1)
    const p=game(undefined,undefined,sky+"sprite('flower',10,60,20,'#cc8855')")
    expect(checkProject(p)).toEqual([])
    expect(createFree(p).frame().commands[0]).toEqual({op:'gradient',args:['#163840','#8844dd']})
  })
  it('normalizes equivalent drawing argument orders and reports real mismatches',()=>{
    const p=game(undefined,undefined,"rect(0,0,20,40,5,'#23ccbf');text(20,30,'Points','white',22,'middle');sprite('crystal',20,80,50,'#ffffaa')")
    const {commands}=createFree(p).frame()
    expect(commands.map(c=>c.args)).toEqual([[0,0,20,40,'#23ccbf',5],['Points',20,30,22,'white','center'],['gem',20,80,50,'#ffffaa']])
    expect(checkProject(game(undefined,undefined,"sprite('missing',10,20,40,'red')"))[0]).toContain('Allowed kinds')
  })
  it('shares init helpers with the calling phase and resets state without rewinding the tape',()=>{
    const p=game('function flip(k){s.n+=k} s.n=1;flip(3)',
      'if(i.tap)flip(6);if(i.pressA){reset();return}score(s.n)')
    expect(checkProject(p)).toEqual([])
    const g=createFree(p)
    g.step(packFree(128))
    expect(g.state.score).toBe(10)
    g.step(packFree(16))
    expect(g.state).toMatchObject({tick:2,score:0})
    g.step()
    expect(g.state.score).toBe(4)
    expect(checkProject(game(p.scripts[0].source,p.scripts[1].source,"flip(1);circle(2,3,4,'blue')"))).toHaveLength(1)
    expect(checkProject(game('s.n=1','if(i.tap){reset();reset()}score(s.n)'))).toHaveLength(1)
  })
  it('draws randomized decorations without consuming simulation randomness',()=>{
    const p=game('s.n=0','s.n+=rand();if(i.right)score(20)',"circle(rand()*900,40,22,'white');text(score(),20,60,12,'red')")
    expect(checkProject(p)).toEqual([])
    const g=createFree(p)
    const fresh=g.frame()
    expect(g.frame()).toEqual(fresh)
    g.step(packFree(2))
    expect(g.frame().commands[0]).toEqual(fresh.commands[0])
    expect(g.frame().commands[1].args[0]).toBe('20')
    expect(g.snapshot()).toEqual(createFree(p,encode(packFree(2))).snapshot())
  })
  it('supports pointer-based turns, aliased state, nested loops, edge buttons and draw isolation',()=>{
    const puzzle=game('s.grid=[];for(let i=0;i<6;i++)s.grid.push({v:0}); s.selected=s.grid[0];',
      `if(i.tap){s.selected=s.grid[clamp(floor(i.x/160),0,5)]; s.selected.v++}
      if(i.pressA)s.selected.v+=2
      let n=0;for(let cell of s.grid)n+=cell.v;score(n);if(n>=6)win()`,
      "for(let k=0;k<6;k++)rect(k*160,20,158,80,s.grid[k].v?'#ffcc33':'#191919');")
    expect(checkProject(puzzle)).toEqual([])
    const first=encode(packFree(128,820,133)).repeat(8)
    const a=createFree(puzzle,first)
    expect(a.state.score).toBe(1)
    const b=createFree(puzzle,first+encode(packFree(16)).repeat(10),JSON.parse(JSON.stringify(a.snapshot())))
    expect(b.state.score).toBe(3)
    expect(b.frame().commands.at(-1)?.args.at(-1)).toBe('#ffcc33')
    b.step(packFree(128));b.step(packFree(16));expect(b.state.status).toBe('won')
  })
  it('can finish the 3D course with keyboard input and replay verification',()=>{
    const g=createFree(rally)
    let tape=''
    for(let j=0;j<1500&&g.state.status==='running';j++){
      const input=packFree(4)
      g.step(input);tape+=encode(input)
      if(j%10===0)expect(g.frame().commands.some(c=>c.op==='camera')).toBe(true)
    }
    expect(g.state.status).toBe('won')
    expect(g.state.score).toBeGreaterThan(600)
    const check={schema:2,config:'course',tick:g.state.tick,tape}
    const world=creativeWorld(rally)
    expect(verifyWorld(world,check,'course')?.result).toEqual(g.state)
    expect(verifyWorld(world,{...check,tick:check.tick+1,tape:tape+'AAAA'},'course')).toBeNull()
    expect(verifyWorld(world,{...check,tape:tape.slice(1)+'!'},'course')).toBeNull()
  })
  it('allows an actual win using drag controls in the arcade sample',()=>{
    const g=createFree(orbit)
    for(let j=0;j<1300&&g.state.status==='running';j++){
      const targets=g.frame().commands.filter(c=>c.op==='sprite'&&c.args[0]==='enemy')
      const enemy=targets.at(-1)!
      const t=(g.state.tick+1)/30
      const travel=(455-22-Number(enemy.args[2]))/14/30
      const x=Number(enemy.args[1])+105*(Math.sin((travel+t)*1.6)-Math.sin(t*1.6))
      g.step(packFree(128,x,455))
    }
    expect(g.state).toMatchObject({status:'won',score:1800})
  })
  it('resumes seeded state from a trusted prefix only and keeps draw independent of simulation',()=>{
    const g=game('s.n=0','s.n+=rand()*10+(i.up?1:0);score(s.n);')
    const config=creativeWorld(g),first=encode(packFree(4)).repeat(150),second=encode(packFree(8)).repeat(20)
    const checkpoint={schema:2 as const,config:'v',tick:150,tape:first}
    const a=verifyWorld(config,checkpoint,'v')!
    const next={...checkpoint,tick:170,tape:first+second},prior={checkpoint,free:a.free}
    const b=verifyWorld(config,next,'v',prior)!
    expect(b.replayedTicks).toBe(20)
    expect(b.result).toEqual(createFree(g,next.tape).state)
    expect(verifyWorld(config,{...next,tape:second+first},'v',prior)?.replayedTicks).toBe(170)
    expect(verifyWorld(config,{...next,tick:MAX_TICKS+1},'v')).toBeNull()
  })
  it.each([
    ['unknown globals','fetch("example")'],['dynamic execution','eval("1")'],['prototype access','s.bad=s.constructor'],
    ['computed prototype access',"s['__pro'+'to__']=0"],['cyclic data','s.c=s'],['oversized arrays','for(let j=0;j<1025;j++)s.a.push(j)'],
    ['endless loop','while(true){}'],['invalid numeric result','s.n=1/0'],['static uncalled code','if(false)document.body'],
    ['unbounded text',"s.m='a';for(let k=0;k<20;k++)s.m+=s.m"],['methods','let a=[1]; a.sort()'],
    ['recursive declarations','function f(){f()} f()'],['indirect recursion','function f(){g()} function g(){f()} f()'],
    ['stored helpers','function f(){return 1} s.f=f'],['large array allocation','s.a=Array(1e9)']
  ])('rejects %s',(_,code)=>{
    const p=game('s.n=0;s.a=[];'+code)
    expect(checkProject(p)).toHaveLength(1)
  })
  it('runs local helpers and inline array callbacks, with fresh locals and return values',()=>{
    const p=game('s.cells=Array(9).fill(false);s.n=0;',
      `function flip(k){let old=s.cells[k];s.cells[k]=!old;return !old}
      const points=(n)=>n*100;
      if(i.pressA){for(let j=0;j<9;j++){if(flip(j))s.n++}}
      if(s.cells.every(v=>v)){score(points(s.cells.filter(v=>v).length));win()}`,
      `let a=s.cells.slice();a.reverse();a.forEach((v,j)=>circle(50+j*80,120,28,v?'gold':'red'))`)
    expect(checkProject(p)).toEqual([])
    const g=createFree(p)
    g.step(packFree(16))
    expect(g.state).toMatchObject({status:'won',score:900})
    expect(g.frame().commands).toHaveLength(9)
    expect(checkProject(game('s.a=[1]',undefined,'s.a.map(v=>s.a.push(v))'))).toHaveLength(1)
  })
  it('supports explicit sandbox progress with no pretend score or ending and replays its state',()=>{
    const sandbox=game('s.n=0',"if(i.pressA)s.n++;emitEvent('sandbox',s.n)")
    expect(checkProject(sandbox)).toEqual([])
    const sim=createFree(sandbox)
    sim.step(packFree(16))
    expect(sim.state).toMatchObject({score:0,status:'running'})
    expect(sim.eventValue('sandbox')).toBe(1)
    expect(createFree(sandbox,encode(packFree(16))).snapshot()).toEqual(sim.snapshot())
    for(const update of ["emitEvent('sandbox',s.n)","if(i.pressA)emitEvent('sandbox',1)",
      "if(i.up)emitEvent('sandbox',i.x)","if(i.pressA)emitEvent('other',s.n)"]){
      expect(checkProject(game('s.n=0',update))).toHaveLength(1)
    }
  })
  it('rejects static proposals, mode errors, excessive drawing, state writes and disallowed objects',()=>{
    for(const p of [game(undefined,'score(1)'),game(undefined,undefined,"box(0,0,0,1,2,3,'green')"),
      game(undefined,undefined,"s.n++;circle(s.n,40,10,'orange')"),
      game(undefined,undefined,"for(let j=0;j<601;j++)circle(j,40,10,'red')"),
      game(undefined,undefined,"model('alien',0,1,2,3,'red')"),
      {...orbit,format:'3d' as const},{...orbit,scenes:[{}]}, {...orbit,extra:'untrusted'}]){
      expect(checkProject(p)).toHaveLength(1)
    }
  })
})
