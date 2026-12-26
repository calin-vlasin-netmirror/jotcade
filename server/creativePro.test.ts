import {expect,it,vi} from 'vitest'
import {creativeWorld,checkProject} from '../src/creative/project'
import {readBrief,writeBrief} from '../src/creative/brief'
import {compatibilitySource} from '../src/catalog'
import {creativeLimits} from '../src/creative/limits'
import {prepareCreative,generateCreative} from './creative'
import {applyProgram} from './creativeProgram'

const patch={result:'project',format:'2d',title:'Lighthouse',objective:'Hold Right to cross.',memory:'Orange light.',
  init:['s.x=0'],update:['if(i.right)s.x++; if(s.x===90)win()'],draw:["circle(s.x,80,20,'red')"],modules:[]}
const verdict={checks:[{requirement:'Crossing',status:'matched',evidence:'Simulated win.'}],problems:[],tests:[]}

it('keeps the original creator brief across generated patches and does not invalidate saved runs',()=>{
  const project=applyProgram(patch,'2d')
  const memory=writeBrief('Do not change the controls.',project.memory)
  const next=applyProgram({...patch,draw:["circle(s.x,80,20,'gold')"],memory:writeBrief('Replace my brief.','Gold light.')},
    '2d',{...project,memory})
  expect(readBrief(next.memory)).toEqual({brief:'Do not change the controls.',notes:'Gold light.'})
  expect(compatibilitySource(creativeWorld(project))).toBe(compatibilitySource(creativeWorld(next)))
  expect(checkProject({...next,memory:writeBrief('a'.repeat(2401),'')})).toHaveLength(1)
})

it('keeps complete, relevant source files and marks omitted files read-only in a large project',()=>{
  const modules=Array.from({length:32},(_,index)=>({id:'actor'+index,
    source:['function actor'+index+'(){return '+index+'}', '//'+String.fromCharCode(92).repeat(480)+'x'.repeat(2800)]}))
  const project=applyProgram({...patch,modules},'2d')
  const request=prepareCreative('Modify actor31.js',creativeWorld(project))
  const current=JSON.parse(JSON.parse(request.body).input).current
  expect(request.protectedIds.length).toBeGreaterThan(0)
  expect(current.omittedFiles).not.toContain('actor31')
  expect(current.modules).toContainEqual(modules[31])
  expect(new TextEncoder().encode(request.body).length).toBeLessThanOrEqual(creativeLimits.buildKiB*1024)
  expect(checkProject({...project,scripts:[...project.scripts,{id:'extra',source:'function extra(){return 0}'}]})).toHaveLength(1)
})

it('can recover a validation error followed by a timing defect under one original hold',async()=>{
  const responses=[{...patch,draw:['incorrect()']},patch,{...patch,update:['if(i.right)s.x++; if(s.x===120)win()']},verdict]
  const caps:number[]=[]
  const send:typeof fetch=async(_url,opts)=>{
    caps.push(JSON.parse(String(opts?.body)).max_output_tokens)
    return Response.json({status:'completed',usage:{input_tokens:3000,output_tokens:caps.length<=2?5000:200},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(responses.shift())}]}]})
  }
  const record=vi.fn()
  const request=prepareCreative('Hold Right to win in 4 seconds.',undefined,[],'2d')
  const answer=await generateCreative(request,'fixture',send,record)
  expect(caps).toEqual([5600,5600,2100,900])
  expect(record).toHaveBeenCalledExactlyOnceWith({inputTokens:12000,outputTokens:10400,cachedTokens:0})
  expect(answer.playtest).toMatchObject({won:true,repaired:true,repairReason:'prompt',repairCount:2})
})
