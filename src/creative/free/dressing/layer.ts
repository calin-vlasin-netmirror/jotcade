import {
  BufferAttribute,BufferGeometry,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,MeshStandardMaterial,
  PlaneGeometry,Sphere,Vector3,type Scene,
} from 'three'
import {library,readyModel} from '../../../models3d/library'
import {bright,mix,rgb,tone,type Rgb} from './paint'
import type {Chunk,Thing} from './stage'

/** The colours of one place: leaves, stone, painted parts and the far air. */
export type Paints={leaf:string;wood?:string;rock?:string;coat?:string;air:string}

// Everything that stands still in one part of a place becomes one mesh, so a
// wood of a hundred trees costs a single draw call and nothing per frame.
const cube={
  position:[-1,-1,1,1,-1,1,1,1,1,-1,1,1, 1,-1,-1,-1,-1,-1,-1,1,-1,1,1,-1, -1,1,1,1,1,1,1,1,-1,-1,1,-1, 1,-1,1,1,-1,-1,1,1,-1,1,1,1, -1,-1,-1,-1,-1,1,-1,1,1,-1,1,-1].map(v=>v/2),
  normal:[0,0,1,0,0,-1,0,1,0,1,0,0,-1,0,0],
}
type Shaped={corners:number;index:ArrayLike<number>;position:ArrayLike<number>;normal:(i:number)=>number;coat?:Uint8Array;paint:number;grown?:'plant'|'stone'|'bare'|'iron'}
function shapeOf({kind,far}:Thing):Shaped|undefined{
  if(kind==='block')return {corners:20,index:[0,4,8,12,16].flatMap(k=>[k,k+1,k+2,k,k+2,k+3]),position:cube.position,normal:i=>cube.normal[Math.floor(i/12)*3+i%3],paint:1}
  const data=readyModel(kind)
  return data&&{corners:data.corners,index:far?data.far:data.near,position:data.position,normal:i=>data.normal[i]/127,coat:data.coat,paint:data.paint,grown:iron.has(kind)?'iron':bare.has(kind)?'bare':stones.has(kind)?'stone':library[kind].group==='nature'?'plant':undefined}
}
const stones=new Set(['boulder','rocks','rockpile','crag','monolith','slab','redrock','sandrock','snowrock','mountain','peak','cliff']),bare=new Set(['deadtree']),iron=new Set(['lamppost','ironfence','irongate'])
/** Leaves and stone follow the colours of the place. Everything else keeps its own. */
function repaint(c:Rgb,part:number,paint:number,grown:Shaped['grown'],paints:Paints&{leafRgb:Rgb;woodRgb:Rgb;rockRgb?:Rgb;coatRgb?:Rgb}):Rgb{
  if(part>191&&!grown)return paints.coatRgb?paints.coatRgb.map(v=>v*Math.min(1.7,Math.max(.4,bright(c)/Math.max(.1,Math.sqrt(paint))))) as Rgb:c
  const {hue,rich}=tone(c),leafy=hue>75&&hue<172&&rich>.16
  if((grown==='plant'||grown==='stone')&&leafy)return paints.leafRgb.map(v=>v*Math.min(1.3,Math.max(.55,bright(c)/.47))) as Rgb
  if(grown==='stone'&&paints.rockRgb)return mix(c,paints.rockRgb.map(v=>v*Math.min(1.4,Math.max(.55,bright(c)/.5))) as Rgb,.8)
  if(grown==='iron')return mix(c,[.2,.21,.26],rich>.12&&hue>75&&hue<215?.86:0)
  if(grown==='bare')return mix(paints.woodRgb,c,.18).map(v=>v*Math.max(.6,Math.min(1.3,bright(c)/.4))) as Rgb
  if(rich<.17&&paints.rockRgb)return mix(c,paints.rockRgb.map(v=>v*Math.min(1.7,bright(c)/.5)) as Rgb,.72)
  return c
}
export function merge(things:readonly Thing[],paints:Paints){
  const parts=things.flatMap(thing=>{const shape=shapeOf(thing);return shape?[{thing,shape}]:[]})
  const corners=parts.reduce((n,{shape})=>n+shape.corners,0),length=parts.reduce((n,{shape})=>n+shape.index.length,0)
  if(!corners)return
  const position=new Float32Array(corners*3),normal=new Int8Array(corners*3),coat=new Uint8Array(corners*4),index=new Uint32Array(length)
  const known={...paints,leafRgb:rgb(paints.leaf),woodRgb:rgb(paints.wood??'#6f5a48'),rockRgb:paints.rock?rgb(paints.rock):undefined,coatRgb:paints.coat?rgb(paints.coat):undefined},air=rgb(paints.air)
  const seen=new Map<string,Rgb>()
  let v=0,i=0
  for(const {thing,shape} of parts){
    const c=Math.cos(thing.yaw),s=Math.sin(thing.yaw),own=thing.color?rgb(thing.color):undefined,look=thing.leaf?{...known,leafRgb:rgb(thing.leaf),rockRgb:rgb(thing.leaf)}:known,haze=thing.air??0
    for(let k=0;k<shape.corners;k++){
      const x=shape.position[k*3]*thing.sx,y=(shape.position[k*3+1]+.5)*thing.sy,z=shape.position[k*3+2]*thing.sz,o=(v+k)*3,q=(v+k)*4
      position[o]=thing.x+x*c+z*s;position[o+1]=thing.y+y;position[o+2]=thing.z-x*s+z*c
      const a=shape.normal(k*3)/thing.sx,b=shape.normal(k*3+1)/thing.sy,d=shape.normal(k*3+2)/thing.sz,long=Math.hypot(a,b,d)||1
      normal[o]=(a*c+d*s)/long*127;normal[o+1]=b/long*127;normal[o+2]=(d*c-a*s)/long*127
      const part=shape.coat?shape.coat[k*4+3]:0,key=shape.coat?shape.coat[k*4]+','+shape.coat[k*4+1]+','+shape.coat[k*4+2]+','+part+','+shape.paint+shape.grown+(thing.leaf??''):''
      let color=own
      if(!color){color=seen.get(key);if(!color){color=repaint([shape.coat![k*4]/255,shape.coat![k*4+1]/255,shape.coat![k*4+2]/255],part,shape.paint,shape.grown,look);seen.set(key,color)}}
      const shown=haze?mix(color,air,haze):color
      for(let n=0;n<3;n++)coat[q+n]=Math.min(255,shown[n]*255)
      // Windows and lamps keep their light.
      coat[q+3]=part>63&&part<192?255:0
    }
    for(let k=0;k<shape.index.length;k++)index[i++]=shape.index[k]+v
    v+=shape.corners
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(position,3))
  geometry.setAttribute('normal',new BufferAttribute(normal,3,true))
  geometry.setAttribute('coat',new BufferAttribute(coat,4,true))
  geometry.setIndex(new BufferAttribute(index,1))
  return geometry
}

export function dressingLayer(world:Scene){
  const material=new MeshStandardMaterial({roughness:.78,metalness:.02})
  material.customProgramCacheKey=()=>'jotcade-dressing'
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec4 coat; varying vec4 vCoat;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCoat=vec4(coat.rgb*(coat.rgb*(coat.rgb*.305306011+.682171111)+.012522878),coat.a);')
    shader.fragmentShader='varying vec4 vCoat;\n'+shader.fragmentShader.replace('#include <color_fragment>','diffuseColor.rgb*=vCoat.rgb;')
      .replace('#include <opaque_fragment>','outgoingLight=mix(outgoingLight,vCoat.rgb*1.35,vCoat.a);\n#include <opaque_fragment>')
  }
  // A soft dark spot holds each thing to the ground, also where no shadow falls.
  const spot=new PlaneGeometry(1,1).rotateX(-Math.PI/2),shade=new MeshBasicMaterial({color:0x07080f,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  shade.customProgramCacheKey=()=>'jotcade-dressing-spot'
  shade.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 vAt;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvAt=uv*2.-1.;')
    shader.fragmentShader='varying vec2 vAt;\n'+shader.fragmentShader.replace('#include <color_fragment>','float soft=clamp(1.-dot(vAt,vAt),0.,1.); diffuseColor.a*=soft*soft*.5;')
  }
  type Shown={mesh?:Mesh;spots?:InstancedMesh}
  const shown=new Map<string,Shown>(),at=new Matrix4(),turned=new Matrix4()
  let paints:Paints|undefined
  const drop=(key:string)=>{
    const item=shown.get(key)!
    if(item.mesh){world.remove(item.mesh);item.mesh.geometry.dispose()}
    if(item.spots){world.remove(item.spots);item.spots.dispose()}
    shown.delete(key)
  }
  function build(chunk:Chunk,paint:Paints):Shown{
    const geometry=merge(chunk.things,paint),item:Shown={},sphere=new Sphere(new Vector3(chunk.x,2,chunk.z),chunk.reach+2)
    if(!geometry)return item
    const mesh=item.mesh=new Mesh(geometry,material)
    mesh.name='Scenery'
    mesh.castShadow=chunk.shadow;mesh.receiveShadow=true
    // One sphere for the picture and for the shadows, so far parts cost nothing in either.
    geometry.boundingSphere=sphere
    world.add(mesh)
    const wide=chunk.things.filter(t=>t.kind!=='block'&&Math.max(t.sx,t.sz)>.5)
    if(wide.length){
      const spots=item.spots=new InstancedMesh(spot,shade,wide.length)
      wide.forEach((t,k)=>spots.setMatrixAt(k,at.makeScale(t.sx*1.25,1,t.sz*1.25).premultiply(turned.makeRotationY(t.yaw)).setPosition(t.x,t.y+.03,t.z)))
      spots.boundingSphere=sphere;spots.renderOrder=1
      world.add(spots)
    }
    return item
  }
  return {
    /** The first picture is built whole. Later one part joins per frame, unless `whole` asks for all. */
    show(chunks:readonly Chunk[],next:Paints|undefined,whole=false,move=0){
      if(next!==paints){for(const key of [...shown.keys()])drop(key);paints=next}
      const wanted=new Set(chunks.map(c=>c.key))
      for(const key of [...shown.keys()])if(!wanted.has(key))drop(key)
      let most=whole||!shown.size?Infinity:1
      if(next)for(const chunk of chunks)if(!shown.has(chunk.key)&&most-->0)shown.set(chunk.key,build(chunk,next))
      for(const {key,along} of chunks)if(along!==undefined){
        const item=shown.get(key)
        item?.mesh?.position.setZ(along+move);item?.spots?.position.setZ(along+move)
      }
      return shown.size
    },
    dispose(){for(const key of [...shown.keys()])drop(key);material.dispose();shade.dispose();spot.dispose()},
  }
}
