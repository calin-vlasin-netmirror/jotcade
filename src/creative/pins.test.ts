import {afterEach,expect,test,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {pinKey,readPins,togglePin} from './pins'
import type {Interaction} from './interactions'
import {importProject} from './source'
import {runLab} from './lab'

const key=pinKey('owner','game')!
const check:Interaction={actions:'a;a;b;c',field:'won',op:'eq',value:1}
afterEach(()=>vi.unstubAllGlobals())
test('pinning persists only validated control sequences and never crosses owners or game IDs',()=>{
  const data=new Map<string,string>()
  vi.stubGlobal('window',new EventTarget())
  vi.stubGlobal('localStorage',{setItem:(k:string,v:string)=>data.set(k,v),getItem:(k:string)=>data.get(k),removeItem:(k:string)=>data.delete(k)})
  expect(pinKey(undefined,'game')).toBeUndefined()
  expect(pinKey('owner')).toBeUndefined()
  expect(togglePin(key,check,false)).toEqual([check])
  expect(togglePin(key,check,false)).toHaveLength(1)
  expect(readPins(pinKey('other','game'))).toEqual([])
  expect(readPins(pinKey('owner','copy'))).toEqual([])
  expect(JSON.parse(data.get(key)!)).toEqual([check])
  for(const actions of ['a','a 2','b'])togglePin(key,{...check,actions},false)
  expect(()=>togglePin(key,{...check,actions:'c'},false)).toThrow()
  expect(togglePin(key,check,true)).toHaveLength(3)
  for(const bad of ['bad-json','{}',JSON.stringify([{...check,private:'text'}]),JSON.stringify(Array(5).fill(check))]){
    data.set(key,bad)
    expect(readPins(key)).toEqual([])
  }
})
test('a pin can catch a regression even when a version has different automatic checks',()=>{
  const project=importProject(readFileSync('docs/examples/arhiva-zorilor.json','utf8'))
  const pins:Interaction[]=[{...check,field:'score',value:100}]
  const first=runLab({project,pins,summary:true})
  expect(first.source).toBe('pinned')
  expect(first.rows[0].passed).toBe(true)
  for(const script of project.scripts)script.source=script.source.replaceAll('100','150')
  const regression=runLab({project,pins,summary:true})
  expect(regression.rows[0]).toMatchObject({passed:false,score:150,status:'won',frames:[]})
  expect(runLab({project,summary:true}).rows.every(t=>t.passed)).toBe(true)
  expect(()=>runLab({project,pins:Array(5).fill(check)})).toThrow()
  expect(()=>runLab({project,custom:check,pins})).toThrow()
  expect(readPins(key)).toEqual([])
})
