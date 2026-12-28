import {expect,test} from 'vitest'
import type {CreativeProject} from '../../src/creative/types'
import {controlFailure,directionCorrection} from './controlRegression'

const request='Corectează direcțiile inversate. Când apăs săgeata stânga, ursul trebuie să meargă la stânga, iar la dreapta să meargă la dreapta. Păstrează restul jocului.'
const broken='s.x=clamp(s.x+(i.left?0.16:0)-(i.right?0.16:0),-3,3);'
const fixed='s.x=clamp(s.x+(i.right?0.16:0)-(i.left?0.16:0),-3,3);'
const flat="circle(480+s.x*100,270,16,'#fff');"
const space="camera(0,5,9,0,0,-4,55); sphere(s.x,0.78,0,0.6,'#fff');"
function project(update:string,draw=flat):CreativeProject{
  return {version:1,title:'Glacier',objective:'Escape',format:draw.includes('camera(')?'3d':'2d',
    memory:'',scenes:[],scripts:[{id:'init',source:'s.x=0;'},{id:'update',source:update+'if(i.a)score(1);'},{id:'draw',source:draw}]}
}

test.each([request,'Fix inverted left/right controls.', 'Repară comenzile greșite pe stânga și dreapta.'])('detects a repair request %s',prompt=>{
  expect(directionCorrection(prompt)).toBe(true)
})
test.each(['Change left/right to A/D.', 'Inversează stânga și dreapta.', 'Make left/right intentionally reversed.',
  'Fix inverted up and down.', 'Fix arrows and add a label in the top right.', 'Keep left/right inverted.'])('avoids remaps and deliberate inversion %s',prompt=>{
  expect(directionCorrection(prompt)).toBe(false)
})
test.each([flat,space])('requires left and right travel at two live ticks for %s',draw=>{
  const original=project(broken,draw)
  expect(controlFailure(original,project(fixed,draw),request)).toBeUndefined()
  expect(controlFailure(original,original,request)).toMatch(/reversed/)
  expect(controlFailure(original,project(broken,draw+"text('left/right',120,30,18,'#fff');"),request)).toMatch(/reversed/)
  for(const update of ['s.x=0;','if(i.right)s.x++;','if(tick<=3){'+fixed+'}else{'+broken+'}']){
    expect(controlFailure(original,project(update,draw),request)).toMatch(/reversed/)
  }
  for(const change of ['s.x+=.01;','score(tick);','stage(2);','lose();']){
    expect(controlFailure(original,project(fixed+change,draw),request)).toMatch(/idle playfield/)
  }
})
test('checks actual projection with the camera behind the subject',()=>{
  const behind=space.replace('5,9,0,0,-4','5,-9,0,0,4')
  const game=project(fixed,behind)
  expect(controlFailure(game,game,request)).toMatch(/reversed/)
  expect(controlFailure(game,project(broken,behind),request)).toBeUndefined()
})
test('a different moving prop cannot substitute for the original player',()=>{
  const marker="circle(480,200,12,'#abc');"
  const game=project(broken,flat+marker)
  const fake=project(fixed,flat.replace('480+s.x*100','480')+marker.replace('480','480+s.x*100'))
  expect(controlFailure(game,fake,request)).toMatch(/reversed/)
})
test('abstains on a moving camera, ambiguous scenery, or a HUD-only response',()=>{
  for(const draw of [space.replace('camera(0','camera(s.x'),flat+flat.replace('+s.x','-s.x'),"text(s.x,50,30,12,'#fff');"]){
    const game=project(broken,draw)
    expect(controlFailure(game,game,request)).toBeUndefined()
  }
})
