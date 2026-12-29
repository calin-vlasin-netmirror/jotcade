import {
  BufferAttribute,BufferGeometry,Color,DataTexture,DynamicDrawUsage,FloatType,InstancedBufferAttribute,InstancedMesh,
  Matrix4,MeshDepthMaterial,MeshStandardMaterial,NearestFilter,RGBADepthPacking,RGBAFormat,type Object3D,type WebGLProgramParametersWithUniforms,
} from 'three'
import type {ModelData} from './format'

// Every copy of a model shares one mesh and one texture with its poses. The
// graphics card bends the bodies, so fifty soldiers cost two draw calls.
const posing=`
attribute vec3 pull; attribute vec4 play;
uniform sampler2D poseMap;
mat4 boneAt(float bone,float frame){
  ivec2 at=ivec2(int(bone)*3,int(frame));
  vec4 a=texelFetch(poseMap,at,0),b=texelFetch(poseMap,at+ivec2(1,0),0),c=texelFetch(poseMap,at+ivec2(2,0),0);
  return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);
}
mat4 bodyPose(){
  mat4 near=boneAt(pull.x,play.x)*(1.-play.z)+boneAt(pull.x,play.y)*play.z;
  if(pull.z>.995)return near;
  return near*pull.z+(boneAt(pull.y,play.x)*(1.-play.z)+boneAt(pull.y,play.y)*play.z)*(1.-pull.z);
}
`
function dress(material:MeshStandardMaterial|MeshDepthMaterial,data:ModelData,poses?:DataTexture){
  const seen=material instanceof MeshStandardMaterial
  material.customProgramCacheKey=()=>'jotcade-library-'+Number(seen)+Number(!!poses)
  material.onBeforeCompile=(shader:WebGLProgramParametersWithUniforms)=>{
    if(poses)shader.uniforms.poseMap={value:poses}
    if(seen)shader.uniforms.paintLight={value:Math.max(.02,data.paint)}
    shader.vertexShader=(poses?posing:'attribute vec4 play;\n')+(seen?`attribute vec4 coat; attribute vec4 tint; uniform float paintLight; varying vec4 vCoat; varying float vFlash;
vec3 toLinear(vec3 c){return c*(c*(c*.305306011+.682171111)+.012522878);}\n`:'')+shader.vertexShader
      .replace('#include <beginnormal_vertex>',poses?'mat4 body=bodyPose(); vec3 objectNormal=mat3(body)*normal;':'#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>',(poses?'vec3 transformed=('+(seen?'body':'bodyPose()')+'*vec4(position,1.)).xyz;':'#include <begin_vertex>')+(seen?`
        vec3 base=toLinear(coat.rgb);
        float wash=step(.75,coat.a)*tint.a;
        vec3 dyed=tint.rgb*clamp(dot(base,vec3(.2126,.7152,.0722))/paintLight,.25,1.9);
        vCoat=vec4(mix(base,dyed,wash),step(.25,coat.a)*(1.-step(.75,coat.a)));
        vFlash=play.w;`:''))
    if(seen)shader.fragmentShader='varying vec4 vCoat; varying float vFlash;\n'+shader.fragmentShader
      .replace('#include <color_fragment>','diffuseColor.rgb*=vCoat.rgb;')
      .replace('#include <opaque_fragment>',`outgoingLight=mix(outgoingLight,vCoat.rgb*1.35,vCoat.a);
        outgoingLight=mix(outgoingLight,vec3(1.),vFlash*.7);
        #include <opaque_fragment>`)
  }
  return material
}

export type Member={from:number;to:number;mix:number;flash:number;tint:Color;strength:number;far:boolean}
export function crowd(world:Object3D,data:ModelData){
  const shared={
    position:new BufferAttribute(data.position,3),normal:new BufferAttribute(data.normal,3,true),
    coat:new BufferAttribute(data.coat,4,true),
  }
  let poses:DataTexture|undefined,pull:BufferAttribute|undefined
  if(data.bones){
    poses=new DataTexture(data.poses,data.bones*3,data.poses.length/data.bones/12,RGBAFormat,FloatType)
    poses.minFilter=poses.magFilter=NearestFilter
    poses.needsUpdate=true
    // Bones are whole numbers and the pull is a share, so read them as floats.
    pull=new BufferAttribute(Float32Array.from(data.pull,(v,i)=>i%3===2?v/255:v),3)
  }
  const material=dress(new MeshStandardMaterial({roughness:.72,metalness:.04}),data,poses) as MeshStandardMaterial
  const shadow=dress(new MeshDepthMaterial({depthPacking:RGBADepthPacking}),data,poses)
  const levels=[data.near,data.far].map(index=>{
    const geometry=new BufferGeometry()
    for(const [name,value] of Object.entries(shared))geometry.setAttribute(name,value)
    if(pull)geometry.setAttribute('pull',pull)
    geometry.setIndex(new BufferAttribute(index,1))
    return {geometry,mesh:undefined as InstancedMesh|undefined,size:0,count:0}
  })
  function grow(level:typeof levels[number],need:number){
    if(level.size>=need)return
    const size=Math.max(8,2**Math.ceil(Math.log2(need))),old=level.mesh
    const mesh=new InstancedMesh(level.geometry,material,size)
    const extra=['tint','play'].map(name=>{
      const next=new InstancedBufferAttribute(new Float32Array(size*4),4),before=level.geometry.getAttribute(name)
      if(before)next.array.set(before.array.subarray(0,level.count*4) as Float32Array)
      next.setUsage(DynamicDrawUsage)
      return [name,next] as const
    })
    if(old)mesh.instanceMatrix.array.set(old.instanceMatrix.array.subarray(0,level.count*16))
    // New instance data needs a new geometry record on the graphics card.
    const geometry=new BufferGeometry()
    for(const [name,value] of Object.entries(level.geometry.attributes))if(name!=='tint'&&name!=='play')geometry.setAttribute(name,value)
    geometry.setIndex(level.geometry.index)
    for(const [name,value] of extra)geometry.setAttribute(name,value)
    level.geometry=mesh.geometry=geometry
    mesh.name='Library model'
    mesh.customDepthMaterial=shadow
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.castShadow=mesh.receiveShadow=true
    mesh.frustumCulled=false
    if(old){world.remove(old);old.dispose()}
    world.add(mesh)
    level.mesh=mesh;level.size=size
  }
  return {data,
    start(){for(const level of levels)level.count=0},
    add(at:Matrix4,{from,to,mix,flash,tint,strength,far}:Member){
      const level=levels[far?1:0]
      grow(level,level.count+1)
      const i=level.count++,mesh=level.mesh!
      mesh.setMatrixAt(i,at)
      ;(mesh.geometry.getAttribute('tint') as InstancedBufferAttribute).setXYZW(i,tint.r,tint.g,tint.b,strength)
      ;(mesh.geometry.getAttribute('play') as InstancedBufferAttribute).setXYZW(i,from,to,mix,flash)
    },
    finish(){
      for(const {mesh,count} of levels){
        if(!mesh)continue
        mesh.count=count
        mesh.visible=count>0
        if(!count)continue
        for(const attr of [mesh.instanceMatrix,mesh.geometry.getAttribute('tint') as InstancedBufferAttribute,mesh.geometry.getAttribute('play') as InstancedBufferAttribute]){
          attr.clearUpdateRanges()
          attr.addUpdateRange(0,count*attr.itemSize)
          attr.needsUpdate=true
        }
      }
    },
    dispose(){
      for(const {mesh,geometry} of levels){
        if(mesh){world.remove(mesh);mesh.dispose()}
        geometry.dispose()
      }
      poses?.dispose();material.dispose();shadow.dispose()
    },
  }
}
export type Crowd=ReturnType<typeof crowd>
