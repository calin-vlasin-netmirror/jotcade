import {describe,expect,it} from 'vitest'
import * as T from 'three'
import {FrameBudget} from './frameBudget'
import {elevation} from './climate'
import {defaultArena} from '../spec'
import {createArena} from '../units'
import {spellFx} from './spellfx'
import type {Effect} from '../types'

describe('3D arena renderer',()=>{
  it('reports frame windows, drops resolution under sustained load, and returns gradually',()=>{
    const tracker=new FrameBudget('High',false)
    let at=50
    tracker.sample(at)
    const advance=(frames:number,ms:number)=>{for(let i=0;i<frames;i++)tracker.sample(at+=ms)}
    advance(5,100)
    expect(tracker.frameMs).toBe(100)
    expect(tracker.p95Ms).toBe(100)
    expect(tracker.fps).toBe(10)
    expect(tracker.scale).toBe(1)
    advance(35,100)
    expect(tracker.limited).toBe(true)
    expect(tracker.scale).toBe(.55)
    expect(tracker.shadowStride).toBe(3)
    tracker.idle()
    tracker.sample(at+=5000)
    advance(62,16)
    expect(tracker.limited).toBe(true)
    expect(tracker.fps).toBeCloseTo(62.5)
    advance(1100,16)
    expect(tracker.scale).toBe(1)
    expect(tracker.shadowStride).toBe(1)
  })
  it('handles persistent missed refreshes even with a healthy average, ignoring isolated stalls',()=>{
    const budget=new FrameBudget('High',false)
    let at=10
    budget.sample(at)
    const frames=(n:number,longEvery:number)=>{
      for(let i=1;i<=n;i++)budget.sample(at+=i%longEvery===0?34:17)
    }
    frames(220,24)
    expect(budget.scale).toBe(1)
    frames(60,8)
    expect(budget.scale).toBe(1)
    frames(75,8)
    expect(budget.fps).toBeGreaterThan(50)
    expect(budget.p95Ms).toBe(34)
    expect(budget.scale).toBe(.86)
    frames(268,1000)
    expect(budget.scale).toBe(1)
  })
  it('does not oscillate between near and far rigs when zoom moves slightly',()=>{
    const tracker=new FrameBudget('Medium',true)
    expect(tracker.target).toBe(30)
    expect(tracker.distant(34)).toBe(true)
    expect(tracker.distant(39,true)).toBe(true)
    expect(tracker.distant(39,false)).toBe(false)
    expect(tracker.distant(55,true)).toBe(false)
  })
  it('retains river height and mirrored ground across landscape presets',()=>{
    const spec=defaultArena()
    const heights=new Set<number>()
    for(const landscape of ['crossing','highlands','delta','valley'] as const){
      spec.art={landscape,style:'cinematic',palette:'#eaeaff',settlement:'citadel',wildlife:true,intensity:60}
      heights.add(elevation(427,683,spec))
      for(let x=0;x<=1000;x+=16){
        expect(elevation(x,x,spec)).toBe(elevation(x,x))
        expect(elevation(x,720,spec)).toBeCloseTo(elevation(280,1000-x,spec))
      }
    }
    expect(heights.size).toBe(4)
  })
  it('bounds impact and debris batches, fades scorch marks, and leaves no scene objects',()=>{
    const s=createArena(defaultArena(),101)
    const scene=new T.Scene()
    const fx=spellFx(scene)
    const mark=scene.getObjectByName('Terrain impacts') as T.InstancedMesh
    const shards=scene.getObjectByName('Frostveil spell shards') as T.InstancedMesh
    const meteor:Effect={x:400,y:410,from:{x:390,y:410},kind:'meteor',team:0,radius:33,ttl:6}
    s.effects=[meteor]
    fx.show(s,0,{x:20,y:40},80)
    expect(mark.visible).toBe(false)
    s.effects=Array.from({length:700},(_,i)=>({...meteor,x:400+(i%30)}))
    fx.show(s,.5,meteor)
    expect(mark.count).toBe(128)
    expect(shards.count).toBeGreaterThan(0)
    expect(shards.count).toBeLessThanOrEqual(512)
    s.tick=1
    fx.show(s,.3,meteor)
    expect(fx.shake().x).not.toBe(0)
    s.tick=7
    s.effects=[]
    fx.show(s,0,meteor)
    expect(mark.visible).toBe(true)
    expect(shards.visible).toBe(false)
    s.tick=40
    fx.show(s,0,meteor)
    expect(mark.visible).toBe(false)
    fx.dispose()
    expect(scene.children).toHaveLength(0)
  })
})
