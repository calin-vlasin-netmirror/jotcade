import {Color,InstancedMesh,Matrix4,MeshLambertMaterial,RepeatWrapping,SRGBColorSpace,Vector3} from 'three'
import {expect,test} from 'vitest'
import {modelKinds,spriteKinds,type DrawCommand} from './api'
import {drawFlat} from './drawing'
import {modelParts} from './models'
import {makeScene,standIn} from './scene'
import {isLibraryKind} from '../../models3d/names'
import {backdropMap} from '../../game3d/artwork'
import type {ModelSpec} from '../../modelSpec'

const color=(value?:string|number)=>String(value)
const blue=new Color('#55aaff')

test('generated models batch by joint, cull offscreen copies and release buffers when the next game uses defaults',()=>{
  const modelHero:ModelSpec={version:1,parts:[0,1,2,3].map(i=>({
    shape:'box',joint:i===3?'head':'body',color:'#13bef4',glow:false,
    x:0,y:i*9+5,z:0,w:10,h:10,d:10,rx:0,ry:0,rz:0,
  }))}
  const art={modelHero},targets={modelHero:'hero'}
  const scene=makeScene(true)
  const commands:DrawCommand[]=[
    {op:'camera',args:[0,1,8,0,1,0]},
    ...[1,-1,120].map(x=>({op:'model',args:['hero',x,1,0,2,'red']})),
    {op:'model',args:['tree',0,1,1,2,'green']},
  ]
  const generated=()=>scene.world.children.filter((node):node is InstancedMesh=>
    node instanceof InstancedMesh&&node.geometry.hasAttribute('paint'))
  try{
    scene.update(commands,color,blue,undefined,art,targets)
    expect(scene.batches.box.count).toBe(0)
    expect(scene.batches.cone.count).toBe(3)
    const groups=generated()
    expect(groups).toHaveLength(2)
    let releases=0
    for(const batch of groups){
      expect(batch.count).toBe(2)
      batch.addEventListener('dispose',()=>releases++)
      batch.geometry.addEventListener('dispose',()=>releases++)
    }
    const matrix=new Matrix4()
    groups[0].getMatrixAt(0,matrix)
    expect(matrix.elements[12]).toBeCloseTo(1)
    expect(matrix.elements[10]).toBeCloseTo(-2)
    scene.update([],color,blue,undefined,art,targets)
    expect(generated()[0]).toBe(groups[0])
    expect(groups.every(g=>!g.visible)).toBe(true)
    scene.update(commands,color,blue)
    expect(generated()).toHaveLength(0)
    expect(scene.batches.box.count).toBeGreaterThan(0)
    expect(releases).toBe(4)
  }finally{scene.dispose()}
})
test('camera, mesh poses and material tints follow the generated frame and reset on replacement',()=>{
  const scene=makeScene(true)
  const {camera,batches}=scene
  try{
    scene.update([
      {op:'camera',args:[0,8,12,0,0,0,70]},
      {op:'box',args:[2,3,-4,2,3,4,'#55aaff',Math.PI/2]},
      {op:'sphere',args:[0,1,2,.5,'#ff0000']},
      {op:'sphere',args:[0,1,2,0,'#ffffff']},
    ],color,blue)
    expect(camera.position.toArray()).toEqual([0,8,12])
    expect(camera.fov).toBe(70)
    const matrix=new Matrix4()
    batches.box.getMatrixAt(0,matrix)
    const front=new Vector3(0,0,-.5).applyMatrix4(matrix)
    expect(front.x).toBeCloseTo(0)
    expect(front.y).toBeCloseTo(3)
    expect(front.z).toBeCloseTo(-4)
    const paint=new Color()
    batches.box.getColorAt(0,paint)
    expect(paint.getHexString()).toBe('55aaff')
    expect(batches.sphere.count).toBe(1)
    scene.update([{op:'model',args:['tree',2,3,-4,2,'#26cc78']}],color,blue)
    expect(camera.fov).toBe(55)
    expect(batches.box.visible).toBe(false)
    expect(batches.sphere.visible).toBe(false)
    expect(batches.cone.count).toBe(3)
    batches.cylinder.getMatrixAt(0,matrix)
    const root=new Vector3(0,-.5,0).applyMatrix4(matrix)
    expect(root.y).toBeCloseTo(2)
  }finally{scene.dispose()}
})
test('all approved models fit the instance pools, even the most complex combination',()=>{
  const scene=makeScene(false)
  try{
    // Library models wait behind a simple shape, so one kind per shape is enough.
    const shapes=new Map(modelKinds.map(kind=>[isLibraryKind(kind)?'wait '+standIn.get(kind):kind,kind]))
    for(const kind of shapes.values()){
      const parts=modelParts(isLibraryKind(kind)?standIn.get(kind)!:kind).length
      if(kind!=='ball')expect(parts).toBeGreaterThan(1)
      const frames:DrawCommand[]=Array.from({length:600},(_,i)=>({op:'model',args:[kind,i,0,0,1,'white']}))
      scene.update(frames,color,blue)
      const batches=Object.values(scene.batches)
      expect(batches).toHaveLength(6)
      expect(batches.reduce((sum,b)=>sum+b.count,0)).toBe(600*parts)
      for(const b of batches){
        expect(b.count).toBeLessThanOrEqual(b.instanceMatrix.count)
        expect(b.instanceMatrix.array.every(Number.isFinite)).toBe(true)
      }
    }
  }finally{scene.dispose()}
})
test('flat render fits 16:9 inside a square, draws every decal and keeps HUD transparent',()=>{
  const events:unknown[][]=[]
  const ctx=new Proxy({canvas:{width:480,height:480}},{
    get(target,key){
      return Reflect.has(target,key)?Reflect.get(target,key):(...args:unknown[])=>events.push([key,...args])
    },
  }) as unknown as CanvasRenderingContext2D
  const commands:DrawCommand[]=spriteKinds.map(kind=>({op:'sprite',args:[kind,100,200,30,'red',.2]}))
  commands.push({op:'text',args:['Test',480,270,24,'white','left']})
  commands.push({op:'clear',args:['#163166']})
  const count=drawFlat(ctx,commands,color,true)
  expect(count).toBe(spriteKinds.length+1)
  expect(events).toContainEqual(['translate',0,105])
  expect(events).toContainEqual(['scale',.5,.5])
  expect(events).toContainEqual(['fillText','Test',480,270])
  expect(events.filter(e=>e[0]==='rotate')).toHaveLength(spriteKinds.length)
  expect(events.filter(e=>e[0]==='restore')).toHaveLength(spriteKinds.length+1)
  expect(events.some(e=>e[0]==='fillRect')).toBe(false)
})

test('artwork replaces the 2D backdrop and named sprites without painting over the HUD',()=>{
  const events:unknown[][]=[]
  const ctx=new Proxy({canvas:{width:960,height:540}},{
    get(target,key){
      return Reflect.has(target,key)?Reflect.get(target,key):(...args:unknown[])=>events.push([key,...args])
    },
  }) as unknown as CanvasRenderingContext2D
  const image=(src:string)=>({src,naturalWidth:1024,naturalHeight:1024}) as HTMLImageElement
  const artwork={background:image('sky'),hero:image('hero'),pickup:image('coin'),enemy:image('enemy'),decoration:image('tree')}
  const commands:DrawCommand[]=['hero','enemy','gem','coin','star','heart'].map(name=>({op:'sprite',args:[name,50,50,64,'red',1]}))
  drawFlat(ctx,commands,color,false,artwork,6)
  expect(events.filter(e=>e[0]==='drawImage')).toEqual([
    ['drawImage',artwork.background,0,-210,960,960],
    ['drawImage',artwork.decoration,796,376,164,164],
    ['drawImage',artwork.hero,512,0,512,512,-50,-50,100,100],
    ['drawImage',artwork.enemy,-50,-50,100,100],
    ...Array(3).fill(['drawImage',artwork.pickup,-50,-50,100,100]),
  ])
  expect(events.filter(e=>e[0]==='rotate')).toHaveLength(commands.length)
  expect(events.some(e=>e[0]==='bezierCurveTo')).toBe(true)
  events.length=0
  drawFlat(ctx,commands,color,true,artwork)
  expect(events.some(e=>e[0]==='drawImage')).toBe(false)
})

test('3D sky crops centrally, textures tile on broad boxes only and reset between gallery cards',()=>{
  const scene=makeScene(false)
  const image={naturalWidth:1024,naturalHeight:1024} as HTMLImageElement
  const sky=backdropMap(image,16/9)
  try{
    expect(sky.repeat.toArray()).toEqual([1,9/16])
    expect(sky.offset.toArray()).toEqual([0,7/32])
    const frame:DrawCommand[]=[
      {op:'box',args:[0,0,0,50,.5,100,'#ffffff']},
      {op:'box',args:[0,2,0,.5,4,50,'#ffffff']},
      {op:'box',args:[0,1,0,.1,.1,80,'#ffffff']},
      {op:'model',args:['car',0,1,0,10,'red']},
    ]
    scene.update(frame,color,blue,image)
    const {surface,box}=scene.batches
    expect(surface.count).toBe(2)
    expect((box.material as MeshLambertMaterial).map).toBeNull()
    const material=surface.material as MeshLambertMaterial
    const map=material.map!
    expect(map.image).toBe(image)
    expect(map.colorSpace).toBe(SRGBColorSpace)
    expect(map.wrapS).toBe(RepeatWrapping)
    let disposed=0
    map.addEventListener('dispose',()=>disposed++)
    scene.update(frame,color,blue,image)
    expect(material.map).toBe(map)
    scene.update(frame,color,blue)
    expect(surface.visible).toBe(false)
    expect(material.map).toBeNull()
    expect(disposed).toBe(1)
  }finally{sky.dispose();scene.dispose()}
})
