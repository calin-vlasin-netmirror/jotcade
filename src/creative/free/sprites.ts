import type {LoadedArtwork} from '../../loadArtwork'
import {expeditionSprites} from './expeditionSprites'
import {faunaSprites} from './faunaSprites'

const ink='#15213a',glass='#273553',white='#fff9e9',glint='#ffffff88',shade='#16112f50',gold='#ffde68'
const sides=[-1,1]
const themedSprites={...expeditionSprites,...faunaSprites}

// Vector strokes remain the source of truth. Frequently repeated small
// decals can reuse a padded raster close to their displayed size. Keep this
// per destination context, never retain a user's artwork or a game frame.
type Sheet=Map<string,HTMLCanvasElement>
const sheets=new WeakMap<CanvasRenderingContext2D,Sheet>()
export function spriteStamps(ctx:CanvasRenderingContext2D,scale:number){
  if(!ctx.canvas.ownerDocument)return
  let sheet=sheets.get(ctx)
  if(!sheet)sheets.set(ctx,sheet=new Map())
  const seen=new Set<string>()
  let budget=4
  return (kind:string,tint:string,size:number)=>{
    const pixels=size*scale
    if(pixels<6||pixels>80)return
    const side=Math.ceil(pixels*1.5/8)*8
    const key=kind+'/'+tint+'/'+side
    const cached=sheet.get(key)
    if(cached||!budget)return cached
    // Ignore one-offs, especially programs that animate hues every tick.
    if(!seen.has(key)){seen.add(key);return}
    budget--
    const canvas=ctx.canvas.ownerDocument.createElement('canvas')
    canvas.width=canvas.height=side+4
    const brush=canvas.getContext('2d')
    if(!brush)return
    brush.lineCap='round'
    brush.translate(canvas.width/2,canvas.height/2)
    brush.scale(side/100,side/100)
    paintDecal(brush,kind,tint)
    if(sheet.size>=24)sheet.delete(sheet.keys().next().value!)
    sheet.set(key,canvas)
    return canvas
  }
}

// Draw vector decals in a local 100 × 100 area, facing up. No images or
// canvas state come from the game program. The caller supplies tint and pose.
export function sprite(ctx:CanvasRenderingContext2D,kind:string,x:number,y:number,size:number,tint:string,angle:number,artwork?:LoadedArtwork,tick=0,stamp?:ReturnType<typeof spriteStamps>){
  if(!size)return
  ctx.save()
  ctx.translate(x,y)
  ctx.rotate(angle)
  ctx.scale(size/100,size/100)
  if(kind==='hero'&&artwork?.hero){
    const {naturalWidth:w,naturalHeight:h}=artwork.hero
    // Free programs only specify the pose and rotation. Animate the two
    // locomotion frames without assuming a particular game's input rules.
    ctx.drawImage(artwork.hero,(Math.floor(tick/6)%2)*w/2,0,w/2,h/2,-50,-50,100,100)
    ctx.restore()
    return
  }
  const image=kind==='enemy'?artwork?.enemy:
    kind==='coin'||kind==='gem'||kind==='star'?artwork?.pickup:undefined
  if(image){
    ctx.drawImage(image,-50,-50,100,100)
    ctx.restore()
    return
  }
  const imageStamp=stamp?.(kind,tint,size)
  if(imageStamp){
    const extent=100*imageStamp.width/(imageStamp.width-4)
    ctx.drawImage(imageStamp,-extent/2,-extent/2,extent,extent)
  }else paintDecal(ctx,kind,tint)
  ctx.restore()
}

function paintDecal(ctx:CanvasRenderingContext2D,kind:string,tint:string){
  ctx.strokeStyle=ink
  ctx.lineWidth=3
  ctx.lineJoin='round'
  function finish(color:string,border:boolean){
    ctx.fillStyle=color
    ctx.fill()
    if(border)ctx.stroke()
  }
  function path(color:string,points:number[],border=false){
    ctx.beginPath()
    ctx.moveTo(points[0],points[1])
    for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1])
    ctx.closePath()
    finish(color,border)
  }
  function oval(color:string,x:number,y:number,a:number,b=a,border=false){
    ctx.beginPath()
    ctx.ellipse(x,y,a,b,0,0,Math.PI*2)
    finish(color,border)
  }
  function tile(color:string,x:number,y:number,w:number,h:number,r:number,border=false){
    ctx.beginPath()
    ctx.roundRect(x,y,w,h,r)
    finish(color,border)
  }
  if(Object.hasOwn(themedSprites,kind)){
    themedSprites[kind as keyof typeof themedSprites]({ctx,tint,path,oval,tile,finish})
    return
  }
  switch(kind){
    case 'car':
      for(const s of sides){
        tile(ink,s*23-6,-29,12,17,4)
        tile(ink,s*23-6,17,12,17,4)
      }
      tile(tint,-24,-47,48,94,12,true)
      tile(white,-4,-46,8,91,3)
      tile(glass,-20,-24,40,48,7,true)
      tile(tint,-16,-10,32,24,3)
      path(glint,[-16,-22,0,-22,-10,-12,-17,-12])
      for(const s of sides){
        tile(white,s*13-5,-42,10,5,2)
        tile('#ff485d',s*13-6,34,12,6,3)
      }
      tile(ink,-26,26,52,6,2)
      break
    case 'ship':
      for(const s of sides){
        path(tint,[s*8,-20,s*47,24,s*45,35,s*6,22],true)
        path(shade,[s*10,-12,s*41,29,s*6,22])
        path(glint,[s*18,-6,s*45,24,s*44,28,s*19,4])
        path(white,[s*26,9,s*34,18,s*34,29,s*26,26])
        path('#71efff',[s*7,22,s*23,22,s*15,49])
        path(white,[s*10,22,s*20,22,s*15,40])
        tile(glass,s*15-7,10,14,20,3,true)
        tile('#a7fbff',s*15-5,25,10,4,1)
      }
      path(tint,[0,-48,12,-21,17,27,0,18,-17,27,-12,-21],true)
      path(glint,[0,-43,0,-22,-10,5,-9,-19])
      path(shade,[0,-43,10,-21,15,24,0,17])
      path(glass,[0,-26,8,-10,7,8,0,13,-7,8,-8,-10],true)
      path('#38b6e8',[0,-21,6,-8,5,4,0,0,-6,-4])
      path(white,[0,-21,-1,-12,-6,-4,-6,-9])
      path(white,[-9,13,0,17,9,13,0,21])
      break
    case 'hero':
      for(const s of sides){
        tile(ink,s*12-8,33,16,15,5)
        oval(tint,s*21,23,8,13,true)
      }
      tile(tint,-17,4,34,36,8,true)
      tile(shade,-16,14,32,10,3)
      tile(ink,-19,28,38,6,2)
      tile(gold,-5,27,10,8,1)
      tile(gold,-21,6,42,11,5,true)
      oval(tint,0,-17,35,31,true)
      path(shade,[-28,0,15,-8,33,-21,31,-6,19,8,0,13,-18,9])
      tile(glass,-28,-29,56,33,13,true)
      path(glint,[-25,-15,-21,-25,-4,-25,-14,-17])
      for(const s of sides)oval(white,s*10,-12,3.4,6)
      path(glint,[-26,-33,-17,-41,0,-44,-12,-35])
      break
    case 'robot':
      tile(ink,-2,-43,4,18,1)
      oval(gold,0,-43,6,6,true)
      for(const s of sides){
        tile(glass,s*13-9,31,18,17,5,true)
        tile(tint,s*29-7,8,14,26,6,true)
      }
      tile(tint,-22,-1,44,38,6,true)
      tile(shade,-22,2,44,11,2)
      tile(glass,-12,17,24,7,2)
      for(let i=-1;i<=1;i++)tile(i===1?gold:'#79f9ff',i*7-2,18,4,5,1)
      tile(tint,-34,-33,68,42,10,true)
      tile(shade,-32,-6,64,14,7)
      tile(white,-25,-32,38,3,1)
      tile(glass,-27,-25,54,25,6,true)
      path(glint,[-24,-13,-23,-22,-8,-22,-15,-18])
      for(const s of sides)tile('#79f9ff',s*11-4,-19,8,12,3)
      break
    case 'enemy':
      for(const s of sides){
        path(white,[s*24,-2,s*41,-17,s*45,-44,s*14,-21],true)
        path('#e7a465',[s*24,-6,s*39,-19,s*44,-39,s*32,-22])
        path(tint,[s*23,16,s*38,32,s*29,41,s*10,40,s*13,18],true)
        path(shade,[s*14,26,s*34,31,s*29,38,s*13,37])
      }
      oval(tint,0,-2,40,37,true)
      path(shade,[-38,-2,-25,21,10,13,33,-21,38,-6,34,11,23,26,8,33,-12,31,-28,21])
      path(glint,[-32,-19,-22,-29,0,-36,18,-32,-9,-29])
      path(ink,[0,-22,23,-24,34,-15,31,5,21,14,0,17,-21,14,-31,5,-34,-15,-23,-24],true)
      for(const s of sides){
        path(glass,[s*2,-19,s*24,-21,s*31,-14,s*28,0,s*13,-6])
        path('#ff874a',[s*3,-5,s*28,-15,s*20,4,s*8,6])
        path(white,[s*4,-5,s*25,-13,s*19,-1,s*9,1])
        path(white,[s*12,13,s*20,12,s*16,23])
      }
      path(glint,[-9,-31,4,-35,12,-33,-4,-29])
      break
    case 'gem':
      path(tint,[-44,-12,-22,-38,22,-38,44,-12,0,43],true)
      path(glint,[-44,-12,-22,-38,22,-38,12,-12])
      path(shade,[44,-12,0,43,12,-12,22,-38])
      path(shade,[-44,-12,-12,-12,0,43])
      path(glint,[-12,-12,12,-12,0,43])
      path(glint,[-44,-12,-12,-15,44,-12,12,-9])
      path(white,[-27,-15,-17,-32,-4,-32,-13,-15])
      break
    case 'heart':
      ctx.beginPath()
      ctx.moveTo(0,42)
      ctx.bezierCurveTo(-98,-22,-18,-67,0,-25)
      ctx.bezierCurveTo(18,-67,98,-22,0,42)
      finish(tint,true)
      oval(glint,-22,-19,10,8)
      oval(white,-24,-21,6,4)
      path(shade,[0,40,28,16,38,-2,-11,32])
      break
    case 'star':{
      const points:number[]=[]
      for(let i=0;i<10;i++){
        const r=i%2?25:48,a=i*Math.PI/5
        points.push(Math.sin(a)*r,-Math.cos(a)*r)
      }
      path(tint,points,true)
      for(let i=0;i<20;i+=4)path(glint,[0,0,points[i],points[i+1],points[i+2],points[i+3]])
      break
    }
    case 'coin':
      oval(tint,0,0,46,46,true)
      oval(shade,0,1,37)
      oval(tint,0,4,33)
      path(glint,[-37,-16,-25,-33,5,-40,-1,-34,-22,-26])
      path(white,[-16,0,0,-22,16,0,0,22])
      path(shade,[0,-22,16,0,0,22])
      break
    case 'flower':
      for(let i=0;i<6;i++)oval(tint,28*Math.cos(i*Math.PI/3),28*Math.sin(i*Math.PI/3),19,19,true)
      oval(gold,0,0,21,21,true)
      oval(glint,-6,-7,7,5)
      break
    case 'rock':
      path(tint,[-46,10,-25,-28,9,-38,37,-19,46,15,26,32,-22,32],true)
      path(glint,[-45,10,-25,-28,9,-38,37,-19,-4,-14,-26,12])
      path(shade,[-44,12,-14,15,19,4,36,-18,46,15,26,32,-22,32])
      break
    case 'tree':
      tile('#894c35',-8,9,16,39,4,true)
      for(let i=2;i>=0;i--){
        const a=24+i*7,b=-8+i*17
        path(tint,[-a,b,0,b-40,a,b,0,b+7],true)
        path(shade,[0,b-40,a,b,0,b+7])
      }
      break
    case 'cloud':
      tile(tint,-48,-8,96,34,17)
      oval(tint,-10,-5,23)
      oval(tint,15,-1,17)
      tile(glint,-25,-15,15,5,2)
      tile(shade,-30,18,66,6,3)
      break
    default:
      oval(tint,0,0,46,46,true)
      ctx.beginPath()
      ctx.arc(0,0,45,-.2,Math.PI*.95)
      ctx.quadraticCurveTo(12,47,45,-9)
      finish(shade,false)
      oval(glint,-14,-17,17,13)
      oval(white,-19,-20,9,7)
  }
}
