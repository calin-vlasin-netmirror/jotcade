import {Box3,Color,Matrix4,Vector3} from 'three'
import {expect,test} from 'vitest'
import {modelParts} from './models'
import {makeScene} from './scene'

test.each([true,false])('animal models keep their tint, ground contact and unit bounds (compact %s)',compact=>{
  const scene=makeScene(compact)
  const point=new Vector3(),matrix=new Matrix4(),paint=new Color()
  try{
    for(const name of ['rabbit','wolf']){
      const parts=modelParts(name)
      expect(parts.length).toBeLessThanOrEqual(32)
      const bounds=new Box3(),colors=new Set<string>()
      let instances=0
      scene.update([{op:'model',args:[name,0,0,0,1,'#317bc4']}],String,new Color('skyblue'))
      for(const batch of Object.values(scene.batches)){
        const positions=batch.geometry.getAttribute('position')
        for(let i=0;i<batch.count;i++){
          batch.getColorAt(i,paint)
          colors.add(paint.getHexString())
          batch.getMatrixAt(i,matrix)
          for(let v=0;v<positions.count;v++)bounds.expandByPoint(point.fromBufferAttribute(positions,v).applyMatrix4(matrix))
          instances++
        }
      }
      expect(instances,name).toBe(parts.length)
      expect(colors,name).toContain('317bc4')
      expect(colors.size,name).toBeGreaterThanOrEqual(5)
      expect(Math.max(...[...bounds.min.toArray(),...bounds.max.toArray()].map(Math.abs)),name).toBeLessThanOrEqual(.512)
      expect(Math.max(...bounds.getSize(point).toArray()),name).toBeGreaterThan(.95)
      expect(Math.abs(bounds.min.y+.5),name).toBeLessThan(.015)
    }
  }finally{scene.dispose()}
})

test('chase silhouettes have distinct ears, four paws, a forward nose and a visible tail',()=>{
  for(const name of ['rabbit','wolf']){
    const parts=modelParts(name)
    expect(parts.filter(p=>p.y<-.42)).toHaveLength(4)
    expect(parts.some(p=>p.z<-.42&&Math.abs(p.x)<.01)).toBe(true)
    const ears=parts.filter(p=>p.y>.2&&typeof p.paint==='string')
    expect(ears).toHaveLength(2)
    expect(ears[0].x*ears[1].x).toBeLessThan(0)
    if(name==='rabbit'){
      expect(ears.every(p=>p.h>.4)).toBe(true)
      expect(parts.some(p=>p.z>.34&&p.w>.18&&Math.abs(p.x)<.01)).toBe(true)
    }else{
      expect(ears.every(p=>p.shape==='cone')).toBe(true)
      expect(parts.some(p=>p.z>.4&&Math.abs(p.x)>.2&&p.shape==='cone')).toBe(true)
    }
  }
})
