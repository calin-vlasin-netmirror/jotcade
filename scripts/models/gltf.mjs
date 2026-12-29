// A small reader for the glTF files of the CC0 model packs. It only knows what
// those packs use: triangles, one texture per material, skins and linear clips.
import {readFileSync} from 'node:fs'
import {dirname,resolve,sep} from 'node:path'
import {Matrix4,Quaternion,Vector3} from 'three'
import sharp from 'sharp'

const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
const kinds={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}
const limits={5120:127,5121:255,5122:32767,5123:65535}
const pictures=new Map()

export async function readGltf(path){
  const bytes=readFileSync(path),folder=dirname(resolve(path))
  const beside=uri=>{
    const file=resolve(folder,decodeURIComponent(uri))
    if(!file.startsWith(folder+sep))throw Error('A model names a file outside its folder: '+path)
    return readFileSync(file)
  }
  const data=uri=>uri.startsWith('data:')?Buffer.from(uri.slice(uri.indexOf(',')+1),'base64'):beside(uri)
  let json,body
  if(bytes.readUInt32LE(0)===0x46546c67){
    const length=bytes.readUInt32LE(12)
    json=JSON.parse(bytes.subarray(20,20+length).toString('utf8'))
    if(bytes.length>28+length)body=bytes.subarray(28+length)
  }else json=JSON.parse(bytes.toString('utf8'))
  const buffers=(json.buffers??[]).map(b=>b.uri?data(b.uri):body)
  const read=index=>{
    const a=json.accessors[index],n=sizes[a.type],Kind=kinds[a.componentType],out=new Float64Array(a.count*n)
    if(a.sparse)throw Error('Sparse data is not supported: '+path)
    if(a.bufferView===undefined)return out
    const v=json.bufferViews[a.bufferView],buffer=buffers[v.buffer]
    const stride=v.byteStride??n*Kind.BYTES_PER_ELEMENT,from=(v.byteOffset??0)+(a.byteOffset??0)
    const view=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength)
    const get={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'}[a.componentType]
    for(let i=0;i<a.count;i++)for(let k=0;k<n;k++){
      const value=view[get](from+i*stride+k*Kind.BYTES_PER_ELEMENT,true)
      out[i*n+k]=a.normalized?Math.max(-1,value/limits[a.componentType]):value
    }
    return out
  }
  async function picture(index){
    const {source}=json.textures[index],image=json.images[source]
    const key=path+'#'+source
    if(!pictures.has(key)){
      const view=image.bufferView===undefined?undefined:json.bufferViews[image.bufferView]
      const file=view?buffers[view.buffer].subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength):data(image.uri)
      pictures.set(key,sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject:true}))
    }
    const {data:pixels,info}=await pictures.get(key)
    return {pixels,width:info.width,height:info.height}
  }
  const materials=await Promise.all((json.materials??[]).map(async m=>{
    const p=m.pbrMetallicRoughness??{},texture=p.baseColorTexture
    return {name:m.name??'',factor:p.baseColorFactor??[1,1,1,1],image:texture&&await picture(texture.index),set:texture?.texCoord??0,
      glow:!!m.emissiveFactor?.some(v=>v>0)||/glow|emissi/i.test(m.name??'')}
  }))
  const nodes=json.nodes.map(n=>{
    const node={name:n.name??'',children:n.children??[],parent:-1,mesh:n.mesh,skin:n.skin,
      t:new Vector3(...n.translation??[0,0,0]),q:new Quaternion(...n.rotation??[0,0,0,1]),s:new Vector3(...n.scale??[1,1,1])}
    if(n.matrix)new Matrix4().fromArray(n.matrix).decompose(node.t,node.q,node.s)
    return node
  })
  nodes.forEach((n,i)=>n.children.forEach(c=>{nodes[c].parent=i}))
  const skins=(json.skins??[]).map(s=>{
    const raw=read(s.inverseBindMatrices)
    return {joints:s.joints,inverse:s.joints.map((_,i)=>new Matrix4().fromArray(Array.from(raw.subarray(i*16,i*16+16))))}
  })
  const meshes=json.meshes.map(m=>m.primitives.map(p=>{
    if((p.mode??4)!==4)throw Error('Only triangles are supported: '+path)
    const get=name=>p.attributes[name]===undefined?undefined:read(p.attributes[name])
    const position=get('POSITION'),material=materials[p.material]??{name:'',factor:[1,1,1,1]}
    return {position,normal:get('NORMAL'),uv:get('TEXCOORD_'+(material.set??0)),color:get('COLOR_0'),
      colorSize:p.attributes.COLOR_0===undefined?0:sizes[json.accessors[p.attributes.COLOR_0].type],
      joints:get('JOINTS_0'),weights:get('WEIGHTS_0'),material,
      index:p.indices===undefined?Float64Array.from({length:position.length/3},(_,i)=>i):read(p.indices)}
  }))
  const clips=(json.animations??[]).map(a=>({name:a.name,length:Math.max(...a.samplers.map(s=>json.accessors[s.input].max[0])),
    channels:a.channels.filter(c=>c.target.node!==undefined&&c.target.path!=='weights').map(c=>{
      const s=a.samplers[c.sampler]
      if(s.interpolation==='CUBICSPLINE')throw Error('Curved clips are not supported: '+path)
      return {node:c.target.node,path:c.target.path,step:s.interpolation==='STEP',times:read(s.input),values:read(s.output)}
    })}))
  return {nodes,skins,meshes,clips}
}

/** The place of every node in the model, with one clip at one moment, or at rest. */
export function pose(model,clip,time=0){
  const local=model.nodes.map(n=>({t:n.t.clone(),q:n.q.clone(),s:n.s.clone()}))
  for(const {node,path,step,times,values} of clip?.channels??[]){
    let i=0
    while(i<times.length-1&&times[i+1]<=time)i++
    const j=Math.min(times.length-1,i+1),span=times[j]-times[i]
    const mix=step||!span?0:Math.min(1,Math.max(0,(time-times[i])/span)),target=local[node]
    if(path==='rotation'){
      const a=new Quaternion(...values.subarray(i*4,i*4+4)),b=new Quaternion(...values.subarray(j*4,j*4+4))
      target.q.copy(a.slerp(b,mix)).normalize()
    }else{
      const a=new Vector3(...values.subarray(i*3,i*3+3)),b=new Vector3(...values.subarray(j*3,j*3+3))
      ;(path==='translation'?target.t:target.s).copy(a.lerp(b,mix))
    }
  }
  const world=[]
  const place=i=>{
    if(world[i])return world[i]
    const {t,q,s}=local[i],own=new Matrix4().compose(t,q,s),{parent}=model.nodes[i]
    return world[i]=parent<0?own:own.premultiply(place(parent))
  }
  model.nodes.forEach((_,i)=>place(i))
  return world
}
