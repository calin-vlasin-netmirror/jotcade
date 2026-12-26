import {expect,test} from 'vitest'
import {PerspectiveCamera} from 'three'
import {spatialChoices,spatialDecor,type SpatialEnvironment} from './spatialEnvironment'
import {spatialDetails,spatialPalette,spatialWeather} from './spatialScenery'

const env:SpatialEnvironment={
  theme:'overgrown',material:'metal',lighting:'moonlight',weather:'rain',vegetation:'vines',
  decor:['pipes','vines','mushrooms','lights'],density:3,intensity:3,mist:2,accent:'#9bf645',
}

test('every wall detail stays inside the tile edges and outside the walkable centre',()=>{
  for(const [i,item] of spatialDecor.entries()){
    const vegetation=spatialChoices.vegetation[i%spatialChoices.vegetation.length]
    const wall=spatialDetails({...env,vegetation,decor:[item]},i%2===0,442)
    for(let x=0;x<16;x++)wall.wall(x+0.5,0,0,0,1,1)
    const mesh=wall.finish(),g=mesh.geometry
    expect(g.attributes.position.count).toBeGreaterThan(0)
    g.computeBoundingBox()
    const b=g.boundingBox!
    expect(b.min.x).toBeGreaterThanOrEqual(0)
    expect(b.max.x).toBeLessThanOrEqual(16)
    expect(b.min.y).toBeGreaterThanOrEqual(0)
    expect(b.max.y).toBeLessThanOrEqual(1)
    expect(b.min.z).toBeGreaterThanOrEqual(0)
    expect(b.max.z).toBeLessThan(.08)
    expect(g.attributes.normal.array.every(Number.isFinite)).toBe(true)
    g.dispose()
    mesh.material.dispose()
  }
})

test('dressing budget is bounded at maximum room size, lower on phones and zero with bare walls',()=>{
  const cost=(e:SpatialEnvironment,compact:boolean)=>{
    const details=spatialDetails(e,compact,113)
    for(let i=0;i<4096;i++)details.wall(i,0,0,Math.PI,1,2)
    const mesh=details.finish()
    const n=mesh.geometry.attributes.position.count/3
    mesh.geometry.dispose()
    mesh.material.dispose()
    return n
  }
  const heavy:SpatialEnvironment={...env,decor:['pipes']}
  const desktop=cost(heavy,false),mobile=cost(heavy,true)
  expect(desktop).toBeLessThan(65000)
  expect(mobile).toBeLessThan(desktop*.6)
  expect(cost({...env,decor:[],density:0},false)).toBe(0)
})

test('weather stays deterministic and disposes all GPU resources, themes have distinct palettes',()=>{
  const walls=spatialChoices.theme.map(theme=>spatialPalette({...env,theme}).wall)
  expect(new Set(walls).size).toBe(walls.length)
  for(const weather of spatialChoices.weather){
    const effect=spatialWeather({...env,weather},false,22)
    const {geometry,material,visible}=effect.mesh
    expect(visible).toBe(weather!=='clear')
    expect(geometry.attributes.position.count).toBeLessThan(1200)
    const positions=geometry.attributes.position.array.slice()
    effect.update(1,new PerspectiveCamera())
    expect(material.uniforms.clock.value).toBe(1)
    expect(geometry.attributes.position.array).toEqual(positions)
    let disposed=0
    geometry.addEventListener('dispose',()=>disposed++)
    material.addEventListener('dispose',()=>disposed++)
    effect.dispose()
    expect(disposed).toBe(2)
  }
})
