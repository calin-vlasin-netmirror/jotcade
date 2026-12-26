export const poseNames=['Idle','Run','Jump','Attack'] as const

export function frameLayout(width:number,height:number,count:number){
  if(![width,height,count].every(Number.isInteger) || count<2 || count>32 || width%count ||
      width>8192 || height>2048 || height<8 || width/count<8 || width*height>8_388_608)return
  return {width:width/count,height,count}
}

// Repack selected frames into the same four-pose layout used by existing heroes.
// No source file or metadata is uploaded, and poses retain a common scale.
export function packSheet(image:ImageBitmap,count:number,poses:number[]){
  const frame=frameLayout(image.width,image.height,count)
  if(!frame || poses.length!==4 || poses.some(i=>!Number.isInteger(i)||i<0||i>=count))
    throw Error('Choose four poses from a valid strip.')
  const atlas=document.createElement('canvas')
  atlas.width=atlas.height=1024
  const ctx=atlas.getContext('2d',{willReadFrequently:true})!
  ctx.imageSmoothingEnabled=frame.width>256||frame.height>256
  const scale=480/Math.max(frame.width,frame.height)
  const w=frame.width*scale,h=frame.height*scale
  for(const [i,source] of poses.entries()){
    const x=i%2*512,y=Math.floor(i/2)*512
    ctx.drawImage(image,source*frame.width,0,frame.width,frame.height,x+256-w/2,y+256-h/2,w,h)
    const data=ctx.getImageData(x,y,512,512).data
    if(!data.some((v,j)=>j%4===3&&v>=32))throw Error(poseNames[i]+' has an empty frame. Choose another pose.')
  }
  const data=atlas.toDataURL('image/webp',.92)
  if(!data.startsWith('data:image/webp;base64,'))throw Error('WebP export is unavailable in this browser.')
  if(data.length>680000)throw Error('The atlas is too detailed. Try a simpler sprite.')
  return data
}
