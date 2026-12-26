// A two-bone triangle strip expanded to two triangles. No external resources.
export function rigSample(glb=false){
  const offsets:number[]=[],bytes:number[]=[],accessors:object[]=[]
  const attr=(type:string,size:number,items:number[],ints=false)=>{
    const raw=new Uint8Array((ints?new Uint8Array(items):new Float32Array(items)).buffer)
    offsets.push(bytes.length)
    bytes.push(...raw)
    accessors.push({type,componentType:ints?5121:5126,count:items.length/size,byteOffset:offsets.at(-1),bufferView:0})
    return accessors.length-1
  }
  const pos=attr('VEC3',3,[0,0,0,1,0,0,1,1,0,0,0,0,1,1,0,0,1,0])
  const uv=attr('VEC2',2,[0,0,1,0,1,1,0,0,1,1,0,1])
  const bones=attr('VEC4',4,[0,1,0,0, 0,1,0,0, 1,0,0,0, 0,1,0,0, 1,0,0,0, 0,1,0,0],true)
  const weights=attr('VEC4',4,[1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0, .5,.5,0,0])
  const morph=attr('VEC3',3,[0,0,0,0,0,0,0,-.35,0,0,0,0,0,-.35,0,0,0,0])
  const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
  const bind=attr('MAT4',16,[...identity,...identity])
  const time=attr('SCALAR',1,[0,1,2])
  const slide=attr('VEC3',3,[0,0,0,.4,0,0,0,0,0])
  const rotation=attr('VEC4',4,[0,0,0,1,0,.707,0,.707,0,0,0,1])
  const wink=attr('SCALAR',1,[0,1,0])
  const json={asset:{version:'2.0'},scenes:[{nodes:[0,2]}],nodes:[{children:[1]},{},{mesh:0,skin:0}],
    bufferViews:[{buffer:0,byteLength:bytes.length}],accessors,skins:[{joints:[0,1],inverseBindMatrices:bind}],
    materials:[{pbrMetallicRoughness:{baseColorFactor:[.55,.15,.03,1],metallicFactor:.7,roughnessFactor:.4}}],
    meshes:[{primitives:[{attributes:{POSITION:pos,JOINTS_0:bones,WEIGHTS_0:weights,TEXCOORD_0:uv},material:0,targets:[{POSITION:morph}]}],extras:{targetNames:['Smile']}}],
    animations:[{name:'Sway',channels:[{target:{node:1,path:'translation'},sampler:0}],samplers:[{input:time,output:slide}]},
      {name:'Turn',channels:[{target:{node:1,path:'rotation'},sampler:0},{target:{node:2,path:'weights'},sampler:1}],
      samplers:[{input:time,output:rotation},{input:time,output:wink}]}],
    buffers:[{byteLength:bytes.length,...(glb?{}:{uri:'data:application/octet-stream;base64,'+btoa(String.fromCharCode(...bytes))})}]}
  const encode=(s:string)=>new TextEncoder().encode(s)
  const txt=JSON.stringify(json)
  if(!glb)return encode(txt)
  const block=encode(txt+' '.repeat((4-encode(txt).length%4)%4))
  const size=block.length+bytes.length+28
  return new Uint8Array([...new Uint8Array(new Uint32Array([0x46546c67,2,size,block.length,0x4e4f534a]).buffer),
    ...block,...new Uint8Array(new Uint32Array([bytes.length,0x004e4942]).buffer),...bytes])
}
