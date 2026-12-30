/** Makes a drawing or a photo small enough to send. Nothing but its pixels leaves the device. */
export async function readDrawing(file:File):Promise<string>{
  if(!/^image\/(?:png|jpeg|webp|heic|heif|gif|bmp)$/.test(file.type)&&file.type)throw Error('Choose a picture.')
  if(file.size>25_000_000)throw Error('Choose a picture of up to 25 MB.')
  let picture:ImageBitmap
  try{picture=await createImageBitmap(file,{imageOrientation:'from-image'})}catch{throw Error('This picture could not be opened. Save it as JPEG or PNG and try again.')}
  try{
    if(Math.min(picture.width,picture.height)<48)throw Error('This picture is too small.')
    for(const [most,quality] of [[1120,.86],[960,.78],[720,.7]]){
      const scale=Math.min(1,most/Math.max(picture.width,picture.height)),canvas=document.createElement('canvas')
      canvas.width=Math.round(picture.width*scale);canvas.height=Math.round(picture.height*scale)
      const ink=canvas.getContext('2d')!
      // Paper is white, also where a file is transparent.
      ink.fillStyle='#fff';ink.fillRect(0,0,canvas.width,canvas.height)
      ink.drawImage(picture,0,0,canvas.width,canvas.height)
      const text=canvas.toDataURL('image/jpeg',quality)
      if(text.length<680_000)return text
    }
    throw Error('This picture is too large.')
  }finally{picture.close()}
}
