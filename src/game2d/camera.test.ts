import { expect, test } from 'vitest'
import { followCamera, inView, isScrolling, presentation } from './camera'
import { campaignStages, stageWorld } from './stages'
import { spaceSample } from './samples'
import type { Sprite, WorldFrame } from './rules'

const size={mapWidth:4200,mapHeight:1100}
const hero:Sprite={id:'hero',uid:1,x:1800,y:620,w:32,h:40,vx:0,vy:0,shape:'hero',color:'#ffffff'}
const first:WorldFrame={
  objects:[hero],tick:320,stage:3,stageTick:10,status:'running',score:23,
  theme:'garden',background:'#000000',variables:{lives:3},
}

test('only large levels use a tracking camera, including standalone previews',()=>{
  const spec={...spaceSample,stages:campaignStages('garden',15)}
  expect(isScrolling(spaceSample)).toBe(false)
  expect(isScrolling({...spaceSample,stages:campaignStages('garden',5)})).toBe(false)
  expect(isScrolling(spec)).toBe(true)
  expect(isScrolling(stageWorld(spec,14))).toBe(true)
  expect(followCamera({},hero)).toEqual({x:0,y:0})
  expect(followCamera(size,{x:20,y:90})).toEqual({x:0,y:0})
  expect(followCamera(size,{x:4190,y:1120})).toEqual({x:3400,y:620})
})

test('jumping in place holds the horizon and upcoming ledges remain visible in both directions',()=>{
  const start=followCamera(size,hero)
  expect(followCamera(size,{x:hero.x,y:hero.y-105},start)).toEqual(start)
  for(const direction of [-1,1]){
    let camera=start
    for(let i=1;i<=160;i++) {
      const player={...hero,x:hero.x+i*6*direction,y:hero.y+Math.sin(i*.15)*200}
      camera=followCamera(size,player,camera)
      expect(inView({...player,x:player.x+168*direction,y:player.y+90},camera)).toBe(true)
      expect(inView({...player,x:player.x+168*direction,y:player.y-90},camera)).toBe(true)
      expect(inView({...player,x:player.x+700},camera)).toBe(false)
    }
  }
})

test('movement is interpolated by UID when a coin disappears without mutating worker frames',()=>{
  const before={...first,objects:[{...hero,uid:2,id:'coin',x:100},hero]}
  const next={...first,objects:[{...hero,x:1806,y:608}],tick:321,stageTick:11}
  const view=presentation(next,before,.25)
  expect(view.tick).toBe(10.25)
  expect(view.objects).toEqual([{...hero,x:1801.5,y:617}])
  expect(next.objects[0].x).toBe(1806)
  expect(before.objects[1].x).toBe(1800)
})

test('stage changes, retries, teleports and game over are never blended',()=>{
  const next={...first,objects:[{...hero,x:1806}],tick:321,stageTick:11}
  for(const frame of [
    {...next,stage:4,stageTick:0}, {...next,variables:{lives:2}},
    {...next,status:'won' as const}, {...next,objects:[{...hero,x:112}]},
  ])expect(presentation(frame,first,.2).objects).toEqual(frame.objects)
})
