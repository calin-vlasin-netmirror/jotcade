import {test,expect} from 'vitest'
import {frameLayout} from './spriteSheet'
import {decodeHeroSheet} from '../server/staging/artwork'

test('horizontal sprite strips need equal cells and stay within the upload pixel budget',()=>{
  expect(frameLayout(640,128,5)).toEqual({width:128,height:128,count:5})
  for(const args of [[641,128,5],[128,100,1],[128,100,2.5],[640,128,40],[8192,2048,32],[16,128,4],[128,0,4]])
    expect(frameLayout(args[0],args[1],args[2])).toBeUndefined()
})
test('hero image import rejects incomplete, animated or malformed data',()=>{
  expect(decodeHeroSheet('bogus')).toBeUndefined()
  const image=Buffer.alloc(30)
  image.write('RIFF');image.writeUInt32LE(22,4);image.write('WEBPVP8X',8);image.writeUInt32LE(10,16)
  image.writeUIntLE(1023,24,3);image.writeUIntLE(1023,27,3)
  for(const flags of [0,2,16]){
    image[20]=flags
    expect(decodeHeroSheet(image.toString('base64'))).toBeUndefined()
  }
  expect(decodeHeroSheet('A'.repeat(680001))).toBeUndefined()
})
