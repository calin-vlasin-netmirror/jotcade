import { expect, test, vi } from 'vitest'
import { compatibilitySource } from '../catalog'
import { moonlitAdventure } from '../game3d/adventure'
import { coinPainter, paintCoin, validCoinArt, type CoinArt } from './coinArt'
import { createWorld, frame, isWorldSpec, validateWorld } from './rules'
import { stageWorld } from './stages'
import { encodeWorldInput, verifyWorld } from './resume'
import { stageMoves } from './stage-playtest'
import { spaceSample } from './samples'

const blank='............'
const art:CoinArt={palette:['#654301','#fF9911','#FEEeB6'],rows:['12312312....',...Array(11).fill(blank)]}

test('coin artwork is optional, data only and requires eight painted cells',()=>{
  expect(validCoinArt(art)).toBe(true)
  expect(validateWorld(spaceSample)).toBeNull()
  expect(isWorldSpec({...spaceSample,coinArt:art})).toBe(true)
  const {palette,rows}=art
  for(const coinArt of [
    null,undefined,[],1,'a',{}, {...art,url:'sprite.png'},
    {palette:palette.slice(1),rows},{palette:[...palette,'#000000'],rows},
    {palette:new Array(3),rows},{palette:[false,...palette.slice(1)],rows},
    ...['#fff','#11223344','ffffff','#12345Z','red','url(icon)'].map(color=>({palette:[color,...palette.slice(1)],rows})),
    {palette,rows:rows.slice(1)},{palette,rows:[...rows,blank]},{palette,rows:new Array(12)},
    ...['1231231.....','1111111111111','11111111111','1111111111x1','444444444444',false].map(first=>({palette,rows:[first,...rows.slice(1)]})),
  ]){
    expect(validCoinArt(coinArt)).toBe(false)
    expect(validateWorld({...spaceSample,coinArt})).toMatch(/coin art/i)
  }
})

test.each(['2D','3D'])('%s applied art reaches every map without changing collisions, saves or replay',kind=>{
  const game=moonlitAdventure()
  if(kind==='2D')delete game.scene3d
  const customized={...game,coinArt:art}
  expect(isWorldSpec(customized)).toBe(true)
  expect(compatibilitySource(customized)).toBe(compatibilitySource(game))
  for(const [i] of game.stages!.entries()){
    const original=stageWorld(game,i),edited=stageWorld(customized,i)
    expect(edited).toEqual({...original,coinArt:art})
    expect(compatibilitySource(edited)).toBe(compatibilitySource(original))
  }
  expect(frame(createWorld(customized))).toEqual(frame(createWorld(game)))
  const tape=stageMoves(game.stages![0],game.scene3d).slice(0,100).map(encodeWorldInput).join('')
  const save={schema:2,config:'unchanged',tick:tape.length,tape}
  const original=verifyWorld(game,save,save.config)
  expect(original?.result.score).toBeGreaterThan(0)
  expect(verifyWorld(customized,save,save.config)).toEqual(original)
})

test('the centered preview paints only colored cells and a renderer reuses a single tile',()=>{
  const cells:unknown[][]=[]
  const context={
    fillStyle:'',save:vi.fn(),restore:vi.fn(),drawImage:vi.fn(),
    fillRect(...box:number[]){cells.push([this.fillStyle,...box])},
  }
  const ctx=context as unknown as CanvasRenderingContext2D
  paintCoin(ctx,art,40,30,24)
  expect(cells).toHaveLength(8)
  expect(cells.slice(0,3)).toEqual([
    [art.palette[0],28,18,2,2],[art.palette[1],30,18,2,2],[art.palette[2],32,18,2,2],
  ])
  expect(context.restore).toHaveBeenCalledOnce()
  const canvas={width:0,height:0,getContext:()=>ctx}
  const createElement=vi.fn(()=>canvas)
  vi.stubGlobal('document',{createElement})
  try {
    expect(coinPainter()).toBeUndefined()
    const draw=coinPainter(art)!
    const coin=frame(createWorld(moonlitAdventure())).objects.find(o=>o.shape==='coin')!
    draw(ctx,coin)
    draw(ctx,coin)
    expect(createElement).toHaveBeenCalledOnce()
    expect(canvas).toMatchObject({width:12,height:12})
    expect(cells).toHaveLength(16)
    expect(context.drawImage).toHaveBeenCalledTimes(2)
    expect(context.drawImage).toHaveBeenCalledWith(canvas,coin.x-coin.w/2,coin.y-coin.h/2,coin.w,coin.h)
  } finally {vi.unstubAllGlobals()}
})
