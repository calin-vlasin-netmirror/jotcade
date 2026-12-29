import {bitmapData} from './meshMaps'
import type {SingleImage} from './artPack'

export function imagePlacement(slot:SingleImage,width:number,height:number,mirror=false){
  const tiled=slot==='texture'&&mirror
  const wide=slot==='background'
  const frameWidth=wide?1536:tiled?512:1024,frameHeight=tiled?512:1024
  const factor=(wide||slot==='texture'||slot==='portrait'?Math.max:Math.min)(frameWidth/width,frameHeight/height)
  return {tiled,x:(frameWidth-width*factor)/2,y:(frameHeight-height*factor)/2,w:width*factor,h:height*factor}
}

// Do the decode in the creator's browser. Keep neither the source nor its
// metadata. The receiving worker independently checks the bounded WebP.
export async function importStill(slot:SingleImage,file:File,mirror:boolean){
  if(!file.size||file.size>8388608)throw Error('Choose a PNG or JPEG up to 8 MB.')
  const bitmap=await createImageBitmap(bitmapData(new Uint8Array(await file.arrayBuffer()),4096))
  try{
    const canvas=document.createElement('canvas')
    canvas.width=slot==='background'?1536:1024
    canvas.height=1024
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!
    ctx.imageSmoothingQuality='high'
    const {tiled,x,y,w,h}=imagePlacement(slot,bitmap.width,bitmap.height,mirror)
    if(tiled){
      // Mirror the center crop on both axes, so opposite edges coincide.
      for(const sx of [-1,1])for(const sy of [-1,1]){
        ctx.save()
        ctx.translate(sx<0?1024:0,sy<0?1024:0)
        ctx.scale(sx,sy)
        ctx.beginPath();ctx.rect(0,0,512,512);ctx.clip()
        ctx.drawImage(bitmap,x,y,w,h)
        ctx.restore()
      }
    }else ctx.drawImage(bitmap,x,y,w,h)
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
    let opaque=false,transparent=false
    for(let i=3;i<pixels.length;i+=4){
      if(pixels[i]<255)transparent=true
      if(pixels[i]>=32)opaque=true
      if(opaque&&transparent)break
    }
    if(!opaque)throw Error('The image is empty. Choose a visible image.')
    if((slot==='background'||slot==='texture')&&transparent)throw Error('Use an opaque photo or illustration for a background or surface.')
    for(const quality of [.92,.8,.67,.52]){
      const data=canvas.toDataURL('image/webp',quality)
      if(!data.startsWith('data:image/webp;base64,'))throw Error('WebP export is unavailable in this browser.')
      const encoded=data.slice(data.indexOf(',')+1)
      if(encoded.length<=680000)return encoded
    }
    throw Error('The image is too detailed. Choose a simpler file.')
  }finally{bitmap.close()}
}
