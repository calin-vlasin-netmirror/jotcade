import {afterEach,expect,it,vi} from 'vitest'
import {ControlsError,resumeOffer,restoredBuild,type History} from '../studioChat'
import {creativeWorld} from '../creative/project'
import {orbit} from '../creative/free/examples'
import type {Project} from '../projects'
import {requestStep} from './build'
import {buildPrompt,freshPlan,isDeveloperBuild} from './plan'

const thread='f57ebf2e-a09b-4455-b388-e66b5e039c24'
const plan={...freshPlan(0,'Păstrează ritmul și mișcarea.'),steps:[
  {prompt:'Apasă săgeata dreapta.',test:'right 10: state.x > 90'},
  {prompt:'Schimbă fundalul.',test:'visible #221122'},
]}
const prompt=buildPrompt(plan,0)
const project:Project={id:thread,version:2,updated:1,plays:0,live:null,title:'Pilot',description:'Move',prompt:'',config:creativeWorld(orbit)}
afterEach(()=>vi.unstubAllGlobals())

it('retries only the failed request with identical text, format and checks, and stops before a stale paid request',async()=>{
  const attempts:object[]=[]
  let cursor=2
  vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
    if(url==='/api/studio-chat/'+thread)return Response.json({messages:[],cursor})
    expect(url).toBe('/api/preview')
    attempts.push(JSON.parse(String(init.body)))
    return Response.json({error:'One file did not parse.',diagnostic:'syntax'},{status:422})
  })
  const request=(retry?:ControlsError)=>requestStep(undefined,thread,'2d',plan,0,retry)
  const failed=await request().catch((error:unknown)=>error)
  if(!(failed instanceof ControlsError))throw Error('Expected an actionable failure.')
  expect(attempts).toHaveLength(1)
  await expect(request(failed)).rejects.toBeInstanceOf(ControlsError)
  const expected={prompt,chat:{action:'build',thread,after:2},dimension:'creative',format:'2d',mode:'world'}
  expect(attempts).toEqual([expected,{...expected,chat:{...expected.chat,repair:'playtest_rules'}}])
  await expect(requestStep(undefined,thread,'2d',{...plan,brief:'Another game'},0,failed)).rejects.toThrow('No generation used')
  await expect(requestStep(undefined,thread,'2d',plan,1,failed)).rejects.toThrow('No generation used')
  cursor=4
  await expect(request(failed)).rejects.toThrow('No generation used')
  expect(attempts).toHaveLength(2)
})

it('takes the price that stood next to the button along, also for a retry',async()=>{
  const bodies:{coins?:number}[]=[]
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    if(url==='/api/studio-chat/'+thread)return Response.json({messages:[],cursor:2})
    bodies.push(JSON.parse(String(init?.body)))
    return Response.json({error:'One file did not parse.',diagnostic:'syntax'},{status:422})
  })
  const failed=await requestStep(undefined,thread,'2d',plan,0,undefined,100).catch((error:unknown)=>error)
  if(!(failed instanceof ControlsError))throw Error('Expected an actionable failure.')
  await expect(requestStep(undefined,thread,'2d',plan,0,failed,15)).rejects.toBeInstanceOf(ControlsError)
  await expect(requestStep(undefined,thread,'2d',plan,0)).rejects.toBeInstanceOf(ControlsError)
  expect(bodies.map(body=>body.coins)).toEqual([100,15,undefined])
})

it('does not send a retry after a saved plan revision or game version changes',async()=>{
  let revision=3
  const visits:string[]=[]
  vi.stubGlobal('fetch',async(url:string)=>{
    visits.push(url)
    return Response.json(url.endsWith('/development')?{revision}:{messages:[],cursor:8})
  })
  const retry=new ControlsError('Failed',8,'2d',1,'playtest_behavior',prompt,thread)
  const repeat=()=>requestStep(project,'other','2d',{...plan,version:1,revision:2},0,retry)
  await expect(repeat()).rejects.toThrow('plan changed')
  revision=2
  await expect(repeat()).rejects.toThrow('No generation used')
  expect(visits).toEqual(['/api/games/'+thread+'/development','/api/games/'+thread+'/development','/api/studio-chat/'+thread])
})

it('recognizes only the step envelope and refuses to restore an unchecked Developer candidate',()=>{
  expect(isDeveloperBuild(prompt)).toBe(true)
  expect(isDeveloperBuild('Developer build. Brief\nA free-form description.')).toBe(false)
  expect(isDeveloperBuild('Please explain '+prompt)).toBe(false)
  const history:History={cursor:2,messages:[
    {role:'user',text:prompt,action:'build'},{role:'assistant',text:'Ready',action:'build'},
  ],recovery:{position:2,config:project.config,expires:5000}}
  expect(resumeOffer(history,thread,undefined,1000)).toBeUndefined()
  expect(()=>restoredBuild(history,thread,2,undefined,1000)).toThrow('no longer available')
  history.messages[0].text='Show an original space shooter.'
  expect(resumeOffer(history,thread,undefined,1000)).toMatchObject({position:2})
})
