import {PerspectiveCamera} from 'three'
import {expect,it,vi} from 'vitest'
import {checkProject} from '../project'
import type {DrawCommand} from './api'
import {drawFlat} from './drawing'
import {orbit,rally} from './examples'
import {createFree,packFree} from './game'
import {paintSlot} from './palette'
import {localizedFrame} from './rewards'
import {sceneOverlay} from './worldLabels'

const block="box(s.x,0,0,2,1,2,'#3366ff');"
const name="worldLabel('Pier[[ro]]Debarcader',s.x,1,0,18,'#eeeeff');"
function game(draw:string,base=rally){
  return {...base,scripts:[
    {id:'init',source:'s.x=0'},
    {id:'update',source:'s.x+=i.right;if(i.a)win()'},
    {id:'draw',source:draw},
  ]}
}
function marker(text:string,x=0,y=0,z=0,size=20):DrawCommand{
  return {op:'worldLabel',args:[text,x,y,z,size,'#fefefe']}
}
function camera(){
  const cam=new PerspectiveCamera(90,16/9,.04,100)
  cam.position.z=10
  return cam
}
function paint(layer:DrawCommand[],width=960){
  const text=vi.fn()
  const ctx={
    canvas:{width:960,height:540},save(){},restore(){},resetTransform(){},clearRect(){},
    translate(){},scale(){},beginPath(){},rect(){},clip(){},fillText:text,strokeText(){},
    measureText:(s:string)=>({width:s.length*10}),
  } as unknown as CanvasRenderingContext2D
  drawFlat(ctx,layer,String,true,undefined,0,width)
  return text.mock.calls
}

it('accepts 3D markers without changing simulation, palette slots or localized HUD semantics',()=>{
  const p=game(block+name)
  expect(checkProject(p)).toEqual([])
  const sim=createFree(p),control=createFree(game(block))
  sim.step(packFree(2));control.step(packFree(2))
  expect(sim.snapshot()).toEqual(control.snapshot())
  const frame=sim.frame()
  expect(frame.commands[1]).toEqual({op:'worldLabel',args:['Pier[[ro]]Debarcader',1,1,0,18,'#eeeeff']})
  expect(paintSlot(frame.commands[1])).toBeUndefined()
  expect(localizedFrame(frame,'ro').commands[1].args[0]).toBe('Debarcader')
  expect(frame.commands[1].args[0]).toBe('Pier[[ro]]Debarcader')
})

it('requires a 3D game, visible geometry, correct arity and safe arguments',()=>{
  for(const p of [
    game(name),game("circle(22,22,4,'red');"+name,orbit),game(block+name.replace('s.x','false')),
    game(block+name.replace(',18,',',')),game(block+name.replace('#eeeeff','url(unsafe)')),
  ])expect(checkProject(p)).not.toEqual([])
})

it('keeps a legacy module named worldLabel and ordinary text at authored coordinates',()=>{
  const p=game("worldLabel(4);text('Old',3,4,20,'red')")
  p.scripts.push({id:'helpers',source:"function worldLabel(x){box(x,0,0,2,2,2,'blue')}"})
  expect(checkProject(p)).toEqual([])
  const commands=createFree(p).frame().commands
  expect(commands[0]).toEqual({op:'box',args:[4,0,0,2,2,2,'blue']})
  expect(sceneOverlay(camera(),commands)).toEqual([{op:'text',args:['Old',3,4,20,'red']}])
})

it('uses the current camera on every frame and clips at all six planes',()=>{
  const cam=camera()
  const commands=[marker('Near'),marker('High',2,2),marker('Left',-24),marker('Right',24),
    marker('Up',0,12),marker('Low',0,-12),marker('Close',0,0,9.99),marker('Far',0,0,-101),marker('Behind',0,0,12)]
  const original=structuredClone(commands)
  expect(sceneOverlay(cam,commands).map(c=>c.args.slice(0,3))).toEqual([['Near',480,270],['High',534,216]])
  cam.position.x=2
  expect(sceneOverlay(cam,commands)[0].args[1]).toBe(426)
  cam.lookAt(0,0,0)
  // Turning changes depth order and brings the left marker into view.
  expect(sceneOverlay(cam,commands).map(c=>c.args.slice(0,2))).toEqual([['High',534],['Near',480],['Left',54]])
  expect(commands).toEqual(original)
})

it('gives the HUD first choice, then nearer markers, and omits the rest if crowded',()=>{
  const hud:DrawCommand={op:'text',args:['HUD',480,270,20,'red']}
  const anchors=Array.from({length:12},(_,n)=>marker(String(n),0,0,n-8))
  const calls=paint(sceneOverlay(camera(),[hud,...anchors]))
  expect(calls.map(c=>c[0])).toEqual(['11','10','9','8','HUD'])
  expect(new Set(calls.map(c=>c[2])).size).toBe(5)
  expect(calls.at(-1)?.slice(0,3)).toEqual(['HUD',480,270])
})

it('bounds work, label width, fitted font size and edge displacement on a narrow display',()=>{
  const layer=sceneOverlay(camera(),Array.from({length:600},(_,i)=>marker(String(i))))
  expect(layer).toHaveLength(32)
  const [top,bottom]=paint(sceneOverlay(camera(),[
    marker('High'.repeat(18),-17.7,9.95,0,300),marker('Low',17.7,-9.95,0,16),
  ]),320)
  expect(top[0]).toMatch(/…$/)
  expect(top[1]-top[3]/2).toBeGreaterThanOrEqual(8)
  expect(top[2]).toBeGreaterThan(21)
  expect(bottom[1]+bottom[3]/2).toBeLessThanOrEqual(952)
  expect(bottom[2]).toBeLessThan(528)
})

