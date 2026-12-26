import {afterEach,expect,it,vi} from 'vitest'
import {adaptiveEnabled,observeResolution,resolutionControl,setAdaptiveResolution} from './resolution'

afterEach(()=>{setAdaptiveResolution(true);vi.unstubAllGlobals()})

function fixture(max=840,min=560,shadows=false){
  const control=resolutionControl(max,min,shadows)
  let now=0
  control.sample(now)
  function advance(step:number,count:number){
    let changes=0
    for(let i=0;i<count;i++)if(control.sample(now+=step))changes++
    return changes
  }
  return {control,advance}
}

it('resists isolated stalls, tab returns and 30 Hz worker jitter',()=>{
  const {control,advance}=fixture()
  for(let i=0;i<120;i++){advance(16,1);advance(50,1)}
  advance(50,15)
  advance(2000,1)
  advance(50,12)
  advance(33,60)
  expect(control.width).toBe(840)
})

it('steps down to the device floor, holds the neutral range and recovers one step at a time',()=>{
  const {control,advance}=fixture()
  expect(advance(50,19)).toBe(0)
  expect(advance(50,1)).toBe(1)
  expect(control.width).toBe(630)
  expect(advance(50,100)).toBe(1)
  expect(control.width).toBe(560)
  expect(advance(38,240)).toBe(0)
  expect(advance(20,150)).toBe(0)
  expect(advance(20,75)).toBe(1)
  expect(control.width).toBe(630)
  expect(advance(20,225)).toBe(1)
  expect(control.width).toBe(840)
})

it('delays repeated failed quality increases',()=>{
  const {control,advance}=fixture()
  advance(50,20)
  advance(20,201)
  expect(control.width).toBe(840)
  advance(50,21)
  expect(control.width).toBe(630)
  expect(advance(20,250)).toBe(0)
  expect(advance(20,151)).toBe(1)
})

it('drops Free 3D shadows last and restores them before resolution',()=>{
  const {control,advance}=fixture(720,576,true)
  advance(50,20)
  expect(control.width).toBe(576)
  expect(control.shadows).toBe(true)
  advance(50,21)
  expect(control.shadows).toBe(false)
  advance(20,201)
  expect(control.shadows).toBe(true)
  expect(control.width).toBe(576)
  control.resize(390)
  advance(50,60)
  expect(control.width).toBe(390)
  expect(control.shadows).toBe(false)
})

it('restores defaults on opt-out and keeps adapting after reset without reading storage per frame',()=>{
  const store={setItem:vi.fn(),getItem:vi.fn()}
  vi.stubGlobal('localStorage',store)
  const listener=vi.fn(),stop=observeResolution(listener)
  const {control,advance}=fixture(720,576,true)
  advance(50,60)
  setAdaptiveResolution(false)
  expect(adaptiveEnabled()).toBe(false)
  expect(advance(50,120)).toBe(1)
  expect(control.shadows).toBe(true)
  expect(control.width).toBe(720)
  stop()
  setAdaptiveResolution(true)
  advance(50,60)
  expect(control.shadows).toBe(false)
  expect(listener).toHaveBeenCalledOnce()
  expect(store.setItem).toHaveBeenCalledTimes(2)
  expect(store.getItem).not.toHaveBeenCalled()
})
