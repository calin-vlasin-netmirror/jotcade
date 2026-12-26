import {expect,test} from 'vitest'
import {indexFiles,fileFocus} from './indexFiles'
import {turnBody} from '../studioChat'
import {prepareCreative,prepareCreativeChat} from '../../server/creative'
import {creativeWorld} from '../creative/project'
import {stepKey,freshPlan,parsePlan,planningPrompt,buildPrompt,resetFrom,validPlan,checkProblem,visualReview} from './plan'
import {parseTest,checkAll,runCheck} from './check'
import type {CreativeProject} from '../creative/types'
import {suggestEngine} from './route'

const program:CreativeProject={version:1,title:'Solar Drop',format:'2d',scenes:[],objective:'Go right to reach the orange marker.',memory:'',scripts:[
  {id:'init',source:'s.x = 90; s.points = 0;'},
  {id:'update',source:'if(i.right) s.x=advance(s.x); if(i.pressA) score(++s.points); if(s.x>=160)win();'},
  {id:'draw',source:"clear('#221133');circle(s.x,210,25,'#ff7722');"},
  {id:'motion',source:'function advance(v){ return v+2; } // s.secret=mock()'},
  {id:'unused',source:'function mock(){ return 0; }'}
]}

test('auto routes hybrid designs into programmable rules, retaining explicit choices and standard FPS',()=>{
  const hybrid='Un FPS 3D cu vehicule, recoltare și crafting'
  expect(suggestEngine(hybrid)?.format).toBe('3d')
  expect(turnBody('id',0,'build',hybrid)).toMatchObject({format:'3d',dimension:'creative'})
  expect(turnBody('id',0,'build',hybrid,undefined,'creative','fps').format).toBe('fps')
  expect(turnBody('id',0,'build',hybrid,undefined,'2d').dimension).toBe('2d')
  expect(prepareCreative(hybrid).format).toBe('3d')
  expect(prepareCreative('Iron Bunker Maze cu gardieni').format).toBe('fps')
  expect(suggestEngine('arcade la 60 fps cu crafting')?.format).toBe('auto')
  expect(suggestEngine('2D fără crafting')).toBeUndefined()
  expect(prepareCreative(hybrid,creativeWorld(program)).format).toBe('2d')
})
test('context index connects executable functions and reads, ignoring comments',()=>{
  const index=indexFiles(program.scripts)
  expect(index[1]).toMatchObject({needs:['motion'],fields:['x','points']})
  expect(index[3]).toEqual({id:'motion',fields:[],defines:['advance'],needs:[]})
  const {weight}=fileFocus(program.scripts,'Please tune advance')
  expect(weight('motion')).toBeLessThan(weight('update'))
  expect(weight('update')).toBeLessThan(weight('unused'))
  const request=JSON.parse(JSON.parse(prepareCreative('Tune advance',creativeWorld(program)).body).input)
  expect(request.fileIndex).toEqual(index)
  expect(request.current.fileIndex).toBeUndefined()
})
test('plans preserve numbers and reject overlarge or invalid checkpoints',()=>{
  const steps=parsePlan('1. Start at 90. Move right. | right 10: state.x › 90\n2. Collect two eggs | a 1: score ≥ 1')
  expect(steps).toEqual([{prompt:'Start at 90. Move right.',test:'right 10: state.x > 90'},{prompt:'Collect two eggs',test:'a 1: score >= 1'}])
  const doc={...freshPlan(1,'Solar Drop'),steps}
  expect(validPlan(doc)).toBe(true)
  expect(buildPrompt(doc,0)).toContain('Start at 90.')
  expect(buildPrompt(doc,0)).not.toContain('Collect two eggs')
  const done={...steps[1],version:1,evidence:'score 1'}
  expect(validPlan({...doc,steps:[steps[0],done]})).toBe(false)
  expect(validPlan({...doc,steps:[done,done]})).toBe(false)
  expect(validPlan({...doc,steps:Array(9).fill(done)})).toBe(false)
  expect(resetFrom([done,steps[1]],0)).toEqual([steps[1],steps[1]])
  expect(()=>parsePlan('random response')).toThrow()
})
test('the planner gives playable examples without suggesting fictional state fields',()=>{
  const brief='B'.repeat(1200)
  const prompt=planningPrompt(brief)
  expect(prompt.startsWith('Developer plan.')).toBe(true)
  expect(prompt.endsWith(brief)).toBe(true)
  expect(prompt.length).toBeLessThanOrEqual(2400)
  expect(prompt).not.toContain('state.')
  const request=JSON.parse(prepareCreativeChat('plan',prompt,undefined,[],'2d'))
  expect(request.instructions).toContain('end with exactly | draw')
  for(const example of ['draw','idle 60: running','right 60: score >= 1','right 90, a 1: win','duo draw','duo idle/right 30: p2 >= 1']){
    expect(prompt).toContain(example)
    expect(()=>parseTest(example)).not.toThrow()
  }
})
test('a Romanian opening scene keeps its manual review separate from a real automated draw check',()=>{
  const note='scena de început arată iepurele pe drum și un lup vizibil, fără input, după 1 tick'
  const steps=parsePlan('1. Arată iepurele. | draw: '+note+'\n2. Adaugă urmărirea | idle 60: running\n3. Piste | right 90: running\n4. Ieșire | right 90, a 1: win')
  expect(steps.map(s=>s.test)).toEqual(['draw','idle 60: running','right 90: running','right 90, a 1: win'])
  expect(steps[0].review).toBe(note)
  const doc={...freshPlan(1,'O cursă cu lupi'),steps}
  expect(validPlan(doc)).toBe(true)
  expect(buildPrompt(doc,0)).toContain(note)
  expect(buildPrompt(doc,0).endsWith('\ndraw')).toBe(true)
  expect(runCheck(program,steps[0].test).ok).toBe(true)
  const blank={...program,scripts:program.scripts.map(s=>s.id==='draw'?{...s,source:"clear('#080833');"}:s)}
  expect(runCheck(blank,steps[0].test).ok).toBe(false)
  expect(resetFrom([{...steps[0],version:1,evidence:'Tick 1'}],0)).toEqual([steps[0]])
  expect(validPlan({...doc,steps:[{...steps[0],review:'a'.repeat(181)}]})).toBe(false)
  expect(validPlan({...doc,steps:[{...steps[0],review:23}]})).toBe(false)
  expect(parsePlan('1. Wolves | Duo draw: Both wolves visible after 17 ticks')[0].test).toBe('duo idle/idle 17: draw')
  expect(parsePlan('1. Wolves | `draw`')[0].test).toBe('draw')
  const max={...freshPlan(1,'B'.repeat(1200)),steps:[{prompt:'P'.repeat(700),test:'T'.repeat(180),review:'N'.repeat(180)}]}
  expect(buildPrompt(max,0).length).toBeLessThanOrEqual(2400)
})
test('legacy descriptive checks require explicit migration and malformed authored checks stay blocked',()=>{
  const old='draw: Iepurele apare pe pistă'
  expect(checkProblem(old)).not.toBe('')
  expect(visualReview(old)).toEqual({test:'draw',review:'Iepurele apare pe pistă'})
  for(const bad of ['draw: after 500 ticks','draw: score >= 1','draw: visible #ffcc00','draw: left 450','draw: right 20: win','unknown test','up 301: running']){
    expect(visualReview(bad)).toBeUndefined()
    expect(parsePlan('1. Show the hero | '+bad)[0].test).toBe(bad)
    expect(checkProblem(bad)).not.toBe('')
  }
})
test('later builds carry previous checks without changing saved tests or leaking future steps',()=>{
  const steps=[
    {prompt:'Open the forest.',test:'state.name == 1',version:1,evidence:'Tick 1'},
    {prompt:'Show both heroes.',test:'',version:2,evidence:'Tick 1'},
    {prompt:'Collect a seed.',test:'a 1: score >= 1'},
    {prompt:'Break the shield.',test:'right 120: win'},
  ]
  const prompt=buildPrompt({...freshPlan(2,'Forest'),steps},2)
  expect(prompt.startsWith('Developer build.')).toBe(true)
  for(const line of ['Collect a seed.','a 1: score >= 1','draw','state.name == 1'])expect(prompt.split('\n')).toContain(line)
  expect(prompt).not.toContain('Break the shield.')
  expect(prompt).not.toContain('right 120: win')
  expect(steps[0].test).toBe('state.name == 1')
  expect(runCheck(program,steps[0].test).ok).toBe(false)
})
test('a maximum-size build keeps the current task and only whole previous checks',()=>{
  const brief='B'.repeat(1200)
  const steps=Array.from({length:8},(_,i)=>({
    prompt:'P'.repeat(699)+i,test:'state.'+'x'.repeat(168)+i+' == 1',
    ...(i<7?{version:i+1,evidence:'Tick 1'}:{}),
  }))
  const doc={...freshPlan(7,brief),steps}
  expect(validPlan(doc)).toBe(true)
  const prompt=buildPrompt(doc,7)
  expect(prompt.length).toBeLessThanOrEqual(2400)
  expect(prompt).toContain(brief)
  expect(prompt).toContain(steps[7].prompt)
  expect(prompt.split('\n').filter(l=>l.startsWith('state.'))).toEqual([steps[7].test,steps[0].test])
})
test('regressions fail even if the current task passes. Each input starts with a fresh state',()=>{
  const tests=['right 10: state.x > 90','a 5, idle 2, a 1: score == 2','visible #ff7722','right 60: win','state.x == 90','draw']
  expect(checkAll(program,tests).map(v=>v.ok)).toEqual(tests.map(()=>true))
  const broken={...program,scripts:program.scripts.map(s=>s.id==='update'?{...s,source:'if(i.left) s.x=advance(s.x); if(s.x>=160)win();'}:s)}
  expect(checkAll(broken,tests).map(v=>v.ok)).toEqual([false,false,true,false,true,true])
  expect(runCheck(program,'state.missing == 0').ok).toBe(false)
  expect(runCheck(program,'right+a 2: score >= 1').ok).toBe(true)
})
test('AI plan omissions need an explicit test, while manual blank checks retain draw semantics',()=>{
  const rows=parsePlan('1. Open the gates\n2. Hop | \n3. Win | right 60:')
  expect(rows.every(r=>!!checkProblem(r.test))).toBe(true)
  expect(checkProblem(rows[0].test)).toMatch(/omitted/)
  expect(checkProblem(rows[2].test)).toMatch(/expected outcome/)
  expect(parseTest('')).toMatchObject({test:'draw'})
  expect(runCheck(program,'').ok).toBe(true)
})

test('background-only drawings fail in single-player and in either Duo seat',()=>{
  const scene=(draw:string)=>({...program,scripts:program.scripts.map(f=>f.id==='draw'?{...f,source:draw}:f)})
  const blank=scene("backdrop('reef');")
  expect(runCheck(blank,'draw')).toMatchObject({ok:false,evidence:expect.stringContaining('0 foreground')})
  expect(runCheck(scene("backdrop('reef');if(i.customDuo&&i.viewer===1)circle(1,2,3,'red');"),'duo draw').ok).toBe(false)
  expect(runCheck(scene("backdrop('reef');if(i.customDuo)circle(1,2,3,'red');"),'duo draw').ok).toBe(true)
})

test('missing numeric state offers only bounded names and never passes on a guessed value',()=>{
  const p={...program,scripts:program.scripts.map(f=>f.id==='init'?{...f,source:f.source+"s.name='never show';s.z=50;s.a=8;s.v=17;"}:f)}
  const result=runCheck(p,'state.name == 1')
  expect(result.ok).toBe(false)
  expect(result.evidence).toMatch(/state.name = missing number.*state.x/)
  expect(result.evidence).not.toMatch(/never show|state.v/)
})

test('retained candidates bind the private account thread, game, saved steps, revision and request',()=>{
  const current={id:'project',version:1}
  const saved={prompt:'Go right',test:'right 10: running',version:1,evidence:'OK'}
  const step={prompt:'Open the door',test:'state.name == 1'}
  const plan={...freshPlan(1,'Private'),steps:[saved,step]}
  const key=stepKey(current,'a','2d',plan,1)
  const changed={...plan,steps:[saved,{...step,test:'a 10: score == 1'}]}
  expect(stepKey(current,'a','2d',changed,1)).toBe(key)
  expect(stepKey(current,'b','2d',changed,1)).not.toBe(key)
  expect(stepKey(current,'a','3d',changed,1)).not.toBe(key)
  expect(stepKey(current,'a','2d',changed,0)).not.toBe(key)
  for(const p of [undefined,{...current,id:'other'},{...current,version:2}]){
    expect(stepKey(p,'a','2d',changed,1)).not.toBe(key)
  }
  for(const d of [{revision:1},{brief:'Other'},{steps:[{...saved,test:'draw'},step]},{steps:[saved,{...step,review:'other'}]},{steps:[saved,{...step,prompt:'new'}]}]){
    expect(stepKey(current,'a','2d',{...changed,...d},1)).not.toBe(key)
  }
})

test('unrecognized and unbounded tests stop before generation',()=>{
  for(const input of ['right 301: draw','right 200, up 110: win','up 0: lose','right 2: state.x == 0;','nope 2: draw','run arbitrary code']){
    expect(()=>parseTest(input)).toThrow()
  }
})
