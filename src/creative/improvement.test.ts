import {it,expect} from 'vitest'
import {proposal} from './improvement'
import {probe} from './probes'
import type {CreativeProject} from './types'
import type {Experiment} from '../optimization'
const p:CreativeProject={version:1,format:'2d',title:'Burrow',objective:'Reach the gate',memory:'',scenes:[],scripts:[
  {id:'init',source:'s.tunePlayerHealth=50;s.x=0;'},
  {id:'update',source:'if(i.right)s.x++;if(s.x>s.tunePlayerHealth)win();'},
  {id:'draw',source:"circle(s.x,24,8,'#ffcccc');"},
]}
const lab:Experiment={release:2,mode:'off',groups:[{release:2,starts:25,verified:21,wins:6,arm:'A',device:'touch',seconds:800}],
  spots:[{stage:1,cell:23,losses:9}],channels:[],retention:{guests:0,eligible1:0,returned1:0,eligible7:0,returned7:0}}
it('proposes a reversible edit for verified losses on the matching release only',()=>{
  const result=proposal(p,lab,2,true)
  expect(result.patch).toMatchObject({from:50,value:55,warmup:true})
  expect(result.patch?.next?.scripts[0].source).toContain('55')
  expect(p.scripts[0].source).toContain('50')
  expect(result.prompt).toContain('21 verified')
  expect(proposal(p,lab,2,false).patch).toBeUndefined()
  expect(proposal(p,{...lab,mode:'test'},2,true).patch).toBeUndefined()
  expect(proposal(p,{...lab,groups:[]},2,true).prompt).toBeUndefined()
  expect(()=>proposal(p,lab,1,true)).toThrow(/release/)
})
it('blocks a tuning proposal when it breaks a saved win path',()=>{
  const challenge=structuredClone(p)
  challenge.scripts[1].source='// @jotcade-composition-v1 '+JSON.stringify({tests:[{actions:'right 52',field:'won',op:'eq',value:1}]})+'\n'+p.scripts[1].source
  const patch=proposal(challenge,lab,2,true).patch
  expect(patch?.warmup).toBe(false)
  expect(patch?.next).toBeUndefined()
})
it('bounds visual trials, measures the control effect and never counts a timer alone',()=>{
  expect(probe(p,'right 60')).toMatchObject({ticks:51,status:'won',result:'changed'})
  expect(probe(p,'tap 23 28')?.result).toBe('same')
  expect(probe(p,'right 60',1)?.result).toBe('budget')
  expect(probe(p,'right 161')).toBeUndefined()
})
