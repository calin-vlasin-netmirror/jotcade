import {width,height,type DrawArg,type DrawCommand} from './api'
import {gameFont,keyline,layoutHUD} from './hud'
import {placeMarkers} from './worldLabels'
import {sprite,spriteStamps} from './sprites'
import {paintBackdrop} from './backdrops'
import type {LoadedArtwork} from '../../loadArtwork'
import type {ArtDirection} from '../../graphicsDirector'
import {tintBackdrop} from '../../graphics/directedLight'

export const bounded=(v:DrawArg|undefined,limit=100000,fallback=0)=>{
  const n=Number(v)
  return Number.isFinite(n)?Math.max(-limit,Math.min(limit,n)):fallback
}

// Browser parsing handles CSS names and color functions. Only canonical
// canvas colors make it to gradient stops or to Three's material parser.
export function colorReader(opaque=false){
  const cache=new Map<string,string>()
  const brush=document.createElement('canvas').getContext('2d')!
  return (arg:DrawArg|undefined)=>{
    if(typeof arg!=='string'||arg.length>80)return '#ffffff'
    if(/^#[0-9a-f]{6}$/i.test(arg))return arg
    const cached=cache.get(arg)
    if(cached)return cached
    brush.fillStyle='#ffffff'
    if(/^(?:#[0-9a-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d\s%,./+-]+\))$/i.test(arg))brush.fillStyle=arg
    const parsed=String(brush.fillStyle)
    // Three's solid instanced materials do not support per-instance alpha.
    // Strip it once here, avoiding a renderer warning on every frame.
    const value=opaque?parsed.replace(/^rgba\(([^,]+,[^,]+,[^,]+),[^)]+\)$/,'rgb($1)'):parsed
    if(cache.size>=512)cache.clear()
    cache.set(arg,value)
    return value
  }
}
export type ColorReader=ReturnType<typeof colorReader>

// A counter stack may extend below the top HUD. Keep these labels at their
// authored coordinates but check the whole run, not just the anchor point.
// Compare opaque fills in painter order without reading the canvas back.
function sideKeyline(ctx:CanvasRenderingContext2D,commands:DrawCommand[],item:DrawCommand,ink:string,color:ColorReader){
  const [s,x,y,f,,align]=item.args as [unknown,number,number,number,unknown,string?]
  if(!(y>96&&y<height-96&&f>=12&&f<=48&&(
    align==='left'&&x>=0&&x<=96||align==='right'&&x>=width-96&&x<=width)))return
  const edge=keyline(ink)
  const text=String(s)
  if(!edge||!text||text.length>144)return
  // Leave author-drawn highlights and shadows intact.
  if(commands.some(other=>other!==item&&other.op==='text'&&other.args[0]===s&&
    Math.abs(Number(other.args[1])-x)<=5&&Math.abs(Number(other.args[2])-y)<=5))return
  const metrics=ctx.measureText(text)
  const left=align==='left'?x:x-metrics.width,right=left+metrics.width
  const top=y-(metrics.actualBoundingBoxAscent??f/2),bottom=y+(metrics.actualBoundingBoxDescent??f/2)
  for(let i=commands.indexOf(item)-1;i>=0;i--){
    const {op,args}=commands[i]
    if(op!=='rect')continue
    const bx=bounded(args[0]),by=bounded(args[1]),w=bounded(args[2]),h=bounded(args[3])
    if(bx>=right||by>=bottom||bx+w<=left||by+h<=top)continue
    const covers=bx<=left&&by<=top&&bx+w>=right&&by+h>=bottom
    if(covers&&h<=110)return // A control or panel has its own styling.
    const backing=keyline(color(args[4]))
    if(backing===edge)return edge
    if(backing&&covers)return
  }
}

export function background(commands:DrawCommand[],color:ColorReader){
  for(let i=commands.length-1;i>=0;i--){
    const {op,args}=commands[i]
    if(op==='clear')return [color(args[0]),color(args[0])]
    if(op==='sky'||op==='gradient')return [color(args[0]),color(args[1])]
  }
  return ['#10182d','#10182d']
}

export function drawFlat(ctx:CanvasRenderingContext2D,commands:DrawCommand[],color:ColorReader,overlay=false,artwork?:LoadedArtwork,tick=0,displayWidth=0,look?:ArtDirection,feedback=0){
  const w=ctx.canvas.width,h=ctx.canvas.height,scale=Math.min(w/width,h/height)
  ctx.save()
  ctx.resetTransform()
  ctx.clearRect(0,0,w,h)
  ctx.translate((w-width*scale)/2,(h-height*scale)/2)
  ctx.scale(scale,scale)
  ctx.beginPath()
  ctx.rect(0,0,width,height)
  ctx.clip()
  ctx.textBaseline='middle'
  ctx.lineCap='round'
  let calls=0,sideChecks=0
  if(!overlay){
    const image=artwork?.background
    if(image){
      const ratio=Math.max(width/image.naturalWidth,height/image.naturalHeight)
      const w=image.naturalWidth*ratio,h=image.naturalHeight*ratio
      ctx.drawImage(image,(width-w)/2,(height-h)/2,w,h)
    }else if(!paintBackdrop(ctx,commands,tick)){
      const [top,bottom]=background(commands,color)
      if(top===bottom)ctx.fillStyle=top
      else {
        const gradient=ctx.createLinearGradient(0,0,0,height)
        gradient.addColorStop(0,top)
        gradient.addColorStop(1,bottom)
        ctx.fillStyle=gradient
      }
      ctx.fillRect(0,0,width,height)
    }
    calls++
    if(look)calls+=tintBackdrop(ctx,look,feedback)
    if(artwork?.decoration){
      ctx.drawImage(artwork.decoration,width-164,height-164,164,164)
      calls++
    }
  }
  const n=bounded
  let stamps:ReturnType<typeof spriteStamps>
  const labels=layoutHUD(ctx,commands,displayWidth)
  if(overlay&&commands[0]?.op==='projectedLabel')placeMarkers(ctx,commands,labels,displayWidth)
  for(const command of commands){
    const {op,args:a}=command
    switch(op){
      case 'rect':{
        const x=n(a[0]),y=n(a[1]),w=n(a[2]),h=n(a[3]),r=Math.abs(n(a[5],4096))
        ctx.fillStyle=color(a[4])
        if(!r)ctx.fillRect(x,y,w,h)
        else {
          ctx.beginPath()
          ctx.roundRect(x,y,w,h,r)
          ctx.fill()
        }
        break
      }
      case 'circle':
        ctx.fillStyle=color(a[3])
        ctx.beginPath()
        ctx.arc(n(a[0]),n(a[1]),Math.abs(n(a[2])),0,Math.PI*2)
        ctx.fill()
        break
      case 'line':
        ctx.strokeStyle=color(a[4])
        ctx.lineWidth=Math.max(.1,n(a[5],960,2))
        ctx.beginPath()
        ctx.moveTo(n(a[0]),n(a[1]))
        ctx.lineTo(n(a[2]),n(a[3]))
        ctx.stroke()
        break
      case 'triangle':
        ctx.fillStyle=color(a[6])
        ctx.beginPath()
        ctx.moveTo(n(a[0]),n(a[1]))
        ctx.lineTo(n(a[2]),n(a[3]))
        ctx.lineTo(n(a[4]),n(a[5]))
        ctx.closePath()
        ctx.fill()
        break
      case 'projectedLabel':
      case 'text':{
        const text=String(a[0]).slice(0,512),ink=color(a[4])
        const label=labels.get(command)
        if(op==='projectedLabel'&&!label)continue
        const size=label?.size??Math.max(1,n(a[3],192,18))
        ctx.fillStyle=ink
        ctx.font=gameFont(size)
        ctx.textAlign=a[5]==='left'||a[5]==='right'?a[5]:'center'
        const edge=label?!label.backed&&keyline(ink):
          !overlay&&ctx.textAlign!=='center'&&sideChecks++<20&&sideKeyline(ctx,commands,command,ink,color)
        if(edge){
          ctx.strokeStyle=edge
          ctx.lineJoin='round'
          ctx.lineWidth=Math.min(4.5,Math.max(1.8,size*.12))
          if(label)ctx.strokeText(text,label.x,label.y,label.limit)
          else ctx.strokeText(text,n(a[1]),n(a[2]))
        }
        if(label)ctx.fillText(text,label.x,label.y,label.limit)
        else ctx.fillText(text,n(a[1]),n(a[2]))
        break
      }
      case 'sprite':
        if(commands.length>=12)stamps??=spriteStamps(ctx,scale)
        sprite(ctx,String(a[0]),n(a[1]),n(a[2]),Math.abs(n(a[3],1920)),color(a[4]),n(a[5]),overlay?undefined:artwork,tick,stamps)
        break
      default:continue
    }
    calls++
  }
  ctx.restore()
  return calls
}
