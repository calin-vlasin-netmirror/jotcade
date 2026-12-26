import { afterEach, expect, test, vi } from 'vitest'
import { expandPlatformer } from '../../server/platformer'
import { createWorld, frame, tickWorld } from './rules'
import { WorldAudio, worldCues } from './world-audio'

const spec=expandPlatformer({
  kind:'platformer', title:'Moonlit rescue', heroName:'Giovanni', theme:'garden',
  route:'terraces', seconds:60, goal:'rescue', lives:3, key:'none',
  pickup:'coin', hazard:'gaps', heroColor:'orange',
})

test('a full garden rescue sounds each jump and pickup once and ends on one win cue',()=>{
  const world=createWorld(spec)
  const cues=worldCues(spec)
  const heard:string[]=[]
  for(const ticks of [27,26,27,27,0,-27,-26,-27,-27]){
    for(let i=0;i<37 && world.status==='running';i++){
      const before=frame(world)
      // Hold Action across frames, then attempt a second jump while airborne.
      tickWorld(world,(i<3 || i===7 ? 16 : 0) | (i<Math.abs(ticks) ? (ticks>0?2:1) : 0))
      heard.push(...cues(before,frame(world)))
    }
  }
  expect(heard).toEqual([...Array(8).fill(['jump','pickup']).flat(),'jump','won'])
  expect(frame(world)).toMatchObject({status:'won',score:180})
})

test('a lost life and the end of a failed run have distinct cues',()=>{
  const world=createWorld(spec)
  const cues=worldCues(spec)
  const heard:string[]=[]
  for(let i=0;i<200 && world.status==='running';i++){
    const before=frame(world)
    tickWorld(world,2)
    heard.push(...cues(before,frame(world)))
  }
  expect(heard).toEqual(['damage','damage','lost'])
})

afterEach(()=>{
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('silent games open no device and games remain playable without Web Audio',()=>{
  const open=vi.fn(function(){throw new Error('Audio unavailable')})
  vi.stubGlobal('AudioContext',open)
  new WorldAudio(spec).resume()
  expect(open).not.toHaveBeenCalled()
  const audio=new WorldAudio({...spec,audio:'both'})
  audio.resume()
  audio.change(frame(createWorld(spec)))
  audio.close()
  expect(open).toHaveBeenCalledOnce()
})

test('restored progress is quiet, music loops on the audio clock and stopping releases the device',()=>{
  vi.useFakeTimers()
  let now=0
  const open=vi.fn(),note=vi.fn(),suspend=vi.fn(async()=>{}),close=vi.fn(async()=>{})
  const param={
    setValueAtTime(){}, setTargetAtTime(){}, cancelScheduledValues(){},
    linearRampToValueAtTime(){}, exponentialRampToValueAtTime(){},
  }
  vi.stubGlobal('AudioContext',class {
    constructor(){open()}
    state='running'
    get currentTime(){return now}
    suspend=suspend
    close=close
    createGain(){return {connect(){},gain:param}}
    createOscillator(){return {connect(){},frequency:param,start:note,stop(){}}}
  })
  const scene=frame(createWorld(spec))
  const sound=new WorldAudio({...spec,audio:'music'})
  sound.unlock()
  sound.change({...scene,tick:500,score:60})
  sound.pause()
  expect(note).not.toHaveBeenCalled()
  vi.advanceTimersByTime(150)
  expect(suspend).toHaveBeenCalledOnce()
  sound.resume()
  for(let i=1;i<=640;i++){
    now=i/25
    sound.change({...scene,tick:500+i})
  }
  expect(note.mock.calls.some(([time])=>time===24)).toBe(true)
  const count=note.mock.calls.length
  sound.change({...scene,status:'won'})
  expect(note).toHaveBeenCalledTimes(count)
  vi.advanceTimersByTime(2000)
  expect(open).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})
