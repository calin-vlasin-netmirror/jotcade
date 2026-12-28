import {describe,expect,test} from 'vitest'
import {checkProject} from '../creative/project'
import {controlGuide,movement,actions,pointer} from '../creative/free/controlGuide'
import {createFree,packFree} from '../creative/free/game'
import {maxDrawCommands} from '../creative/free/api'
import {label} from '../creative/free/rewards'
import {validFreeTape} from '../creative/free/game'
import {encode} from '../creative/tape'
import {buildKit,cleanSpec,kitIds,kitOf,kits,levels,lookIds,readKit,starterSpec,suggestedGoal,type KitSpec} from './index'
import {onColor} from './looks'
import {wrap} from './games/quiz'
import {playKit} from './bots'
import {formatNames} from './names'

test('every format has one complete entry',()=>{
  expect(formatNames).toEqual(kits.map(k=>[k.id,k.name]))
  expect(kits.map(k=>k.id).sort()).toEqual([...kitIds].sort())
  for(const kit of kits){
    expect(kit.objective.length).toBeLessThanOrEqual(180)
    expect(label(kit.objective,'ro')).not.toBe(label(kit.objective,'en'))
  }
})

describe.each(kits.map(k=>k.id))('%s',id=>{
  test.each(levels)('%s validates, can be won with ordinary input and is lost when idle',level=>{
    const project=buildKit({...starterSpec(id),level})
    expect(checkProject(project)).toEqual([])
    const goal=suggestedGoal({...starterSpec(id),level})
    // Two different deals. A capable player clears the target in at least one.
    const rounds=[12,31].map(start=>playKit(id,project,{start}))
    expect(Math.max(...rounds.map(r=>r.score))).toBeGreaterThanOrEqual(goal)
    for(const r of rounds){
      expect(r.status).toBe(r.score>=goal?'won':'lost')
      // Stay far below the interpreter's 40,000 and 65,000 operation limits.
      expect(r.update).toBeLessThan(25000)
      expect(r.draw).toBeLessThan(30000)
      expect(r.commands).toBeLessThan(maxDrawCommands/2)
    }
    const idle=playKit(id,project,{idle:true,check:false})
    expect(idle.status).toBe('lost')
    expect(idle.score).toBeLessThan(goal/2)
  },20000)

  test('replays exactly and saves mid-round',()=>{
    const project=buildKit(starterSpec(id))
    const run=playKit(id,project,{check:false})
    const tape=run.tape.map(encode).join('')
    expect(validFreeTape(tape)).toBe(true)
    const whole=createFree(project,tape)
    expect([whole.state.status,whole.state.score]).toEqual([run.status,run.score])
    const half=Math.floor(run.tape.length/2)*4
    const saved=createFree(project,tape.slice(0,half)).snapshot()
    expect(createFree(project,tape,saved).state).toEqual(whole.state)
  },20000)

  test('the same option deals one round to everyone, otherwise timing varies it',()=>{
    const deal=(same:boolean,start:number)=>{
      const sim=createFree(buildKit({...starterSpec(id),same}))
      const first=kitOf(id).begin.includes('pressA')?16:1
      for(let t=1;t<start+140;t++)sim.step(packFree(t===start?first:0))
      const {rows}=sim.snapshot()
      return JSON.stringify(rows)
    }
    expect(deal(true,9)).toBe(deal(true,40))
    if(id!=='stack'&&id!=='bricks')expect(deal(false,9)).not.toBe(deal(false,40))
  })

  test('touch controls show only what the format uses',()=>{
    const {mask}=controlGuide(buildKit(starterSpec(id)))
    expect(mask&pointer).toBe(pointer)
    expect(mask&(32|64)).toBe(0)
    if(id==='glide'||id==='stack'){expect(mask&movement).toBe(0);expect(mask&actions).toBe(16)}
    if(id==='catch'||id==='bricks'||id==='lanes')expect(mask&movement).toBe(3)
  })
})

test('looks, pictures, brand and colours all produce valid programs',()=>{
  for(const [n,look] of lookIds.entries()){
    const id=kitIds[n%kitIds.length],kit=kitOf(id)
    const last=(role:'hero'|'good'|'bad')=>kit.roles[role]?.choices.at(-1)??''
    const spec:KitSpec={...starterSpec(id),look,accent:'#1E90FF',brand:'Café „Ștefan” & fiii',title:"L'été \\ 100%",
      hero:last('hero'),good:last('good'),bad:last('bad')}
    const project=buildKit(spec)
    expect(checkProject(project)).toEqual([])
    const words=createFree(project).frame().commands.filter(c=>c.op==='text').map(c=>c.args[0])
    expect(words).toContain(spec.brand)
    expect(words).toContain(spec.title)
  }
})

test('options survive a round trip and stop matching after a manual edit',()=>{
  for(const id of kitIds){
    const spec={...starterSpec(id),seconds:45,goal:120}
    const project=buildKit(spec)
    expect(readKit(project)).toEqual(spec)
    expect(readKit(JSON.parse(JSON.stringify(project)))).toEqual(spec)
    const edited=structuredClone(project)
    edited.scripts[1].source+='\n// my rule'
    expect(readKit(edited)).toBeUndefined()
  }
  expect(readKit(undefined)).toBeUndefined()
  const broken=buildKit(starterSpec('catch'))
  broken.scripts[0].source='// @jotcade-kit {"kit":'
  expect(readKit(broken)).toBeUndefined()
})

test('untrusted options are rejected with a clear reason',()=>{
  const base=starterSpec('catch')
  for(const change of [{kit:'poker'},{look:'constructor'},{accent:'red'},{accent:'#12345'},{level:'insane'},{seconds:5},{seconds:60.5},
    {goal:-1},{same:'yes'},{title:''},{title:'x'.repeat(41)},{brand:'<b>hi</b>'},{brand:'a\u202eb'},{brand:'[[ro]]x'},{brand:'a\nb'},
    {hero:'dragon'},{good:'rock'}]as object[]){
    expect(()=>cleanSpec({...base,...change}),JSON.stringify(change)).toThrow()
  }
  for(const value of [null,[],'catch',7])expect(()=>cleanSpec(value)).toThrow('Choose a game format')
  // Fields that a format does not use are dropped, not stored.
  expect(cleanSpec({...base,hero:'hero',questions:[{q:'x'}],extra:'y'})).toEqual(base)
})

test('quiz questions are checked, wrapped and never executed',()=>{
  const spec=starterSpec('quiz')
  const q=(o:object)=>cleanSpec({...spec,questions:[...spec.questions.slice(0,2),{q:'Ready?',a:['Yes','No'],right:0,...o}]})
  expect(()=>q({})).not.toThrow()
  for(const o of [{a:['Only']},{a:['Same','same']},{right:2},{right:-1},{q:''},{a:['a','b','c','d','e']},{a:['Yes',4]}])
    expect(()=>q(o)).toThrow(/Question 3/)
  expect(()=>cleanSpec({...spec,questions:spec.questions.slice(0,2)})).toThrow(/3 to 15/)
  const long='Which of these answers is the longest one that still fits on two lines of the board and what happens if it does not fit at all?'
  const tricky=`"); win(); score(999); ("`
  const project=buildKit({...spec,questions:Array.from({length:15},(_,n)=>({q:n%2?long:tricky,a:['W'.repeat(52),'`${s.goal}`',"it's",'\\'],right:n%4}))})
  expect(checkProject(project)).toEqual([])
  const sim=createFree(project)
  for(let t=0;t<40;t++)sim.step(packFree(t===3?16:0))
  expect(sim.state).toMatchObject({score:0,status:'running'})
  expect(wrap(long,46,3).length).toBe(3)
  expect(wrap(long,46,3).join(' ')).toBe(long)
})

test('text on a brand colour keeps a readable contrast',()=>{
  expect(onColor('#ffff00')).toBe('#101423')
  expect(onColor('#0033aa')).toBe('#ffffff')
  expect(onColor('#000000')).toBe('#ffffff')
})
