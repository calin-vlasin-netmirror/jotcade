// The renderer accepts numbers, a packed diffuse map and internal IDs only.
// Blender never opens a user file. Only the bundled Python builder runs.
import {gunzipSync} from 'node:zlib'
export const fieldBytes=20*1024*1024
const fail=()=>{throw Error('Invalid map')}
function check(value){if(!value)fail()}
function fields(obj,keys){
  const allowed=keys.split(' ')
  check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>allowed.includes(k)))
}
const num=(v,max=100000,min=-max)=>Number.isFinite(v)&&v<=max&&v>=min
const vector=(a,n=3)=>Array.isArray(a)&&a.length===n&&a.every(x=>num(x))
const color=v=>typeof v==='string'&&/^#[a-f\d]{6}$/i.test(v)
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_.:-]{1,96}$/.test(v)
const label=v=>typeof v==='string'&&v.length<=160&&!/[\x00-\x1f]/.test(v)
function bytes(value){
  check(typeof value==='string'&&value.length%4===0&&/^[a-zA-Z0-9+/]*={0,2}$/.test(value))
  return Buffer.from(value,'base64')
}
function array(value,dim){
  const buf=bytes(value)
  check(buf.length>0&&buf.length%(4*dim)===0)
  const values=new Float32Array(buf.buffer,buf.byteOffset,buf.length/4)
  for(const v of values)if(!num(v))fail()
  return values.length/dim
}
export function decodeField(zip){
  check(zip.length<=fieldBytes)
  const text=gunzipSync(zip,{maxOutputLength:54*1024*1024})
  const job=JSON.parse(text)
  fields(job,'version identity ground roots meshes instances sun sky ambient')
  check(job.version===2&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(job.identity)&&typeof job.identity==='string')
  check(color(job.sky)&&color(job.sun)&&num(job.ambient,20,0))
  check(Array.isArray(job.roots)&&job.roots.length>0&&job.roots.length<=256)
  check(Array.isArray(job.meshes)&&job.meshes.length>0&&job.meshes.length<=2000)
  check(Array.isArray(job.instances)&&job.instances.length>0&&job.instances.length<=40000)
  const png=bytes(job.ground)
  check(png.length>=40&&png.length<13*1024*1024&&png.subarray(0,8).toString('hex')==='89504e470d0a1a0a')
  check(png.readUInt32BE(8)===13&&png.subarray(12,16).toString()==='IHDR')
  for(const offset of [16,20])check(png.readUInt32BE(offset)>0&&png.readUInt32BE(offset)<=4096)
  const roots=new Map()
  for(const r of job.roots){
    fields(r,'id name kind parent p s r color')
    check(id(r.id)&&!roots.has(r.id)&&label(r.name)&&id(r.kind)&&vector(r.p))
    if('parent'in r)check(id(r.parent))
    if(r.s!==undefined)check(vector(r.s))
    if(r.r!==undefined)check(vector(r.r))
    if(r.color!==undefined)check(color(r.color))
    roots.set(r.id,r)
  }
  for(const root of roots.values()){
    let r=root,n=0
    while(r.parent){check(roots.has(r.parent)&&++n<=8);r=roots.get(r.parent)}
  }
  const costs=job.meshes.map(m=>{
    fields(m,'name pos idx color uv material texture glow opacity rough metal glaze pattern')
    check(label(m.name)&&color(m.material))
    for(const f of ['glow','opacity','rough','metal'])if(f in m)check(num(m[f],32,0))
    if('texture'in m)check(typeof m.texture==='boolean')
    const count=array(m.pos,3)
    if('color'in m)check(array(m.color,3)===count)
    if('uv'in m)check(array(m.uv,2)===count)
    if('glaze'in m)check(array(m.glaze,2)===count)
    if('pattern'in m)check(['stone','wood','ice','grass','metal'].includes(m.pattern))
    if(!('idx'in m)){check(count%3===0);return [count,count/3]}
    const b=bytes(m.idx)
    check(b.length&&b.length%12===0)
    for(let i=0;i<b.length;i+=4)if(b.readUInt32LE(i)>=count)fail()
    return [count,b.length/12]
  })
  let pts=0,faces=0
  for(const part of job.instances){
    fields(part,'mesh m root tint')
    check(Number.isInteger(part.mesh)&&costs[part.mesh]&&vector(part.m,16))
    if('root'in part)check(roots.has(part.root))
    if('tint'in part)check(color(part.tint))
    pts+=costs[part.mesh][0];faces+=costs[part.mesh][1]
    if(pts>1100000||faces>900000)fail()
  }
  return text
}
