import {describe,it,expect,vi} from 'vitest'
import {Color,Scene,Vector3,type InstancedMesh} from 'three'
import {checkProject} from '../project'
import {rally,orbit} from './examples'
import {createFree,packFree} from './game'
import {surfaceKinds,backdropKinds,type DrawCommand} from './api'
import {materialLayer} from './surfaces'
import {artStyles} from '../../graphicsDirector'
import type {ShaderMaterial} from 'three'

function game(draw:string,base=rally){
  return {...base,scripts:[
    {id:'init',source:'s.x=0'},
    {id:'update',source:'s.x+=i.right;if(i.a)win()'},
    {id:'draw',source:draw},
  ]}
}
const block="box(s.x,0,0,1,2,3,'#3399cc',1,2,3)"
const finish=(k:string)=>block.replace('box(',"surface('"+k+"',")
describe('Creative scenery API',()=>{
  it('keeps validation, transforms, simulation and replay independent of the finish',()=>{
    const original=createFree(game(block))
    original.step(packFree(2))
    const expected=original.frame()
    for(const kind of surfaceKinds){
      const p=game(finish(kind))
      expect(checkProject(p)).toEqual([])
      const next=createFree(p)
      next.step(packFree(2))
      expect(next.frame()).toEqual({...expected,commands:[{...expected.commands[0],material:kind}]})
    }
  })
  it('keeps legacy helper declarations in the local scope',()=>{
    const p=game("function surface(x){box(x,1,2,3,4,5,'red')} surface(10)")
    expect(createFree(p).frame().commands).toEqual([{op:'box',args:[10,1,2,3,4,5,'red']}])
  })
  it('checks art arguments and frame boundaries before publishing',()=>{
    for(const src of [finish('timber'),finish('wood').replace('#3399cc','url(foo)'),finish('glass').replace('s.x',"'X'"),"surface('water')","backdrop('lost');"+block,"backdrop('reef');backdrop('grove');"+block]){
      expect(checkProject(game(src))).not.toEqual([])
    }
    expect(checkProject(game(finish('lava'),orbit))).not.toEqual([])
    for(const theme of backdropKinds){
      const call="backdrop('"+theme+"');"
      expect(checkProject(game(call+block))).toEqual([])
      expect(checkProject(game(call+"circle(5,5,5,'red')",orbit))).toEqual([])
      for(const base of [orbit,rally])expect(checkProject(game(call,base))).not.toEqual([])
    }
  })
  it('batches by transparency, updates changed ranges only and releases all allocations',()=>{
    const world=new Scene(),layer=materialLayer(world)
    const color=(v:unknown)=>String(v)
    const render=(frame:DrawCommand[])=>layer.update(frame,color,new Color(),1,new Vector3(1,1,1))
    const frame=createFree(game(surfaceKinds.map(finish).join(';'))).frame().commands
    render([])
    expect(world.children.length).toBe(0)
    render(frame)
    const [opaque,glass]=world.children as InstancedMesh[]
    expect(world.children).toHaveLength(2)
    expect([opaque.count,glass.count]).toEqual([9,1])
    const grade=(opaque.material as ShaderMaterial).uniforms.grade
    expect(grade.value).toBe(0)
    layer.update(frame,color,new Color(),1,new Vector3(1,1,1),artStyles[0])
    expect(grade.value).toBe(1)
    expect((glass.material as ShaderMaterial).uniforms.grade).toBe(grade)
    render(frame)
    expect(grade.value).toBe(0)
    const release=vi.fn()
    for(const m of [opaque,glass]){
      m.geometry.addEventListener('dispose',release)
      m.addEventListener('dispose',release)
    }
    const {instanceMatrix:mat}=opaque,first=mat.version
    render(structuredClone(frame))
    expect(mat.version).toBe(first)
    render(frame.map((v,i)=>i===3?{...v,material:'wood'}:v))
    expect(mat.version).toBe(first+1)
    expect(mat.updateRanges).toEqual([{start:48,count:16}])
    render([])
    expect(opaque.visible||glass.visible).toBe(false)
    render([frame[1]])
    expect(opaque.count).toBe(1)
    expect(opaque.geometry.getAttribute('skin').getX(0)).toBe(1)
    layer.dispose()
    expect(world.children.length).toBe(0)
    expect(release).toHaveBeenCalledTimes(4)
  })
})
