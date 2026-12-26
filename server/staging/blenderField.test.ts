import {gzipSync} from 'node:zlib'
import {describe,it,expect} from 'vitest'
import {fieldLimit,type FieldJob} from '../../src/studio3d/blender/field'
// @ts-expect-error The isolated container ships this standalone Node module without TS declarations.
import {decodeField,fieldBytes} from '../../scripts/field-job.mjs'

const floats=(...v:number[])=>Buffer.from(Float32Array.from(v).buffer).toString('base64')
const indices=(...v:number[])=>Buffer.from(Uint32Array.from(v).buffer).toString('base64')
const encode=(job:unknown)=>gzipSync(JSON.stringify(job))
const fixture:FieldJob={
  version:2,identity:crypto.randomUUID(),sky:'#223344',sun:'#ffeebb',ambient:1,
  ground:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  roots:[
    {id:'ground',kind:'ground',name:'Ground',p:[0,0,0]},
    {id:'tower-0-1',kind:'tower',name:'Tour côté bleu',p:[-6,1,6],r:[0,0,0],s:[1,1,1]},
    {id:'studio:lamp',kind:'light',name:'Light',p:[0,2,0],parent:'tower-0-1'},
  ],
  meshes:[
    {name:'Floor',material:'#abcdef',texture:true,pos:floats(0,0,0,1,0,0,0,0,1),idx:indices(0,1,2),uv:floats(0,0,1,0,0,1)},
    {name:'Arch',material:'#aaaaaa',pos:floats(0,0,0,0,1,0,0,0,1),color:floats(1,0,0,0,1,0,0,0,1)},
  ],
  instances:[0,1].map(mesh=>({mesh,root:mesh?'tower-0-1':'ground',m:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]})),
}
const [root,tower,lamp]=fixture.roots,[floor]=fixture.meshes,[part]=fixture.instances
function reject(...changes:unknown[]){
  for(const change of changes)expect(()=>decodeField(encode(Object.assign({},fixture,change)))).toThrow('Invalid map')
}

describe('offline Blender map validator',()=>{
  it('passes a compressed map unchanged for the Python builder',()=>{
    expect(fieldBytes).toBe(fieldLimit)
    expect(decodeField(encode(fixture)).toString('utf8')).toEqual(JSON.stringify(fixture))
  })
  it('requires a bounded gzip stream and a map document',()=>{
    for(const bad of [Buffer.from('BLENDER-v402'),gzipSync('not JSON'),encode(fixture).subarray(0,24)])
      expect(()=>decodeField(bad)).toThrow()
    expect(()=>decodeField(new Uint8Array(fieldLimit+1))).toThrow('Invalid map')
    reject({version:1},{identity:'bad'},{identity:'-'.repeat(36)},{ambient:-1},{sky:'blue'},{roots:[]},{meshes:[]},{instances:[]})
  })
  it('refuses external assets, scripts and invalid or excessively large PNG headers',()=>{
    const image=Buffer.from(fixture.ground,'base64')
    image.writeUInt32BE(4097,16)
    reject({script:'print(1)'},{ground:'data:image/png;base64,'+fixture.ground},{ground:image.toString('base64')},
      {ground:Buffer.alloc(48).toString('base64')},{meshes:[{...floor,url:'https://example.com'}]},
      {roots:[{...root,path:'../file'}]},{instances:[{...part,animation:'script'}]})
  })
  it('checks root identifiers, transforms and cycles before any native work',()=>{
    reject({roots:[root,root]},{roots:[root,lamp]},{roots:[root,{...tower,parent:lamp.id},lamp]},
      ...[{id:'../tower'},{parent:false},{p:[0,0]},{s:[1,1,100001]},{r:[null,0,0]},{name:'bad\nname'},{color:'red'}]
        .map(change=>({roots:[root,{...tower,...change}]})))
  })
  it('rejects malformed geometry, nonfinite float bytes and mismatched attribute counts',()=>{
    reject(...[
      {pos:'!!!!'},{pos:floor.pos+'===='},{pos:floats(1,2)},{pos:floats(0,0,0,1,0,0,0,NaN,1)},
      {idx:indices(1,2)},{idx:indices(0,1,3)},{color:floats(1,1,1)},{uv:floats(0,0)},
      {texture:'https://example.com'},{material:'bad'},{glow:-1},{rough:33},
      {pattern:'external'},{glaze:floats(0,0)},
    ].map(change=>({meshes:[{...floor,...change},fixture.meshes[1]]})))
  })
  it('checks mesh references, matrices and aggregate instancing costs',()=>{
    reject(...[{mesh:2},{mesh:0.1},{root:'missing'},{m:[1]},{tint:'red'}].map(change=>({instances:[{...part,...change}]})))
    // Under both object-count limits, but over 900,000 triangles once instanced.
    const idx=Buffer.alloc(12*1000).toString('base64')
    reject({meshes:[{...floor,idx}],instances:Array(901).fill(part)})
  })
})
