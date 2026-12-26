import {describe,expect,it} from 'vitest'
import {frostSpec} from '../../arena/frostveil/spec'
import {mapObjects} from '../../arena/mapEdit'
import {validArena} from '../../arena/spec'
import {defaultScene,newNode} from '../scene'
import type {BlendFile,BlendObject} from './readBlend'
import type {FieldCapture,FieldRoot} from './field'
import {fieldIdentity,reviewMap,verifyStamp} from './roundtrip'

const tower='tower-0-1',camp='camp-265-435',waypoint='waypoint-1-1',box='studio:box'
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
const towerMatrix=[2,0,0,0,0,.5,0,0,0,0,1.5,0,3,4,5,1]
const floats=(...values:number[])=>Buffer.from(Float32Array.from(values).buffer).toString('base64')
const groundPoints=[0,0,0,1,0,0,0,-1,0]
const fortPoints=[3,-5,4,5,-5,4,3,-5,4.5]

function fixture(){
  const arena=structuredClone(frostSpec)
  const scene={...defaultScene(),nodes:[newNode('group','parent'),{...newNode('box','box'),parent:'parent'}]}
  const roots:FieldRoot[]=[{id:'ground',kind:'ground',name:'Ground',p:[0,0,0]}]
  for(const {id,kind,label,x,y} of mapObjects(arena)){
    roots.push({id,name:label,kind,p:[(x-500)/20,0,(y-500)/20]})
  }
  roots.push({id:'studio:parent',name:'Group',kind:'group',p:[0,0,0]},
    {id:box,name:'Box',kind:'box',parent:'studio:parent',p:[0,0,0]})
  const field:FieldCapture={
    roots,version:2,ground:'',sky:'#ffffff',sun:'#ffffff',ambient:1,
    meshes:[
      {name:'Floor',pos:floats(0,0,0,1,0,0,0,0,1),material:'#ffffff'},
      {name:'bastion',pos:floats(0,0,0,1,0,0,0,1,0),material:'#778899'},
      {name:'keystone',pos:floats(0,0,0,1,0,0,0,1,0),material:'#eeeeee'},
    ],
    instances:[
      {root:'ground',mesh:0,m:identity},{root:tower,mesh:1,m:towerMatrix},{root:tower,mesh:2,m:towerMatrix}
    ],
  }
  const file:BlendFile={version:402,objects:roots.map(({id,name,kind,p,parent}):BlendObject=>({
    id,name,kind,parent:roots.find(r=>r.id===parent)?.name??null,
    location:[p[0],-p[2],p[1]],rotation:[0,0,0],scale:[1,1,1],color:[1,1,1,1],unsupported:[],
  }))}
  const get=(id:string)=>file.objects.find(o=>o.id===id)!
  function sculpt(id:string,points:number[]){
    Object.assign(get(id),{vertices:Float32Array.from(points),meshChanged:true})
  }
  const review=()=>reviewMap(arena,scene,field,file)
  return {arena,scene,field,file,get,sculpt,review}
}

describe('map identity and import review',()=>{
  it('uses stable key order and rejects missing, duplicate and stale map stamps',async()=>{
    const {arena,scene,file,get}=fixture()
    const key=await fieldIdentity(arena,scene)
    expect(key).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    const reordered=Object.fromEntries(Object.entries(scene).reverse()) as typeof scene
    expect(await fieldIdentity(arena,reordered)).toBe(key)
    expect(()=>verifyStamp(file,key)).toThrow('Different map')
    const stamp={...get('ground'),id:undefined,name:'JC@'+key}
    file.objects.push(stamp)
    expect(()=>verifyStamp(file,key)).not.toThrow()
    for(const current of [
      await fieldIdentity({...arena,mapEdits:{[tower]:{x:380,y:620}}},scene),
      await fieldIdentity({...arena,sculpt:[[500,500,5]]},scene),
      await fieldIdentity({...arena,meshEdits:{[tower]:{bastion:[[1,2,3,4]]}}},scene),
      await fieldIdentity(arena,{...scene,ambient:1.5}),
    ])expect(()=>verifyStamp(file,current)).toThrow('Different map')
    file.objects.push(stamp)
    expect(()=>verifyStamp(file,key)).toThrow('Different map')
  })

  it('preserves a renamed, otherwise untouched map and ignores Blender precision noise',()=>{
    const {arena,scene,get,review}=fixture()
    get(tower).name='Nord'
    get(tower).location[0]+=.000001
    get(tower).rotation[0]+=.000001
    expect(review()).toEqual({arena,scene,focus:'',changes:[],notes:[]})
  })

  it('reconciles Z-up movement, local rotation, scale, color and bend edits into a new playable arena',()=>{
    const {arena,scene,get,review}=fixture()
    const before=structuredClone({arena,scene})
    Object.assign(get(tower),{location:[-6,-6,.75],scale:[1.25,1.5,2],rotation:[0,0,.5],color:[1,0,0,1]})
    get(waypoint).location=[.5,-.5,.1]
    const result=review()
    expect(result.arena.mapEdits).toEqual({[tower]:{x:380,y:620},[waypoint]:{x:510,y:510}})
    const style=result.arena.visualEdits![tower]
    expect(style).toMatchObject({height:.75,color:'#ff0000',s:[1.25,2,1.5]})
    expect(style.r[1]).toBeCloseTo(.5)
    expect(result.notes.join(' ')).toContain('horizontal')
    expect(validArena(result.arena)).toBe(true)
    expect({arena,scene}).toEqual(before)
  })

  it('upgrades a parented Studio layer without mutating the source node',()=>{
    const {scene,get,review}=fixture()
    Object.assign(get(box),{location:[1,-2,3],rotation:[Math.PI/2,0,0],scale:[2,3,4],color:[0,0,0,1]})
    const {scene:next,changes}=review()
    expect(next.nodes[1]).toMatchObject({x:1,y:3,z:2,w:2,h:4,d:3,color:'#000000',parent:'parent'})
    expect(next.nodes[1].rx).toBeCloseTo(90,1)
    expect(changes).toEqual(['Update layer Box'])
    expect(scene.nodes[1]).toEqual({...newNode('box','box'),parent:'parent'})
  })

  it('records only changed vertices across multiple parts, undoing local bind matrices',()=>{
    const {arena,sculpt,review}=fixture()
    const ground=[...groundPoints],fort=[...fortPoints,...fortPoints]
    ground[2]=.75
    fort.splice(3,3,6,-5.75,3.75)
    fort[17]=5
    sculpt('ground',ground)
    sculpt(tower,fort)
    const result=review()
    expect(result.arena.sculpt).toEqual([[500,500,15]])
    expect(result.arena.meshEdits).toEqual({[tower]:{bastion:[[1,10,-10,10]],keystone:[[2,0,20,0]]}})
    expect(result.changes).toHaveLength(2)
    expect(validArena(result.arena)).toBe(true)
    expect(arena).toEqual(frostSpec)
  })

  it('merges prior vertex edits and removes reverted offsets without mutating undo history',()=>{
    const {arena,sculpt,review}=fixture()
    arena.sculpt=[[500,500,5],[520,500,3]]
    arena.meshEdits={[tower]:{bastion:[[0,10,0,0]]}}
    const before=structuredClone(arena)
    const ground=[...groundPoints],fort=[...fortPoints,...fortPoints]
    ground[2]=-.25
    ground[5]=.5
    fort[0]-=1
    sculpt('ground',ground)
    sculpt(tower,fort)
    const result=review()
    expect(result.arena.sculpt).toEqual([[520,500,13]])
    expect(result.arena.meshEdits).toBeUndefined()
    expect(arena).toEqual(before)
  })

  it('distinguishes a removed camp from a duplicate placed in a free cell',()=>{
    const {arena,file,get,review}=fixture()
    const original=get(camp)
    file.objects.unshift({...original,name:original.name+'.001',location:[-22.7,-4.4,0]})
    const both=mapObjects(review().arena)
    expect(both.some(o=>o.id===camp)).toBe(true)
    expect(both.some(o=>o.id==='camp-46-588')).toBe(true)
    file.objects=file.objects.filter(o=>o.id!==camp)
    expect(mapObjects(review().arena).some(o=>o.id===camp)).toBe(false)
    expect(arena).toEqual(frostSpec)
  })

  it('reports unsupported material and detail edits without inventing gameplay changes',()=>{
    const {get,sculpt,review}=fixture()
    get(tower).materialColor=[1,0,0,1]
    sculpt(camp,[1,0,0])
    const {changes,notes}=review()
    expect(changes).toEqual([])
    expect(notes.join(' ')).toContain('Object Color')
    expect(notes.join(' ')).toContain('only object transforms')
  })

  it('rejects deleted, duplicated or mistagged structural objects and unsupported Blender operations',()=>{
    for(const [id,changes,reason] of [
      [tower,{id:'unknown'},'Unrecognized map ID'],
      [tower,{kind:'tree'},'original map properties'],
      [box,{parent:null},'original parent'],
      [tower,{unsupported:['constraints']},'constraints'],
      [tower,{topologyChanged:true},'Topology changed'],
      [tower,{scale:[1,5,1]},'scale'],
      [tower,{location:[-23.5,23.5,0]},'lane'],
      ['ground',{location:[1,0,0]},'Leave its object transform'],
    ] as const){
      const {get,review}=fixture()
      Object.assign(get(id),changes)
      expect(review).toThrow(reason)
    }
    const {file,get,review}=fixture()
    file.objects.push({...get(tower)})
    expect(review).toThrow('Only duplicate')
    file.objects=file.objects.filter(o=>o.id!==tower)
    expect(review).toThrow('Restore')
    file.objects=file.objects.filter(o=>o.id!=='ground')
    expect(review).toThrow('Ground')
  })

  it('leaves both source documents intact if any later geometry edit fails',()=>{
    const {arena,scene,sculpt,review}=fixture()
    const before=structuredClone({arena,scene})
    sculpt('ground',[1,...groundPoints.slice(1)])
    expect(review).toThrow('vertically')
    sculpt('ground',[0,0,2,...groundPoints.slice(3)])
    expect(review).toThrow('1.2 m')
    sculpt('ground',[0,0,.25,...groundPoints.slice(3)])
    sculpt(tower,fortPoints)
    expect(review).toThrow('vertex count')
    sculpt(tower,[20,...fortPoints.slice(1),...fortPoints])
    expect(review).toThrow('4.5 m')
    expect({arena,scene}).toEqual(before)
  })
})
