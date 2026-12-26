import { afterEach, expect, test, vi } from 'vitest'
import { artUrl } from '../artwork'
import { loadArtwork } from '../loadArtwork'
import { drawScenery, heroPose, paintArtwork, spriteCrop, spriteSlot } from './custom-art'
import type { Sprite } from './rules'

afterEach(()=>{
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

class Asset {
  static requests:Asset[]=[]
  src=''
  naturalWidth=1024
  naturalHeight=1024
  onload?:(()=>void)|null
  onerror?:(()=>void)|null
  removeAttribute=vi.fn()
  constructor(){Asset.requests.push(this)}
}

test('each revision loads its own images, concurrent preview and player share one request and failures stay local',async()=>{
  Asset.requests=[]
  vi.stubGlobal('Image',Asset)
  expect(await loadArtwork()).toEqual({})
  const draft={background:'sky',hero:'hero'}
  const cover=loadArtwork(draft)
  const player=loadArtwork(draft)
  const other=loadArtwork({hero:'other'})
  const [sky,hero,second]=Asset.requests
  expect(Asset.requests.map(a=>a.src)).toEqual([artUrl('sky'),artUrl('hero'),artUrl('other')])
  second.onload!()
  expect(await other).toEqual({hero:second})
  hero.onerror!()
  sky.onload!()
  expect(await cover).toEqual({background:sky})
  expect(await player).toEqual({background:sky})
  expect(hero.onerror).toBeNull()
  expect(sky.onload).toBeNull()
  const retry=loadArtwork(draft)
  Asset.requests[3].onload!()
  Asset.requests[4].onload!()
  expect(await retry).toEqual({background:Asset.requests[3],hero:Asset.requests[4]})
})

test('a stalled artwork request releases the player to use its built-in fallback',async()=>{
  vi.useFakeTimers()
  vi.stubGlobal('Image',Asset)
  const result=loadArtwork({platform:'slow'})
  const image=Asset.requests.at(-1)!
  await vi.runAllTimersAsync()
  expect(await result).toEqual({})
  expect(image.onload).toBeNull()
  expect(image.removeAttribute).toHaveBeenCalledWith('src')
})

test('hero frames follow movement and attack in row-major order',()=>{
  const sheet=new Asset() as unknown as HTMLImageElement
  const poses=[heroPose(5,0,1,false),heroPose(5,-4,0,false),heroPose(5,0,-9,false),heroPose(5,2,-9,true)]
  expect(poses).toEqual([0,1,2,3])
  expect(poses.map(i=>spriteCrop(sheet,i))).toEqual([
    {x:0,y:0,w:512,h:512},{x:512,y:0,w:512,h:512},
    {x:0,y:512,w:512,h:512},{x:512,y:512,w:512,h:512},
  ])
})

test('transparent margins are trimmed once per sprite, missing poses fall back to idle and empty art falls back to built-ins',()=>{
  const sheet=new Asset() as unknown as HTMLImageElement
  const data=new Uint8ClampedArray(96*96*4)
  const drawImage=vi.fn()
  const read=vi.fn(()=>({data}))
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>({drawImage,getImageData:read})})})
  for(let y=24;y<72;y++)for(let x=24;x<72;x++)data[(y*96+x)*4+3]=255
  expect(spriteCrop(sheet,0)).toEqual({x:128,y:128,w:256,h:256})
  data.fill(0)
  expect(spriteCrop(sheet,2)).toEqual(spriteCrop(sheet,0))
  expect(read).toHaveBeenCalledTimes(2)
  expect(spriteCrop(sheet)).toBeNull()
})

test('sprite overrides preserve hitboxes, mirror the hero, and keep special gameplay indicators',()=>{
  const hero=new Asset() as unknown as HTMLImageElement
  const ctx={translate:vi.fn(),scale:vi.fn(),save:vi.fn(),restore:vi.fn(),drawImage:vi.fn()}
  const target=ctx as unknown as CanvasRenderingContext2D
  const sprite:Sprite={uid:10,id:'player',shape:'hero',vx:0,vy:0,x:100,y:80,w:32,h:40,color:'#fff'}
  const unchanged={...sprite}
  expect(paintArtwork(target,{hero},sprite,2,true)).toBe(true)
  expect(sprite).toEqual(unchanged)
  expect(ctx.scale).toHaveBeenCalledWith(-1,1)
  expect(ctx.drawImage).toHaveBeenCalledWith(hero,0,512,512,512,-20,-20,40,40)
  expect(paintArtwork(target,{},sprite)).toBe(false)
  expect(spriteSlot({shape:'drone',id:'boss'})).toBeUndefined()
  expect(spriteSlot({shape:'drone',id:'foe2'})).toBe('enemy')
  expect(spriteSlot({shape:'diamond',id:'ward'})).toBeUndefined()
  expect(spriteSlot({shape:'coin',id:'prize1'})).toBe('pickup')
  expect(spriteSlot({shape:'bar',id:'lift1'})).toBe('platform')
  drawScenery(target,{background:hero},800,480)
  expect(ctx.drawImage).toHaveBeenLastCalledWith(hero,0,expect.any(Number),1024,614.4,0,0,800,480)
})
