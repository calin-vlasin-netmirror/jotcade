import { describe,expect,it } from 'vitest'
import { createCreative, validCreativeTape } from './physics'
import { decode, encode, pack, HZ, MAX_TICKS } from './tape'
import { fromBunker } from './project'
import { mazeAdventure } from '../game3d/adventure'
import type { CreativeProject,Entity,SceneFile } from './types'

const object=(kind:Entity['kind'],id:string,z:number,extra:Partial<Entity>={}):Entity=>({
  id,kind,x:2.5,y:0,z,width:.5,height:1,depth:.3,color:'#36c4b5',label:id,
  yaw:180,speed:0,hp:1,radius:.37,...extra,
})
const scene=(entities:Entity[]):SceneFile=>({
  id:'alpha',name:'Test floor',wall:'#665544',floor:'#445566',texture:'metal',sky:'#223344',
  map:['#####','#...#','#...#','#...#','#...#','#...#','#...#','#####'],
  spawn:{x:2.5,z:6.5,yaw:0},entities,
})
const project=(entities:Entity[],source='on second if seconds == 200 -> win'):CreativeProject=>({
  version:1,title:'Escape',objective:'Reach the summit',memory:'',scenes:[scene(entities)],
  scripts:[{id:'mission',source}],
})

describe('Creative runtime',()=>{
  it('preserves legacy fire cadence and equips the faster weapon on pickup without resetting ammo',()=>{
    const legacy=createCreative(project([]))
    const p=project([object('item','gun',4.5)],[
      'on start -> weapon pistol; music battle',
      'on touch gun -> hide gun; weapon automatic; ammo 32; sound power',
      'on second if seconds == 2 -> music stop',
      'on second if seconds == 200 -> win',
    ].join('\n'))
    const g=createCreative(p)
    for(let i=0;i<15;i++){legacy.step({fire:true});g.step({fire:true})}
    expect(legacy.state.ammo).toBe(13)
    expect(legacy.state).not.toHaveProperty('weapon')
    expect(g.state).toMatchObject({weapon:'pistol',music:'battle',ammo:14,reserve:64})
    for(let i=0;i<20;i++)g.step({forward:1})
    expect(g.state).toMatchObject({weapon:'automatic',music:'battle',ammo:14,reserve:96})
    expect(g.state.entities[0].visible).toBe(false)
    const checkpoint=g.snapshot()
    for(let i=0;i<15;i++)g.step({fire:true})
    expect(g.state.ammo).toBe(9)
    g.step({reload:true})
    for(let i=0;i<25;i++)g.step()
    expect(g.state).toMatchObject({weapon:'automatic',ammo:16,reserve:89,reload:0})
    expect(g.state.music).toBeUndefined()
    expect(createCreative(p,g.save()).state).toEqual(g.state)
    expect(createCreative(p,g.save(),checkpoint).state).toEqual(g.state)
  })

  it.each(['weapon', 'weapon shotgun', 'weapon automatic 20', 'music https://example.com', 'music battle 2'])(
    'rejects an unsupported or malformed loadout command (%s)',action=>{
      expect(()=>createCreative(project([], 'on start -> '+action+'\non jump -> win'))).toThrow(/Invalid (music|weapon)/)
    })

  it('programs a multi-stage mission, opens the airlock and reconstructs every scene from input',()=>{
    const p=project([
      object('switch','fuse',5.5),object('door','gate',4.5,{width:3,height:2}),
      object('item','relay',3.5),object('exit','elevator',1.5),
    ],[
      'on start -> hide relay',
      'on use fuse -> set enabled 1; open gate; spawn relay; color fuse #ff7700; sound power',
      'on touch relay -> add parts 3; hide relay',
      'on touch elevator if parts == 3 and enabled == 1 -> goto lab',
      'on enter lab -> mul parts 2; message New floor',
      'on touch vault if parts == 6 -> win',
    ].join('\n'))
    p.scenes.push({...scene([object('exit','vault',3.5)]),id:'lab'})
    const game=createCreative(p),s=game.state
    game.step({use:true})
    expect(s.variables.enabled).toBe(1)
    expect(s.entities[0].color).toBe('#ff7700')
    expect(s.entities[1].open).toBe(true)
    for(let i=0;i<46;i++)game.step({forward:1})
    expect(s.scene).toBe('lab')
    expect(s.message).toBe('New floor')
    const copy=createCreative(p,game.save())
    expect(copy.state).toEqual(s)
    for(let i=0;i<30;i++){game.step({forward:1});copy.step({forward:1})}
    expect(game.save()).toBe(copy.save())
    expect(copy.state).toEqual(s)
    expect(s.status).toBe('won')
    expect(createCreative(p,game.save()).state).toEqual(s)
    expect(()=>createCreative(p,game.save()+'AAAA')).toThrow(/after game over/)
  })
  it('separates movement, solid cover, glass damage, sight, and the scripted kill event',()=>{
    const p=project([
      object('glass','window',4.5,{width:3,height:1.7,hp:2}),
      object('guard','foe',2.5,{hp:2}),
    ],'on see foe -> set alarm 1\non kill foe if alarm == 1 -> win')
    const game=createCreative(p),s=game.state
    for(let i=0;i<64;i++)game.step({forward:1})
    expect(s.z).toBeGreaterThan(4.8)
    expect(s.hp).toBe(100)
    expect(s.variables.alarm).toBeUndefined()
    game.step({fire:true})
    expect(s.entities[0].hp).toBe(1)
    expect(s.entities[1].hp).toBe(2)
    for(let i=0;i<20;i++)game.step({fire:true})
    expect(s.variables.alarm).toBe(1)
    expect(s.kills).toBe(1)
    expect(s.status).toBe('won')
    expect(s.ammo).toBe(12)
  })
  it('jumps a low barrier and reloads using a discrete held key',()=>{
    const game=createCreative(project([object('platform','bar',5.5,{height:.4})]))
    game.step({fire:true})
    for(let i=0;i<32;i++)game.step({forward:1,jump:true,reload:true})
    expect(game.state.z).toBeLessThan(4)
    expect(game.state.y).toBe(0)
    expect(game.state.ammo).toBe(16)
    expect(game.state.reserve).toBe(63)
  })
  it('follows a connected path around walls on alert without shooting through cover',()=>{
    const p=project([object('guard','drone',1.5,{speed:1.8})],
      'on start -> alert drone\non see drone -> win')
    p.scenes[0].map[3]='###.#'
    const game=createCreative(p)
    for(let i=0;i<25;i++)game.step()
    expect(game.state.hp).toBe(100)
    expect(game.state.entities[0].seen).toBe(false)
    for(let i=0;i<130;i++)game.step()
    expect(game.state.status).toBe('won')
  })
  it('rejects unbounded event recursion, invalid command streams and warped wall positions',()=>{
    expect(()=>createCreative(project([], 'on enter alpha -> goto alpha\non jump -> win'))).toThrow(/linked/)
    expect(()=>createCreative(project([], 'on start -> damage player 1\non hurt -> damage player 1\non jump -> win'))).toThrow(/linked/)
    const game=createCreative(project([], 'on start -> move player 0,0\non shoot -> win'))
    expect(game.state.z).toBe(6.5)
    for(const bad of [null,'!AAA','AA','AAAAA','AAAA?AAA','A'.repeat(4*MAX_TICKS+4),encode(4),encode(64<<13)])
      expect(validCreativeTape(bad)).toBe(false)
  })
  it('replays mixed mouse, keyboard and touch input without rounding drift',()=>{
    const p=fromBunker(mazeAdventure())
    const game=createCreative(p)
    for(let i=1;i<660;i++){
      const input={forward:Math.sin(i/17),right:Math.sin(i/43),look:Math.cos(i/42)*3.5,
        turn:Math.sin(i/31)*6.75,fire:i%13===1,jump:i%89===1,use:i%31===0,reload:i%43===1}
      const value=pack(input)
      expect(decode(encode(value),0)).toBe(value)
      game.step(input)
    }
    expect(validCreativeTape(game.save())).toBe(true)
    expect(createCreative(p,game.save()).state).toEqual(game.state)
  })
  it('preserves the original access card, unlock and ammo sequence after import',()=>{
    const game=createCreative(fromBunker(mazeAdventure()))
    for(let i=0;i<HZ;i++)game.step({forward:1})
    expect(game.state.variables.access1).toBe(1)
    expect(game.state.entities.find(e=>e.id==='gate1')?.open).toBe(true)
    expect(game.state.reserve).toBeGreaterThan(64)
  })
  it('enforces a finite simulation deadline on a stalled run',()=>{
    const game=createCreative(project([], 'on jump -> win'))
    for(let i=0;i<=MAX_TICKS;i++)game.step()
    expect(game.state.status).toBe('lost')
    expect(game.save().length).toBe(MAX_TICKS*4)
  })
})
