import {readdirSync,readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {decodeArtwork} from './artwork'
import {markAi} from './aiMark'

const term='http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'
const bytes=(b:Buffer)=>new Uint8Array(b).buffer
const names=(b:Buffer)=>{
  const out:string[]=[]
  for(let at=12;at+8<=b.length;){
    const size=b.readUInt32LE(at+4)
    out.push(b.toString('latin1',at,at+4))
    at+=8+size+size%2
  }
  return out
}
const size=(b:Buffer)=>[b.readUIntLE(24,3)+1,b.readUIntLE(27,3)+1]

test('a picture keeps its image data and gains the standard AI term',()=>{
  const kinds=new Set<string>()
  for(const name of readdirSync('public/art').filter(n=>n.endsWith('.webp'))){
    const before=readFileSync('public/art/'+name),kind=names(before)[0]
    kinds.add(kind)
    const after=Buffer.from(markAi(bytes(before)))
    expect(after.toString('latin1',0,4)+after.readUInt32LE(4)).toBe('RIFF'+(after.length-8))
    expect(names(after)).toEqual(['VP8X',...names(before).filter(n=>n!=='VP8X'),'XMP '])
    expect(after.includes(term)).toBe(true)
    if(kind==='VP8X')expect(size(after)).toEqual(size(before))
    // The strict reader that guards uploads agrees on the dimensions.
    else for(const size of [[1536,1024],[1024,1024]] as [number,number][])
      expect(!!decodeArtwork(after.toString('base64'),size)).toBe(!!decodeArtwork(before.toString('base64'),size))
    // A second pass changes nothing.
    expect(Buffer.from(markAi(bytes(after))).equals(after)).toBe(true)
  }
  expect(kinds.size).toBeGreaterThan(0)
})
test('signed files, broken files and other formats stay as they are',()=>{
  const signed=Buffer.concat([Buffer.from('RIFF0000WEBPVP8X'),Buffer.from([10,0,0,0]),Buffer.alloc(10),Buffer.from('C2PA'),Buffer.from([2,0,0,0,1,2])])
  signed.writeUInt32LE(signed.length-8,4)
  for(const file of [signed,signed.subarray(0,33),Buffer.from('{"version":2,"parts":[]} and some more text'),Buffer.alloc(0)])
    expect(Buffer.from(markAi(bytes(file))).equals(file)).toBe(true)
})
