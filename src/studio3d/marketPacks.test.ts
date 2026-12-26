import {expect,it} from 'vitest'
import {defaultScene,newNode,validStudioScene} from './scene'
import {insertPack,packFromScene,withLicense} from './marketPacks'

const tower={...newNode('tower','tower'),x:14,color:'#ffdf57',metal:.66,texture:'ice' as const}
const lamp={...newNode('light','lamp'),parent:'tower'}
const tree=newNode('tree','tree')
const scene={...defaultScene(),ambient:.4,nodes:[lamp,tree,tower]}
const offer='abcdef01-2345-4567-89ab-cdef01234567'

it('packages a subtree without leaking other nodes, preserves relative offsets and resolves ID collisions',()=>{
  const source=packFromScene(scene,'prefab','tower')!
  const pack=withLicense(source,offer)
  expect(pack.scene.nodes.map(n=>n.id)).toEqual(['tower','lamp'])
  const inserted=insertPack(scene,'',pack)
  expect(inserted.scene.nodes).toHaveLength(5)
  expect(inserted.scene.nodes[3]).toMatchObject({id:inserted.focus,x:0,parent:'',license:offer})
  expect(inserted.scene.nodes[4]).toMatchObject({parent:inserted.focus,license:offer})
  expect(validStudioScene(inserted.scene)).toBe(true)
  expect(tower.x).toBe(14)
  expect(packFromScene(inserted.scene,'prefab',inserted.focus)).toBeUndefined()
})

it('a surface copies only paint and retains the target geometry and its own object grant',()=>{
  const material=withLicense(packFromScene(scene,'material','tower')!,offer)
  expect(material.scene.nodes).toHaveLength(1)
  expect(material.scene.nodes[0].kind).toBe('box')
  const prefix={...tree,license:crypto.randomUUID()}
  const result=insertPack({...scene,nodes:[prefix]},tree.id,material)
  expect(result.scene.nodes[0]).toEqual({...prefix,color:tower.color,texture:tower.texture,metal:tower.metal,materialLicense:offer})
  expect(()=>insertPack(scene,'lamp',material)).toThrow('Select')
  expect(packFromScene(scene,'material','lamp')).toBeUndefined()
})

it('merges objects by default, replaces lighting only on request and refuses to truncate a large scene',()=>{
  const pack=withLicense(packFromScene(scene,'scene')!,offer)
  const target={...defaultScene(),quality:'mobile' as const,nodes:[tree]}
  expect(insertPack(target,'',pack).scene.ambient).toBe(target.ambient)
  expect(insertPack(target,'',pack,true).scene).toMatchObject({ambient:.4,quality:'mobile'})
  const full={...target,nodes:Array.from({length:63},(_,i)=>newNode('box','item'+i))}
  expect(()=>insertPack(full,'',pack)).toThrow('limits')
  expect(packFromScene({...target,nodes:[{...tree,parent:'tree'}]},'scene')).toBeUndefined()
})
