import {describe,it,expect,afterEach,vi} from 'vitest'
import {PerspectiveCamera,OrthographicCamera,Vector3} from 'three'
import {filmSizes} from './film'
import {FilmBudget} from './cinematic'
import {shiftLens,offsets} from './temporal'
import {graphicsLevel,graphicsPreference,observeGraphics,setGraphicsLevel} from './preferences'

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
