import {afterEach,expect,it,vi} from 'vitest'
import {mazeAdventure} from '../game3d/adventure'
import {fromBunker} from './project'
import {createCreative} from './physics'
import {creativeSound} from './sound'

afterEach(()=>{vi.unstubAllGlobals()})

it('plays battle music on simulated beats and stops scheduling voices on stop, mute or game over',()=>{
  const start=vi.fn()
  const param={setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}}
  vi.stubGlobal('AudioContext',class {
    state='running'
    currentTime=0
    createOscillator(){return {frequency:param,connect(){},start,stop(){}}}
    createGain(){return {gain:param,connect(){}}}
    async close(){}
  })
  const project=fromBunker(mazeAdventure())
  project.scripts=[{id:'mission',source:'on start -> music battle\non second if seconds == 1 -> music stop\non jump -> win'}]
  const game=createCreative(project)
  const sound=creativeSound('no-effects')
  sound.unlock()
  function advance(count:number){
    const prior={...game.state}
    for(let i=0;i<count;i++)game.step()
    sound.update(game.state,prior)
  }
  advance(1)
  expect(start).toHaveBeenCalled()
  start.mockClear()
  advance(1) // Same beat.
  expect(start).not.toHaveBeenCalled()
  advance(4)
  expect(start).toHaveBeenCalled()
  start.mockClear()
  sound.level(0)
  advance(6)
  sound.level(1)
  advance(18) // First second triggers music stop.
  expect(game.state.music).toBeUndefined()
  advance(6)
  sound.update({...game.state,tick:42,status:'won',music:'battle'},game.state)
  expect(start).not.toHaveBeenCalled()
  sound.close()
})
