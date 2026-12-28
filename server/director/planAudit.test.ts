import {expect,test,vi} from 'vitest'
import {orbit} from '../../src/creative/free/examples'
import {creativeWorld} from '../../src/creative/project'
import {requiredProofs} from '../../src/director/requirements'
import {isGameDesign,type DesignStep,type GameDesign} from '../../src/director/types'
import {designGame} from './design'
import {auditEditPlan,isVerificationStep} from './planAudit'

const boost:DesignStep={
  title:'Sprint pe gheață',prompt:'Adaugă un burst scurt pe Space.',
  acceptance:'La Space ursul accelerează.',check:'controls',roles:['gameplay','qa'],
  proofs:[{effect:'change',control:'a',label:'Space accelerează'}],
}
const preserve:DesignStep={
  title:'Păstrează urmărirea și finalul cu noua abilitate',
  prompt:'Menține coiotiile, obstacolele și finalul, astfel încât burst-ul să ajute la evadare fără să elimine provocarea sau condiția de victorie.',
  acceptance:'Din start pot folosi Space ca să recuperez distanță față de coioti și tot trebuie să ajung la capătul gheții ca să câștig.',
  check:'win',roles:['gameplay','qa','ai'],proofs:[{effect:'survive',control:'a',label:'Evadare prin burst'}],
}
const design:GameDesign={
  title:'Gheață',concept:'Urmărire',format:'2d',goal:'Treci linia',art:'Gheață',controls:'Space',audio:'Fără',constraints:[],
  roles:[{role:'gameplay',brief:'Sprint'},{role:'qa',brief:'Teste de evadare'},{role:'ai',brief:'Coioți'}],
  steps:[boost,preserve],
}

test('legacy checks are recognized on later steps only and mixed changes are still implemented',()=>{
  expect(isVerificationStep(preserve,0)).toBe(false)
  expect(isVerificationStep(preserve,1)).toBe(true)
  expect(isVerificationStep({...preserve,title:'Verify the chase',prompt:'Check the original chase and finish.'},1)).toBe(true)
  for(const [title,prompt] of [
    [preserve.title,'Menține urmărirea, dar adaugă o stâncă.'],
    ['Verifică viteza','Verifică accelerația și mărește viteza la 15.'],
    ['Verifică finalul','Păstrează decorul și permite accesul la un nivel secret.'],
    ['Add an ending','Preserve the look of the last checkpoint.'],
    ['Keep the existing challenge','Keep the finish and lower the countdown to 30 seconds.'],
    ['Check the controls','Fix the left and right arrows.'],
    ['Keep the route','Maintain the route. Change the camera.'],
  ])expect(isVerificationStep({...preserve,title,prompt},1),prompt).toBe(false)
})

test('an existing-game audit preserves all original gates, prompts, roles and acceptance criteria',()=>{
  const original=structuredClone(design)
  const result=auditEditPlan(design)
  expect(isGameDesign(result)).toBe(true)
  expect(result.steps).toHaveLength(1)
  expect(result.steps[0]).toMatchObject({title:boost.title,check:'win',roles:['gameplay','qa','ai']})
  for(const step of design.steps){
    expect(result.steps[0].prompt).toContain(step.prompt)
    expect(result.steps[0].acceptance).toContain(step.acceptance)
  }
  expect(requiredProofs(result.steps[0]).map(p=>p.effect)).toEqual(['change','survive','won'])
  expect(design).toEqual(original)
  expect(auditEditPlan(result)).toBe(result)
  const implicit=auditEditPlan({...design,steps:[{...boost,proofs:[]},preserve]})
  expect(requiredProofs(implicit.steps[0])).toContainEqual({effect:'change',control:'any',label:boost.acceptance})
})

test('identical repeated instructions merge, independent additions and over-capacity gates stay separate',()=>{
  const extra={...boost,title:'More hazards',prompt:'Add a new trap.'}
  expect(auditEditPlan({...design,steps:[boost,structuredClone(boost),extra]}).steps).toEqual([boost,extra])
  const heavy:DesignStep={...boost,proofs:[...boost.proofs!,
    {label:'Left',effect:'change',control:'left'},{label:'Right',effect:'change',control:'right'}]}
  for(const first of [heavy,{...boost,prompt:'x'.repeat(900)},{...boost,acceptance:'x'.repeat(300)}]){
    const plan={...design,steps:[first,preserve]}
    expect(auditEditPlan(plan)).toBe(plan)
  }
})

test('planner folds an inferred regression into the edit without spending a second call. Explicit counts and new games remain intact',async()=>{
  const send=vi.fn<typeof fetch>().mockImplementation(async()=>Response.json({
    status:'completed',usage:{input_tokens:100,output_tokens:100},output:[{type:'message',content:[
      {type:'output_text',text:JSON.stringify({result:'design',...design,hazardGoal:'none',outcome:'finite'})},
    ]}],
  }))
  const input={prompt:'Adaugă un burst pe Space.',base:creativeWorld(orbit),inferredPlan:true}
  const plan=await designGame(input,'test',send,vi.fn())
  expect(JSON.parse(String(send.mock.calls[0][1]?.body)).instructions).toContain('Never create another step just to keep or verify')
  expect(plan.steps).toHaveLength(1)
  expect(plan.steps[0].check).toBe('win')
  expect(send).toHaveBeenCalledTimes(1)
  const counted=await designGame({...input,prompt:input.prompt+' In two build steps.'},'test',send,vi.fn())
  expect(counted.steps).toEqual(design.steps)
  const fresh=await designGame({prompt:input.prompt},'test',send,vi.fn())
  expect(fresh.steps).toEqual(design.steps)
})
