import {describe,it,expect} from 'vitest'
import * as T from 'three'
import {frostSpec} from '../arena/frostveil/spec'
import {editMap,mapObjects} from '../arena/mapEdit'
import {mapPoint,mountMapGuide} from './mapGuide'

describe('Arena workspace',()=>{
  it('maps ground picks to simulation coordinates without a mirrored axis',()=>{
    const down=new T.Ray(new T.Vector3(-15,12,10),new T.Vector3(0,-1,0))
    expect(mapPoint(down)).toEqual({x:200,y:700})
    down.direction.y=1
    expect(mapPoint(down)).toBeUndefined()
  })

  it('selects each native marker by its rendered location and hides bend handles during play',()=>{
    const base=new T.Group(),map=mountMapGuide(base,frostSpec)
    const camera=new T.PerspectiveCamera(48,1,.1,300)
    camera.position.set(0,78,30)
    camera.lookAt(0,0,0)
    camera.updateMatrixWorld()
    map.edit(true,'')
    for(const item of mapObjects(frostSpec)){
      const p=new T.Vector3((item.x-500)/20,0,(item.y-500)/20).project(camera)
      const pick=map.pick(camera,(p.x+1)*400,(1-p.y)*400,800,800,true)
      expect(pick?.object.id).toBe(item.id)
    }
    map.edit(false,'')
    expect(map.pick(camera,400,400,800,800,false)).toBeUndefined()
    map.dispose()
    expect(base.children).toHaveLength(0)
  })

  it('shows the sculpted ground and isolated tower edits before entering a game',()=>{
    const base=new T.Group(),id='tower-0-1'
    const before=mountMapGuide(base,frostSpec)
    const y=(map:typeof before,key:string)=>map.markers.get(key)!.mesh.geometry.getAttribute('position').getY(0)
    const after=mountMapGuide(base,{...frostSpec,sculpt:[[500,500,14]],meshEdits:{[id]:{bastion:[[0,0,10,0]]}}})
    expect(y(after,id)-y(before,id)).toBeCloseTo(.5)
    expect(y(after,'tower-0-2')).toBe(y(before,'tower-0-2'))
    expect(after.markers.get('waypoint-1-1')!.mesh.position.y).toBeCloseTo(.7)
    before.dispose()
    const bed=base.getObjectByName('Battlefield ground') as T.Mesh
    expect(bed.geometry.attributes.position.getZ(96*193+96)).toBeCloseTo(.7)
    after.dispose()
  })

  it('keeps an uncommitted drag reversible and remounts the saved position',()=>{
    const base=new T.Group(),map=mountMapGuide(base,frostSpec)
    const id='waypoint-1-1'
    map.edit(true,id)
    const p=map.markers.get(id)!.mesh.position
    map.move(id,0,10,false)
    expect(p.x).toBe(-25)
    map.reset()
    expect(p.toArray()).toEqual([0,0,0])
    map.dispose()
    const spec=editMap(frostSpec,{op:'move',id,x:525,y:485})
    const next=mountMapGuide(base,spec)
    expect(next.markers.get(id)!.mesh.position.toArray()).toEqual([1.25,0,-.75])
    next.dispose()
  })
})
