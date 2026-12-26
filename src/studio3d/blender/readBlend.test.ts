import {describe,it,expect} from 'vitest'
import {readBlend} from './readBlend'

// Small, independent SDNA fixture. Real Blender 4.2 round trips, custom properties
// and mesh edits are exercised separately in scripts/blender-read-check.mjs.
function block(code:string,data=Buffer.alloc(0),index=0){
  const header=Buffer.alloc(24)
  header.write(code)
  header.writeUInt32LE(data.length,4)
  header.writeUInt32LE(index,16)
  header.writeUInt32LE(1,20)
  return Buffer.concat([header,data])
}
const text=(s:string)=>Buffer.from(s)
const u16=(n:number)=>Buffer.from([n,n>>8])
const u32=(n:number)=>Buffer.from([n,n>>8,n>>16,n>>24])
function fixture(){
  const types=['char','short','float','ID','ListBase','Object']
  const keys=['name[66]','pad[2]','*properties','*lib','*first','*last','id','*parent','loc[3]','rot[3]',
    'size[3]','col[4]','rotmode','type','constraints','modifiers','dloc[3]','drot[3]','dscale[3]']
  function strings(tag:string,list:string[]){
    const content=text(list.join('\0')+'\0')
    return Buffer.concat([text(tag),u32(list.length),content,Buffer.alloc((-content.length)&3)])
  }
  const layout=(i:number,fields:number[])=>Buffer.concat([u16(i),u16(fields.length/2),...fields.map(u16)])
  const dna=Buffer.concat([
    text('SDNA'),strings('NAME',keys),strings('TYPE',types),text('TLEN'),...[1,2,4,84,16,216].map(u16),
    text('STRC'),u32(3),layout(3,[0,0,0,1,0,2,0,3]),layout(4,[0,4,0,5]),
    layout(5,[3,6,5,7,2,8,2,9,2,10,2,11,1,12,1,13,4,14,4,15,2,16,2,17,2,18]),
  ])
  const object=Buffer.alloc(216)
  object.write('OBTour nord')
  object.writeFloatLE(2.5,92)
  object.writeFloatLE(-3,96)
  for(const offset of [116,120,124,128,132,136,140,204,208,212])object.writeFloatLE(1,offset)
  object.writeInt16LE(1,144)
  const file=()=>Buffer.concat([text('BLENDER-v402'),block('OB',object,2),block('DNA1',dna),block('ENDB')])
  return {object,dna,file}
}
describe('browser-only Blender map reader',()=>{
  it('reads transform fields by SDNA from an unaligned byte slice',async()=>{
    const bytes=Buffer.concat([Buffer.alloc(1),fixture().file()])
    const parsed=await readBlend(bytes.subarray(1))
    expect(parsed).toEqual({version:402,objects:[{
      name:'Tour nord',parent:null,location:[2.5,-3,0],scale:[1,1,1],
      rotation:[0,0,0],color:[1,1,1,1],unsupported:[],
    }]})
  })
  it('flags unsupported edits without trying to evaluate them',async()=>{
    const {object,file}=fixture()
    object.writeInt16LE(0,144)
    object.writeUInt32LE(42,148)
    object.writeUInt32LE(43,164)
    object.writeFloatLE(2,180)
    expect((await readBlend(file())).objects[0].unsupported)
      .toEqual(['non-XYZ rotation','constraints','modifiers','delta transforms'])
  })
  it('rejects unknown versions, bad block lengths, unresolvable parents and unsafe values',async()=>{
    const {object,file,dna}=fixture()
    const bytes=file()
    bytes[11]='3'.charCodeAt(0)
    await expect(readBlend(bytes)).rejects.toThrow('Blender 4.2')
    await expect(readBlend(file().subarray(0,-1))).rejects.toThrow('incomplete')
    const truncated=file()
    truncated.writeUInt32LE(0x7ffffffc,16)
    await expect(readBlend(truncated)).rejects.toThrow('incomplete')
    object.writeUInt32LE(314,84)
    await expect(readBlend(file())).rejects.toThrow('invalid')
    object.writeUInt32LE(0,84)
    object.writeFloatLE(NaN,92)
    await expect(readBlend(file())).rejects.toThrow('non-finite')
    dna.writeUInt32LE(0xffffffff,8)
    await expect(readBlend(file())).rejects.toThrow('invalid')
  })
  it('preflights compressed output sizes and frame bounds before decompression',async()=>{
    const header=Buffer.from([0x28,0xb5,0x2f,0xfd])
    const frame=(flags:number,size:number)=>Buffer.concat([header,Buffer.from([flags]),u32(size),Buffer.from([1,0,0])])
    await expect(readBlend(frame(0xa0,0x7fffffff))).rejects.toThrow('96 MiB')
    await expect(readBlend(Buffer.concat([frame(0xa0,60<<20),frame(0xa0,50<<20)]))).rejects.toThrow('96 MiB')
    await expect(readBlend(frame(0x00,2))).rejects.toThrow('Compress turned off')
    await expect(readBlend(frame(0xa4,64))).rejects.toThrow('incomplete')
  })
})
