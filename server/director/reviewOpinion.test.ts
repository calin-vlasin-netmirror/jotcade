import {expect,test,vi} from 'vitest'
import type {GameDesign} from '../../src/director/types'
import {reviewOpinion} from '../creativeSignals'
import {buildStage,repairDiagnostic} from '.'

// A two-step build of a three-lane battle. The controls are measured by the
// simulator. Only the paid reviewer has doubts about them.
const prompt='Un joc cu trei culoare. Eroul merge pe culoar și lovește soldați cu Space.'
const steps:GameDesign['steps']=[
  {title:'Meci pe trei culoare',prompt:'Eroul merge pe culoar și lovește soldați.',acceptance:'Jucătorul se mișcă și lovește soldați.',
    check:'controls',roles:['gameplay','qa'],proofs:[{label:'Mers',control:'right',effect:'change'}]},
  {title:'Magazin',prompt:'Adaugă un magazin.',acceptance:'Aurul cumpără echipament.',check:'controls',roles:['gameplay','qa'],proofs:[]},
]
const design:GameDesign={title:'Trei culoare',format:'2d',concept:prompt,goal:'Distruge nucleul',controls:'Săgeți și Space',
  audio:'Fără',art:'Pădure',constraints:[],roles:[{role:'gameplay',brief:'Eroul'},{role:'qa',brief:'Verifică'}],steps}
const rules=(speed:number)=>({result:'project',format:'2d',title:'Trei culoare',objective:prompt,memory:'',
  init:['s.x=100;s.hits=0;'],update:[],modules:[],
  composition:{systems:[{id:'hero',label:'Hero',dependsOn:[],update:['if(i.right)s.x+='+speed+';if(i.left)s.x-='+speed+';if(i.pressA){s.hits++;score(10);}if(s.hits>=12)win();']}],
    remove:[],tests:[{field:'s.x',op:'gte',value:101,actions:['right 5']}]}})
const draw=(color:string)=>({result:'project',format:'2d',draw:["rect(0,0,960,540,'#14301c');circle(s.x,270,40,'"+color+"');rect(700,220,20+s.hits*8,90,'#cc3333');"]})
const row=(requirement:string,status:string,evidence:string)=>({requirement,status,evidence})
const verdict=(...checks:object[])=>({goal:'controls',checks,problems:[],tests:[]})

async function build(review:object,index=0,plan=design){
  const names:string[]=[]
  let speed=4
  const send=vi.fn<typeof fetch>().mockImplementation(async(_,init)=>{
    const {name,schema}=JSON.parse(String(init?.body)).text.format
    names.push(name)
    // Each repair really changes the game. The reviewer repeats its opinion.
    const game:Record<string,unknown>={...rules(speed++),...draw('#ffcc00')}
    const answer=name==='jotcade_review_v1'?review:
      Object.fromEntries(Object.keys(schema.properties).map(field=>[field,game[field]]))
    return Response.json({status:'completed',usage:{input_tokens:90,output_tokens:40,input_tokens_details:{cached_tokens:0}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answer)}]}]})
  })
  const run=buildStage({design:plan,index,inferredPlan:true,components:true,prompt},'test',send,vi.fn())
  return {names,run}
}

const seen=row('Hero moves along a lane','matched','x grows while Right is held')
const doubt=(status:string)=>verdict(seen,row('Ability controls respond',status,'The input for the second ability was not recorded'))
const note=expect.objectContaining({requirement:'Ability controls respond',status:'unverified'})

test('a doubt about an unfinished step is saved as a note and never pays for a repair',async()=>{
  const {names,run}=await build(doubt('unverified'))
  const {playtest,repaired}=await run
  expect(names).toEqual(['jotcade_rules_v1','jotcade_view_v1','jotcade_review_v1'])
  expect(repaired).toBe(false)
  expect(playtest.status).toBe('partial')
  expect(playtest.checks).toContainEqual(note)
  expect(playtest.checks).toContainEqual(expect.objectContaining({requirement:'Requirement 1.1 · Mers',status:'matched'}))
})

test('a claimed gap gets one repair, then the measured step continues with an open note',async()=>{
  for(const review of [doubt('missing'),{...verdict(seen),problems:['Ability controls respond']}]){
    const {names,run}=await build(review)
    const {playtest}=await run
    expect(names.filter(name=>name==='jotcade_review_v1')).toHaveLength(2)
    expect(names).toHaveLength(5)
    expect(playtest.status).toBe('partial')
    expect(playtest.checks).toContainEqual(note)
    // The whole request is confirmed only by the review of the finished game.
    expect(playtest.checks.map(check=>check.requirement)).not.toContain('Prompt coverage')
  }
})

test('the finished game still needs the review, and a rejection names the requirement',async()=>{
  const single={...design,steps:[steps[0]]}
  const review={goal:'controls',checks:{source_1:seen,source_2:row('Ability controls respond','missing','No second ability')},problems:[],tests:[]}
  const {run}=await build(review,0,single)
  const error=await run.catch(error=>error)
  expect(error.message).toBe('Step 1. The review did not find: “Ability controls respond”. Try it in the game. If it works, keep the draft, otherwise retry.')
  expect(repairDiagnostic(error)).toMatch(/^\[review-input\] An independent review did not find: Ability controls respond\. /)
  expect(reviewOpinion(repairDiagnostic(error))).toBe(true)
})

test('a control that measurably does nothing is a defect on every step, whatever the reviewer says',async()=>{
  const {run}=await build(verdict(seen),0,{...design,steps:[{...steps[0],proofs:[{label:'Salt',control:'b',effect:'change'}]},steps[1]]})
  const error=await run.catch(error=>error)
  expect(error.message).toContain('requirement 1.1')
  expect(reviewOpinion(repairDiagnostic(error))).toBe(false)
})
