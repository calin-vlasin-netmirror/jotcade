import {test,expect} from 'vitest'
import {encode,HZ} from './tape'
import {packFree} from './free/game'
import {recordedCheck,localCheck,type Recording} from './recording'
import {runLab} from './lab'
import type {CreativeProject} from './types'

const project:CreativeProject={
  version:1,format:'2d',title:'Signal',objective:'Pick a target.',memory:'',scenes:[],
  scripts:[
    {id:'init',source:'s.n=0;'},
    {id:'update',source:'if(i.tap && i.x>400 && i.a){score(8);win();}'},
    {id:'draw',source:'circle(500,200,12,"red");'},
  ],
}
const click=encode(packFree(144,505,120))
const wait=encode(packFree(0))
const run:Recording={tape:wait+click,score:8,status:'won'}
test('records the original pointer coordinates, button mask, terminal tick and score',()=>{
  const report=runLab({project,custom:recordedCheck(run)})
  expect(report.rows[0]).toMatchObject({passed:true,ticks:2,status:'won',score:8})
  expect(report.rows[0].frames.at(-1)?.keys).toBe(144)
  const changed=[
    {...run,tape:wait+encode(packFree(144,195,120))},{...run,tape:wait+click+wait},
    {...run,status:'lost' as const},{...run,score:12},
  ]
  const results=runLab({project,pins:changed.map(recordedCheck),summary:true})
  expect(results.rows.every(t=>!t.passed&&!t.frames.length)).toBe(true)
})
test('clips are bounded, parsed as data, and cannot override saved server checks',()=>{
  for(const tape of ['',click+'x','!!!!',wait.repeat(HZ*20+1)])
    expect(localCheck(recordedCheck({...run,tape}))).toBeUndefined()
  expect(localCheck(recordedCheck({...run,score:Infinity}))).toBeUndefined()
  expect(localCheck({...recordedCheck(run),clip:{...run,private:'ignored'}})).toBeUndefined()
  const contaminated={...recordedCheck(run),field:'s.constructor',actions:'bogus'}
  expect(localCheck(contaminated)).toEqual(recordedCheck(run))
  const override=structuredClone(project)
  override.scripts[1].source='// @jotcade-composition-v1 '+JSON.stringify({tests:[contaminated]})+'\n'+override.scripts[1].source
  expect(runLab({project:override}).source).toBe('warmup')
})
