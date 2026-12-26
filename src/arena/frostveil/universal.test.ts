import {describe,expect,it} from 'vitest'
import {defaultArena,validArena} from '../spec'
import {heroes} from '../catalog'
import {type ArenaSpec,type Hero,HZ} from '../types'
import {parseModules,modulesFor} from '../studio/modules'
import {preferredLane,draftFrost} from './spec'
import {Round} from './round'
import {battleCues,snapshot,type Cue} from './cues'

const ember:Hero={...heroes[0],id:'sol',name:'Sol',appearance:'dragon'}
const clock:Hero={...heroes[1],id:'axis',name:'Axis',appearance:'automaton'}
const arena:ArenaSpec={...defaultArena(),teamSize:4,lanes:2,theme:'volcanic',timeOfDay:'dusk',weather:'rain',
  customHeroes:[ember,clock],heroes:['sol','axis',...heroes.map(h=>h.id)],startingGold:1000,minutes:5}
describe('Studio 3D battles',()=>{
  it('keeps the chosen hero, lane and symmetrical teams for all 15 layouts',()=>{
    for(const teamSize of [1,2,3,4,5] as const)for(const lanes of [1,2,3] as const){
      const spec={...arena,lanes,teamSize,theme:(['ice','neon','forest','desert','volcanic'] as const)[teamSize-1]}
      expect(validArena(spec)).toBe(true)
      expect(preferredLane(spec,'support')).toBeLessThan(lanes)
      const state=draftFrost('axis',lanes-1,12,spec)
      expect(state.advanced).toBeDefined()
      expect(state.paths).toHaveLength(lanes)
      expect(state.units.filter(u=>u.kind==='tower')).toHaveLength(2*lanes)
      const roster=state.units.filter(u=>u.kind==='hero')
      expect(roster[0]).toMatchObject({hero:'axis',bot:false,lane:lanes-1})
      expect(roster.filter(h=>h.bot)).toHaveLength(2*teamSize-1)
      expect(new Set(roster.map(u=>u.hero)).size).toBe(2*teamSize)
      expect(roster.slice(teamSize).map(h=>h.lane)).toEqual(roster.slice(0,teamSize).map(h=>h.lane))
      expect(roster.every(h=>h.lane>=0&&h.lane<lanes)).toBe(true)
    }
  })
  it('can play a single hero roster with bots and a repeated hero on both sides',()=>{
    const game=new Round('sol',1,8,{...arena,heroes:['sol']})
    const events:Cue[]=[]
    const before=snapshot(game.view,game.me)
    game.advance()
    battleCues(before,game,kind=>events.push(kind))
    expect(events).not.toContain('welcome')
    expect(game.lanes).toEqual(['Top','Bottom'])
    expect(game.state.units.filter(u=>u.hero==='sol')).toHaveLength(8)
    for(let i=0;i<120;i++)game.advance()
    expect(game.state.units.filter(u=>u.bot&&u.kind==='hero').some(u=>u.x>200&&u.x<800)).toBe(true)
  })
  it('plays through to the result and reconstructs a generated match from commands',()=>{
    const game=new Round('sol',0,701,arena)
    expect(game.trade('armor-1')).toBe(true)
    game.pushLane()
    for(let i=0;game.state.winner===null&&i<=arena.minutes*60*HZ;i++)game.advance()
    expect(game.state.winner).not.toBeNull()
    const replay=game.replay()
    for(let i=0;i<game.state.tick;i++)replay.advance()
    expect(replay.ended).toBe(true)
    expect(replay.state).toEqual(game.state)
  },20000)
  it('persists the world and custom rigs, rejects unknown options and accepts old modules',()=>{
    for(const spec of [defaultArena(),arena])expect(parseModules(JSON.parse(JSON.stringify(modulesFor(spec))))).toEqual(spec)
    for(const patch of [{weather:'haze'},{timeOfDay:'midnight'},{lanes:4},{teamSize:6},{teamSize:0},
      {customHeroes:[{...ember,appearance:'file://rig'},clock]}])expect(validArena({...arena,...patch})).toBe(false)
  })
})
