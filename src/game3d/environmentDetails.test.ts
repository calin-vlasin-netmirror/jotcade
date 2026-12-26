import {Box3,Mesh} from 'three'
import {expect,test} from 'vitest'
import {decorations,environmentChoices,type StageEnvironment} from './environment'
import {environmentDetails} from './environmentDetails'
import {surfaceShader} from './sculpt'
import {palette} from './sky'
import {defaultScene3D} from './spec'

const env:StageEnvironment={
  biome:'forest',lighting:'moonlight',vegetation:'oaks',density:3,weather:'rain',intensity:1,
  decor:['waterfall','mushrooms','lanterns','ruins'],mist:1,surface:'grass',landmark:'temple',accent:'#12fde4',
}
const trail=Array.from({length:25},(_,i)=>({x:i*5.4,y:Math.sin(i)*3,z:(i%3-1)*4.8,depth:i>20?8.8:6.4}))
const p=palette(defaultScene3D,'garden')
const material=surfaceShader(p.mist,false)
const make=(e:StageEnvironment,mobile=false)=>environmentDetails(e,3028,mobile,material,p,trail)
const skip=()=>{}

test('outcrops follow the active stretch of trail and can be revisited without rebuilding',()=>{
  const {group,update}=make(env)
  const a:number[]=[],b:number[]=[]
  update(0,0,(...values)=>a.push(...values))
  const first=group.children[0]
  expect(first.visible).toBe(true)
  expect(group.children.length).toBeLessThan(trail.length)
  update(1,0,(...values)=>b.push(...values))
  expect(a.length).toBeGreaterThan(0)
  expect(b).not.toEqual(a)
  update(2,trail.at(-1)!.x,skip)
  expect(first.visible).toBe(false)
  expect(group.children.some(obj=>obj.visible)).toBe(true)
  const n=group.children.length
  update(3,0,skip)
  expect(first.visible).toBe(true)
  expect(group.children).toHaveLength(n)
})

test('all vegetation and decorations stay out of the local jump corridor and have finite geometry',()=>{
  const settings=environmentChoices.vegetation
  for(let n=0;n<decorations.length;n++){
    const vegetation=settings[n%settings.length]
    const {group,update}=make({...env,vegetation,decor:[decorations[n]]},n%2===0)
    update(0,0,skip)
    expect(group.children.length).toBeGreaterThan(0)
    for(const mesh of group.children){
      const b=new Box3().setFromObject(mesh)
      expect(b.isEmpty()).toBe(false)
      expect([...b.min,...b.max].every(Number.isFinite)).toBe(true)
      for(const {x,z,depth} of trail){
        if(x<b.min.x-3 || x>b.max.x+3)continue
        expect(b.min.z>z+depth/2 || b.max.z<z-depth/2).toBe(true)
      }
    }
  }
})

test('empty environments skip side geometry and mobile reduces the drawing budget',()=>{
  const cost=(s:StageEnvironment,mobile:boolean)=>{
    const {group,update}=make(s,mobile)
    update(0,0,skip)
    return group.children.reduce((sum,obj)=>sum+(obj instanceof Mesh?obj.geometry.attributes.position.count/3:0),0)
  }
  expect(cost({...env,density:0,decor:['fireflies']},true)).toBe(0)
  expect(cost({...env,vegetation:'none',decor:[]},false)).toBe(0)
  expect(cost(env,true)).toBeLessThan(cost(env,false))
  expect(cost(env,false)).toBeLessThan(24000)
})
