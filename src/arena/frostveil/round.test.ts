import {describe,expect,it} from 'vitest'
import {parseModules,modulesFor} from '../studio/modules'
import {defaultArena} from '../spec'
import {frostSpec} from './spec'
import {supportsFrost} from './compatible'
import {Round} from './round'
import {point,sq} from '../world'

const play=()=>new Round('vaeli',1,74,frostSpec)

describe('Frostveil commands',()=>{
  it('uses the original paired draft only for compatible Frostveil rosters',()=>{
    const spec=parseModules(JSON.parse(JSON.stringify(modulesFor(frostSpec))))!
    expect(supportsFrost(spec)).toBe(true)
    expect(supportsFrost({...spec,lanes:1})).toBe(false)
    expect(supportsFrost({...spec,teamSize:3})).toBe(false)
    expect(supportsFrost({...spec,theme:'forest'})).toBe(false)
    expect(supportsFrost(defaultArena())).toBe(false)
    expect(supportsFrost({...spec,heroes:spec.heroes.slice(1)})).toBe(false)
  })
  it('takes the last move, respects pause, stops chasing after a blink, and enforces the ultimate gate',()=>{
    const game=play(),me=game.me
    const start=point(me)
    game.order({x:55,y:800});game.order({x:565,y:915})
    expect(game.queue).toHaveLength(1)
    game.panel='pause';game.advance()
    expect(game.state.tick).toBe(0)
    game.panel='';game.advance()
    expect(me.x).toBeGreaterThan(start.x)
    game.skill(3)
    expect(game.aim).toBe(-1)
    game.skill(2)
    expect(game.aim).toBe(2)
    game.order({x:123,y:830});game.advance()
    expect(me.cooldowns[2]).toBeGreaterThan(0)
    expect(me.goal).toBeNull()
    expect(me.target).toBe(-1)
    expect(me.y).toBe(830)
    const after=point(me)
    game.advance()
    expect(point(me)).toEqual(after)
  })
  it('allows an aimed enemy cast in vision, then rejects the cooldown',()=>{
    const game=play(),me=game.me
    const enemy=game.state.units[5]
    Object.assign(enemy,{x:me.x+84,y:me.y,stun:20})
    game.advance()
    const t=game.view.units.find(v=>v.id===5)!
    expect(t).toBeDefined()
    game.skill(0)
    game.order(point(t),t)
    game.advance()
    expect(me.cooldowns[0]).toBeGreaterThan(0)
    expect(me.windup?.kind).toBe('bolt')
    game.skill(0)
    expect(game.aim).toBe(-1)
    for(let tick=0;tick<6;tick++)game.advance()
    expect(game.view.effects.some(e=>e.kind==='bolt'&&sq(e,enemy)<1)).toBe(true)
    expect(enemy.hp).toBeLessThan(enemy.maxHp)
  })
  it('advances all three lanes, engages foes, and yields to a manual movement order',()=>{
    for(const lane of [0,1,2]){
      const game=new Round('vaeli',lane,45,frostSpec)
      const start=point(game.me)
      game.pushLane()
      for(let i=0;i<230&&game.me.target<0;i++)game.advance()
      expect(sq(start,game.me)).toBeGreaterThan(200**2)
      expect(game.me.target).toBeGreaterThan(4)
      game.order(start)
      expect(game.pushing).toBe(false)
    }
  })
  it('buffers a fast second spell until release and records the tick it actually fires',()=>{
    const g=play()
    const p={x:160,y:855}
    g.skill(1);g.order(p);g.advance()
    g.skill(2);g.order(p);g.advance()
    expect(g.me.windup?.kind).toBe('frost')
    expect(g.me.cooldowns[2]).toBe(0)
    g.advance()
    expect(g.me.cooldowns[2]).toBeGreaterThan(0)
    expect(g.tape.inputs.get(2)?.cast).toBe(2)
  })
  it('runs from spawn to result with nine bots, returning to the lane on respawn',()=>{
    const game=play(),state=game.state
    let resets=0
    while(state.winner===null&&state.tick<6000){
      if(game.me.hp>0&&!game.pushing&&!game.me.stun){game.pushLane();resets++}
      game.advance()
    }
    expect(resets).toBeGreaterThan(0)
    expect(game.me.level).toBeGreaterThan(1)
    expect(state.winner).not.toBeNull()
    const tick=state.tick
    game.advance()
    expect(state.tick).toBe(tick)
  },20000)
})
