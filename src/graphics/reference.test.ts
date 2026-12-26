import {describe,it,expect} from 'vitest'
import {artStyle,artworkBrief,directionToken} from '../graphicsDirector'
import {colorsOf,frameReview,fromReference,readReference} from './reference'

describe('Local image palette and readability',()=>{
  const sample=new Uint8ClampedArray([
    21,36,57,255,21,36,57,255,21,36,57,255,21,36,57,255,
    250,224,198,255,250,224,198,255,255,40,35,255,255,0,255,0,
  ])
  it('preserves shade, highlights and accent through the game and art brief',()=>{
    const look=fromReference(sample)
    expect(colorsOf(sample)).toHaveLength(3)
    expect(look).toMatchObject({shadow:'#152439',light:'#fae0c6',goal:'#ff2823'})
    expect(artStyle(directionToken(look))).toEqual(look)
    expect(artworkBrief(look)).toContain(look.goal)
    expect(artworkBrief(look).length).toBeLessThanOrEqual(240)
  })
  it('shows useful feedback for unreadable openings and ignores transparent pixels',()=>{
    const blank=new Uint8ClampedArray(4)
    expect(()=>fromReference(blank)).toThrow(/visible/)
    expect(frameReview(blank).message).toContain('transparent')
    expect(frameReview(new Uint8ClampedArray([0,0,0,255])).message).toContain('dark')
    expect(frameReview(new Uint8ClampedArray([255,255,255,255])).message).toContain('bright')
    expect(frameReview(sample,fromReference(sample)).message).toBe('')
  })
  it('rejects oversized and unsupported images before decoding',async()=>{
    await expect(readReference({size:1,type:'image/svg+xml'} as File)).rejects.toThrow(/JPG/)
    await expect(readReference({size:9*1024*1024,type:'image/jpeg'} as File)).rejects.toThrow(/8 MB/)
  })
})
