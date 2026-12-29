import {describe,expect,it} from 'vitest'
import {heroes} from '../catalog'
import type {Hero,Portrait} from '../types'
import {portraitMesh} from './portraitMesh'

const base=heroes.find(h=>h.id==='flint')!
const draw=(portrait?:Portrait)=>portraitMesh({...base,...(portrait?{portrait}:{})} as Hero,48)
const inked=(pixels:Uint8ClampedArray)=>{let n=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>127)n++;return n}
/** The average red minus blue of the visible pixels. */
function warmth(pixels:Uint8ClampedArray){
  let sum=0
  for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>127)sum+=pixels[i]-pixels[i+2]
  return sum/inked(pixels)
}
describe('Hero portraits',()=>{
  it('keeps the usual picture until a creator changes it',()=>{
    expect(draw({})).toEqual(draw())
    // Backdrop and frame belong to the page around the picture.
    expect(draw({backdrop:'#102030',frame:'gold'})).toEqual(draw())
  })
  it('draws every framing and light, and turns the hero',()=>{
    const looks=[{framing:'face'},{framing:'bust'},{framing:'full'},{light:'sunset'},{light:'moon'},{light:'magic'},{angle:50},{angle:-50}] satisfies Portrait[]
    const pictures=[draw(),...looks.map(draw)].map(p=>p.join())
    expect(new Set(pictures).size).toBe(pictures.length)
    for(const look of looks)expect(inked(draw(look)),JSON.stringify(look)).toBeGreaterThan(250)
    expect(warmth(draw({light:'sunset'}))).toBeGreaterThan(warmth(draw({light:'moon'}))+25)
  })
})
