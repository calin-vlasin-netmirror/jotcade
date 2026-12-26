// Read the native 4.2 file as data in the browser. Never evaluate its Python,
// drivers, paths, textures, or embedded programs. Addresses identify BHead
// records in this input only, and never designate machine memory.
import {decompress} from 'fzstd'

type Vec3=[number,number,number]
type RGBA=[number,number,number,number]
export type BlendObject={
  name:string,id?:string,kind?:string,parent:string|null
  location:Vec3,rotation:Vec3,scale:Vec3,color:RGBA,materialColor?:RGBA
  vertices?:Float32Array,faces?:number,meshChanged?:boolean,topologyChanged?:boolean
  unsupported:string[]
}
export type BlendFile={version:number,objects:BlendObject[]}
export const blendByteLimit=96*1024*1024
const tooBig='Choose a map smaller than 96 MiB after decompression.'
const invalid='This file is incomplete or invalid. Save the map again in Blender 4.2.'
const unsupported='Choose a 64-bit Blender 4.2 map from 3D Studio.'
function ensure(test:unknown,reason=invalid):asserts test{
  if(!test)throw Error(reason)
}
const view=(bytes:Uint8Array)=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
const decoder=new TextDecoder('utf-8',{fatal:true})

// Blender "Compress" writes a sequence of independent Zstandard frames and a
// seek table. Check every frame's declared output and all block spans *before*
// allocating. Reject unknown-length streams and external dictionaries.
function unpack(src:Uint8Array){
  ensure(src.length<=blendByteLimit,tooBig)
  const bin=view(src)
  if(bin.getUint32(0,true)!==0xfd2fb528)return src
  const frames:{start:number,end:number,size:number}[]=[]
  let at=0,total=0,blocks=0
  while(at<src.length){
    const start=at,magic=bin.getUint32(at,true)
    at+=4
    if(magic>=0x184d2a50&&magic<=0x184d2a5f){
      at+=4+bin.getUint32(at,true)
      ensure(at<=src.length)
      continue
    }
    ensure(magic===0xfd2fb528&&frames.length<8192)
    const flags=bin.getUint8(at++),code=flags>>6
    ensure((flags&0x20)&&!(flags&0x1b)&&code<3,'Save the map with Compress turned off in Blender 4.2.')
    const size=code===0?bin.getUint8(at):code===1?bin.getUint16(at,true)+256:bin.getUint32(at,true)
    at+=1<<code
    total+=size
    ensure(size>0&&total<=blendByteLimit,tooBig)
    let last=false
    while(!last){
      const header=bin.getUint16(at,true)+bin.getUint8(at+2)*65536
      at+=3
      last=!!(header&1)
      const kind=(header>>1)&3,len=header>>3
      ensure(++blocks<=100000&&kind!==3&&len<=Math.min(131072,size))
      at+=kind===1?1:len
    }
    if(flags&4)at+=4
    ensure(at<=src.length)
    frames.push({start,end:at,size})
  }
  const out=new Uint8Array(total)
  let cursor=0
  for(const {start,end,size} of frames){
    decompress(src.subarray(start,end),out.subarray(cursor,cursor+size))
    cursor+=size
  }
  return out
}

type Block={tag:string,start:number,length:number,index:number,count:number}
type Layout={name:string,size:number,fields:Map<string,{offset:number,size:number}>}
function parseDNA(bytes:Uint8Array){
  const data=view(bytes)
  let pos=0
  const number=()=>{const result=data.getUint32(pos,true);pos+=4;return result}
  const short=()=>{const result=data.getUint16(pos,true);pos+=2;return result}
  function header(tag:string){
    pos=(pos+3)&~3
    ensure(decoder.decode(bytes.subarray(pos,pos+4))===tag)
    pos+=4
  }
  function names(tag:string){
    header(tag)
    const count=number()
    ensure(count>0&&count<=32768)
    return Array.from({length:count},()=>{
      const end=bytes.indexOf(0,pos)
      ensure(end>pos&&end-pos<=256)
      const s=decoder.decode(bytes.subarray(pos,end))
      pos=end+1
      return s
    })
  }
  header('SDNA')
  const keys=names('NAME'),types=names('TYPE')
  header('TLEN')
  const lengths=types.map(short)
  header('STRC')
  const n=number()
  ensure(n>0&&n<=types.length)
  const layouts:Layout[]=[],byName=new Map<string,Layout>()
  let count=0
  for(let i=0;i<n;i++){
    const type=short(),fields=short()
    const name=types[type],size=lengths[type]
    ensure(name&&!byName.has(name)&&fields<=2048&&(count+=fields)<=100000)
    const layout:Layout={name,size,fields:new Map()}
    let offset=0
    for(let j=0;j<fields;j++){
      const kind=short(),key=keys[short()]
      ensure(kind<types.length&&key)
      let span=key.includes('*')?8:lengths[kind]
      for(const dim of key.matchAll(/\[(\d+)\]/g))span*=Number(dim[1])
      ensure(span>=0&&offset+span<=size&&!layout.fields.has(key))
      layout.fields.set(key,{offset,size:span})
      offset+=span
    }
    ensure(offset===size)
    layouts.push(layout)
    byName.set(name,layout)
  }
  return {
    layouts,
    size(name:string){
      const layout=byName.get(name)
      ensure(layout)
      return layout.size
    },
    offset(name:string,field:string,width=1){
      const f=byName.get(name)?.fields.get(field)
      ensure(f&&f.size>=width)
      return f.offset
    },
  }
}

async function digest(bytes:Uint8Array){
  const hash=await crypto.subtle.digest('SHA-256',bytes as Uint8Array<ArrayBuffer>)
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

async function parse(bytes:Uint8Array):Promise<BlendFile>{
  ensure(decoder.decode(bytes.subarray(0,12))==='BLENDER-v402',unsupported)
  const data=view(bytes)
  const ptr=(i:number)=>data.getBigUint64(i,true)
  const int=(i:number)=>data.getInt32(i,true)
  const flt=(i:number)=>{
    const x=data.getFloat32(i,true)
    ensure(Number.isFinite(x),'The file contains a non-finite coordinate or color.')
    return x
  }
  function str(start:number,length:number){
    ensure(length>0&&start+length<=bytes.length)
    const part=bytes.subarray(start,start+length)
    const nullAt=part.indexOf(0)
    return decoder.decode(nullAt<0?part:part.subarray(0,nullAt))
  }
  const addresses=new Map<bigint,Block>(),records:Block[]=[]
  let dna:Block|undefined,ended=false,pos=12,count=0
  while(pos<bytes.length){
    ensure(pos+24<=bytes.length&&++count<=262144)
    const address=ptr(pos+8)
    const block={tag:str(pos,4),start:pos+24,length:int(pos+4),index:int(pos+16),count:int(pos+20)}
    ensure(block.length>=0&&block.length%4===0&&block.count>=0)
    pos=block.start+block.length
    ensure(pos<=bytes.length)
    if(block.tag==='ENDB'){ensure(pos===bytes.length&&block.length===0);ended=true;break}
    if(block.tag==='DNA1'){ensure(!dna&&block.length<=2097152);dna=block}
    if(block.tag==='OB'){ensure(records.length<4096);records.push(block)}
    // REND and GLOB may share a transient address. No pointer is followed into them.
    if(address&&block.tag!=='REND'&&block.tag!=='GLOB'&&block.tag!=='DNA1'){
      // The writer reuses addresses for transient DATA (e.g. camera
      // settings). Only follow typed pointers and reject ambiguous ID blocks.
      if(addresses.has(address))ensure(block.tag==='DATA'&&addresses.get(address)?.tag==='DATA')
      addresses.set(address,block)
    }
  }
  ensure(dna&&ended&&records.length>0)
  const {layouts,offset,size}=parseDNA(bytes.subarray(dna.start,dna.start+dna.length))
  function typed(block:Block|undefined,type:string){
    ensure(block&&layouts[block.index]?.name===type&&block.count===1&&block.length===size(type))
    return block.start
  }
  const nameOf=(base:number)=>str(base+offset('ID','name[66]',66)+2,64)
  const xyz=(base:number):Vec3=>[flt(base),flt(base+4),flt(base+8)]
  const rgba=(base:number):RGBA=>[...xyz(base),flt(base+12)]
  const list=(type:string,key:string)=>offset(type,key,8)+offset('ListBase','*first',8)
  let propCount=0
  function properties(id:number){
    const out=new Map<string,string|number>()
    const group=ptr(id+offset('ID','*properties',8))
    if(!group)return out
    const start=typed(addresses.get(group),'IDProperty')
    const value=offset('IDProperty','data',32)
    let p=ptr(start+value+list('IDPropertyData','group'))
    const seen=new Set<bigint>()
    while(p){
      ensure(!seen.has(p)&&seen.size<256&&++propCount<=40000)
      seen.add(p)
      const s=typed(addresses.get(p),'IDProperty')
      const key=str(s+offset('IDProperty','name[64]',64),64)
      const type=data.getUint8(s+offset('IDProperty','type'))
      if(key.startsWith('jotcade_')){
        if(type===0){
          const block=addresses.get(ptr(s+value+offset('IDPropertyData','*pointer',8)))
          const len=int(s+offset('IDProperty','len',4))
          ensure(block&&len>0&&len<=block.length&&len<=512)
          out.set(key,str(block.start,len))
        }else if(type===1)out.set(key,int(s+value+offset('IDPropertyData','val',4)))
      }
      p=ptr(s+offset('IDProperty','*next',8))
    }
    return out
  }
  function layer(mesh:number,key:string,name:string,type:number,byteLength:number){
    const custom=mesh+offset('Mesh',key,size('CustomData'))
    const group=addresses.get(ptr(custom+offset('CustomData','*layers',8)))
    const count=int(custom+offset('CustomData','totlayer',4))
    const stride=size('CustomDataLayer')
    ensure(group&&count>=1&&count<=256&&count*stride<=group.length&&layouts[group.index]?.name==='CustomDataLayer')
    for(let i=0;i<count;i++){
      const field=group.start+i*stride
      if(str(field+offset('CustomDataLayer','name[68]',68),68)!==name)continue
      ensure(int(field+offset('CustomDataLayer','type',4))===type)
      const block=addresses.get(ptr(field+offset('CustomDataLayer','*data',8)))
      ensure(block&&block.length===byteLength)
      return bytes.subarray(block.start,block.start+block.length)
    }
    throw Error('Re-export this map with its original mesh layers.')
  }
  let meshBytes=0
  async function readMesh(mesh:number){
    const vertices=int(mesh+offset('Mesh','totvert',4))
    const corners=int(mesh+offset('Mesh','totloop',4))
    const faces=int(mesh+offset('Mesh','totpoly',4))
    ensure(vertices>=0&&corners>=0&&faces>=0&&faces*3<=corners)
    meshBytes+=vertices*12+corners*4
    ensure(meshBytes<=blendByteLimit,tooBig)
    const raw=vertices?layer(mesh,'vdata','position',48,vertices*12):new Uint8Array()
    const loops=corners?layer(mesh,'ldata','.corner_vert',11,corners*4):new Uint8Array()
    const points=new Float32Array(raw.buffer,raw.byteOffset,vertices*3)
    for(const v of points)ensure(Number.isFinite(v),'Mesh coordinates must be finite.')
    let materialColor:RGBA|undefined
    const mat=addresses.get(ptr(mesh+offset('Mesh','**mat',8)))
    if(mat&&mat.length>=8){
      const material=addresses.get(ptr(mat.start))
      if(material){
        const m=typed(material,'Material')
        materialColor=[flt(m+offset('Material','r',4)),flt(m+offset('Material','g',4)),flt(m+offset('Material','b',4)),flt(m+offset('Material','a',4))]
      }
    }
    return {points,faces,materialColor,hash:await digest(raw),indices:await digest(loops)}
  }
  const meshes=new Map<bigint,Awaited<ReturnType<typeof readMesh>>>()
  const objects:BlendObject[]=[]
  for(const rec of records){
    const s=typed(rec,'Object')
    const f=(key:string,width=8)=>s+offset('Object',key,width)
    const identity=f('id',size('ID'))
    const props=properties(identity)
    const id=props.get('jotcade_id'),kind=props.get('jotcade_kind')
    const parentPtr=ptr(f('*parent'))
    const parent=parentPtr?nameOf(typed(addresses.get(parentPtr),'Object')+offset('Object','id',size('ID'))):null
    const object:BlendObject={
      name:nameOf(identity),parent,
      ...(typeof id==='string'?{id}:{}),...(typeof kind==='string'?{kind}:{}),
      location:xyz(f('loc[3]',12)),rotation:xyz(f('rot[3]',12)),scale:xyz(f('size[3]',12)),
      color:rgba(f('col[4]',16)),unsupported:[]
    }
    const flags=object.unsupported
    if(data.getInt16(f('rotmode',2),true)!==1)flags.push('non-XYZ rotation')
    if(ptr(identity+offset('ID','*lib',8)))flags.push('linked data')
    if(ptr(s+list('Object','constraints')))flags.push('constraints')
    if(ptr(s+list('Object','modifiers')))flags.push('modifiers')
    if(xyz(f('dloc[3]',12)).some(v=>v!==0)||xyz(f('drot[3]',12)).some(v=>v!==0)
      ||xyz(f('dscale[3]',12)).some(v=>v!==1))flags.push('delta transforms')
    if(parent){
      const base=f('parentinv[4][4]',64)
      for(let i=0;i<16;i++)if(Math.abs(flt(base+4*i)-(i%5===0?1:0))>1e-5){
        flags.push('parent inverse')
        break
      }
    }
    const type=data.getInt16(f('type',2),true)
    if(id&&type===1){
      const link=ptr(f('*data'))
      const mesh=meshes.get(link)??await readMesh(typed(addresses.get(link),'Mesh'))
      meshes.set(link,mesh)
      object.vertices=mesh.points
      object.faces=mesh.faces
      object.materialColor=mesh.materialColor
      const hash=props.get('jotcade_hash'),faces=props.get('jotcade_faces'),indices=props.get('jotcade_indices')
      if(hash!==undefined)object.meshChanged=mesh.hash!==hash
      if(indices!==undefined||faces!==undefined)
        object.topologyChanged=faces!==mesh.faces||indices!==undefined&&mesh.indices!==indices
    }else if(id&&props.has('jotcade_hash'))flags.push('missing mesh')
    objects.push(object)
  }
  return {version:402,objects}
}

export async function readBlend(input:Uint8Array):Promise<BlendFile>{
  try{
    ensure(input instanceof Uint8Array&&input.byteLength>=12)
    const src=unpack(input)
    return await parse(src.byteOffset%4?Uint8Array.from(src):src)
  }catch(e){
    if(e instanceof Error&&e.constructor===Error)throw e
    throw Error(invalid)
  }
}
