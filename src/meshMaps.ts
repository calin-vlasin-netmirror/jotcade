import {atlasSide,type Atlas,type ModelPiece} from './modelSpec'
export type TextureInput={part:ModelPiece;coords:number[];material:number;sources:(string|Uint8Array|undefined)[]}

// Decode a bounded local bitmap and keep only a fixed number of raw texels.
// The server and player never receive compressed images or external URIs.
export function bitmapData(bytes:Uint8Array,limit=2048){
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  let w=0,h=0,type=''
  if(bytes.length>=32&&data.getUint32(0)===0x89504e47&&data.getUint32(4)===0x0d0a1a0a&&data.getUint32(12)===0x49484452){
    type='image/png';w=data.getUint32(16);h=data.getUint32(20)
  }else if(bytes.length>=16&&data.getUint16(0)===0xffd8){
    type='image/jpeg'
    for(let i=2;i<bytes.length-9&&bytes[i]===255;){
      if(bytes[i+1]===255){i++;continue}
      if([192,193,194].includes(bytes[i+1])){w=data.getUint16(i+7);h=data.getUint16(i+5);break}
      const n=data.getUint16(i+2)
      if(n<2)break
      i+=n+2
    }
  }
  if(!w||!h||w>limit||h>limit)throw Error(limit===2048?'Use embedded PNG or JPEG textures up to 2048 × 2048.':'Use PNG or JPEG up to '+limit+' × '+limit+'.')
  return new Blob([new Uint8Array(bytes)],{type})
}

function pack(data:Uint8Array){
  let text=''
  for(let i=0;i<data.length;i+=8192)text+=String.fromCharCode(...data.subarray(i,i+8192))
  return btoa(text)
}
export async function bakeMaps(maps:TextureInput[]):Promise<Atlas>{
  const ids=[...new Set(maps.map(v=>v.material))]
  if(ids.length>4)throw Error('Combine textures into at most four materials before exporting.')
  const columns=ids.length===1?1:2
  const size=atlasSide/columns
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!
  const base=new Uint8Array(atlasSide*atlasSide*4).fill(255)
  const mask=new Uint8Array(base.length).fill(255)
  for(let i=0;i<base.length;i+=4)mask[i]=mask[i+1]=128
  for(const [index,id] of ids.entries()){
    const {sources}=maps.find(m=>m.material===id)!
    for(const [channel,source] of sources.entries()){
      if(!source)continue
      const bytes=typeof source==='string'?Uint8Array.from(atob(source.split(',')[1]),c=>c.charCodeAt(0)):source
      const image=await createImageBitmap(bitmapData(bytes),{colorSpaceConversion:'none',imageOrientation:'none'})
      try{ctx.clearRect(0,0,size,size);ctx.drawImage(image,0,0,size,size)}finally{image.close()}
      const texels=ctx.getImageData(0,0,size,size).data
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const i=(y*size+x)*4
        const j=((Math.floor(index/columns)*size+y)*atlasSide+(index%columns)*size+x)*4
        if(channel===1){
          base[j+3]=texels[i+2]
          mask[j+3]=texels[i+1]
        }else{
          const target=channel===0?base:mask
          target[j]=texels[i];target[j+1]=texels[i+1];target[j+2]=texels[i+2]
        }
      }
    }
  }
  for(const m of maps)m.part.tex=[ids.indexOf(m.material),...m.coords]
  return {columns,base:pack(base),mask:pack(mask)}
}
