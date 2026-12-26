import {expect,test} from 'vitest'
import {isModelSpec} from './modelSpec'
import {readMesh} from './importMesh'
import {emboss} from './imageModel'
import {generatedModel,poseModel,disposeModel} from './game3d/generatedModel'
import {crew,productionBrief,reviewTask,sampleFrame} from './production'
import {gamepadState} from './creative/gamepad'

function model(){
  const bytes=Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0,0,1,0,0,0,1,0,1,0,0]).buffer)
  const doc={asset:{version:'2.0'},buffers:[{uri:'data:application/octet-stream;base64,'+bytes.toString('base64'),byteLength:bytes.length}],
    nodes:[{mesh:0,name:'head'}],scenes:[{nodes:[0]}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    bufferViews:[{buffer:0,byteLength:bytes.length}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},
      {bufferView:0,componentType:5126,count:2,type:'SCALAR',byteOffset:36},
      {bufferView:0,componentType:5126,count:2,type:'VEC4',byteOffset:44}],
    animations:[{samplers:[{input:1,output:2}],channels:[{sampler:0,target:{node:0,path:'rotation'}}]}]}
  return {doc,bytes}
}
const encode=(data:object)=>Buffer.from(JSON.stringify(data))
test('rigid glTF and GLB share bounded geometry and animate one rotation channel',()=>{
  const {doc,bytes}=model()
  const mesh=readMesh(encode(doc))
  expect(isModelSpec(mesh)).toBe(true)
  expect(mesh.parts[0].vertices).toHaveLength(9)
  const group=generatedModel(mesh)
  poseModel(group,.5,1)
  expect(group.children[0].quaternion.y).toBeCloseTo(.707,2)
  disposeModel(group)
  const json=encode({...doc,buffers:[{byteLength:bytes.length}]})
  const padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)])
  const glb=Buffer.concat([Buffer.from(new Uint32Array([0x46546c67,2,padded.length+bytes.length+28,padded.length,0x4e4f534a]).buffer),
    padded,Buffer.from(new Uint32Array([bytes.length,0x004e4942]).buffer),bytes])
  expect(readMesh(glb)).toEqual(mesh)
})
test('reject external, corrupt, cyclic and oversized mesh inputs',()=>{
  const {doc}=model()
  expect(()=>readMesh(encode({...doc,buffers:[{uri:'https://example.invalid/data'}]}))).toThrow()
  expect(()=>readMesh(encode({...doc,nodes:[{children:[0]}]}))).toThrow()
  expect(()=>readMesh(encode({...doc,bufferViews:[{buffer:0,byteLength:1}]}))).toThrow()
  const mesh=readMesh(encode(doc))
  mesh.parts[0].vertices=Array(54009).fill(0)
  expect(isModelSpec(mesh)).toBe(false)
})
test('sprites become closed reliefs with transparent pixels removed',()=>{
  const pixels=new Uint8ClampedArray(20*20*4)
  expect(()=>emboss(pixels)).toThrow()
  pixels.set([255,0,0,255])
  const one=emboss(pixels)
  expect(one.parts[0].vertices).toHaveLength(12*9)
  pixels.fill(255)
  expect(isModelSpec(emboss(pixels))).toBe(true)
})
test('review prompts keep the requested action and bounded, separate image metrics',()=>{
  const frame=sampleFrame(new Uint8ClampedArray(80).fill(255))
  expect(frame).toContain('100% highlights')
  expect(reviewTask(3,'More light','',frame,500)).toContain(frame)
  expect(sampleFrame(new Uint8ClampedArray(4))).toBe('')
  const reviews=crew.map((_,i)=>reviewTask(i,'Light the path','x'.repeat(900),frame,500))
  for(const r of reviews){expect(r.length).toBeLessThanOrEqual(500);expect(r).toContain('Light the path')}
  expect(productionBrief('Light the path',reviews,500).length).toBeLessThanOrEqual(500)
})
test('controller dead zone, digital fallback, aiming and action buttons',()=>{
  const buttons=Array.from({length:16},(_,i)=>({pressed:[0,2,14].includes(i),value:0,touched:false}))
  expect(gamepadState({axes:[.02,-.8,.25,-.5],buttons})).toMatchObject({x:-1,y:-.8,turn:.25,look:.5,jump:true,use:true,bits:53})
  expect(gamepadState({axes:[.07,-.13],buttons:[]})).toMatchObject({bits:0,x:0,y:0})
})
