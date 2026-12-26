import {Box3,Color,Matrix4,Quaternion,Vector3} from 'three'
import {importByteLimit,isModelSpec,modelJoints,type ModelPiece,type ModelSpec,type ModelRig,type ModelTrack} from './modelSpec'
import {bakeMaps,type TextureInput} from './meshMaps'

// Decode only self-contained glTF 2.0 assets. No URI fetches, scripts or decoder extensions.
function check(ok:unknown,why='Unsupported or damaged glTF data.'):asserts ok{
  if(!ok)throw Error(why)
}
const uint=(n:number)=>Number.isSafeInteger(n)&&n>=0
const vector=(v:number[],n:number)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite)
const decode=(a:Uint8Array)=>JSON.parse(new TextDecoder().decode(a))
export function readMesh(bytes:Uint8Array):ModelSpec{return parseMesh(bytes)}
export async function readTexturedMesh(bytes:Uint8Array){
  const inputs:TextureInput[]=[]
  const model=parseMesh(bytes,inputs)
  if(!inputs.length)return model
  model.atlas=await bakeMaps(inputs)
  check(isModelSpec(model)&&new TextEncoder().encode(JSON.stringify(model)).length<=importByteLimit,'Simplify your mesh before importing texture maps.')
  return model
}
function parseMesh(bytes:Uint8Array,maps?:TextureInput[]):ModelSpec{
  check(bytes.length>=16&&bytes.length<=4*1024*1024,'Choose a self-contained .glb or .gltf up to 4 MB.')
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u32=(i:number)=>view.getUint32(i,true)
  const glb=u32(0)===0x46546c67
  let document,bin:Uint8Array
  if(glb){
    check(bytes.length>=28&&u32(4)===2&&u32(8)===bytes.length&&u32(16)===0x4e4f534a)
    const span=20+u32(12)
    check(span+8<=bytes.length&&u32(span+4)===0x004e4942&&span+8+u32(span)===bytes.length)
    document=decode(bytes.subarray(20,span));bin=bytes.subarray(span+8)
    check(!document.buffers?.[0]?.uri)
  }else{
    document=decode(bytes)
    const uri=document.buffers?.[0]?.uri
    check(typeof uri==='string'&&/^data:application\/(?:octet-stream|gltf-buffer);base64,/.test(uri),'Embed the geometry buffer in the file before importing.')
    bin=Uint8Array.from(atob(uri.split(',')[1]),s=>s.charCodeAt(0))
  }
  const doc=document
  check(doc.asset?.version==='2.0'&&doc.buffers?.length===1&&doc.nodes?.length<=400&&doc.meshes?.length<=100)
  const length=doc.buffers[0].byteLength
  check(uint(length)&&length<=bin.length&&bin.length-length<=(glb?3:0))
  bin=bin.subarray(0,length)
  check(!doc.animations||Array.isArray(doc.animations)&&doc.animations.length<=6,'Keep up to six animation clips.')
  check(!doc.extensionsRequired?.length,'Export uncompressed geometry without required glTF extensions.')
  check((doc.skins?.length??0)<=1,'Combine the armature into one skin before export.')
  const data=new DataView(bin.buffer,bin.byteOffset,bin.byteLength)
  function attribute(index:number,channels:number,indices:boolean|'weights'=false){
    const a=doc.accessors?.[index],b=doc.bufferViews?.[a?.bufferView]
    check(uint(index)&&a&&b&&b.buffer===0&&!a.sparse&&a.type===(channels===16?'MAT4':[null,'SCALAR','VEC2','VEC3','VEC4'][channels])&&uint(a.count)&&a.count<=18000)
    const type=a.componentType
    check(indices==='weights'?type===5126||([5121,5123].includes(type)&&a.normalized):indices?[5121,5123,5125].includes(type):type===5126)
    const size=type===5121?1:type===5123?2:4
    const stride=b.byteStride??size*channels,offset=b.byteOffset??0,start=a.byteOffset??0
    check(uint(stride)&&stride>=size*channels&&uint(offset)&&uint(start)&&uint(b.byteLength)&&offset+b.byteLength<=bin.length&&
      start+(a.count-1)*stride+size*channels<=b.byteLength)
    return {count:a.count as number,get(i:number,k=0):number{
      check(uint(i)&&i<a.count)
      const p=offset+start+stride*i+size*k
      const n=type===5121?data.getUint8(p):type===5123?data.getUint16(p,true):type===5125?data.getUint32(p,true):data.getFloat32(p,true)
      check(Number.isFinite(n))
      return indices==='weights'&&type!==5126?n/(type===5121?255:65535):n
    }}
  }
  const parts:ModelPiece[]=[],seen=new Set<number>(),bounds=new Box3()
  const rig:ModelRig={center:[],nodes:[],bones:[],faces:[],rest:[],clips:[],active:0}
  const order=new Map<number,number>()
  const skin=doc.skins?.[0]
  // Keep the compact single-part format for the geometry-only reader. Studio
  // imports preserve the full hierarchy, including pivots and attachments.
  const simple=!maps&&!skin&&doc.nodes.length===1&&doc.animations?.length===1&&
    doc.animations[0].channels?.length===1&&doc.animations[0].channels[0].target?.path==='rotation'&&
    (doc.animations[0].samplers?.[0]?.interpolation??'LINEAR')==='LINEAR'
  const animated=!!doc.animations?.length&&!simple
  let total=0,skinned=-1,facial=-1
  let inverseMesh:Matrix4|undefined
  const name=(v:unknown,def:string)=>typeof v==='string'&&v.trim()?v.replace(/[\x00-\x1f]/g,' ').trim().slice(0,40):def
  function visit(id:number,parent:Matrix4,depth:number,parentIndex=-1){
    const node=doc.nodes[id]
    check(node&&uint(id)&&!seen.has(id)&&depth<48)
    seen.add(id)
    const t=node.translation??[0,0,0],r=node.rotation??[0,0,0,1],s=node.scale??[1,1,1]
    check(vector(t,3)&&vector(r,4)&&vector(s,3)&&(!node.matrix||vector(node.matrix,16)))
    const q=new Quaternion().fromArray(r).normalize()
    const local=node.matrix?new Matrix4().fromArray(node.matrix):new Matrix4().compose(new Vector3(...t),q,new Vector3(...s))
    const world=parent.clone().multiply(local)
    const loc=new Vector3(),rot=new Quaternion(),scale=new Vector3()
    local.decompose(loc,rot,scale)
    const nodeIndex=rig.nodes.length
    order.set(id,nodeIndex)
    rig.nodes.push([parentIndex,...loc.toArray(),...rot.normalize().toArray(),...scale.toArray()])
    if(node.mesh!==undefined){
      if(node.skin!==undefined){
        check(node.skin===0&&skin&&skinned===-1&&Array.isArray(skin.joints)&&skin.joints.length>0&&skin.joints.length<=80,
          'Use one skinned mesh with up to 80 bones. It may contain multiple materials.')
        skinned=id
        check(Math.abs(world.determinant())>1e-20)
        inverseMesh=world.clone().invert()
      }
      const mesh=doc.meshes[node.mesh]
      check(Array.isArray(mesh?.primitives))
      const joint=modelJoints.find(j=>j.toLowerCase()===String(node.name??mesh.name??'').toLowerCase())??'body'
      for(const prim of mesh.primitives){
        check((prim.mode??4)===4&&parts.length<40,'Use triangles and at most 40 mesh parts.')
        const pos=attribute(prim.attributes.POSITION,3),idx=prim.indices===undefined?undefined:attribute(prim.indices,1,true)
        const count=idx?.count??pos.count
        check(count%3===0&&(total+=count)<=18000,'Simplify the mesh to at most 6,000 triangles.')
        const material=doc.materials?.[prim.material]
        const paint=material?.pbrMetallicRoughness?.baseColorFactor??[1,1,1,1]
        check(vector(paint,4)&&paint.every((n:number)=>n>=0&&n<=1))
        const color='#'+new Color(paint[0],paint[1],paint[2]).getHexString()
        const vertices:number[]=[],v=new Vector3()
        const joints=node.skin===undefined?undefined:attribute(prim.attributes.JOINTS_0,4,true)
        const blend=node.skin===undefined?undefined:attribute(prim.attributes.WEIGHTS_0,4,'weights')
        check(!joints||joints.count===pos.count&&blend?.count===pos.count&&prim.attributes.JOINTS_1===undefined,
          'Use four joint influences per vertex.')
        const weights:number[]=[]
        check(!prim.targets||Array.isArray(prim.targets)&&prim.targets.length<=8,'Keep up to eight facial morphs.')
        const morphs:ReturnType<typeof attribute>[]=(prim.targets??[]).map((t:{POSITION:number})=>attribute(t.POSITION,3))
        const shapes:number[][]=morphs.map(()=>[])
        if(morphs.length){
          check(facial===-1||facial===id&&rig.faces.length===morphs.length,'Use one set of facial morphs.')
          facial=id
          rig.faces=morphs.map((_,i)=>name(mesh.extras?.targetNames?.[i],'Expression '+(i+1)))
          rig.rest=morphs.map((_,i)=>node.weights?.[i]??mesh.weights?.[i]??0)
        }
        const linear=world.clone().setPosition(0,0,0)
        for(let i=0;i<count;i++){
          const j=idx?idx.get(i):i
          v.set(pos.get(j),pos.get(j,1),pos.get(j,2)).applyMatrix4(world)
          bounds.expandByPoint(v)
          vertices.push(v.x,v.y,v.z)
          if(joints&&blend){
            let strength=0
            for(let k=0;k<4;k++){
              const bone=joints.get(j,k),amount=blend.get(j,k)
              check(bone<skin.joints.length&&amount>=0&&amount<=1)
              strength+=amount
              weights.push(bone*256+Math.round(amount*255))
            }
            check(strength>.98&&strength<1.02,'Normalize skin weights before exporting.')
          }
          for(const [k,m] of morphs.entries()){
            v.set(m.get(j),m.get(j,1),m.get(j,2)).applyMatrix4(linear)
            shapes[k].push(v.x,v.y,v.z)
          }
        }
        const part:ModelPiece={vertices,shape:'box',joint,color,glow:!!material?.emissiveFactor?.some((v:number)=>v>0),
          x:0,y:0,z:0,w:1,h:1,d:1,rx:0,ry:0,rz:0}
        const pbr=material?.pbrMetallicRoughness
        const channels=[pbr?.baseColorTexture,pbr?.metallicRoughnessTexture,material?.normalTexture]
        if(maps&&channels.some(Boolean)){
          check(channels.every(c=>!c||!c.texCoord),'Use UV0 for all imported PBR maps.')
          const uv=attribute(prim.attributes.TEXCOORD_0,2,'weights')
          check(uv.count===pos.count,'The UV0 and position counts must match.')
          const coords:number[]=[]
          for(let i=0;i<count;i++){
            const k=idx?idx.get(i):i
            coords.push(+uv.get(k).toFixed(4),+uv.get(k,1).toFixed(4))
          }
          const sources=channels.map(c=>{
            if(!c)return
            const tex=doc.textures?.[c.index]
            const image=doc.images?.[tex?.source]
            check(image&&uint(c.index)&&uint(tex.source),'Missing embedded texture.')
            if(image.uri){
              check(typeof image.uri==='string'&&/^data:image\/(png|jpeg);base64,/.test(image.uri),'Embed PNG or JPEG texture maps in the file.')
              return image.uri as string
            }
            const view=doc.bufferViews?.[image.bufferView]
            check(view&&view.buffer===0&&uint(view.byteOffset??0)&&uint(view.byteLength)&&(view.byteOffset??0)+view.byteLength<=bin.length)
            return bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength)
          })
          maps.push({part,coords,material:prim.material,sources})
        }
        check(!material?.emissiveFactor||vector(material.emissiveFactor,3))
        part.surface=[pbr?.metallicFactor??(material?1:0),pbr?.roughnessFactor??1,...(material?.emissiveFactor??[0,0,0])]
        if(weights.length)part.weights=weights
        else if(animated){
          check(Math.abs(world.determinant())>1e-20,'Use a nonzero rest scale on animated meshes.')
          part.rigidNode=nodeIndex
        }
        if(shapes.length)part.shapes=shapes
        const clip=simple?doc.animations[0]:undefined
        const target=clip?.channels?.find((c:{target:{node:number;path:string}})=>c.target.node===id&&c.target.path==='rotation')
        if(target&&!skin&&!morphs.length){
          const samp=clip.samplers[target.sampler]
          check((samp.interpolation??'LINEAR')==='LINEAR','Use linear rotation keyframes.')
          const time=attribute(samp.input,1),values=attribute(samp.output,4)
          check(time.count===values.count&&time.count>=2&&time.count<=120,'Use 2 to 120 keys per rotating part.')
          part.rotationKeys=[]
          for(let i=0;i<time.count;i++){
            const rot=new Quaternion(values.get(i),values.get(i,1),values.get(i,2),values.get(i,3)).normalize().multiply(q.clone().invert()).normalize()
            part.rotationKeys.push(time.get(i),...rot.toArray().map(n=>+n.toFixed(5)))
          }
        }
        parts.push(part)
      }
    }
    for(const child of node.children??[])visit(child,world,depth+1,nodeIndex)
  }
  const roots=doc.scenes?.[doc.scene??0]?.nodes
  check(Array.isArray(roots))
  for(const root of roots)visit(root,new Matrix4(),0)
  const center=bounds.getCenter(new Vector3()).toArray(),extent=Math.max(...bounds.getSize(new Vector3()).toArray())
  check(extent>1e-6&&Number.isFinite(extent))
  for(const part of parts){
    part.vertices=part.vertices!.map((v,i)=>+((v-center[i%3])*100/extent).toFixed(2))
    if(part.shapes)part.shapes=part.shapes.map(delta=>delta.map(n=>+(n*100/extent).toFixed(3)))
  }
  const model:ModelSpec={version:2,parts}
  if(animated||skinned!==-1||facial!==-1){
    check(rig.nodes.length<=160,'Remove unused nodes. A rig supports up to 160 scene nodes.')
    rig.center=[...center,extent]
    if(skinned!==-1){
      const inv=skin.inverseBindMatrices===undefined?undefined:attribute(skin.inverseBindMatrices,16)
      for(const [i,id] of skin.joints.entries()){
        const index=order.get(id)
        check(index!==undefined)
        const bind=new Matrix4()
        if(inv)bind.fromArray(Array.from({length:16},(_,j)=>inv.get(i,j)))
        rig.bones.push([index,...bind.multiply(inverseMesh!).toArray()])
      }
    }
    let budget=0
    for(const clip of doc.animations??[]){
      const tracks:ModelTrack[]=[]
      check(Array.isArray(clip.channels)&&clip.channels.length<=192)
      for(const ch of clip.channels){
        const node=order.get(ch.target.node),path=ch.target.path
        if(node===undefined||path==='weights'&&ch.target.node!==facial)continue
        check(['translation','rotation','scale','weights'].includes(path))
        const samp=clip.samplers[ch.sampler]
        check(['LINEAR','STEP'].includes(samp.interpolation??'LINEAR'),'Use linear or step interpolation for animation tracks.')
        const size=path==='rotation'?4:path==='weights'?rig.faces.length:3
        const T=attribute(samp.input,1),V=attribute(samp.output,path==='weights'?1:size)
        check(T.count>0&&T.count<=300&&V.count===T.count*(path==='weights'?size:1)&&(budget+=T.count*size)<=60000,
          'Simplify clips to 300 keys per channel and 60,000 values total.')
        const times=Array.from({length:T.count},(_,i)=>+T.get(i).toFixed(5))
        const values=Array.from({length:T.count*size},(_,i)=>+(path==='weights'?V.get(i):V.get(Math.floor(i/size),i%size)).toFixed(6))
        tracks.push({node,path,times,values,step:samp.interpolation==='STEP'})
      }
      if(tracks.length)rig.clips.push({name:name(clip.name,'Clip '+(rig.clips.length+1)),tracks})
    }
    model.rig=rig
  }
  check(isModelSpec(model)&&new TextEncoder().encode(JSON.stringify(model)).length<=importByteLimit,'Reduce triangle count or split this object before import.')
  return model
}
