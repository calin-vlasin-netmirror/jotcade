import {expect,test} from 'vitest'
import {plannerModel} from './cloudPolicy'
import type {CloudTask} from './cloudTasks'

test('only a short, single 2D autonomous plan is eligible for economy pricing',()=>{
  const plan:CloudTask={kind:'design',format:'auto',index:0,inferredPlan:true,prompt:'Joc 2D cu un urs pe gheață.'}
  expect(plannerModel(plan)).toBe('gpt-5.4-nano')
  const exclusions:Partial<CloudTask>[]=[{editing:true},{priorRequests:['Jocul anterior']},{revision:'retry'},
    {inferredPlan:false},{prompt:'A 3D skater'},{prompt:'Joc 2D cu mai multe niveluri'},
    {prompt:'2D game with a shop'},{prompt:'2D '+ 'a'.repeat(181)},{kind:'review'},{kind:'repair'},{kind:'build'}]
  for(const exclusion of exclusions)expect(plannerModel({...plan,...exclusion})).toBe('gpt-5.4-mini')
})
