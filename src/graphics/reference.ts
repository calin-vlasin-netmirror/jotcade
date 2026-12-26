import {artStyles,type ArtDirection} from '../graphicsDirector'

type Color={r:number;g:number;b:number;weight:number}
const value=(c:Color)=>(.2126*c.r+.7152*c.g+.0722*c.b)
const saturation=(c:Color)=>Math.max(c.r,c.g,c.b)-Math.min(c.r,c.g,c.b)
function distance(a:Color,b:Color){
  return .25*(a.r-b.r)**2+.58*(a.g-b.g)**2+.17*(a.b-b.b)**2
}
function hex(c:Color){
  return '#'+[c.r,c.g,c.b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('')
}
function rgb(hex:string){
  const v=parseInt(hex.slice(1),16)
  return {r:v>>16,g:v>>8&255,b:v&255,weight:1}
}
function toColor(r:number,g:number,b:number,weight=1):Color{return {r,g,b,weight}}
export function colorsOf(pixels:Uint8ClampedArray){
  const bins=new Map<number,Color>()
  for(let i=0;i+3<pixels.length;i+=4){
    const [r,g,b,a]=[pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]]
    if(a<96)continue
    const key=(r>>5)*64+(g>>5)*8+(b>>5)
    const color=bins.get(key)??toColor(0,0,0,0)
    color.r+=r;color.g+=g;color.b+=b;color.weight++
    bins.set(key,color)
  }
  return [...bins.values()].map(c=>toColor(c.r/c.weight,c.g/c.weight,c.b/c.weight,c.weight))
    .sort((a,b)=>b.weight-a.weight).slice(0,64)
}

// Keep actual swatches from the reference. Use a weighted percentile instead
// of pure black/white outliers. A dominant monochrome image still works.
export function fromReference(pixels:Uint8ClampedArray):ArtDirection{
  const colors=colorsOf(pixels).sort((a,b)=>value(a)-value(b))
  if(!colors.length)throw Error('Choose a reference with visible colors.')
  const total=colors.reduce((n,c)=>n+c.weight,0)
  function sample(k:number){
    let count=0
    return colors.find(c=>(count+=c.weight)>=k*total)??colors[0]
  }
  const low=sample(.12),high=sample(.93)
  const accent=(c:Color)=>(saturation(c)+Math.sqrt(Math.min(distance(c,low),distance(c,high))))*Math.sqrt(c.weight/total)
  const rim=colors.reduce((best,c)=>accent(c)>accent(best)?c:best)
  const delta=(p:typeof artStyles[number])=>distance(rgb(p.shadow),low)+distance(rgb(p.light),high)+distance(rgb(p.goal),rim)
  const style=artStyles.reduce((best,c)=>delta(c)<delta(best)?c:best)
  return {...style,light:hex(high),shadow:hex(low),goal:hex(rim)}
}
export function sampleImage(image:CanvasImageSource){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const context=canvas.getContext('2d',{willReadFrequently:true})
  if(!context)throw Error('Image sampling requires a 2D canvas.')
  context.drawImage(image,0,0,64,64)
  return context.getImageData(0,0,64,64).data
}

export async function readReference(file:File){
  if(!/^image\/(?:jpeg|png|webp)$/.test(file.type)||!file.size||file.size>8*1024*1024)throw Error('Choose a JPG, PNG or WebP image up to 8 MB.')
  let bitmap:ImageBitmap
  try{bitmap=await createImageBitmap(file,{resizeWidth:128,resizeHeight:128,resizeQuality:'medium'})}
  catch{throw Error('That image could not be read. Try another JPG, PNG or WebP.')}
  try{return fromReference(sampleImage(bitmap))}
  finally{bitmap.close()}
}
export function frameReview(pixels:Uint8ClampedArray,look?:ArtDirection){
  const colors=colorsOf(pixels),total=colors.reduce((sum,c)=>sum+c.weight,0)
  if(!total)return {colors:[] as string[],message:'The opening frame is transparent. Check the background.'}
  const dark=colors.filter(c=>value(c)<22).reduce((sum,c)=>sum+c.weight,0)
  const bright=colors.filter(c=>value(c)>232).reduce((sum,c)=>sum+c.weight,0)
  let message=''
  if(dark>total*.85)message='Very dark opening. Try a brighter key light.'
  else if(bright>total*.85)message='Very bright opening. Check contrast on small screens.'
  else if(look&&value(rgb(look.light))-value(rgb(look.shadow))<36)message='Key light and shade are close or inverted. Check object outlines.'
  return {colors:colors.slice(0,5).map(hex),message}
}
