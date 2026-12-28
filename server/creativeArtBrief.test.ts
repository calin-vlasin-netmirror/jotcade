import {expect,test} from 'vitest'
import {drawApi,maxDrawCommands} from '../src/creative/free/api'
import {prepareCreative} from './creative'
import {componentPlan,repairPlan} from './creativeComponents'
import {isolateRepair} from './creativeRepair'

const request='Seen from behind, a striped lemur rides a red unicycle. Two cranes follow close behind.'
const logic={
  result:'project',format:'2d',title:'Race',objective:'Reach the finish',memory:'',
  init:['s.rider={x:120,y:220}; s.distance=0; s.gap=35;',
    "let note='s.fake=1'; // s.ghost=2", 'if(false){s.unseen=0;} s.distance=1;'],
  update:['s.distance+=1; s.gap-=0.02;'],modules:[],composition:null,
}

function artist(body:string,patch=logic){
  const plan=componentPlan(body)!
  const wire=JSON.parse(plan.view(patch).body)
  return {wire,input:JSON.parse(wire.input),rules:JSON.parse(plan.rules.body)}
}

test('drawing gets the full creator request, real initialized fields and a format-specific renderer guide',()=>{
  const {wire,input,rules}=artist(prepareCreative(request,undefined,[],'2d').body)
  expect(input.request).toBe(request)
  expect(input.acceptedLogic).toEqual(logic)
  expect(input.drawingFields).toEqual(['s.rider','s.distance','s.gap'])
  expect(wire.instructions).not.toContain(request)
  expect(rules.instructions).toContain('same changing gap or positions used for capture')
  expect(JSON.parse(rules.input)).not.toHaveProperty('drawingFields')
  expect(wire.text.format.schema.required).toEqual(['result','format','draw'])
  expect(wire.max_output_tokens).toBe(3600)
  for(const detail of ['original creator request in request','helmeted humanoid','original silhouette','recognizable features',
    'movement gear','rear view','actual gap','requested proximity','far to near','triangle('+drawApi.triangle+')',maxDrawCommands+' draw calls']){
    expect(wire.instructions).toContain(detail)
  }
  expect(wire.instructions).not.toContain("sprite('hero',")
  expect(wire.instructions).not.toContain('Use sprite subjects instead of circles')
  expect(wire.instructions).not.toContain('2d example {')
})

test('an approved step preserves the original creator wording even when the step summary omits it',()=>{
  const prepared=prepareCreative('Developer build. Implement only this step. Reach the finish.',undefined,
    [{role:'user',text:request},{role:'assistant',text:'Approved first step'}],'2d')
  const {wire,input}=artist(prepared.body)
  expect(input.history[0].text).toBe(request)
  expect(wire.instructions).toContain('original creator request in history[0].text')
  expect(wire.instructions).not.toContain(request)
})

test('a 3D view resolves unchanged init against the saved files and uses actual world signatures',()=>{
  const wire=JSON.parse(prepareCreative('A glider over cliffs',undefined,[],'3d').body)
  wire.input=JSON.stringify({...JSON.parse(wire.input),current:{init:['s.glide=2;s.yaw=0;']}})
  const view=artist(JSON.stringify(wire),{...logic,format:'3d',init:[]})
  expect(view.input.drawingFields).toEqual(['s.glide','s.yaw'])
  expect(view.wire.instructions).toContain('camera('+drawApi.camera+')')
  expect(view.wire.instructions).toContain('cylinder('+drawApi.cylinder+')')
  expect(view.wire.instructions).not.toContain('3d example {')
  expect(view.wire.instructions).not.toContain('rotated side profile')
  expect(artist(JSON.stringify(wire),{...logic,format:'3d',init:['s.invalid=;']}).input.drawingFields).toBeUndefined()
})

test.each(['Playtest prompt mismatch. appearance','Playtest prompt mismatch. equipment motion','draw.js: Unexpected token (1:1)'])(
  'a drawing correction keeps the creator request and frozen gameplay for %s',reason=>{
    const rejectedPatch={...logic,draw:['bad()']}
    const focus=isolateRepair(rejectedPatch,reason,true)!
    const body=prepareCreative('Developer build. Repair the rendered game.',undefined,[],'2d').build({rejectedPatch})
    const wire=JSON.parse(body)
    wire.input=JSON.stringify({...JSON.parse(wire.input),implementation:{originalRequest:request}})
    const repair=repairPlan(JSON.stringify(wire),focus,rejectedPatch)
    const view=JSON.parse(repair.body),input=JSON.parse(view.input)
    expect(input.implementation.originalRequest).toBe(request)
    expect(view.instructions).toContain('original creator request in implementation.originalRequest')
    expect(view.instructions).toContain('repair.rejectedPatch as a patch over current')
    expect(view.instructions).toContain('original silhouette')
    expect(input).not.toHaveProperty('acceptedLogic')
    expect(input.drawingFields).toEqual(['s.rider','s.distance','s.gap'])
    const draw=["circle(s.rider.x,s.rider.y,20,'#ffffff');"]
    expect(repair.merge({result:'project',format:'2d',draw})).toEqual({...logic,draw})
    expect(()=>repair.merge({result:'project',format:'2d',draw,init:[]})).toThrow()
  })
