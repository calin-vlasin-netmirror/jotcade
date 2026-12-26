import {describe,expect,it} from 'vitest'
import {createFree,packFree} from './game'
import {orbit,rally} from './examples'
import {initialProp,layoutText,loadLayout,readLayer,withLayout,type Placement} from './layout'
import {guessBinding,movingPosition,numericFields,type Binding} from './propEvents'

const pickup:Placement={...initialProp('2d'),x:560,y:452,action:{kind:'pickup',radius:19,points:75}}
const gate:Placement={...initialProp('2d'),x:400,y:452,action:{kind:'gate',radius:19,points:0}}
const tap:Binding={mode:'tap',x:'0',depth:'0',hud:'bottom'}
const enter=(x:number)=>packFree(128,x,452)
const player={...orbit,scripts:orbit.scripts.map(s=>{
  if(s.id==='init')return {...s,source:'s.player={x:480,y:452};'}
  if(s.id==='update')return {...s,source:'s.player.x+=8*(i.right-i.left); score(tick); if(tick>1200)lose()'}
  return {...s,source:'circle(s.player.x,s.player.y,16,"#ffffff")'}
})}

describe('Visual layout interactions',()=>{
  it('shares objects without the source, game state or author names and checks the receiving format',()=>{
    const binding=guessBinding('2d',numericFields(createFree(player).snapshot()))
    const text=layoutText('2d',[pickup,gate],binding)
    expect(text).not.toContain('player')
    expect(text).not.toContain('source')
    const local=guessBinding('2d',numericFields(createFree(orbit).snapshot()))
    const imported=loadLayout('2d',text,local)
    expect(imported).toEqual({items:[pickup,gate],binding:local})
    expect(readLayer(withLayout(orbit,imported.items,imported.binding))).toEqual(imported)
    expect(()=>loadLayout('3d',text,local)).toThrow(/3D/)
    expect(()=>loadLayout('2d',text.replace('"items":','"scripts":[],"items":'),local)).toThrow(/extra fields/)
    expect(()=>loadLayout('2d',text.replace('gem','gem);win('),local)).toThrow(/placement/)
    expect(()=>loadLayout('2d','x'.repeat(16001),local)).toThrow(/16,000/)
  })
  it('derives numeric bindings from actors, keeps original hooks and restores the full base after removal',()=>{
    const fields=numericFields(createFree(player).snapshot())
    expect(guessBinding('2d',fields)).toMatchObject({x:'s.player.x',depth:'s.player.y'})
    const next=withLayout(player,[pickup,gate])
    expect(readLayer(next).items).toEqual([pickup,gate])
    expect(withLayout(next,[pickup,gate])).toEqual(next)
    expect(withLayout(next,[])).toEqual(player)
    expect(withLayout(next,[initialProp('2d')])).toEqual(withLayout(player,[initialProp('2d')]))
    const edited=structuredClone(next)
    edited.scripts[1].source=edited.scripts[1].source.replace('score(tick)','score(tick*2)')
    expect(withLayout(edited,[]).scripts[1].source).toContain('score(tick*2)')
    for(const n of [0,1,2,3]){
      const changed=structuredClone(next)
      changed.scripts[n].source+='// Changed'
      expect(()=>withLayout(changed,[])).toThrow(/edited/)
    }
  })
  it('keeps bonus points across score replacement, pickup disappearance and resume while the gate remains locked until collection',()=>{
    const project=withLayout(player,[pickup,gate])
    const sim=createFree(project)
    for(let k=0;k<10;k++)sim.step(packFree(1))
    expect(sim.frame().status).toBe('running')
    for(let k=0;k<20;k++)sim.step(packFree(2))
    expect(sim.state.score).toBe(105)
    expect(sim.frame().commands.filter(c=>c.op==='sprite')).toHaveLength(1)
    expect(sim.frame().commands.at(-1)?.args[0]).toContain('1 / 1')
    const copy=createFree(project,'',sim.snapshot())
    for(let k=0;k<20;k++)for(const game of [copy,sim])game.step(packFree(1))
    expect(copy.state.status).toBe('won')
    expect(copy.snapshot()).toEqual(sim.snapshot())
    expect(copy.snapshot().events).toContainEqual(['layout_gate',2])
    expect(copy.state.score).toBe(copy.state.tick+75)
  })
  it('supports 2D tap events, duplicate prevention, movement and the HUD selector',()=>{
    const moving:Placement={...pickup,motion:{axis:'x',distance:60,seconds:2}}
    const project=withLayout(orbit,[moving,gate],tap)
    const game=createFree(project)
    expect(readLayer(project).binding).toEqual(tap)
    for(let n=0;n<14;n++)game.step()
    const point=movingPosition('2d',moving,.5)
    expect(point.x).toBe(620)
    game.step(enter(point.x))
    expect(game.snapshot().events).toContainEqual(['layout_pickup',1])
    expect(game.frame().commands.at(-1)?.args[2]).toBe(513)
    game.step()
    game.step(enter(point.x))
    const baseline=createFree(orbit)
    for(let n=0;n<14;n++)baseline.step()
    baseline.step(enter(point.x));baseline.step();baseline.step(enter(point.x))
    expect(game.state.score-baseline.state.score).toBe(75)
    game.step()
    game.step(enter(gate.x))
    expect(game.state.status).toBe('won')
    expect(readLayer(withLayout(project,[pickup],{...tap,hud:'off'})).binding?.hud).toBe('off')
  })
  it('uses 3D X/Z state on the ground plane and detects hazards while patrolling',()=>{
    const hazard:Placement={...initialProp('3d'),x:4,z:2,motion:{axis:'depth',distance:2,seconds:2},action:{kind:'hazard',radius:.5,points:0}}
    const project=withLayout(rally,[hazard])
    expect(readLayer(project).binding).toMatchObject({x:'s.x',depth:'0'})
    const game=createFree(project)
    for(let n=0;n<15;n++)game.step(packFree(2))
    expect(game.frame().commands.at(-3)?.args[3]).toBe(4)
    for(let n=0;n<12;n++)game.step()
    for(let n=0;n<25;n++)game.step()
    expect(game.state.status).toBe('lost')
    expect(game.snapshot().events).toContainEqual(['layout_hazard',1])
  })
  it('prevents code injection, invalid bindings, unreachable gates, return bypass and hook collisions',()=>{
    expect(()=>withLayout(player,[gate])).toThrow(/pickup/)
    expect(()=>withLayout(player,[pickup],{...tap,x:"s.x);win()"})).toThrow(/coordinates/)
    expect(()=>withLayout(player,[pickup],{...tap,mode:'contact',x:'s.ghost'})).toThrow(/numeric/)
    expect(()=>withLayout(rally,[{...initialProp('3d'),action:{...pickup.action!,radius:1}}],tap)).toThrow(/coordinates/)
    expect(()=>withLayout(player,[{...pickup,action:{...pickup.action!,points:NaN}}])).toThrow(/points/)
    expect(()=>withLayout(player,[{...pickup,motion:{axis:'x',seconds:0,distance:1}}])).toThrow(/cycle/)
    const collision=structuredClone(player)
    collision.scripts[0].source+='s.jotPlacedProps=1'
    expect(()=>withLayout(collision,[pickup])).toThrow(/edited/)
    const early=structuredClone(player)
    early.scripts[1].source='if(!i.left)return; '+early.scripts[1].source
    expect(()=>withLayout(early,[pickup])).toThrow(/early returns/)
  })
})
