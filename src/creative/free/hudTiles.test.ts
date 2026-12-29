import {expect,test} from 'vitest'
import {layoutHUD} from './hud'
import type {DrawCommand} from './api'

const ctx={font:'',measureText:(text:string)=>({width:text.length*11,actualBoundingBoxAscent:8,actualBoundingBoxDescent:8})} as unknown as CanvasRenderingContext2D
test('readouts keep their place on their panels above a floor of many tiles',()=>{
  const tiles=Array.from({length:60},(_,k):DrawCommand=>({op:'rect',args:[k%12*80,Math.floor(k/12)*18,80,18,'#443322']}))
  const panel:DrawCommand={op:'rect',args:[262,12,480,58,'#101018']},title:DrawCommand={op:'text',args:['The missing necklace',502,30,20,'#ffcc55','center']},goal:DrawCommand={op:'text',args:['Talk to Lady Ashby',502,53,17,'#ffffff','center']}
  const labels=layoutHUD(ctx,[...tiles,panel,title,goal],960)
  expect(labels.get(title)).toMatchObject({y:30,backed:true})
  expect(labels.get(goal)).toMatchObject({y:53,backed:true})
  // A line on a dialog is not moved by the floor below it.
  const floor=Array.from({length:12},(_,k):DrawCommand=>({op:'rect',args:[k*80,440,80,100,'#443322']})),dialog:DrawCommand={op:'rect',args:[56,360,848,162,'#101018']},more:DrawCommand={op:'text',args:['Space',850,502,15,'#ffffff','center']}
  expect(layoutHUD(ctx,[...floor,dialog,more],960).get(more)).toMatchObject({y:502})
})
