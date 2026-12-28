import {expect,test,vi} from 'vitest'
import type {GameDesign} from '../../src/director/types'
import {readComposition} from '../creativeComposition'
import {diagnose,isolateRepair,rememberRuntime} from '../creativeRepair'
import {PreviewError} from '../openai'
import {trimTerminalWait} from '../creativeTestRepair'
import {buildStage,repairDiagnostic} from '.'

const prompt='Jump the obstacle to reach the goal.'
const design:GameDesign={
  title:'Garden',concept:'Jump',controls:'Space',goal:'Jump to finish',format:'2d',audio:'Quiet',
  art:'Spring',constraints:[],roles:[
    {role:'director',brief:'A short course'},{role:'design',brief:'Jump'},
    {role:'gameplay',brief:'Jump'},{role:'qa',brief:'Test victory'},
  ],
  steps:[{title:'Garden',prompt:'Jump to win',acceptance:'Jump to win',check:'win',roles:['gameplay','qa']}],
}
const win={actions:['a'],field:'won',op:'eq',value:1}
const idle={actions:['wait'],field:'running',op:'eq',value:1}
const game={
  result:'project',format:'2d',title:'Garden',objective:'Jump to finish',memory:'',
  init:['s.x=450;'],draw:["circle(s.x,285,80,'#ffcc00');"],update:[],modules:[],
  composition:{systems:[
    {id:'move',label:'Motion',dependsOn:[],update:['if(i.right)s.x+=1;']},
    {id:'finish',label:'Jump',dependsOn:['move'],update:['if(i.pressA)win();']},
  ],tests:[idle,win],remove:[]},
}
const review={checks:[{requirement:'Goal',status:'matched',evidence:'Jumped'}],problems:[],tests:[]}
function service(...replies:unknown[]){
  const record=vi.fn()
  const send=vi.fn<typeof fetch>().mockImplementation(async()=>{
    if(!replies.length)throw Error('Unexpected provider call')
    return Response.json({status:'completed',usage:{input_tokens:90,output_tokens:40,input_tokens_details:{cached_tokens:0}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(replies.shift())}]}]})
  })
  const payload=(index:number)=>JSON.parse(JSON.parse(String(send.mock.calls[index][1]?.body)).input)
  return {record,send,payload,build:(brief=prompt)=>buildStage({prompt:brief,design,index:0},'test',send,record)}
}

test('only the broken system can change during a located syntax repair',async()=>{
  const [move,finish]=game.composition.systems
  const broken={...game,composition:{...game.composition,systems:[move,{...finish,update:['if(i.pressA){win();']}]}}
  const patch={...game,draw:['invalid'],init:[],composition:{...game.composition,systems:[{...finish,dependsOn:[]}],tests:[idle]}}
  const s=service(broken,patch,review)
  const built=await s.build()
  expect(s.payload(1).repair.scope).toContain('only the update of system finish')
  expect(built.repaired).toBe(true)
  const p=built.config.creative!
  expect(p.scripts[2].source).toBe(game.draw[0]+'\n// @jotcade-light-v1 day')
  expect(readComposition(p)?.systems).toEqual(game.composition.systems)
  expect(readComposition(p)?.tests.map(t=>t.actions)).toEqual(['wait','a'])
  expect(s.record).toHaveBeenCalledExactlyOnceWith({inputTokens:270,outputTokens:120,cachedTokens:0})
})

test('a drawing-only correction cannot replace mechanics, format or tests',()=>{
  const broken={...game,draw:['circle(']}
  const scope=isolateRepair(broken,'draw.js: Unexpected token (1:7)')!
  expect(scope.merge({...game,composition:null,title:'Other'})).toEqual(game)
  expect(scope.merge({...game,format:'3d'})).toBeUndefined()
  expect(scope.merge({...game,draw:[]})).toBeUndefined()
})

test('rebuilding receives an actionable bounded diagnosis without private names or scripts',async()=>{
  const broken={...game,composition:{...game.composition,systems:[
    {...game.composition.systems[0],dependsOn:['secret_mechanic']},
  ]}}
  const s=service(broken,broken)
  const failure=await s.build().catch((e:unknown)=>e)
  expect(failure).toMatchObject({status:422,issue:'playtest'})
  const diagnostic=repairDiagnostic(failure)!
  expect(diagnostic).toMatch(/^\[dependency\]/)
  expect(diagnostic.length).toBeLessThanOrEqual(480)
  expect(diagnostic+String(failure)+JSON.stringify(failure)).not.toContain('secret_mechanic')
  expect(JSON.stringify(failure)).not.toContain('[dependency]')
  expect(repairDiagnostic(new Error('secret'))).toBeUndefined()
  expect(diagnose('draw.js: secret (12:4)','2d')).toMatch(/^\[draw.js line 12 column 4\]/)
  expect(diagnose('draw.js: secret (12:4)','2d')).not.toContain('secret')
  expect(diagnose('Playtest behavior mismatch. interaction|won|secret|Observed 0 (expected = 1).|running|42','2d')).not.toContain('secret')
  expect(diagnose('Playtest behavior mismatch. interaction|won|a|Observed 0 (expected = 1).|running|42','2d')).toContain('Tick 42')
  const runtime=rememberRuntime(new PreviewError(422,'Runtime failure','rules'),
    'mixed update at tick 34: Expected a finite number for secret_mechanic','2d')
  expect(repairDiagnostic(runtime)).toContain('mixed update at tick 34')
  expect(repairDiagnostic(runtime)).not.toContain('secret_mechanic')
})

test('a generated overlong release can end at the simulator limit only with a replayed terminal result',async()=>{
  const candidate={...game,composition:{...game.composition,tests:[idle,{...win,actions:['a','wait 600']}]}}
  const s=service(candidate,review)
  const result=await s.build()
  expect(s.send).toHaveBeenCalledTimes(2)
  expect(result.playtest.checks).toContainEqual(expect.objectContaining({requirement:'Generated replay window',status:'matched'}))
  expect(readComposition(result.config.creative!)?.tests[1]).toEqual({...win,actions:'a;wait 599'})
  for(const test of [{...win,actions:['wait 601']},{...win,actions:['a','right 600']},
    {...win,field:'score',actions:['a','wait 600']},{...win,value:0,actions:['a','wait 600']}]){
    expect(trimTerminalWait({...candidate,composition:{...candidate.composition,tests:[test]}})).toBeUndefined()
  }
  const protectedCheck=service(candidate,candidate)
  await expect(protectedCheck.build(prompt+'\nPlay check 2D: a = win')).rejects.toMatchObject({status:422})
})

test('contradictory generated routes need an independently verified alternate, never reduced goals',async()=>{
  const wrong={...game,composition:{...game.composition,tests:[idle,{...win,actions:['wait 1']}]}}
  const approve=service(wrong,{...review,retests:[{index:1,test:win}]})
  const result=await approve.build()
  expect(approve.payload(1).previous.join(' ')).toContain('identical inputs')
  expect(readComposition(result.config.creative!)?.tests[1]).toEqual({...win,actions:'a'})
  for(const test of [undefined,{...win,value:0},{...win,actions:['left']}]){
    const s=service(wrong,{...review,retests:test?[{index:1,test}]:[]})
    const failure=await s.build().catch((e:unknown)=>e)
    expect(failure).toMatchObject({status:422,issue:'playtest'})
    expect(repairDiagnostic(failure)).toMatch(/^\[test\]/)
    expect(s.send).toHaveBeenCalledTimes(2)
  }
})
