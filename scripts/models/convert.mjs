// Turns one downloaded model into a small Jotcade model: no texture, at most two
// bones per corner, a few short clips and two levels of detail.
import {gzipSync} from 'node:zlib'
import {Matrix3,Matrix4,Quaternion,Vector3} from 'three'
import {MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'
import {pose,readGltf} from './gltf.mjs'

const FPS=15
const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4
const encoded=v=>v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055
const luma=([r,g,b])=>.2126*r+.7152*g+.0722*b
const hsv=([r,g,b])=>{
  const max=Math.max(r,g,b),d=max-Math.min(r,g,b)
  const h=!d?0:max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4
  return {h:h*60,s:max?d/max:0,v:max}
}
function shade(material,uv,color,size,i){
  if(material.own)return material.own
  const c=[material.factor[0],material.factor[1],material.factor[2]].map(encoded)
  if(material.image&&uv){
    const {pixels,width,height}=material.image
    const at=(v,n)=>Math.min(n-1,Math.max(0,Math.floor((v-Math.floor(v))*n)))
    const p=(at(uv[i*2+1],height)*width+at(uv[i*2],width))*4
    for(let k=0;k<3;k++)c[k]*=pixels[p+k]/255
  }
  if(color)for(let k=0;k<3;k++)c[k]*=encoded(Math.max(0,color[i*size+k]))
  return c.map(v=>Math.min(1,Math.max(0,v)))
}

/** One color for each corner of a painted texture, from the inside of the faces around it. A single point often hits a seam or a dark line. */
function inside(p){
  const {material:{image,factor},uv,index}=p,sum=new Float64Array(p.position.length),times=new Uint32Array(p.position.length/3)
  const at=(v,n)=>Math.min(n-1,Math.max(0,Math.floor((v-Math.floor(v))*n))),tone=factor.slice(0,3).map(encoded)
  for(let i=0;i<index.length;i+=3)for(let c=0;c<3;c++){
    const [a,b,d]=[0,1,2].map(k=>index[i+(c+k)%3])
    for(const own of [.8,.65,.5]){
      const rest=(1-own)/2,[u,v]=[0,1].map(k=>uv[a*2+k]*own+(uv[b*2+k]+uv[d*2+k])*rest)
      const q=(at(v,image.height)*image.width+at(u,image.width))*4
      for(let k=0;k<3;k++)sum[a*3+k]+=image.pixels[q+k]/255*tone[k]
      times[a]++
    }
  }
  return i=>[0,1,2].map(k=>sum[i*3+k]/(times[i]||1))
}
/** Dark, dull paint becomes as clear as the other packs. */
function fresh(color,[light,rich]){
  const lit=color.map(v=>v**light),grey=luma(lit)
  return lit.map(v=>Math.min(1,Math.max(0,grey+(v-grey)*rich)))
}

/** The middle of a round part, because some packs hang their wheels on another point. */
function hub(mesh,frame){
  const low=new Vector3(Infinity,Infinity,Infinity),high=low.clone().negate(),at=new Vector3()
  for(const p of mesh)for(let i=0;i<p.position.length;i+=3){at.fromArray(p.position,i);low.min(at);high.max(at)}
  return frame.clone().setPosition(low.add(high).multiplyScalar(.5).applyMatrix4(frame))
}
/** Every visible part of a file as loose corners in the space of its bones. */
function collect(model,{keep,drop,attach=[],moving=[],clips},turning=[],parts=[]){
  const world=pose(model),skin=model.skins[0]
  const jointOf=new Map(skin?.joints.map((n,i)=>[n,i]))
  model.nodes.forEach((node,index)=>{
    if(node.mesh===undefined||keep&&!keep.test(node.name)||drop?.test(node.name))return
    let joint=-1,frame=world[index]
    if(skin&&node.skin===undefined){
      // A weapon or a helmet hangs on a bone and follows it completely.
      let up=index
      while(up>=0&&!jointOf.has(up))up=model.nodes[up].parent
      if(up<0)return
      joint=jointOf.get(up)
      frame=new Matrix4().copy(skin.inverse[joint]).invert().multiply(new Matrix4().copy(world[up]).invert()).multiply(world[index])
    }else if(skin)frame=new Matrix4()
    else if(clips)joint=turning.push({node:index,rest:world[index]})-1 // Loose limbs without a skin.
    else if(moving.length){
      // Wheels, sails and lids turn on their own node, each around its own axle. Bone 0 stands still.
      const rule=moving.find(m=>m.part.test(node.name))
      joint=rule?turning.push({...rule,pivot:rule.round?hub(model.meshes[node.mesh],world[index]):world[index].clone().multiply(new Matrix4().makeTranslation(...rule.at??[0,0,0]))}):0
    }
    parts.push(...model.meshes[node.mesh].map(p=>({...p,frame,joint,name:node.name})))
  })
  for(const {source,bone} of attach){
    const joint=model.skins[0].joints.findIndex(n=>model.nodes[n].name===bone)
    if(joint<0)throw Error('No bone '+bone)
    const inside=pose(source)
    source.nodes.forEach((node,index)=>{
      if(node.mesh===undefined)return
      const frame=new Matrix4().copy(skin.inverse[joint]).invert().multiply(inside[index])
      parts.push(...source.meshes[node.mesh].map(p=>({...p,frame,joint,name:'attached'})))
    })
  }
  return parts
}

/** Puts more pieces on top of the first one, each on the roof of the piece before. */
async function pile(parts,files,file){
  const height=list=>Math.max(...list.flatMap(p=>Array.from({length:p.position.length/3},(_,i)=>new Vector3(...p.position.subarray(i*3,i*3+3)).applyMatrix4(p.frame).y)))
  for(const path of files){
    const up=new Matrix4().makeTranslation(0,height(parts)-.012,0)
    for(const p of collect(await readGltf(file(path)),{}))parts.push({...p,frame:up.clone().multiply(p.frame)})
  }
}

/** How far a wheel, sail or lid has turned, in degrees. A list of turns is a path through them. */
function angle(turn,u){
  if(!Array.isArray(turn))return turn*u
  const at=u*(turn.length-1),i=Math.min(turn.length-2,Math.floor(at)),t=at-i
  return turn[i]+(turn[i+1]-turn[i])*t*t*(3-2*t)
}
const axes={x:new Vector3(1,0,0),y:new Vector3(0,1,0),z:new Vector3(0,0,1)}
/** Clips for a model without bones, from the parts that turn. */
function turningClips(moving){
  const names=[...new Set(['idle',...moving.flatMap(m=>Object.keys(m.poses))])]
  return names.map(name=>{
    const own=moving.map(m=>m.poses[name]),first=own.find(Boolean)??{seconds:.2}
    const count=own.some(Boolean)?Math.max(2,Math.round(first.seconds*FPS)+1):2
    return {name,seconds:first.seconds,loop:!first.once,frames:Array.from({length:count},(_,i)=>[new Matrix4(),...moving.map((m,k)=>{
      const wanted=own[k],{pivot}=m
      if(!wanted)return new Matrix4()
      const turn=new Matrix4().makeRotationAxis(axes[m.axis],angle(wanted.turn,i/(count-1))*Math.PI/180)
      return pivot.clone().multiply(turn).multiply(pivot.clone().invert())
    })])}
  })
}
/** Marks the corners that take the color a game asks for. */
function painter(paint){
  if(!paint)return ()=>0
  return (color,other)=>{
    if(other)return Math.hypot(color[0]-other[0],color[1]-other[1],color[2]-other[2])>.09?1:0
    const {h,s,v}=hsv(color)
    return paint.some(([from,to,least=.25,dark=.08,most=1])=>(from<=to?h>=from&&h<=to:h>=from||h<=to)&&s>=least&&s<=most&&v>=dark)?1:0
  }
}

export async function convert(entry,file){
  const model=await readGltf(file(entry.file))
  // Some packs come in colors that clash with the rest of the library.
  for(const p of model.meshes.flat())if(entry.colors?.[p.material.name])p.material.own=[1,3,5].map(i=>parseInt(entry.colors[p.material.name].slice(i,i+2),16)/255)
  const attach=await Promise.all((entry.attach??[]).map(async([path,bone])=>({source:await readGltf(file(path)),bone})))
  const twin=entry.twin&&collect(await readGltf(file(entry.twin)),entry)
  const turning=[],parts=collect(model,{...entry,attach},turning),mark=painter(entry.paint),skin=model.skins[0]
  if(!parts.length)throw Error('Nothing left of '+entry.id)
  if(entry.stack)await pile(parts,entry.stack,file)
  // Clips first: a bone that no corner follows does not need to travel.
  const bones=skin?.joints.length??0
  const corners=[],seen=new Map(),index=[]
  parts.forEach((p,k)=>{
    const painted=entry.fresh&&p.material.image&&p.uv?inside(p):undefined
    const normalFrame=new Matrix3().getNormalMatrix(p.frame),flip=p.frame.determinant()<0
    const local=[]
    for(let i=0;i<p.position.length/3;i++){
      const at=new Vector3(...p.position.subarray(i*3,i*3+3)).applyMatrix4(p.frame)
      const up=p.normal?new Vector3(...p.normal.subarray(i*3,i*3+3)).applyMatrix3(normalFrame).normalize():new Vector3(0,1,0)
      const color=painted?fresh(painted(i),entry.fresh):shade(p.material,p.uv,p.color,p.colorSize,i)
      const other=twin&&twin[k]?.position.length===p.position.length?shade(twin[k].material,twin[k].uv,twin[k].color,twin[k].colorSize,i):undefined
      let pull=[]
      if(p.joint>=0)pull=[[p.joint,1]]
      else if(skin&&p.joints)pull=[0,1,2,3].map(c=>[p.joints[i*4+c],p.weights[i*4+c]]).filter(([,w])=>w>.02).sort((a,b)=>b[1]-a[1]).slice(0,2)
      const whole=pull.reduce((sum,[,w])=>sum+w,0)||1
      const corner={at,up,color,paint:entry.paintNodes?.test(p.name)&&hsv(color).s>.2?1:mark(color,other),glow:p.material.glow?1:0,pull:pull.map(([j,w])=>[j,w/whole])}
      const key=[...at.toArray(),...up.toArray().map(v=>Math.round(v*60)),...color.map(v=>Math.round(v*120)),...pull.flat()].map(v=>v.toFixed(4)).join()
      let id=seen.get(key)
      if(id===undefined){id=corners.length;corners.push(corner);seen.set(key,id)}
      local.push(id)
    }
    for(let i=0;i<p.index.length;i+=3){
      const [a,b,c]=[p.index[i],p.index[i+(flip?2:1)],p.index[i+(flip?1:2)]].map(n=>local[n])
      if(a!==b&&b!==c&&a!==c)index.push(a,b,c)
    }
  })
  const clips=[]
  for(const [name,wanted] of Object.entries(entry.clips??{})){
    const [title,options={}]=Array.isArray(wanted)?wanted:[wanted]
    const clip=model.clips.find(c=>c.name===title)
    if(!clip)throw Error(entry.id+' has no clip '+title+'. It has '+model.clips.map(c=>c.name).join(', '))
    const from=options.from??0,to=Math.min(clip.length,options.to??clip.length),count=Math.max(2,Math.round((to-from)*(options.fps??FPS))+1)
    const frames=Array.from({length:count},(_,i)=>{
      const world=pose(model,clip,from+(to-from)*i/(count-1))
      return skin?skin.joints.map((node,j)=>world[node].clone().multiply(skin.inverse[j])):
        turning.map(({node,rest})=>world[node].clone().multiply(rest.clone().invert()))
    })
    clips.push({name,seconds:to-from,loop:!!options.loop||['idle','walk','run','jump','block'].includes(name),frames})
  }
  for(const m of entry.moving??[])if(!turning.some(t=>t.part===m.part))throw Error('Nothing turns for '+m.part)
  if(entry.moving)clips.push(...turningClips(turning))
  const living=!!skin||!!entry.clips
  // Measure the body as it stands, without a weapon that reaches beyond it.
  const rest=clips.find(c=>c.name==='idle')?.frames[0]
  const placed=corners.map(c=>rest&&c.pull.length?c.pull.reduce((sum,[j,w])=>sum.addScaledVector(c.at.clone().applyMatrix4(rest[j]),w),new Vector3()):c.at.clone())
  const low=new Vector3(Infinity,Infinity,Infinity),high=low.clone().negate()
  for(const p of placed){low.min(p);high.max(p)}
  if(entry.above!==undefined){
    // A body that flies keeps this share of its height below itself. Nothing sinks into the ground.
    const ground=low.y-=entry.above*(high.y-low.y),at=new Vector3(),sum=new Vector3()
    for(const {frames} of clips)frames.forEach((f,i)=>{
      let deep=0
      for(let k=0;k<corners.length;k+=3){
        const c=corners[k]
        if(!c.pull.length)continue
        sum.set(0,0,0)
        for(const [j,w] of c.pull)sum.addScaledVector(at.copy(c.at).applyMatrix4(f[j]),w)
        deep=Math.min(deep,sum.y-ground)
      }
      if(deep<0)frames[i]=f.map(m=>new Matrix4().makeTranslation(0,-deep,0).multiply(m))
    })
  }
  const span=high.clone().sub(low),wide=entry.tall||living&&entry.group!=='animals'?span.y:Math.max(span.x,span.y,span.z)
  const size=1/(entry.unit??wide)
  // The front of a Jotcade model looks along -Z, its feet stand at y -0.5.
  const middle=living?new Vector3(0,low.y,0):new Vector3((low.x+high.x)/2,low.y,(low.z+high.z)/2)
  const turn=new Matrix4().makeRotationY(Math.PI+(entry.turn??0)*Math.PI/180)
  const frame=new Matrix4().makeTranslation(0,-.5,0).multiply(turn).multiply(new Matrix4().makeScale(size,size,size)).multiply(new Matrix4().makeTranslation(-middle.x,-middle.y,-middle.z))
  const back=frame.clone().invert(),spin=new Matrix3().setFromMatrix4(turn)
  for(const c of corners){c.at.applyMatrix4(frame);c.up.applyMatrix3(spin).normalize()}
  const used=[...new Set(corners.flatMap(c=>c.pull.map(([j])=>j)))].sort((a,b)=>a-b)
  const bone=new Map(used.map((j,i)=>[j,i]))

  // Detail levels share the corners. Color borders count as edges.
  await MeshoptSimplifier.ready;await MeshoptEncoder.ready
  MeshoptSimplifier.useExperimentalFeatures=true
  const flat=new Float32Array(corners.length*3),look=new Float32Array(corners.length*7)
  corners.forEach((c,i)=>{flat.set(c.at.toArray(),i*3);look.set([...c.up.toArray(),...c.color,c.paint],i*7)})
  const all=Uint32Array.from(index),full=entry.triangles??(living?3600:1800)
  const reduce=(target,error)=>all.length<=target*3?all:MeshoptSimplifier.simplifyWithAttributes(all,flat,3,look,7,[.35,.35,.35,1.2,1.2,1.2,1],null,Math.floor(target)*3,error,entry.prune?['Prune']:[])[0]
  const near=reduce(full,entry.error??.012),far=reduce(Math.min(near.length/3*.4,entry.far??1100),.05)
  const [order,count]=MeshoptEncoder.reorderMesh(Uint32Array.from([...near,...far]),true,true)
  const remap=i=>order[i],vertices=new Array(count)
  corners.forEach((c,i)=>{if(order[i]!==0xffffffff)vertices[order[i]]=c})

  // Pack. Positions use 16 bits over the longest side of the bounds.
  const reach=Math.max(...vertices.flatMap(c=>c.at.toArray().map(Math.abs)),.0001)
  const q=v=>Math.round(Math.max(-1,Math.min(1,v))*32767)
  const place=new Int16Array(count*3),face=new Int8Array(count*3),color=new Uint8Array(count*4),pull=new Uint8Array(clips.length?count*3:0)
  vertices.forEach((c,i)=>{
    place.set(c.at.toArray().map(v=>q(v/reach)),i*3)
    face.set(c.up.toArray().map(v=>Math.round(v*127)),i*3)
    color.set([...c.color.map(v=>Math.round(v*255)),c.paint*255*(c.glow?0:1)|(c.glow?128:0)],i*4)
    if(clips.length)pull.set([bone.get(c.pull[0]?.[0])??0,bone.get(c.pull[1]?.[0]??c.pull[0]?.[0])??0,Math.round((c.pull[0]?.[1]??1)*255)],i*3)
  })
  let slide=.0001,skew=0
  const poses=clips.flatMap(c=>c.frames.map(f=>used.map(j=>{
    const m=frame.clone().multiply(f[j]).multiply(back),t=new Vector3(),r=new Quaternion(),s=new Vector3()
    m.decompose(t,r,s)
    skew=Math.max(skew,Math.abs(s.x-s.y),Math.abs(s.x-s.z))
    slide=Math.max(slide,...t.toArray().map(Math.abs))
    return {t,r,s:(s.x+s.y+s.z)/3}
  })))
  const moves=new Int16Array(poses.length*used.length*8)
  poses.forEach((row,f)=>row.forEach(({t,r,s},j)=>moves.set([...r.toArray().map(q),...t.toArray().map(v=>q(v/slide)),q(s/4)],(f*used.length+j)*8)))
  const painted=vertices.filter(c=>c.paint&&!c.glow)
  const small=count<65536
  const pack=list=>small?Uint16Array.from(list,remap):Uint32Array.from(list,remap)
  const head={v:1,n:count,near:near.length,far:far.length,reach,bones:clips.length?used.length:0,slide,
    paint:painted.length?+(painted.reduce((sum,c)=>sum+luma(c.color.map(linear)),0)/painted.length).toFixed(4):0,
    clips:clips.map(({name,seconds,loop,frames})=>({name,frames:frames.length,seconds:+seconds.toFixed(3),loop}))}
  const chunks=[pack(near),pack(far),place,moves,face,color,pull]
  const text=Buffer.from(JSON.stringify(head)),pad=n=>(4-n%4)%4
  const out=[Buffer.from(Uint32Array.of(0x314d434a,text.length).buffer),text,Buffer.alloc(pad(text.length))]
  for(const c of chunks){out.push(Buffer.from(c.buffer,c.byteOffset,c.byteLength),Buffer.alloc(pad(c.byteLength)))}
  const box=span.clone().multiplyScalar(size)
  return {bytes:gzipSync(Buffer.concat(out),{level:9}),info:{corners:count,near:near.length/3,far:far.length/3,bones:head.bones,skew:+skew.toFixed(3),painted:painted.length,
    box:[box.x,box.y,box.z].map(v=>+v.toFixed(3)),poses:clips.map(c=>c.name)}}
}
