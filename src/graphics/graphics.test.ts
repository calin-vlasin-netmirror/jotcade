import {describe,it,expect,afterEach,vi} from 'vitest'
import {PerspectiveCamera,OrthographicCamera,Vector3} from 'three'
import {filmSizes} from './film'
import {FilmBudget} from './cinematic'
import {shiftLens,offsets} from './temporal'
import {graphicsLevel,graphicsPreference,lowerGraphics,observeGraphics,setGraphicsLevel,startLevel} from './preferences'
import {resolutionControl} from '../game3d/resolution'

describe('3D presentation and image quality',()=>{
  afterEach(()=>{setGraphicsLevel('Auto');vi.unstubAllGlobals()})
  it('preserves the projection centre over every subpixel cycle',()=>{
    for(const lens of [new PerspectiveCamera(55,16/9,.01,400),new OrthographicCamera(-300,300,170,-170,1,1800)]){
      const total=new Vector3()
      for(let i=0;i<offsets.length;i++){
        const camera=lens.clone()
        shiftLens(camera,i,1920,1080)
        const at=new Vector3(0,0,-150).project(camera)
        expect(Math.abs(at.x)*960).toBeLessThan(.5)
        expect(Math.abs(at.y)*540).toBeLessThan(.5)
        total.add(at)
        expect(at.unproject(camera).distanceTo(new Vector3(0,0,-150))).toBeLessThan(.00001)
      }
      expect(total.x).toBeCloseTo(0,10);expect(total.y).toBeCloseTo(0,10)
    }
  })
  it('bounds auxiliary buffers at odd, tiny and full sizes',()=>{
    expect(filmSizes(1,1,true)).toEqual({lighting:[1,1],near:[1,1],wide:[1,1]})
    expect(filmSizes(1919,1079,true)).toEqual({lighting:[960,540],near:[480,270],wide:[160,90]})
    expect(filmSizes(1280,720,false).wide).toEqual([160,90])
  })
  it('uses an explicit local preference across games, even when storage is unavailable',()=>{
    vi.stubGlobal('localStorage',{setItem(){throw new Error()}})
    vi.stubGlobal('navigator',{hardwareConcurrency:8})
    expect(graphicsLevel(true)).toBe('Medium')
    expect(graphicsLevel(false)).toBe('High')
    const notify=vi.fn(),off=observeGraphics(notify)
    setGraphicsLevel('Ultra');setGraphicsLevel('Ultra')
    expect(graphicsLevel(true)).toBe('Ultra')
    expect(graphicsPreference()).toBe('Ultra')
    off();setGraphicsLevel('Low')
    expect(notify).toHaveBeenCalledTimes(1)
    expect(graphicsLevel(false)).toBe('Low')
  })
  it('backs off for sustained overload and waits for recovery without penalizing 30 Hz',()=>{
    const budget=new FilmBudget()
    let time=0
    function play(frames:number,dt:number){for(let i=0;i<frames;i++)budget.sample(time+=dt)}
    play(100,1000/30);play(1,5000);play(8,60)
    expect(budget.limited).toBe(false)
    play(60,60)
    expect(budget.limited).toBe(true)
    play(90,17)
    expect(budget.limited).toBe(true)
    play(230,17)
    expect(budget.limited).toBe(false)
  })
})

describe('graphics chosen for the device',()=>{
  afterEach(()=>{setGraphicsLevel('Medium');setGraphicsLevel('Auto');vi.unstubAllGlobals()})
  const device=(cores?:number,memory?:number)=>vi.stubGlobal('navigator',{hardwareConcurrency:cores,deviceMemory:memory})
  it('starts a weak phone low, an ordinary phone at medium and a strong computer high',()=>{
    device(8,2);expect(startLevel(true)).toBe('Low')
    device(8,8);expect(startLevel(true)).toBe('Medium');expect(startLevel(false)).toBe('High')
    device(4,8);expect(startLevel(false)).toBe('Medium')
    device(8,4);expect(startLevel(false)).toBe('Medium')
    // Safari and Firefox do not tell the memory.
    device(6);expect(startLevel(true)).toBe('Medium')
    device();expect(startLevel(false)).toBe('High')
  })
  it('steps down for this visit only, never below low and never against a choice',()=>{
    device(8,8)
    const notify=vi.fn(),off=observeGraphics(notify)
    expect(lowerGraphics(false)).toBe(true);expect(graphicsLevel(false)).toBe('Medium')
    expect(lowerGraphics(false)).toBe(true);expect(graphicsLevel(false)).toBe('Low')
    expect(lowerGraphics(false)).toBe(false)
    expect(notify).toHaveBeenCalledTimes(2)
    setGraphicsLevel('High');expect(lowerGraphics(false)).toBe(false);expect(graphicsLevel(false)).toBe('High')
    setGraphicsLevel('Auto');expect(graphicsLevel(false)).toBe('High')
    off()
  })
  it('asks for simpler graphics only when the smallest picture stays slow',()=>{
    const stuck=vi.fn(),control=resolutionControl(960,576,true,stuck)
    let now=0
    const play=(ms:number,dt:number)=>{for(let t=0;t<ms;t+=dt)control.sample(now+=dt)}
    play(3000,60);expect(stuck).not.toHaveBeenCalled()
    play(9000,60);expect(control.shadows).toBe(false);expect(stuck).toHaveBeenCalled()
    const calls=stuck.mock.calls.length
    play(8000,33);expect(stuck).toHaveBeenCalledTimes(calls)
  })
})
