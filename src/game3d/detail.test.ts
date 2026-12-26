import {Color,DirectionalLight,MeshLambertMaterial,MeshStandardMaterial,Vector3} from 'three'
import {afterEach,expect,test,vi} from 'vitest'
import {aimSun} from '../creative/free/finish'
import {makeScene} from '../creative/free/scene'
import {setGraphicsLevel} from '../graphics/preferences'
import {detailed,renderWidth} from './detail'
import {fixtures} from './fixtures'

afterEach(()=>{
  setGraphicsLevel('Auto')
  vi.unstubAllGlobals()
})

test('material and shadow quality can change mid-game without replacing geometry',()=>{
  const scene=makeScene(false)
  const draw=()=>scene.update([{op:'box',args:[0,0,0,1,1,1,'white']}],String,new Color())
  try{
    setGraphicsLevel('High')
    draw()
    const {box}=scene.batches
    const key=scene.world.children.find(n=>n instanceof DirectionalLight&&n.castShadow) as DirectionalLight
    expect(box.material).toBeInstanceOf(MeshStandardMaterial)
    expect(key.shadow.mapSize.x).toBe(1024)
    setGraphicsLevel('Ultra')
    draw()
    expect(key.shadow.mapSize.x).toBe(2048)
    setGraphicsLevel('Low')
    draw()
    expect(scene.batches.box).toBe(box)
    expect(box.material).toBeInstanceOf(MeshLambertMaterial)
    expect(key.castShadow).toBe(false)
    setGraphicsLevel('High')
    scene.setShadows(false)
    draw()
    expect(box.material).toBeInstanceOf(MeshLambertMaterial)
    expect(key.castShadow).toBe(false)
  }finally{scene.dispose()}
})

test('tiny lateral pans leave the sun shadow position stable',()=>{
  const key=new DirectionalLight()
  const target=new Vector3(.0003,0,.0003*.7/.55)
  const original=target.clone()
  aimSun(key,target,10)
  expect(key.target.position.length()).toBeLessThan(.000001)
  expect(target).toEqual(original)
})

test('explicit ultra respects the desktop and mobile pixel budget and excludes posters',()=>{
  vi.stubGlobal('window',{devicePixelRatio:3})
  const canvas={clientWidth:3200} as HTMLCanvasElement
  setGraphicsLevel('Ultra')
  expect(detailed(false,true)).toBe(false)
  expect(detailed(true)).toBe(true)
  expect(renderWidth(canvas,false,1280,16/9)).toBe(2560)
  expect(renderWidth(canvas,true,768,.55)).toBeLessThan(870)
  setGraphicsLevel('Low')
  expect(renderWidth(canvas,true,768,.55)).toBe(672)
  expect(detailed(false)).toBe(false)
})

test('fixture texture keeps solid walls separate from unlit paths on a non-square map',()=>{
  const cells=fixtures(4,2)
  cells.open(1,0,true)
  cells.open(2,1,false)
  expect(Array.from(cells.map.image.data)).toEqual([0,255,0,0,0,0,128,0])
  cells.map.dispose()
})
