import {expect,it,vi} from 'vitest'
import {creativeWorld} from '../src/creative/project'
import {requiredRun,playScenarios,sampleDrives,checkDriveTime,compareIdleLoss} from './creativeScenarios'
import {compileCourse} from './creativeCourse'
import {applyProgram,programSnapshot} from './creativeProgram'
import {generateCreative,prepareCreative} from './creative'

function course(gates:number,seconds:number){
  return applyProgram(compileCourse({
    result:'course',format:'3d',title:'Aurora Drift',
    objective:'Hold Up to accelerate. Drive through '+gates+' gates to win.',
    memory:'',init:[],update:[],draw:[],modules:[],
    course:{vehicle:'car',setting:'forest',surface:'ice',gates,points:100,seconds,introSeconds:0,
      gateSound:false,music:'off',sky:'#282844',horizon:'#85D6FF',ground:'#AADAFF',landmark:'#ADFCFF',
      trim:'#FFFFFF',gate:'#FEBF33',player:'#FF248A',span:7,bridges:false}
  }),'3d')
}

const original=course(3,7),tooFast=course(4,7),revised=course(4,9)

it('only extends an untimed race finish on identical controls, preserving timing, score and runtime failures',()=>{
  const drives=sampleDrives(original)
  const test={name:'Finish',actions:'up 60',expect:'won',score:0} as const
  const [short,score,turn]=playScenarios(original,[test,{...test,expect:'minimum',score:300},{...test,actions:'left 1;up 59'}])
  expect(short.result).toBe('miss')
  expect(checkDriveTime(short,drives,'Un joc de curse auto.')).toMatchObject({result:'observed',won:false})
  expect(checkDriveTime(short,drives,'O cursă de două secunde.')).toBe(short)
  expect(checkDriveTime(short,drives,'Finish in 2s')).toBe(short)
  expect(checkDriveTime(short,drives,'Beat the clock in at most 60 ticks')).toBe(short)
  expect(checkDriveTime(score,drives,'Race')).toBe(score)
  expect(checkDriveTime(turn,drives,'Race')).toBe(turn)
  const broken=structuredClone(original)
  broken.scripts[1].source+=';if(tick===180)s.bad=1/0'
  const failed=sampleDrives(broken)
  expect(failed[0].result).toBe('error')
  expect(checkDriveTime(short,failed,'Race')).toBe(short)
})

it('measures real idle defeat after a premature QA prediction and preserves every bound and counterexample',()=>{
  const game=applyProgram({result:'project',format:'2d',title:'Pursuit',objective:'Avoid the patrol.',memory:'',
    init:['s.x=0'],update:['if(i.right)s.x++;if(tick===188){if(s.x>0)win();else lose();}'],
    draw:["circle(99,98,24,'red')"]},'2d')
  const initial={name:'Captured',actions:'wait 90',expect:'lost',score:0} as const
  const [early,idle,active]=playScenarios(game,[initial,{...initial,actions:'wait 600',expect:'observe'},
    {...initial,actions:'right 600',expect:'observe'}])
  const request='Evadare pe un drum de gheață 2D.'
  expect(compareIdleLoss(early,idle,request)).toMatchObject({status:'lost',ticks:188,result:'matched',test:{actions:'wait 188'}})
  expect(early).toMatchObject({result:'miss',status:'running',ticks:90})
  for(const text of ['Pierd după trei secunde','Lose at tick 90','Wait to lose','3s','Pierzi în 4 ture']){
    expect(compareIdleLoss(early,idle,text)).toBe(early)
  }
  for(const sample of [active,{...idle,result:'budget' as const},{...idle,result:'error' as const},
    {...idle,status:'running' as const},{...idle,test:{...initial,actions:'left'}}]){
    expect(compareIdleLoss(early,sample,request)).toBe(early)
  }
  for(const test of [{...initial,actions:'right 90'},{...initial,atTick:90},{...initial,finalScore:0}]){
    const fixed={...early,test}
    expect(compareIdleLoss(fixed,idle,request)).toBe(fixed)
  }
})

it('replays long timed courses through the final gate in both languages',()=>{
  for(const [prompt,seconds] of [
    ['The race lasts 90 seconds holding Up.',90],
    ['Țin Sus și câștig în două minute.',120],
    ['Hold Up to win in 1800 ticks.',60],
  ] as const){
    const required=requiredRun(prompt)
    expect(required[0]?.atTick).toBe(seconds*30)
    expect(playScenarios(course(4,seconds),required)[0]).toMatchObject({result:'matched',won:true,ticks:seconds*30})
    expect(playScenarios(course(4,seconds-1),required)[0].result).toBe('miss')
  }
})

it('tracks stage transitions including a late runtime error and refuses excessive duration',()=>{
  const project=applyProgram({result:'project',format:'2d',title:'Sunrise',objective:'Pass all three stages.',memory:'',
    init:['s.x=0'],update:['if(i.right)s.x++;if(s.x===500)stage(2);if(s.x===1300)stage(3);if(s.x===1750)win()'],
    draw:["circle(99,98,24,'red')"]},'2d')
  const test={name:'Full route',actions:'right 1800',expect:'won',score:0} as const
  expect(playScenarios(project,[test])[0]).toMatchObject({result:'matched',ticks:1750,stages:[1,2,3]})
  project.scripts[1].source+=';if(tick===1510)s.bad=1/0'
  expect(playScenarios(project,[test])[0]).toMatchObject({result:'error',ticks:1509})
  expect(playScenarios(project,[{...test,actions:'right 3600; left 1'}])[0].result).toBe('invalid')
})
const edit='Vreau exact 4 porți, câte 100 de puncte fiecare. Victorie doar la 400. Cursa trebuie să dureze 9 secunde cu Sus apăsat continuu.'

it.each([
  edit,
  'Cursa trebuie să dureze exact 9 secunde ținând Sus apăsat, fără viraje. Câștig la 400 de puncte.',
  'Victorie doar la 400. Păstrează camera, doar Sus trebuie să ajungă la final în 9 secunde.',
  'Dacă țin Sus fără să virez, trec prin toate în nouă secunde. Câștigi imediat la 400.',
  'Drive through 4 gates. Hold Up to win in 9 seconds with 100 points per gate.',
  'Hold ArrowUp and win in exactly 9 seconds with 400 points.',
  'The race should last nine seconds holding Up. Reach 400 points to win.',
  'Hold up to win in 270 ticks. Finish at 400 points.',
])('detects winning too early as well as too late for %s',prompt=>{
  const goals=requiredRun(prompt)
  expect(goals).toMatchObject([{actions:'up 270',atTick:270,finalScore:400}])
  expect(playScenarios(tooFast,goals)[0]).toMatchObject({result:'miss',won:true,ticks:210})
  expect(playScenarios(course(4,10),goals)[0]).toMatchObject({result:'miss',won:false,ticks:270})
  expect(playScenarios(revised,goals)[0]).toMatchObject({result:'matched',won:true,ticks:270})
  expect(playScenarios(course(3,9),goals)[0]).toMatchObject({result:'miss',won:true,ticks:270})
})

it('keeps maximum times distinct from exact durations',()=>{
  for(const text of ['Win within 9 seconds holding Up.', 'Dacă țin Sus, câștig în cel mult 9 secunde.']){
    const goal=requiredRun(text)
    expect(goal[0].atTick).toBeUndefined()
    expect(playScenarios(tooFast,goal)[0].result).toBe('matched')
  }
  expect(requiredRun('Ține Sus și câștigă în 8,5 secunde.')[0]?.atTick).toBe(255)
})

it('detects substituted score events at the finish',()=>{
  const goal=requiredRun(edit)
  expect(goal[0].perGate).toBe(100)
  const cumulative=course(4,9)
  cumulative.scripts[1].source=cumulative.scripts[1].source.replace('score(s.hits*s.points);','if(s.hits===4)score(400);')
  expect(playScenarios(cumulative,goal)[0]).toMatchObject({result:'miss',outcome:expect.stringContaining('270=400')})
})

it('measures existing held input before inferring an unchanged straight route',()=>{
  expect(requiredRun('Cursa durează 9 secunde.')[0]).toBeUndefined()
  expect(requiredRun('Cursa durează 9 secunde.',original)[0]).toMatchObject({actions:'up 270',atTick:270})
  const extend='Extend the straight track to 4 gates instead of 3. Score 100 per gate. Finish at 400 points. Keep the existing driving speed.'
  expect(requiredRun(extend)).toEqual([])
  const goals=requiredRun(extend,original)
  expect(goals[0]).toMatchObject({actions:'up 280',atTick:280,finalScore:400,perGate:100})
  expect(playScenarios(tooFast,goals)[0].result).toBe('miss')
  expect(requiredRun('Păstrează viteza. '+edit,original)[0].atTick).toBe(270)
})

it('does not turn negative, approximate or multi-input routes into exact times',()=>{
  for(const prompt of [
    'Do not win in 9 seconds holding Up.', 'Win in 9 seconds holding Up and Left.',
    'Win in about 9 seconds holding Up.', 'Ține Sus și apoi Stânga ca să câștigi în 9 secunde.',
    'Câștig dacă țin Sus și sar în 9 secunde.', 'Țin Sus. Bara se umple în 9 secunde. Câștig la 400.',
    'Ține Sus 9 secunde pentru bonus.', 'The race lasts 121 seconds holding Up.',
  ])expect(requiredRun(prompt)).toEqual([])
})

it('passes the measured early win to repair and replays the replacement',async()=>{
  const responses=[
    {result:'project',...programSnapshot(tooFast)},
    {result:'project',...programSnapshot(revised)},
    {checks:[{requirement:'Finish race',status:'matched',evidence:'Four gates'}],problems:[],tests:[]},
  ]
  const calls:{repair:{diagnostic:string};measured:unknown[]}[]=[]
  const send:typeof fetch=async(_url,opts)=>{
    calls.push(JSON.parse(JSON.parse(String(opts?.body)).input))
    return Response.json({status:'completed',usage:{input_tokens:800,output_tokens:200},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(responses.shift())}]}]})
  }
  const request=prepareCreative(edit,creativeWorld(original),[],'3d')
  const result=await generateCreative(request,'fixture',send,vi.fn())
  expect(calls).toHaveLength(3)
  expect(calls[1].repair.diagnostic).toContain('tick 270')
  expect(calls[1].repair.diagnostic).toContain('score 400 after 210 ticks')
  expect(calls[2].measured[0]).toMatchObject({ticks:270,won:true,result:'matched'})
  expect(result.playtest).toMatchObject({won:true,repaired:true,repairReason:'prompt'})
})
