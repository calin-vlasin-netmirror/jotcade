import type { LoadedArtwork } from '../loadArtwork'
import type { Sprite } from './rules'

type Context=CanvasRenderingContext2D
type Rect={x:number;y:number;w:number;h:number}
const crops=new WeakMap<HTMLImageElement,Map<number,Rect|null>>()

// Generated transparent sprites have different margins, even between poses.
// Measure alpha once on a small canvas. Keep the actual draw at native resolution.
function trim(image:HTMLImageElement,area:Rect):Rect|null {
  const resolution=96
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=resolution
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  if(!ctx)return area
  const {x,y,w,h}=area
  ctx.drawImage(image,x,y,w,h,0,0,resolution,resolution)
  const {data}=ctx.getImageData(0,0,resolution,resolution)
  let left=resolution,right=-1,top=resolution,bottom=-1
  for(let row=0;row<resolution;row++)for(let col=0;col<resolution;col++){
    if(data[(row*resolution+col)*4+3]<32)continue
    left=Math.min(left,col);right=Math.max(right,col)
    top=Math.min(top,row);bottom=Math.max(bottom,row)
  }
  if(right<left)return null
  const x1=Math.floor(left*w/resolution),x2=Math.ceil((right+1)*w/resolution)
  const y1=Math.floor(top*h/resolution),y2=Math.ceil((bottom+1)*h/resolution)
  return {x:x+x1,y:y+y1,w:x2-x1,h:y2-y1}
}

export function spriteCrop(image:HTMLImageElement,pose=-1):Rect|null{
  let cached=crops.get(image)
  if(!cached)crops.set(image,cached=new Map())
  const hit=cached.get(pose)
  if(hit!==undefined)return hit
  const n=pose===-1?1:2
  const w=Math.floor(image.naturalWidth/n),h=Math.floor(image.naturalHeight/n)
  if(!w || !h)return null
  const area={x:pose>0?pose%2*w:0,y:pose>1?h:0,w,h}
  let result:Rect|null=area
  try{result=trim(image,area)}catch{/* Pixel readback can be disabled in some browsers. */}
  if(!result && pose>0)result=spriteCrop(image,0)
  cached.set(pose,result)
  return result
}

export function drawScenery(ctx:Context,art:LoadedArtwork,width:number,height:number,ground=height){
  ctx.save()
  ctx.imageSmoothingEnabled=true
  const {background,decoration}=art
  if(background){
    const w=background.naturalWidth,h=background.naturalHeight
    const scale=Math.max(width/w,height/h)
    const sw=width/scale,sh=height/scale
    ctx.drawImage(background,(w-sw)/2,(h-sh)/2,sw,sh,0,0,width,height)
  }
  if(decoration){
    const d=spriteCrop(decoration)
    if(d){
      const scale=Math.min(width*.2/d.w,height*.55/d.h)
      const w=d.w*scale,h=d.h*scale
      ctx.globalAlpha=.8
      ctx.drawImage(decoration,d.x,d.y,d.w,d.h,width*.99-w,ground-h,w,h)
      ctx.translate(width*.14,ground)
      ctx.scale(-.72,.72)
      ctx.drawImage(decoration,d.x,d.y,d.w,d.h,0,-h,w,h)
    }
  }
  ctx.restore()
}

export function spriteSlot(s:Pick<Sprite,'id'|'shape'>){
  if(s.id==='hero' || s.id==='player' || s.shape==='hero' || s.shape==='ship')return 'hero'
  if(s.shape==='bar')return 'platform'
  if(s.shape==='drone' && s.id!=='boss')return 'enemy'
  if(s.shape==='coin' || s.shape==='star' || (s.shape==='diamond' && s.id!=='ward' && s.id!=='magnet'))return 'pickup'
}

export function heroPose(tick:number,dx:number,vy:number,firing:boolean) {
  if(firing)return 3
  if(vy<0 || vy>2)return 2
  return dx?Math.floor(tick/5)%2:0
}

export function paintArtwork(ctx:Context,art:LoadedArtwork,s:Sprite,pose=0,flip=false):boolean{
  const slot=spriteSlot(s)
  const image=slot && art[slot]
  if(!image)return false
  const crop=spriteCrop(image,slot==='hero'?pose:-1)
  if(!crop)return false
  // Anchor feet to the collision plane. Platforms span the whole surface.
  const actor=slot==='hero' || slot==='enemy'
  const scale=Math.min(s.w*(actor?1.25:1)/crop.w,s.h/crop.h)
  const w=slot==='platform'?s.w:crop.w*scale,h=slot==='platform'?s.h:crop.h*scale
  ctx.save()
  ctx.imageSmoothingEnabled=true
  ctx.translate(s.x,s.y)
  if(flip && actor)ctx.scale(-1,1)
  ctx.drawImage(image,crop.x,crop.y,crop.w,crop.h,-w/2,actor?s.h/2-h:-h/2,w,h)
  ctx.restore()
  return true
}

export function shotActive(objects:Sprite[]){
  return objects.some(s=>s.shape==='bolt' && (s.id==='shot' || s.id==='laser' || s.id==='boomerang') && s.x>=0)
}
