import { Box3, Color, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, test, vi } from 'vitest'
import { modelJoints, modelShapes, type ModelPiece, type ModelSpec } from '../modelSpec'
import { disposeModel, generatedModel, poseModel } from './generatedModel'
import { drawModel2d } from './generatedModel2d'
import { surfaceShader } from './sculpt'

function piece(fields:Partial<ModelPiece>={}):ModelPiece {
  return {shape:'box',color:'#2678de',joint:'body',glow:false,
    x:0,y:40,z:0,w:20,h:40,d:10,rx:0,ry:0,rz:0,...fields}
}
const robot:ModelSpec={version:1,parts:[
  piece(),piece({joint:'head',shape:'ball',y:70,w:26,h:26,d:22}),
  piece({joint:'head',y:70,z:11,w:16,h:4,d:3,color:'#ff8020',glow:true}),
  piece({joint:'leftArm',shape:'capsule',x:14,w:8,h:30}),
  piece({joint:'rightArm',shape:'capsule',x:-14,w:8,h:30}),
  piece({joint:'leftLeg',x:6,y:11,w:8,h:22}),
  piece({joint:'rightLeg',x:-6,y:11,w:8,h:22}),
]}

describe('generated models',()=>{
  test.each(modelShapes)('%s uses full dimensions and unit normals within the triangle budget',shape=>{
    const parts=[1,2,3,4].map(n=>piece({shape,x:17,z:-12,w:20/n,h:40/n,d:10/n}))
    const root=generatedModel({version:1,parts})
    const box=new Box3().setFromObject(root,true)
    const size=box.getSize(new Vector3())
    expect(size.x).toBeCloseTo(.5)
    expect(size.y).toBeCloseTo(1)
    expect(size.z).toBeCloseTo(.25)
    expect(box.getCenter(new Vector3()).distanceTo(new Vector3(0,.5,0))).toBeLessThan(1e-6)
    expect(root.children).toHaveLength(1)
    const geometry=(root.children[0] as Mesh).geometry
    expect(geometry.index).toBeNull()
    const normal=geometry.getAttribute('normal'),n=new Vector3()
    expect(normal.count/3).toBeLessThanOrEqual(parts.length*144)
    let error=0
    for(let i=0;i<normal.count;i++)error=Math.max(error,Math.abs(n.fromBufferAttribute(normal,i).length()-1))
    expect(error).toBeLessThan(1e-6)
    disposeModel(root)
  })

  test('keeps idle feet grounded and moves the hips with the body during a stride',()=>{
    const root=generatedModel(robot)
    const body=root.getObjectByName('body')!,leg=root.getObjectByName('leftLeg')!
    const rest=body.position.y-leg.position.y
    for(const time of [.5,1,1.5,2]){
      poseModel(root,time,0)
      expect(new Box3().setFromObject(root,true).min.y).toBeCloseTo(0,6)
    }
    poseModel(root,Math.PI/24,1)
    expect(body.position.y-leg.position.y).toBeCloseTo(rest,6)
    disposeModel(root)
  })

  test('fits the entire rotated model to a unit box without distorting wide props',()=>{
    const parts=[-30,-10,10,30].map(x=>piece({x,rz:90}))
    const root=generatedModel({version:1,parts})
    const box=new Box3().setFromObject(root,true)
    expect(box.min.x).toBeCloseTo(-.5)
    expect(box.max.x).toBeCloseTo(.5)
    expect(box.min.y).toBeCloseTo(0)
    expect(box.max.y).toBeCloseTo(.2)
    expect(box.max.z).toBeCloseTo(.05)
    expect(root.userData.height).toBeCloseTo(.2)
    disposeModel(root)
  })

  test('merges by joint, preserving glow, display colors and linear vertex colors',()=>{
    const material=surfaceShader(0,false)
    const root=generatedModel(robot,material)
    expect(root.children.map(child=>child.name)).toEqual(modelJoints)
    const head=root.getObjectByName('head') as Mesh
    expect(head.material).toBe(material)
    const paint=head.geometry.getAttribute('paint'),color=head.geometry.getAttribute('color')
    expect(paint.getW(0)).toBe(0)
    expect(paint.getW(paint.count-1)).toBe(1)
    expect(paint.getY(paint.count-1)).toBeCloseTo(128/255)
    expect(color.getY(color.count-1)).toBeCloseTo(new Color('#ff8020').g)
    disposeModel(root)
  })

  test('clones share geometry, swing opposite limbs and return to rest without drift',()=>{
    const root=generatedModel(robot),clone=root.clone()
    const leg=clone.getObjectByName('leftLeg') as Mesh
    const original=root.getObjectByName('leftLeg') as Mesh
    expect(leg.geometry).toBe(original.geometry)
    const step=Math.PI/24
    poseModel(clone,step,1)
    expect(leg.rotation.x).toBeGreaterThan(0)
    expect(clone.getObjectByName('rightLeg')!.rotation.x).toBeCloseTo(-leg.rotation.x)
    expect(clone.getObjectByName('leftArm')!.rotation.x).toBeLessThan(0)
    expect(original.rotation.x).toBe(0)
    poseModel(clone,step,0)
    expect(leg.rotation.x).toBeCloseTo(0)
    expect(clone.getObjectByName('head')!.rotation.y).not.toBe(0)
    poseModel(clone,0,0)
    expect(new Box3().setFromObject(clone,true)).toEqual(new Box3().setFromObject(root,true))
    disposeModel(root)
  })

  test('bends weighted knees and elbows on generated characters without mutating siblings or the bind pose',()=>{
    const root=generatedModel(robot)
    const arm=(actor:typeof root)=>(actor.getObjectByName('leftArm') as Mesh).geometry
    const leg=(actor:typeof root)=>(actor.getObjectByName('leftLeg') as Mesh).geometry
    const read=(g:ReturnType<typeof arm>)=>g.attributes.position.array.slice()
    const rest=read(arm(root))
    const stance=read(leg(root))
    const sibling=root.clone()
    poseModel(root,.52,1,undefined,'attack')
    const strike=read(arm(root))
    expect(strike).not.toEqual(rest)
    poseModel(sibling,.08,1,undefined,'jump')
    expect(read(leg(sibling))).not.toEqual(stance)
    expect(read(arm(root))).toEqual(strike)
    expect(arm(root).attributes.bindPoint.array).toEqual(rest)
    expect(read(arm(sibling))).not.toEqual(strike)
    for(let i=0;i<60;i++)poseModel(root,i/30,1)
    poseModel(root,0,0)
    expect(read(arm(root))).toEqual(rest)
    expect(read(leg(root))).toEqual(stance)
    disposeModel(root);disposeModel(sibling)
  })

  test('releases each buffer and the shared preview material exactly once',()=>{
    const root=generatedModel(robot)
    const spies=root.children.map(child=>vi.spyOn((child as Mesh).geometry,'dispose'))
    const material=vi.spyOn((root.children[0] as Mesh).material as ReturnType<typeof surfaceShader>,'dispose')
    disposeModel(root)
    for(const spy of [...spies,material])expect(spy).toHaveBeenCalledOnce()
  })

  test('the software preview depth-tests front details independently of draw order',()=>{
    const parts=[piece({z:6,w:8,h:8,d:4,color:'#ff8040',glow:true}),piece(),
      piece({x:-12,w:4,h:16}),piece({x:12,w:4,h:16})]
    const root=generatedModel({version:1,parts})
    const camera=new PerspectiveCamera(30,1,.1,10)
    const data=new Uint8ClampedArray(100*100*4)
    const canvas={width:100,height:100}
    const ctx={canvas,createImageData:vi.fn(()=>({...canvas,data})),putImageData:vi.fn()} as unknown as CanvasRenderingContext2D
    camera.position.set(0,.5,2.6)
    drawModel2d(ctx,root,camera)
    const middle=4*(50*100+50)
    expect(Array.from(data.slice(middle,middle+4))).toEqual([255,128,64,255])
    expect(data[3]).toBe(0)
    root.rotation.y=Math.PI
    drawModel2d(ctx,root,camera)
    expect(data[middle+2]).toBeGreaterThan(data[middle])
    expect(ctx.createImageData).toHaveBeenCalledOnce()
    disposeModel(root)
  })
})
