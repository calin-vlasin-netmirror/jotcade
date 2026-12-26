import {describe,expect,it} from 'vitest'
import {readComposition} from '../../../server/creativeComposition'
import {inputs,runInteractions,type Interaction} from '../interactions'
import type {CreativeProject} from '../types'
import {createFree,packFree} from './game'
import {lighthouse} from './lighthouse'
import {sourceBudget,sourceSize} from './modules'
import {pearlbound} from './pearlbound'
import {applyDials,readDials} from './tuning'

function game(start:string,play:string,format:'2d'|'3d'='2d'):CreativeProject{
  return {version:1,format,title:'Test pilots',objective:'Collect points.',memory:'Original design',scenes:[],scripts:[
    {id:'init',source:'s.x=0;\n'+start},
    {id:'update',source:'if(i.right)s.x++;\n'+play+'\nscore(s.x);'},
    {id:'draw',source:format==='2d'?"circle(s.x,24,8,'#ffcccc');":"camera(0,4,6,0,0,0,50);sphere(s.x,0,0,1,'#ffcccc');"},
  ]}
}
const keys=(p:CreativeProject)=>readDials(p).map(d=>d.key)
const edits=(values:Record<string,number>)=>new Map(Object.entries(values))

describe('Creative balance controls',()=>{
  it.each([
    {project:pearlbound,dials:['swimSpeed','currentSpeed','boostRechargeTicks','pearlPoints','deliveryPoints'],reward:'pearlPoints'},
    {project:lighthouse,dials:['flightSpeed','heartPoints','deflectionPoints'],reward:'heartPoints'},
  ])('changes real $project.title victory rewards without changing any play checks',({project,dials,reward})=>{
    expect(keys(project)).toEqual(dials)
    const checks=readComposition(project)!.tests
    const route=inputs(checks.find(c=>c.field==='won')!.actions)!
    function play(p:CreativeProject){
      const sim=createFree(p)
      for(const {duration,bits} of route){
        for(let n=0;n<duration&&sim.state.status==='running';n++)sim.step(bits)
      }
      expect(sim.state.status).toBe('won')
      return sim.state
    }
    const base=play(project)
    const dial=readDials(project).find(d=>d.key===reward)!
    const changed=applyDials(project,edits({[reward]:dial.max}))
    expect(readComposition(changed)!.tests).toEqual(checks)
    changed.scripts.slice(1).forEach((f,i)=>expect(f).toBe(project.scripts[i+1]))
    const replay=play(changed)
    expect(replay.tick).toBe(base.tick)
    expect(replay.score).toBeGreaterThan(base.score)
    const reset=applyDials(changed,edits({[reward]:dial.value}))
    expect(reset).toEqual(project)
    expect(play(reset)).toEqual(base)
  })
  it.each(['2d','3d'] as const)('patches only the selected %s literals, then uses them in gameplay',format=>{
    const source=[
      '  // @tune flightSpeed .5 30 .25',
      '// @tune pearlPoints 0 999999 1',
      '// @tune boostTicks 10 100 5',
      "s.note='s.flightSpeed=2.5'; // s.pearlPoints=15",
      's.flightSpeed=2.5; s.pearlPoints=15; s.boostTicks=20;',
      's.tuneUnlisted=5; s.capacity=100;',
    ].join('\r\n')
    const p=game(source,'if (i.a && tick<s.boostTicks) s.x+=s.flightSpeed+s.pearlPoints; if(i.b)s.x+=s.tuneUnlisted+s.capacity;',format)
    const before=structuredClone(p)
    expect(readDials(p)).toEqual([
      {key:'flightSpeed',label:'Flight speed',value:2.5,min:.5,max:30,step:.25,unit:''},
      {key:'pearlPoints',label:'Pearl',value:15,min:0,max:999999,step:1,unit:'pts'},
      {key:'boostTicks',label:'Boost',value:20,min:10,max:100,step:5,unit:'ticks'},
    ])
    const q=applyDials(p,edits({boostTicks:40,flightSpeed:10,pearlPoints:1}))
    expect(q.scripts[0].source).toEqual(before.scripts[0].source.replace(
      's.flightSpeed=2.5; s.pearlPoints=15; s.boostTicks=20;',
      's.flightSpeed=10; s.pearlPoints=1; s.boostTicks=40;'))
    expect(q.scripts[1]).toBe(p.scripts[1])
    expect(q.scripts[2]).toBe(p.scripts[2])
    expect(p).toEqual(before)
    const sim=createFree(q)
    sim.step(packFree(16))
    expect(sim.state.score).toBe(11)
  })
  it('recognizes a starting allowance copied once and read in a called gameplay module',()=>{
    const p=game('// @tune duration 20 60 10\ns.duration=30; s.remaining=s.duration; s.orphan=2;\n// @tune orphan 1 10 1\ns.bad=s.orphan;', 'countdown();')
    p.scripts.push({id:'clock',source:'function countdown(){dec()} function dec(){s.remaining--; if(s.remaining<=0)lose()} function dead(){return s.bad}'})
    expect(keys(p)).toEqual(['duration'])
    const q=applyDials(p,edits({duration:20}))
    expect(q.scripts[3]).toBe(p.scripts[3])
    const sim=createFree(q)
    for(let j=0;j<20;j++)sim.step()
    expect(sim.state.status).toBe('lost')
  })
  it('infers opt-in names and preserves the step when the new value is a whole number',()=>{
    const p=game('s.tuneFireDelayTicks=12; s.tuneMoveSpeed=.0500; s.tuneComboPoints=250; s.capacity=200;',
      'if(tick>s.tuneFireDelayTicks)s.x+=s.tuneMoveSpeed; if(i.a)s.x+=s.tuneComboPoints+s.capacity;')
    expect(readDials(p)).toMatchObject([
      {label:'Fire delay',step:1,unit:'ticks'},
      {label:'Move speed',step:.0001,unit:''},
      {label:'Combo',step:1,unit:'pts'},
    ])
    const q=applyDials(p,edits({tuneMoveSpeed:1}))
    expect(q.scripts[0].source).toContain('s.tuneMoveSpeed=1.0000;')
    expect(readDials(q)[1].step).toBe(.0001)
    expect(readDials(applyDials(q,edits({tuneMoveSpeed:.0001})))[1].value).toBe(.0001)
  })
  it('ignores fake tags and assignments inside strings, comments and other scripts',()=>{
    const p=game("/* // @tune hearts 1 3 1 */\ns.tag='// @tune hearts 1 3 1';\n// s.tuneHidden=3;\ns.hearts=2;",
      '// @tune hearts 1 3 1\ns.x+=s.hearts+s.tuneHidden;')
    expect(readDials(p)).toEqual([])
  })
  it.each(['1 5 0','-1 5 1','3 2 1','0 3 2','0 1000000 1','0 3 .00001','0 3','1 4 1 units','1 8 1\n// @tune tunePower 1 8 1'])(
    'does not widen malformed or inconsistent author ranges (%s)',parts=>{
      expect(readDials(game('// @tune tunePower '+parts+'\ns.tunePower=2;', 's.x+=s.tunePower;'))).toEqual([])
    })
  it.each(['s.tunePower=-1;', 's.tunePower=+2;', 's.tunePower=2*3;', 's.tunePower=1e4;', 's.tunePower=0x2;',
    's.tunePower=.00001;', 's.tunePower=1000000;', 's.tunePower=[1];', 's.tunePower="4";', "s['tunePower']=2;",
    'if(i.left)s.tunePower=3;', 's.tunePower=2; s.tunePower=3;', 's.tunePower=2; if(i.a)s.tunePower++;',
    "s.tunePower=2; s['tunePower']=3;",'s.tunePower=2; const alias=s; alias.tunePower=5;'])(
    'skips ambiguous or nonliteral initialization (%s)',source=>{
      expect(keys(game(source,'s.x+=s.tunePower;'))).toEqual([])
    })
  it.each(['s.tunePower=1;','// s.x+=s.tunePower;', 'function dead(){return s.tunePower}',
    's.x+=s.items[s.tunePower-1];','let a=Array(s.tunePower);', 's.x+=s.tunePower.x;',
    'let s={tunePower:3};score(s.tunePower);'])('requires a gameplay read outside indexing and shadowed state (%s)',update=>{
      const p=game('s.tunePower=2;',update)
      p.scripts[2].source+='circle(s.tunePower,20,8,"#ffffff")'
      expect(readDials(p)).toEqual([])
    })
  it('limits the list in source order, excluding prototype keys, invalid names and hidden controls',()=>{
    const names=['prototype','constructor','__proto__','toString','tunePrototype','<svg>',...Array.from({length:10},(_,i)=>'slot'+i)]
    const p=game(names.map(k=>'// @tune '+k+' 1 3 1\ns.'+(k==='<svg>'?'markup':k)+'=2;').join('\n'),
      's.x+='+names.map(k=>'s.'+(k==='<svg>'?'markup':k)).join('+')+';')
    expect(keys(p)).toEqual(names.slice(6,14))
    expect(()=>applyDials(p,edits({slot8:2}))).toThrow(/changed/)
  })
  it('rejects stale, empty, off-grid, non-numeric and non-finite changes atomically',()=>{
    const p=game('// @tune power .1 .9 .2\ns.power=.3;','if(i.a)s.x+=s.power;')
    expect(readDials(applyDials(p,edits({power:.7})))[0].value).toBe(.7)
    for(const v of [0,.30001,.4,1,NaN,Infinity,'0.3;win()',true])expect(()=>applyDials(p,edits({power:v as number}))).toThrow()
    expect(()=>applyDials(p,edits({power:.7,missed:2}))).toThrow()
    expect(()=>applyDials(p,edits({power:.3}))).toThrow()
    expect(()=>applyDials(p,new Map())).toThrow()
    expect(readDials(p)[0].value).toBe(.3)
  })
  it('requires a valid project after patching, including program and source budgets',()=>{
    const p=game('// @tune duration 1 100 1\ns.duration=25;', 'if(tick===s.duration)lose();')
    expect(()=>applyDials(p,edits({duration:2}))).toThrow(/ends/)
    p.scripts[0].source+=' '.repeat(sourceBudget-sourceSize(p.scripts))
    expect(()=>applyDials(p,edits({duration:100}))).toThrow(/exceeds/)
    p.scripts[0].source+=' '
    expect(readDials(p)).toEqual([])
  })
  it('returns no controls while editing broken syntax or unsupported project types',()=>{
    const p=game('s.tuneSpeed=4;', 's.x+=s.tuneSpeed;')
    expect(readDials({...p,format:undefined})).toEqual([])
    p.scripts[1].source+=' if('
    expect(readDials(p)).toEqual([])
  })
})

function classic(format:'2d'|'3d'='2d'){
  const p=game("s.clock={};\nstartTimer(s.clock,'air',90);\nscore(0);", '',format)
  const tests:Interaction[]=[
    {actions:'a',field:'score',op:'eq',value:30},
    {actions:'a',field:'won',op:'eq',value:1},
    {actions:'wait 90',field:'lost',op:'eq',value:1},
  ]
  const systems=[{id:'finish',label:'Reach the gate',dependsOn:[]}]
  p.scripts[1].source='// @jotcade-composition-v1 '+JSON.stringify({systems,tests})+'\nstep_finish();'
  p.scripts[2].source+="\ntext('Air '+ticksLeft(s.clock,'air'),120,30,16,'#ffffff');text('Score '+score(),400,30,16,'#ffffff');"
  p.scripts.push({id:'finish',source:"function step_finish(){\nif(timerExpired(s.clock,'air')){lose();}\nif(i.pressA){score(30);win();}\n}"})
  return p
}
describe('Conservative controls for older games',()=>{
  it.each(['2d','3d'] as const)('adjusts a %s gameplay timer and victory together without updating the original tests',format=>{
    const p=classic(format),before=structuredClone(p)
    const tests=readComposition(p)!.tests
    expect(runInteractions(p,tests).every(t=>t.passed)).toBe(true)
    expect(readDials(p)).toMatchObject([
      {key:'timerAir',label:'Air timer',unit:'ticks',value:90,step:1,inferred:true},
      {key:'victoryScore',label:'Victory score',unit:'pts',value:30,step:1,inferred:true},
    ])
    const q=applyDials(p,edits({victoryScore:60,timerAir:120}))
    expect(q.scripts[0].source).toBe(before.scripts[0].source.replace("'air',90","'air',120"))
    expect(q.scripts[1]).toBe(p.scripts[1])
    expect(q.scripts[2]).toBe(p.scripts[2])
    expect(q.scripts[3].source).toBe(before.scripts[3].source.replace('score(30)','score(60)'))
    expect(readComposition(q)!.tests).toEqual(tests)
    expect(runInteractions(q,tests).map(t=>t.passed)).toEqual([false,true,false])
    const win=createFree(q),timeout=createFree(q)
    win.step(packFree(16))
    expect(win.state).toMatchObject({status:'won',score:60})
    for(let i=0;i<119;i++)timeout.step()
    expect(timeout.state.status).toBe('running')
    timeout.step()
    expect(timeout.state.status).toBe('lost')
    expect(p).toEqual(before)
    expect(applyDials(q,edits({victoryScore:30,timerAir:90}))).toEqual(p)
  })
  it('adjusts only a named, conditional cooldown and verifies its effect on the second input',()=>{
    const p=game('s.clock={};',"if(i.pressA&&cooldown(s.clock,'dash',20)){s.x++;}")
    expect(readDials(p)).toMatchObject([{key:'cooldownDash',label:'Dash cooldown',value:20,unit:'ticks',inferred:true}])
    const q=applyDials(p,edits({cooldownDash:10}))
    expect(q.scripts[1].source).toBe(p.scripts[1].source.replace("'dash',20","'dash',10"))
    expect(q.scripts[0]).toBe(p.scripts[0])
    expect(q.scripts[2]).toBe(p.scripts[2])
    const twice=(project:CreativeProject)=>{
      const g=createFree(project)
      g.step(packFree(16))
      for(let j=0;j<9;j++)g.step()
      g.step(packFree(16))
      return g.state.score
    }
    expect(twice(p)).toBe(1)
    expect(twice(q)).toBe(2)
  })
  it.each(['s.points=30;score(30);win();','score(30);score(30);win();','score(s.x);score(30);win();',
    'score(30);','score(30);if(i.a)win();','if(i.a)win();score(30);win();','score(0);win();',
    'score(3e1);win();','score(25+5);win();','score(30.5);win();','score(30);lose();',
    'function score(x){return x} score(30);win();','function dead(){score(30);win();}'])(
    'hides ambiguous or unused scores (%s)',logic=>{
      const p=classic()
      p.scripts[3].source=p.scripts[3].source.replace('score(30);win();',logic)
      expect(keys(p)).not.toContain('victoryScore')
      expect(()=>applyDials(p,edits({victoryScore:45}))).toThrow()
    })
  it.each(["'Win 30 points'", "'+30!'", "'30 puncte'", "'Prize '+30", '30'])(
    'hides hardcoded %s HUD amounts and leaves dynamic labels tunable',label=>{
      const p=classic()
      p.scripts[2].source+='text('+label+",100,30,16,'#ffffff');"
      expect(keys(p)).toEqual(['timerAir'])
    })
  it('does not infer anything when authors specify declarations or a usable tune variable',()=>{
    const p=classic()
    p.scripts[0].source+='\ns.tuneEntryCost=20;'
    expect(keys(p)).toEqual(['timerAir','victoryScore'])
    p.scripts[3].source=p.scripts[3].source.replace('if(i.pressA)','if(i.pressA&&s.tuneEntryCost>0)')
    expect(keys(p)).toEqual(['tuneEntryCost'])
    p.scripts[0].source+='\n// @tune missing 1 5 1'
    expect(readDials(p)).toEqual([])
  })
  it('requires a unique direct clock, positive literal, matching gameplay dependency and valid range',()=>{
    const p=classic()
    for(const extra of ["startTimer(s.clock,'air',40);","startTimer(s.clock,s.id,80);","s.clock={};",
      's.clock.air=95;','let copy=s.clock;copy.air=45;', "s['clock'].air=20;"]){
      const other=structuredClone(p)
      other.scripts[0].source+=extra
      expect(keys(other)).toEqual(['victoryScore'])
    }
    for(const duration of ['0','1+5','0.5','54001','-3']){
      const other=structuredClone(p)
      other.scripts[0].source=other.scripts[0].source.replace(',90)',','+duration+')')
      expect(keys(other)).toEqual(['victoryScore'])
    }
    for(const value of [NaN,Infinity,-1,40,98.5,220])expect(()=>applyDials(p,edits({timerAir:value}))).toThrow()
    p.scripts[3].source=p.scripts[3].source.replace("'air'","'other'")
    expect(keys(p)).toEqual(['victoryScore'])
    expect(keys(game('s.clock={};',"cooldown(s.clock,'dash',36);"))).toEqual([])
  })
})
