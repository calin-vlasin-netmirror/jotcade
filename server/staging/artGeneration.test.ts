import {expect,test} from 'vitest'
import {artSlots,artStyles,retainedArtwork} from '../../src/artwork'
import {arenaWorld} from '../../src/arena/project'
import {imagePayload,parseArtRequest,requestImage} from './artGeneration'
import {decodeArtwork,validArtwork} from './artwork'
import {baseConfig} from '../../src/game/engine'
import {spaceSample} from '../../src/game2d/samples'

const hero={slot:'hero',style:'Storybook',prompt:'An original explorer in a jacket'} as const

test('art accepts only supported slots, short instructions and known styles',()=>{
  expect(artStyles).toHaveLength(8)
  for (const style of artStyles) expect(parseArtRequest({...hero,style})).toEqual({...hero,style})
  for (const change of [{slot:'__proto__'},{style:'custom'},{prompt:' '},{prompt:'a'.repeat(801)},
    {prompt:'\u0000'},{model:'other'},{costMicros:0},{source:'https://example.org/image'}])
    expect(parseArtRequest({...hero,...change})).toBeNull()
})

test('image types have distinct layouts and privacy boundaries',()=>{
  const sheet=imagePayload(hero)
  expect(sheet).toMatchObject({background:'transparent',size:'1024x1024',output_format:'webp',n:1})
  expect(sheet.prompt).toMatch(/2 by 2/)
  expect(imagePayload({...hero,slot:'background'})).toMatchObject({background:'opaque',size:'1536x1024'})
  expect(imagePayload({...hero,slot:'texture'}).prompt).toMatch(/seamless/i)
  for (const slot of ['enemy','platform','pickup','decoration'] as const)
    expect(imagePayload({...hero,slot}).background).toBe('transparent')
  expect(artSlots(baseConfig)).not.toContain('texture')
  const id=crypto.randomUUID()
  expect(validArtwork({hero:id},baseConfig)).toBe(true)
  expect(validArtwork({texture:id},baseConfig)).toBe(false)
  expect(validArtwork({hero:'https://example.org/image'},baseConfig)).toBe(false)
  expect(validArtwork({background:id},spaceSample)).toBe(true)
  expect(decodeArtwork(btoa('<svg>'),false)).toBeUndefined()
})

test('a lane battle keeps one picture for each hero of its roster',()=>{
  const game=arenaWorld(),[first,second]=game.arena.heroes,id=crypto.randomUUID(),other=crypto.randomUUID()
  // Every hero has a slot. All their pictures share one shelf in the library.
  expect(artSlots(game)).toContain('portrait-'+first)
  expect(validArtwork({['portrait-'+first]:id,['portrait-'+second]:other},game)).toBe(true)
  expect(validArtwork({'portrait-nobody':id},game)).toBe(false)
  expect(validArtwork({['portrait-'+first]:'https://example.org/image'},game)).toBe(false)
  expect(validArtwork({['portrait-'+first]:id},baseConfig)).toBe(false)
  expect(parseArtRequest({...hero,slot:'portrait'})).toBeTruthy()
  expect(parseArtRequest({...hero,slot:'portrait-'+first})).toBeNull()
  expect(imagePayload({...hero,slot:'portrait'})).toMatchObject({background:'opaque',size:'1024x1024'})
  const smaller=arenaWorld({...game.arena,heroes:[first]})
  expect(retainedArtwork(smaller,{['portrait-'+first]:id,['portrait-'+second]:other})).toEqual({['portrait-'+first]:id})
})

test('provider errors are private and never trigger an automatic retry',async()=>{
  let calls=0
  const response=await requestImage(hero,'fixture',async()=>{
    calls++
    return Response.json({error:{code:'model_not_found',message:'private project details'}},{status:404})
  })
  expect(response.status).toBe(502)
  expect(await response.text()).not.toContain('private project details')
  expect(calls).toBe(1)
})
