import {afterEach,expect,it,vi} from 'vitest'
import {createFree,packFree} from '../src/creative/free/game'
import {creativeWorld} from '../src/creative/project'
import {applyProgram} from './creativeProgram'
import {compileCourse} from './creativeCourse'
import type {ChatHistory} from './openai'
import worker from './staging/ai'

// Same request as the live Aurora Drift discussion. "Neon" is a car colour,
// not a request to update the environment and leave scoring unchanged.
const edit='În Aurora Drift adaugă o a patra poartă aurie la capăt, distanțată la fel, și prelungește podul. Vreau exact 4 porți, câte 100 de puncte fiecare, victorie doar la 400. Actualizează numărătoarea de pe ecran și obiectivul în engleză. Vopsește mașina în roz neon (#FF248A). Șterge efectul coin la fiecare poartă pentru o cursă complet silențioasă, păstrează feedbackul vizual. Păstrează comenzile și camera, doar Sus trebuie să ajungă la final în 9 secunde. Poți să îmi rezumi modificările?'
const apply='Apply the changes we just discussed.'
const plan='Make an implementation plan for the idea we just discussed.'
const course=(gates:number,seconds:number,player:string)=>compileCourse({
  result:'course',format:'3d',title:'Aurora Drift',objective:'Hold Up to pass '+gates+' gates and win at '+(100*gates)+' points.',
  memory:'Straight track',course:{
    vehicle:'car',setting:'forest',surface:'ice',gates,points:100,introSeconds:0,seconds,gateSound:false,music:'off',
    sky:'#1A2048',horizon:'#86D7D9',ground:'#CFEFFF',landmark:'#D9FFFF',trim:'#FFFFFF',gate:'#FFD86A',player,span:8,bridges:true,
  },
})
const initial=applyProgram(course(3,7,'#FF8A1F'),'3d')
const config=creativeWorld(initial)

async function build(prompt:string,history:ChatHistory,replies:object[]){
  const calls:{name:string;input:string}[]=[]
  vi.stubGlobal('fetch',vi.fn<typeof fetch>(async(_,options)=>{
    const request=JSON.parse(String(options?.body))
    calls.push({name:request.text.format.name,input:request.input})
    const next=replies.shift()
    if(!next)throw new Error('Unexpected provider request')
    return Response.json({
      status:'completed',usage:{input_tokens:500,output_tokens:120},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(next)}]}],
    })
  }))
  const response=await worker.fetch(new Request('https://ai.internal/api/preview',{
    method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({dimension:'creative',format:'3d',base:{config,art:null},chat:{action:'build',history},prompt}),
  }),{OPENAI_API_KEY:'fixture',PREVIEW_QUOTA:{getByName:()=>({fetch:async()=>Response.json({remaining:5},{status:201})})}})
  return {status:response.status,body:await response.json(),calls}
}
afterEach(()=>vi.unstubAllGlobals())

it.each(['direct','after Discuss','after Discuss and Plan'])('routes a mixed Romanian 3D change through gameplay and review %s',async mode=>{
  const history:ChatHistory=mode==='direct'?[]:[
    {role:'user',text:edit},{role:'assistant',text:'Patru porți aurii, 400 de puncte și mașină roz neon.'},
  ]
  if(mode==='after Discuss and Plan')history.push({role:'user',text:plan},{role:'assistant',text:'Extindem traseul și vopsim mașina.'})
  const {status,body,calls}=await build(history.length?apply:edit,history,[
    course(4,9,'#FF248A'),
    {checks:[{requirement:'4 gates',status:'matched',evidence:'The car passes four gates and wins at 400.'}],problems:[],tests:[]},
  ])
  expect(calls.map(c=>c.name)).toEqual(['jotcade_program_v1','jotcade_review_v1'])
  expect(calls[0].input).toContain(edit)
  expect(calls[1].input).toContain(edit)
  expect(status).toBe(200)
  const game=createFree(body.config.creative)
  const scores:number[]=[]
  for(let i=0;i<270;i++){
    const before=game.state.score
    game.step(packFree(4))
    if(i<269)expect(game.state.status).toBe('running')
    if(game.state.score!==before)scores.push(game.state.score)
  }
  expect(scores).toEqual([100,200,300,400])
  expect(game.state.status).toBe('won')
  expect(body.config.creative.scripts[0].source).toContain('#FF248A')
  expect(body.config.creative.environments).toBeUndefined()
})

it('keeps a requested weather-only edit isolated through multiple automatic follow-ups',async()=>{
  const request='Adaugă ceață. Păstrează mașina, numărul de porți și punctajul.'
  const history:ChatHistory=[
    {role:'user',text:request},{role:'assistant',text:'Modific doar ceața.'},
    {role:'user',text:plan},{role:'assistant',text:'Schimbă ceața.'},
    {role:'user',text:apply},{role:'assistant',text:'Încearcă din nou.'},
  ]
  const {status,body,calls}=await build(apply,history,[{environments:[{
    maps:[],theme:null,lighting:null,material:null,vegetation:null,density:null,weather:null,intensity:null,
    mist:2,decor:null,accent:null,
  }]}])
  expect(calls.map(c=>c.name)).toEqual(['jotcade_spatial_environment_v1'])
  expect(JSON.parse(calls[0].input).request).toBe(request)
  expect(status).toBe(200)
  expect(body.config.creative.scripts).toEqual(initial.scripts)
  expect(body.config.creative.environments[0].environment.mist).toBe(2)
})
