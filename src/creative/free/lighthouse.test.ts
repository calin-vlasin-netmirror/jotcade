import {describe,expect,it} from 'vitest'
import {readComposition} from '../../../server/creativeComposition'
import {verifyWorld} from '../../game2d/resume'
import {inputs,runInteractions} from '../interactions'
import {checkProject,creativeWorld} from '../project'
import {encode} from '../tape'
import {maxDrawCommands} from './api'
import {controlGuide,movement,pointer} from './controlGuide'
import {createFree,packFree} from './game'
import {lighthouse,northlight,timeLimits,standardFlight,recharges,validFlight} from './lighthouse'

type Game=ReturnType<typeof createFree>
function values(g:Game){
  const {rows}=g.snapshot()
  const root=rows[0] as Record<string,number>
  const bag=rows[(rows[0] as Record<string,[number]>).bag[0]]
  return {root,bag}
}
function travel(g:Game,actions:string){
  let tape=''
  for(const {duration,bits} of inputs(actions)!){
    for(let n=0;n<duration&&g.state.status==='running';n++){
      g.step(bits)
      tape+=encode(bits)
    }
  }
  return tape
}
const message=(g:Game)=>g.frame().commands.filter(c=>c.op==='text').map(c=>c.args[0]).join(' ')

describe('Northlight Keeper',()=>{
  it('accepts only offered settings and never treats a shared option as a script',()=>{
    for(const option of [{theme:"');win();("},{paint:'constructor'},{duration:0},{duration:'60'},{recharge:-1}]){
      expect(validFlight({...standardFlight,...option})).toBe(false)
      expect(()=>northlight({...standardFlight,...option} as typeof standardFlight)).toThrow()
    }
    expect(northlight(standardFlight)).toEqual(lighthouse)
  })
  it.each(timeLimits)('applies the %ss preset to the opening frame, deadline and editable project',duration=>{
    const p=northlight({...standardFlight,theme:'dunes',paint:'Rose',duration})
    expect(checkProject(p)).toEqual([])
    const g=createFree(p)
    expect(g.frame().commands[0]).toEqual({op:'backdrop',args:['dunes']})
    expect(g.frame().commands.some(c=>c.args.includes('#ff5483'))).toBe(true)
    expect(message(g)).toContain(duration===90?'1:30':duration===60?'1:00':'0:'+duration)
    travel(g,'right')
    for(let n=0;n<duration*30-1;n++)g.step()
    expect(g.state.status).toBe('running')
    g.step()
    expect(g.state.status).toBe('lost')
  })
  it.each(recharges)('blocks activation until the exact %ss cooldown',recharge=>{
    const g=createFree(northlight({...standardFlight,recharge}))
    travel(g,'a;wait '+(recharge*30-3)+';a')
    expect(values(g).root.ward).toBe(43)
    travel(g,'wait;a')
    expect(values(g).root.ward).toBe(43+recharge*30)
  })
  it('loads as an editable Creative composition, with replayable checks and the actual controls',()=>{
    const exported=JSON.parse(JSON.stringify(lighthouse))
    expect(checkProject(exported)).toEqual([])
    const graph=readComposition(exported)!
    expect(graph.systems.map(s=>s.id)).toEqual(['helm','ward','squalls','salvage','beacon','rescue'])
    expect(graph.tests).toHaveLength(4)
    const results=runInteractions(exported,graph.tests)
    expect(results.filter(test=>!test.passed)).toEqual([])
    expect(results.at(-1)).toMatchObject({field:'won',ticks:388})
    const controls=controlGuide(exported)
    expect(controls.mask).toEqual(movement|pointer|16)
    expect(controls.names.get(16)).toBe('Shield')
    const commands=createFree(exported).frame().commands
    expect(commands[0]).toEqual({op:'backdrop',args:['aurora']})
    expect(commands.some(c=>c.material==='water')).toBe(true)
    expect(commands.some(c=>c.material==='ice')).toBe(true)
  })

  it('cannot spend crystals twice or collect a third before unloading',()=>{
    const g=createFree(lighthouse)
    travel(g,'right 42;up 64;down 64;left 84')
    expect(values(g).bag).toEqual({stone:2,slot:0})
    expect(message(g)).toContain('Hold full')
    expect(g.state.score).toBe(100)
    travel(g,'up 29;right 42;wait 10')
    expect(values(g).bag).toEqual({stone:0,slot:2})
    expect(values(g).root.lights).toBe(2)
    expect(g.state.score).toBe(500)
    travel(g,'down 29;right 42')
    expect(values(g).bag).toEqual({stone:0,slot:2})
    expect(g.state.score).toBe(500)
  })

  it('blocks repeated shield activations and rewards one well-timed deflection',()=>{
    const unguarded=createFree(lighthouse)
    travel(unguarded,'left 23')
    expect(values(unguarded).root.hearts).toBe(2)
    expect(unguarded.takeCue()).toBe('hit')
    const guarded=createFree(lighthouse)
    travel(guarded,'left+a 23')
    expect(guarded.takeCue()).toBe('glass')
    expect(values(guarded).root).toMatchObject({hearts:3,deflected:1,ward:43})
    expect(guarded.state.score).toBe(30)
    travel(guarded,'wait;a')
    expect(values(guarded).root.ward).toBe(43)
    expect(message(guarded)).toContain('Shield recharging')
    travel(guarded,'wait 95;a')
    expect(values(guarded).root.ward).toBe(163)
  })

  it('waits for flight, counts down exactly one minute and ends sooner after three hits',()=>{
    const g=createFree(lighthouse)
    travel(g,'wait 180')
    expect(values(g).root).toMatchObject({hearts:3,remaining:1800,flying:false})
    g.step(packFree(2))
    for(let n=0;n<1799;n++)g.step()
    expect(values(g).root.remaining).toBe(1)
    expect(g.state.status).toBe('running')
    g.step()
    expect(g.state.status).toBe('lost')
    expect(message(g)).toContain('Night fell')
    const crash=createFree(lighthouse)
    travel(crash,'right 19;up 35;wait 160')
    expect(crash.state.status).toBe('lost')
    expect(values(crash).root.hearts).toBe(0)
    expect(message(crash)).toContain('lost in the storm')
  })

  it('flies around the tower on touch, accepts a shield tap en route and yields to steering',()=>{
    const g=createFree(lighthouse)
    travel(g,'tap 719 165;wait 80;tap 240 165;wait 8;tap 860 490')
    expect(values(g).root).toMatchObject({autopilot:true,tx:-6.9,hearts:3})
    expect(g.takeCue()).toBe('spark')
    for(let n=0;n<169;n++){
      g.step()
      const {x,z}=values(g).root
      expect(Math.abs(x)>=2.45||z>=-.55).toBe(true)
    }
    expect(values(g).root).toMatchObject({autopilot:false,lights:1})
    expect(values(g).bag).toEqual({stone:1,slot:1})
    travel(g,'tap 480 230;wait 4;right')
    expect(values(g).root.autopilot).toBe(false)
  })

  it('wins with taps alone, even after saving and resuming mid-flight',()=>{
    const g=createFree(lighthouse)
    const before=travel(g,'tap 775 396;wait 46;tap 719 165;wait 70;tap 482 274;wait 10')
    const save=g.snapshot()
    const resumed=createFree(lighthouse,before,save)
    expect(resumed.frame()).toEqual(g.frame())
    const secondTrip='wait 60;tap 240 165;wait 70;tap 185 390;wait 70;tap 479 267;wait 90'
    const tape=before+travel(resumed,secondTrip)
    travel(g,secondTrip)
    expect(resumed.state).toEqual(g.state)
    expect(g.state.status).toBe('won')
    expect(values(g).root.lights).toBe(4)
    expect(g.takeCue()).toBe('win')
    expect(message(g)).toContain('Beacon lit')
    const replay=verifyWorld(creativeWorld(lighthouse),{schema:2,config:'north',tick:g.state.tick,tape},'north')
    expect(replay?.result).toEqual(g.state)
  })

  it('plays a complete shielded flight inside draw and interpreter budgets',()=>{
    const g=createFree(lighthouse)
    const route=readComposition(lighthouse)!.tests.at(-1)!.actions
    let peak=0,draw=0
    for(const {duration,bits} of inputs(route)!){
      for(let n=0;n<duration&&g.state.status==='running';n++){
        g.step(g.state.tick%120===0?bits|16:bits)
        peak=Math.max(peak,g.frame().commands.length)
        draw=Math.max(draw,g.drawCost())
      }
    }
    expect(peak).toBeLessThan(maxDrawCommands)
    expect(draw).toBeLessThan(40000)
    expect(g.state.status).toBe('won')
    expect(values(g).root.hearts).toBe(3)
  })
})
