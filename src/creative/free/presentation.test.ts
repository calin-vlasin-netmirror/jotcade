import {Color,Matrix4,MeshBasicMaterial,PerspectiveCamera,RepeatWrapping,Scene} from 'three'
import {expect,test} from 'vitest'
import type {DrawCommand} from './api'
import {contactLayer} from './contacts'
import {makeScene} from './scene'
import {cloudTexture,skyLight} from './sky'
import {grainTexture} from './finish'
import {keyline,layoutHUD} from './hud'
import {spriteStamps} from './sprites'

const ground:DrawCommand={op:'box',args:[0,-.5,0,18,1,18,'#7cbb91']}
const model=(x:number,y:number,z:number,kind='robot'):DrawCommand=>({op:'model',args:[kind,x,y,z,2,'#00ff99']})

test('contact shadows land on the highest support, follow yaw and fade as a model jumps',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera()
  camera.position.set(0,5,10)
  const layer=contactLayer(scene,camera)
  const mesh=layer.mesh,density=mesh.geometry.getAttribute('density')
  const ledge:DrawCommand={op:'box',args:[0,.5,0,9,1,2,'#abcdef',Math.PI/2]}
  const frame=[ground,ledge,model(0,2,2),model(2,2,0),model(.68,2,2)]
  const matrix=(i:number)=>{const m=new Matrix4();mesh.getMatrixAt(i,m);return m.elements}
  let released=0
  mesh.geometry.addEventListener('dispose',()=>released++)
  const material=mesh.material
  if(!Array.isArray(material))material.addEventListener('dispose',()=>released++)
  layer.update(frame,96,false)
  expect(mesh.count).toBe(3)
  expect(matrix(0)[13]).toBeCloseTo(1)
  expect(matrix(1)[13]).toBeCloseTo(0)
  expect(density.getX(0)).toBeGreaterThan(density.getX(1))
  // Confine the soft stamp to the ledge, even at the edge of a rotated platform.
  expect(matrix(2)[0]/2).toBeCloseTo(.32)
  const version=mesh.instanceMatrix.version
  layer.update(frame,96,false)
  expect(mesh.instanceMatrix.version).toBe(version)
  layer.update(frame,96,true)
  expect(density.getX(0)).toBeLessThan(.5)
  layer.update([ground,model(0,3.6,0),model(1,1,0,'cloud'),model(9,1,0),model(20,1,0)],96,false)
  expect(mesh.visible).toBe(false)
  layer.update([ground,...Array.from({length:120},()=>model(0,1,0))],24,false)
  expect(mesh.count).toBe(24)
  layer.update([ground,...Array.from({length:120},()=>model(0,1,0))],240,false)
  expect(mesh.count).toBe(96)
  layer.update([ground,model(0,1,0,'tree'),model(2,1,0,'car')],1,false)
  expect(matrix(0)[12]).toBeCloseTo(2)
  const field:DrawCommand={op:'box',args:[0,-.5,0,80,1,80,'#7cbb91']}
  layer.update([field,model(0,1,20),model(0,1,0)],1,false)
  expect(matrix(0)[14]).toBeCloseTo(0)
  camera.position.y=-1
  layer.update([ground,model(0,1,0)],24,false)
  expect(mesh.visible).toBe(false)
  layer.dispose()
  expect(scene.children).toHaveLength(0)
  expect(released).toBe(2)
})

test('sky and ground detail use small repeatable textures with independent cleanup',()=>{
  const clouds=cloudTexture(),grain=grainTexture()
  expect(clouds.image.data!.length).toBe(128*128)
  expect(grain.image.data!.length).toBe(128*128*2)
  expect(grain.wrapT).toBe(RepeatWrapping)
  expect(grain.generateMipmaps).toBe(true)
  const material=new MeshBasicMaterial()
  const sky=skyLight(material)
  const uniforms:Record<string,{value:unknown}>={}
  type Shader=Parameters<typeof material.onBeforeCompile>[0]
  type Renderer=Parameters<typeof material.onBeforeCompile>[1]
  material.onBeforeCompile({uniforms,vertexShader:'',fragmentShader:''} as Shader,{} as Renderer)
  const top=new Color('#2277bb'),bottom=new Color('#fff0cd')
  sky.update(false,top,bottom,1)
  expect(uniforms.jcCirrus.value).toBeNull()
  sky.update(true,top,bottom,2)
  const map=uniforms.jcCirrus.value as typeof clouds
  expect(map.image.data).toBe(clouds.image.data)
  expect(map).not.toBe(clouds)
  sky.update(false,top,bottom,3)
  expect(uniforms.jcAtmosphere.value).toMatchObject({x:0})
  let disposed=0
  map.addEventListener('dispose',()=>disposed++)
  sky.dispose()
  expect(disposed).toBe(1)
  material.dispose()
  clouds.dispose()
  grain.dispose()
})

const color=String,blue=new Color('#2266ff')
const box=(x:number):DrawCommand=>({op:'box',args:[x,1,0,1,2,1,'#fefefe']})
test('identical worker frames keep GPU instance attributes resident, edits upload only touched spans',()=>{
  const view=makeScene(true,true)
  try{
    const frame=[box(1),box(2),box(3)]
    view.update(frame,color,blue)
    const batch=view.batches.box,matrix=batch.instanceMatrix,paint=batch.instanceColor!
    const versions=[matrix.version,paint.version]
    view.update(structuredClone(frame),color,blue)
    expect([matrix.version,paint.version]).toEqual(versions)
    expect(batch.count).toBe(3)
    frame[1].args[0]=7
    frame[1].args[6]='#88ffaa'
    view.update(frame,color,blue)
    expect(matrix.updateRanges).toEqual([{start:16,count:16}])
    expect(paint.updateRanges).toEqual([{start:3,count:3}])
    const p=new Color()
    batch.getColorAt(1,p)
    expect(p.getHexString()).toBe('88ffaa')
    const position=(i:number)=>{
      const m=new Matrix4()
      view.batches.box.getMatrixAt(i,m)
      return m.elements[12]
    }
    expect(position(1)).toBe(7)
    view.update([model(0,2,3),...frame],color,blue)
    expect(position(batch.count-1)).toBe(3)
    view.update(frame,color,blue)
    expect(position(0)).toBe(1)
    expect(position(2)).toBe(3)
    view.update([...frame,...Array.from({length:40},(_,i)=>box(4+i))],color,blue)
    expect(view.batches.box).not.toBe(batch)
    expect(position(1)).toBe(7)
    expect(position(42)).toBe(43)
    view.update([box(1)],()=>'#228899',blue)
    view.batches.box.getColorAt(0,p)
    expect(p.getHexString()).toBe('228899')
  }finally{view.dispose()}
})

test('replacing elements, dropping zero-size models and clearing artwork never reuse stale poses',()=>{
  const view=makeScene(true,true)
  const texture={naturalWidth:256,naturalHeight:256} as HTMLImageElement
  const sphere:DrawCommand={op:'sphere',args:[3,1,0,.5,'#2266ee']}
  try{
    const frame=[ground,box(1),sphere]
    view.update(frame,color,blue)
    expect(view.batches.box.count).toBe(2)
    view.update(frame,color,blue,texture)
    expect(view.batches.box.count).toBe(1)
    expect(view.batches.surface.count).toBe(1)
    view.update(frame,color,blue)
    expect(view.batches.box.count).toBe(2)
    frame[1].args[3]=0
    const hero=model(0,1,2)
    frame.unshift(hero)
    view.update(frame,color,blue)
    hero.args[4]=0
    view.update(frame,color,blue)
    expect(view.batches.box.count).toBe(1)
    expect(view.batches.sphere.count).toBe(1)
    const m=new Matrix4()
    view.batches.sphere.getMatrixAt(0,m)
    expect(m.elements[12]).toBeCloseTo(3)
  }finally{view.dispose()}
})

const text=(s:string,x:number,y:number,align='center'):DrawCommand=>({op:'text',args:[s,x,y,20,'#ffffff',align]})
const ctx={measureText:(s:string)=>({width:10*s.length})} as CanvasRenderingContext2D
test('mobile edge readouts stay legible and aligned without moving in-world labels or panel text',()=>{
  const instruction=text('Take the long bridge and spend 2 charges to freeze it',480,510)
  const left=text('Rain',120,500),right=text('Freeze',742,500)
  const panel:DrawCommand={op:'rect',args:[12,12,130,32,'#223344',8]}
  const score=text('Gems',77,28),center=text('100',400,270)
  const crowded=text('Burst!',955,7,'left')
  const commands=[instruction,left,right,panel,score,center,crowded]
  const before=structuredClone(commands)
  const labels=layoutHUD(ctx,commands,360)
  expect(labels.get(left)?.y).toBe(labels.get(right)?.y)
  expect(labels.get(right)?.y).toBeLessThan(483)
  expect(labels.get(left)?.size).toBeGreaterThan(20)
  expect(labels.get(score)).toMatchObject({backed:true,x:77,y:28})
  expect(labels.get(crowded)!.x+60).toBeLessThan(960)
  expect(labels.get(crowded)!.y).toBeGreaterThan(12)
  expect(labels.has(center)).toBe(false)
  expect(commands).toEqual(before)
  expect(keyline('#ffffff')).not.toBe(keyline('#000000'))
  expect(keyline('rgba(255,255,255,.3)')).toBeUndefined()
  expect(layoutHUD(ctx,Array.from({length:40},()=>text('x',300,20)),360).size).toBe(0)
})

test('only repeated small decals are cached, bounded per frame and isolated by destination',()=>{
  const surfaces:HTMLCanvasElement[]=[]
  const canvas=()=>({
    width:0,height:0,
    getContext:()=>new Proxy({},{get:()=>()=>{}}),
  }) as unknown as HTMLCanvasElement
  const destination=()=>({canvas:{ownerDocument:{createElement:()=>{
    const surface=canvas();surfaces.push(surface);return surface
  }}}}) as unknown as CanvasRenderingContext2D
  const out=destination()
  const stamps=spriteStamps(out,1)!
  expect(stamps('hero','#00aaff',40)).toBeUndefined()
  const cached=stamps('hero','#00aaff',40)
  expect(cached?.width).toBeLessThan(128)
  expect(stamps('hero','#00aaff',40)).toBe(cached)
  expect(stamps('hero','#00aaff',128)).toBeUndefined()
  expect(stamps('hero','#00aaff',128)).toBeUndefined()
  expect(stamps('hero','#ff0000',40)).toBeUndefined()
  expect(stamps('hero','#ff0000',40)).not.toBe(cached)
  for(const kind of ['ship','gem','heart','flower','star'])for(let i=0;i<2;i++)stamps(kind,'red',34)
  expect(surfaces).toHaveLength(4)
  expect(spriteStamps(out,1)!('hero','#00aaff',40)).toBe(cached)
  expect(spriteStamps(destination(),1)!('hero','#00aaff',40)).toBeUndefined()
})
