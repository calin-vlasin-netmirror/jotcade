import {describe,expect,it} from 'vitest'
import {readComposition} from '../../../server/creativeComposition'
import {verifyWorld} from '../../game2d/resume'
import {encode} from '../tape'
import {inputs,runInteractions} from '../interactions'
import {checkProject,creativeWorld} from '../project'
import {maxDrawCommands} from './api'
import {controlGuide,movement,pointer} from './controlGuide'
import {createFree} from './game'
import {pearlbound} from './pearlbound'

type Dive=ReturnType<typeof createFree>
function state(g:Dive){
  const {rows}=g.snapshot()
  const root=rows[0] as Record<string,number>
  const bag=rows[(rows[0] as Record<string,[number]>).bag[0]]
  return {root,bag}
}
function run(g:Dive,actions:string,draw?:()=>void){
  let tape=''
  for(const {bits,duration} of inputs(actions)!){
    for(let n=0;n<duration&&g.state.status==='running';n++){
      g.step(bits)
      tape+=encode(bits)
      draw?.()
    }
  }
  return tape
}
const panLeft='left+up 8;left 36;down 31;right 42'
const rightBank='right+down 7;right 37;down 31;left 42;up 39'
const keyboard=panLeft+';up 39;'+rightBank
const status=(g:Dive)=>g.frame().commands.filter(c=>c.op==='text').map(c=>c.args[0]).join(' ')

describe('Pearlbound',()=>{
  it('round trips as a self-contained 2D composition with four replayable checks',()=>{
    const project=JSON.parse(JSON.stringify(pearlbound))
    expect(checkProject(project)).toEqual([])
    const graph=readComposition(project)!
    expect(graph.systems.map(s=>s.id)).toEqual(['course','boost','tide','bloom','strand','landing','surfacing'])
    expect(graph.tests).toHaveLength(4)
    const results=runInteractions(project,graph.tests)
    expect(results.filter(t=>!t.passed)).toEqual([])
    expect(results.at(-1)).toMatchObject({field:'won',ticks:326})
    const controls=controlGuide(project)
    expect(controls.mask).toBe(movement|pointer|16)
    expect(controls.names.get(16)).toBe('Boost')
    const cmds=createFree(project).frame().commands
    expect(cmds[0]).toEqual({op:'backdrop',args:['reef']})
    const art=cmds.filter(c=>c.op==='sprite').map(c=>c.args[0])
    expect(art).toEqual(expect.arrayContaining(['fish','diver','coral']))
  })
  it('waits for actual movement and drains exactly one air tick per update',()=>{
    const g=createFree(pearlbound)
    run(g,'wait 500;a;wait 95;tap 850 492')
    expect(state(g).root).toMatchObject({dive:0,air:900,active:false})
    run(g,'down 450;wait 149')
    run(g,'wait 300')
    expect(state(g).root).toMatchObject({dive:899,air:1})
    expect(g.state.status).toBe('running')
    g.step()
    expect(g.state.status).toBe('lost')
    expect(status(g)).toContain('Out of air')
    expect(g.takeCue()).toBe('alarm')
  })
  it('gives the three-pearl delivery bonus once, refills air, and never takes a fourth pearl aboard',()=>{
    const g=createFree(pearlbound)
    run(g,panLeft)
    expect(state(g).bag).toEqual({slot:0,pearl:3})
    expect(g.state.score).toBe(150)
    run(g,'tap 744 389;wait 50')
    expect(state(g).bag).toEqual({slot:0,pearl:3})
    expect(status(g)).toContain('Full chain')
    const before=state(g).root.air
    run(g,'tap 480 107;wait 64')
    expect(state(g).bag).toEqual({slot:3,pearl:0})
    expect(state(g).root.home).toBe(3)
    expect(state(g).root.air).toBeGreaterThan(before)
    expect(g.state.score).toBe(900)
    run(g,'wait 30')
    expect(g.state.score).toBe(900)
    run(g,'tap 744 389;wait 64')
    expect(state(g).bag).toEqual({slot:2,pearl:1})
    expect(g.state.score).toBe(950)
  })
  it('loses 4s to a sting, or earns a crossing bonus with boost and cannot repeat it during recharge',()=>{
    const hit=createFree(pearlbound)
    run(hit,'left 18')
    expect(state(hit).root.air).toBe(900-18-120)
    expect(hit.takeCue()).toBe('hit')
    const safe=createFree(pearlbound)
    run(safe,'left+a 18')
    expect(state(safe).root.air).toBe(900-18)
    expect(safe.takeCue()).toBe('glass')
    expect(safe.state.score).toBe(60)
    run(safe,'wait;a')
    expect(state(safe).root.rush).toBe(25)
    run(safe,'wait 52;tap 830 484')
    expect(state(safe).root.rush).toBe(97)
  })
  it('lets keyboard steering take over from a tap, and the on-canvas boost does not move the tap target',()=>{
    const g=createFree(pearlbound)
    run(g,'tap 160 148;tap 857 487')
    expect(state(g).root).toMatchObject({tx:160,ty:155,auto:true,rush:27})
    run(g,'right 12')
    expect(state(g).root.auto).toBe(false)
    expect(state(g).root.x).toBeGreaterThan(480)
  })
  it('continues a mid-swim save byte-for-byte and verifies the winning tape independently',()=>{
    const original=createFree(pearlbound)
    const input=run(original,'tap 160 155;wait 48;tap 216 389;wait 14')
    const resumed=createFree(pearlbound,input,JSON.parse(JSON.stringify(original.snapshot())))
    expect(resumed.frame()).toEqual(original.frame())
    const rest='wait 26;tap 480 401;wait 42;tap 480 100;wait 48;tap 744 389;wait 59;tap 800 155;wait 40;tap 480 100;wait 51'
    run(original,rest)
    const tape=input+run(resumed,rest)
    expect(resumed.frame()).toEqual(original.frame())
    expect(resumed.state.status).toBe('won')
    const replay=verifyWorld(creativeWorld(pearlbound),{schema:2,config:'reef',tick:resumed.state.tick,tape},'reef')
    expect(replay?.result).toEqual(resumed.state)
  })
  it('finishes on keyboard without boosts, below command and interpreter ceilings on every frame',()=>{
    const g=createFree(pearlbound)
    let peak=0,ops=0
    run(g,keyboard,()=>{
      peak=Math.max(peak,g.frame().commands.length)
      ops=Math.max(ops,g.drawCost())
    })
    expect(peak).toBeLessThan(maxDrawCommands-40)
    expect(ops).toBeLessThan(20000)
    expect(g.state).toMatchObject({tick:302,status:'won',score:1779})
    expect(g.takeCue()).toBe('win')
    expect(status(g)).toContain('All pearls safely aboard')
    const delayed=createFree(pearlbound)
    run(delayed,'wait 500')
    run(delayed,keyboard)
    expect(delayed.state.score).toBe(g.state.score)
  })
})
