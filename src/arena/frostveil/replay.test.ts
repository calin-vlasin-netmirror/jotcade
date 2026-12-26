import {afterEach,describe,expect,it,vi} from 'vitest'
import {HZ} from '../types'
import {bases,point} from '../world'
import {climate,elevation,graphics,presets,qualityLevels,remember} from './climate'
import {Round,clock} from './round'
import {frostSpec} from './spec'

// A real match opening with multiple transactions on either side of a tick.
// Only completed orders should make it onto the tape.
function opening(){
  const match=new Round('vaeli',1,74,frostSpec)
  expect(match.trade('damage-1')).toBe(true)
  expect(match.trade(0)).toBe(true)
  expect(match.trade('hp-1')).toBe(true)
  expect(match.trade('damage-10')).toBe(false)
  const move={x:130,y:890}
  match.order(move)
  match.advance()
  move.x=700
  expect(match.tape.inputs.get(0)?.move?.x).toBe(130)
  expect(match.trade(0)).toBe(true)
  expect(match.trade('damage-2')).toBe(true)
  expect(match.tape.trades.get(0)).toEqual(['damage-1',0,'hp-1'])
  expect(match.tape.trades.get(1)).toEqual([0,'damage-2'])
  match.skill(2)
  match.order({x:180,y:820})
  match.advance()
  expect(match.me.cooldowns[2]).toBeGreaterThan(0)
  match.pushLane()
  match.advance()
  expect(match.tape.inputs.get(2)?.move).toBeDefined()
  return match
}

describe('Frostveil match replays',()=>{
  it('replays pre-tick trades, pauses, ignores player input, stops at the tape end and restarts',()=>{
    const live=opening(),recording=structuredClone(live.tape)
    const watch=live.replay()
    expect(watch.me.items).toEqual(['hp-1'])
    expect(watch.trade(0)).toBe(false)
    expect(watch.trade('damage-1')).toBe(false)
    watch.pushLane()
    watch.skill(1)
    watch.order({x:75,y:760})
    watch.issue({buy:'mana-1'})
    expect(watch.pushing).toBe(false)
    expect(watch.aim).toBe(-1)
    expect(watch.queue).toEqual([])
    watch.panel='pause'
    watch.advance()
    expect(watch.state.tick).toBe(0)
    watch.panel=''
    watch.advance()
    expect(watch.me.items).toEqual(['damage-2'])
    expect(watch.me.gold).toBe(live.me.gold)
    watch.advance()
    watch.advance()
    expect(watch.ended).toBe(true)
    expect(watch.state.winner).toBeNull()
    watch.advance()
    expect(watch.state).toEqual(live.state)
    const again=watch.replay()
    expect(again.source).toBe(live)
    expect(again.state.tick).toBe(0)
    for(let i=0;i<live.state.tick;i++)again.advance()
    expect(again.state).toEqual(live.state)
    expect(live.tape).toEqual(recording)
  })

  it('reproduces a whole match with nine bots, assisted lane attacks, spells and purchases',()=>{
    const match=opening()
    expect(match.state.units.filter(u=>u.kind==='hero'&&u.bot)).toHaveLength(9)
    const limit=match.state.spec.minutes*60*HZ
    while(match.state.winner===null&&match.state.tick<limit){
      const me=match.me
      if(me.hp>0&&!me.stun){
        if(!match.pushing)match.pushLane()
        if(me.target>=0&&!me.cooldowns[1]&&!me.windup&&me.mana>=match.hero.abilities[1].mana){
          const t=match.view.units.find(v=>v.id===me.target&&v.hp>0&&v.kind==='hero')
          if(t){match.skill(1);match.order(point(t))}
        }
      }
      match.advance()
    }
    const commands=[...match.tape.inputs.values()]
    expect(commands.some(c=>c.target!==undefined)).toBe(true)
    expect(commands.some(c=>c.cast===1)).toBe(true)
    expect(match.state.winner).not.toBeNull()
    const watch=match.replay()
    for(let i=0;i<match.state.tick;i++)watch.advance()
    expect(watch.ended).toBe(true)
    expect(watch.paused).toBe(true)
    expect(watch.state).toEqual(match.state)
    expect(watch.feed).toEqual(match.feed)
    expect(watch.tape.inputs.size).toBe(0)
    expect(watch.tape.trades.size).toBe(0)
  },25000)
})

describe('Frostveil presentation settings',()=>{
  afterEach(()=>vi.unstubAllGlobals())
  it('uses distinct render budgets, defaults to Medium for touch and honors a saved choice',()=>{
    let value:string|null='unsupported-quality'
    vi.stubGlobal('localStorage',{getItem:()=>value,setItem:(_key:string,v:string)=>{value=v}})
    vi.stubGlobal('matchMedia',()=>({matches:true}))
    expect(graphics()).toBe('Medium')
    let previous=0
    for(const name of qualityLevels){
      remember(name)
      expect(graphics()).toBe(name)
      expect(presets[name].pixels).toBeGreaterThan(previous)
      previous=presets[name].pixels
    }
    expect(presets.Low.shadow).toBe(0)
    expect(presets.Ultra.post).toBeGreaterThan(presets.High.post)
    vi.stubGlobal('localStorage',{getItem(){throw new Error('Unavailable')},setItem(){throw new Error('Unavailable')}})
    expect(()=>remember('Low')).not.toThrow()
    expect(qualityLevels).toContain(graphics())
  })
  it('keeps time, weather and daylight tied to the recorded tick and seed',()=>{
    expect(clock(119*HZ+9)).toBe('01:59')
    expect(clock(120*HZ)).toBe('02:00')
    const samples=Array.from({length:169},(_,i)=>climate(i*HZ,74))
    expect(samples.at(-1)?.day).toBeCloseTo(samples[0].day)
    expect(samples[84].day+samples[0].day).toBeCloseTo(1)
    expect(samples.some(v=>v.storm>.95)).toBe(true)
    expect(samples.some(v=>v.storm<.05)).toBe(true)
    expect(samples.some((v,i)=>v.storm!==climate(i*HZ,12).storm)).toBe(true)
    expect(samples.every((v,i)=>v.wind>0&&v.wind===climate(i*HZ,74).wind)).toBe(true)
  })
  it('mirrors both keeps, riverbed and banks across the battlefield',()=>{
    const river=elevation(500,500)
    for(const base of bases)expect(elevation(base.x,base.y)).toBeGreaterThan(river+20)
    for(let x=0;x<=1000;x+=50){
      expect(elevation(x,x)).toBe(river)
      for(let z=0;z<=1000;z+=50)
        expect(elevation(x,z)).toBeCloseTo(elevation(1000-x,1000-z))
    }
  })
})
