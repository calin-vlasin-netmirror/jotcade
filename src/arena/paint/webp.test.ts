import sharp from 'sharp'
import {expect,test} from 'vitest'
import {faceSize} from '../../artwork'
import {decodeHeroSheet} from '../../../server/staging/artwork'
import {webpOf} from './webp'

const read=async(file:Uint8Array)=>{
  const {data,info}=await sharp(Buffer.from(file)).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  return {data,info}
}
const rounded=(v:number)=>Math.min(252,(v+2)&~3)
async function same(pixels:Uint8Array,width:number,height:number){
  const file=webpOf(pixels,width,height),{data,info}=await read(file)
  expect([info.width,info.height]).toEqual([width,height])
  for(let i=0;i<pixels.length;i++)if(data[i]!==(i%4===3?255:rounded(pixels[i])))throw Error('Pixel '+(i>>2)+' came out as '+data[i]+' instead of '+rounded(pixels[i]))
  return file
}

test('a picture written without the help of the browser opens everywhere with the same colors',async()=>{
  let seed=7
  const noise=()=>(seed=Math.imul(seed,1103515245)+12345>>>0)/2**32
  const [width,height]=faceSize
  const painted=new Uint8Array(width*height*4)
  for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++){
    const light=Math.hypot(x-190,y-170)<120?1:.35
    for(const color of [214,150,118])painted[i++]=Math.max(0,Math.min(255,color*light+Math.sin(x/9)*14+Math.cos(y/13)*11+noise()*12-6))
    painted[i++]=noise()*255
  }
  const file=await same(painted,width,height)
  // The server takes it like any other face.
  expect(decodeHeroSheet(Buffer.from(file).toString('base64'),faceSize)).toBeTruthy()
  // Pure noise is the worst picture there is.
  const wild=await same(Uint8Array.from({length:width*height*4},()=>noise()*256),width,height)
  expect(Math.ceil(wild.length/3)*4).toBeLessThan(680_000)
},20_000)

test('flat, tiny and uneven pictures can be written too',async()=>{
  await same(new Uint8Array(16*16*4).fill(0),16,16)
  await same(new Uint8Array(4).fill(255),1,1)
  await same(Uint8Array.from({length:3*5*4},(_,i)=>i*4),3,5)
  await same(Uint8Array.from({length:7*2*4},(_,i)=>i%2?255:0),7,2)
  expect(()=>webpOf(new Uint8Array(4),600,1)).toThrow('too large')
})
