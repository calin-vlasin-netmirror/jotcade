import {describe,expect,it,vi} from 'vitest'
import {applyProgram} from './creativeProgram'
import {missingName,repairAdvice} from './creativeBindings'
import {createFree,packFree} from '../src/creative/free/game'

const sample={
  result:'project',title:'Signal',objective:'Use Space to send a signal.',memory:'',format:'2d',
  init:['s.energy=3; s.size=10; s.count=energy+2;'],
  update:['if(i.a){score(count);win()}'],
  draw:["circle(10,20,size,'#446699');text('size',50,60,20,'#ffeecc')"],
}
describe('Validated binding repair',()=>{
  it('qualifies initialized fields across files without modifying strings, keys or preexisting qualified reads',()=>{
    const fixed=vi.fn()
    const game=applyProgram(sample,'2d',undefined,'',fixed)
    expect(fixed).toHaveBeenCalledTimes(1)
    expect(game.scripts.map(s=>s.source)).toEqual([
      's.energy=3; s.size=10; s.count=s.energy+2;',
      'if(i.a){score(s.count);win()}',
      "circle(10,20,s.size,'#446699');text('size',50,60,20,'#ffeecc')",
    ])
    const sim=createFree(game)
    sim.step(packFree(16))
    expect(sim.state).toMatchObject({score:5,status:'won'})
  })
  it('rechecks modules and preserves original base scripts',()=>{
    const p=applyProgram({...sample,init:['s.count=5;s.size=10;'],modules:[{id:'send',source:['function send(){score(count);win()}']}],update:['if(i.a)send()']},'2d')
    expect(p.scripts[3].source).toContain('score(s.count)')
    const original=JSON.stringify(p)
    expect(()=>applyProgram({...sample,draw:[],update:[],init:['s.size=2; s.count=unknown;']},'2d',p)).toThrow(/Unknown variable/)
    expect(JSON.stringify(p)).toBe(original)
  })
  it('keeps ambiguous names, early reads, shadowed locals and invalid follow-up code in the corrective path',()=>{
    for(const init of [
      's.size=20;s.count=energy;s.energy=3;',
      's.size=20;s.energy=2;if(true){let energy=0;}s.count=energy;',
      's.size=20;s.energy=3;s.count=energy;s.bad={energy};',
      's.size=20;s.energy=3;s.count=energy;s.bad=1/0;',
      's.size=20;s.count=missing;',
      's.size=20;if(true)s.energy=3;s.count=energy;',
      's.size=20;s.window=4;s.count=window;',
    ])expect(()=>applyProgram({...sample,init:[init]},'2d')).toThrow()
  })
  it('returns targeted static advice without reproducing the generated text',()=>{
    const issue='init.js: Unknown variable demoPrivate'
    expect(missingName(issue)).toBe('demoPrivate')
    expect(repairAdvice(issue)).toContain('s.field')
    expect(repairAdvice(issue)).not.toContain('demoPrivate')
    expect(repairAdvice('Missing object for .hidden')).toContain('indices')
    expect(repairAdvice('Unknown code')).toBe('')
  })
})
