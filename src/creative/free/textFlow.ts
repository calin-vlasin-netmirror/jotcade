import {height,width,type DrawCommand} from './api'
import {gameFont} from './hud'
import type {HUDLabel} from './hudRows'

const margin=8,gap=3,maxLines=48,farthest=170
type Item={
  command:DrawCommand;text:string;anchor:number;authored:number
  x:number;y:number;size:number;up:number;down:number;left:number;right:number
  /** On its own control or panel. Never moves, others make room for it. */
  fixed:boolean;moved:boolean;plated:boolean
}
type Box={left:number;right:number;top:number;bottom:number}

// Name tags and floating numbers follow the action. Only lines that keep
// their place between frames take part, so nothing jumps while an actor
// passes behind a counter. A single picture has no history and counts as still.
const memory=new WeakMap<CanvasRenderingContext2D,Map<string,{x:number;y:number;until:number}>>()
function drifting(ctx:CanvasRenderingContext2D,key:string,x:number,y:number,tick:number){
  let known=memory.get(ctx)
  if(!known)memory.set(ctx,known=new Map())
  const before=known.get(key)
  if(!before){
    if(known.size>120)known.clear()
    known.set(key,{x,y,until:-1})
    return false
  }
  if(tick<before.until-60)before.until=-1
  if(Math.abs(before.x-x)>.6||Math.abs(before.y-y)>.6)before.until=tick+45
  before.x=x;before.y=y
  return tick<before.until
}

const crosses=(a:{left:number;right:number},b:{left:number;right:number})=>a.left<b.right+3&&b.left<a.right+3
const box=(item:Item):Box=>({left:item.left,right:item.right,top:item.y-item.up,bottom:item.y+item.down})

/**
 * The last word on every line of text, after the edge readouts are laid out.
 * A program often writes more instructions than fit in the place it chose.
 * Bring each line inside the picture, give it its natural width and move the
 * lines that cover each other apart. Lines that already read well stay put.
 */
export function settleText(ctx:CanvasRenderingContext2D,commands:DrawCommand[],labels:Map<DrawCommand,HUDLabel>,tick=0){
  const panels:Box[]=[],bars:Box[]=[],items:Item[]=[],echoes=new Map<Item,DrawCommand[]>()
  let count=0
  for(const command of commands){
    const {op,args}=command
    if(op==='rect'){
      const [x,y,w,h]=args as number[]
      if(!(w>0&&h>0))continue
      const area={left:x,right:x+w,top:y,bottom:y+h}
      if(h>=14&&h<=160&&w>=30&&w<width*.75&&panels.length<60)panels.push(area)
      else if(h>=4&&h<14&&w>=40&&bars.length<20)bars.push(area)
      continue
    }
    if(op!=='text')continue
    if(++count>maxLines)return
    const [s,x,y,f,,align]=args as [unknown,number,number,number,unknown,string?]
    const text=String(s).trim()
    if(!text||text.length>144||!(f>=9&&f<=64&&x>=0&&x<=width&&y>=0&&y<=height))continue
    const twin=items.find(i=>i.text===text&&Math.abs(Number(i.command.args[1])-x)<=5&&Math.abs(i.authored-y)<=5)
    if(twin){echoes.set(twin,[...echoes.get(twin)??[],command]);continue}
    const label=labels.get(command)
    const moving=drifting(ctx,text.replace(/[\d.,:%-]+/g,'#')+'/'+align+'/'+f,x,y,tick)
    if(moving)continue
    let size=label?.size??f
    ctx.font=gameFont(size)
    const metrics=ctx.measureText(text),natural=metrics?.width
    if(!(natural>0&&Number.isFinite(natural)))continue
    const anchor=align==='left'?0:align==='right'?1:.5
    const at=label?.x??x,line=label?.y??y
    const panel=panels.findLast(p=>at>=p.left&&at<=p.right&&line>=p.top&&line<=p.bottom)
    // A squeezed line is harder to read than one that leaves its panel.
    let room=label?.limit??width-2*margin,free=!panel
    if(panel&&label&&natural>room*1.16){
      const smaller=Math.max(12,Math.floor(size*room/natural))
      if(smaller>=f*.8)size=smaller
      else{free=true;room=width-2*margin;size=f}
    }else if(panel&&!label&&natural>panel.right-panel.left-4)free=true
    if(free&&natural*size/(label?.size??f)>width-2*margin)size=Math.max(10,Math.floor(size*(width-2*margin)/(natural*size/(label?.size??f))))
    const scale=size/(label?.size??f),span=Math.min(natural*scale,free?width-2*margin:room)
    let left=at-span*anchor
    if(free)left=Math.max(margin,Math.min(width-margin-span,left))
    const next=left+span*anchor
    items.push({command,text,anchor,authored:y,x:next,y:line,size,
      up:Math.min(size*.62,(metrics.actualBoundingBoxAscent??size*.5)*scale),down:Math.min(size*.62,(metrics.actualBoundingBoxDescent??size*.5)*scale),
      left,right:left+span,fixed:!free&&!!panel,moved:Math.abs(next-at)>1||scale!==1||free&&!!panel,plated:free&&!!panel})
  }
  if(!items.length)return
  const settled:Box[]=items.filter(i=>i.fixed).map(box)
  const blocked=(item:Item,y:number,list:Box[])=>list.find(b=>crosses(item,b)&&
    Math.min(y+item.down,b.bottom)-Math.max(y-item.up,b.top)>Math.min(item.up+item.down,b.bottom-b.top)*.18)
  const place=(list:Item[],way:1|-1)=>{
    for(const item of list){
      // A caption sits on its own bar. A longer line only runs into it.
      const strange=bars.filter(b=>item.left<b.left-6||item.right>b.right+6)
      let y=item.y,hit=blocked(item,y,[...settled,...strange])
      if(hit){
        // Once a line has to move, it also keeps clear of the status bars.
        const around=[...settled,...bars]
        for(let n=0;hit&&n<24;n++){
          y=way>0?hit.bottom+gap+item.up:hit.top-gap-item.down
          hit=blocked(item,y,around)
        }
        if(!hit&&Math.abs(y-item.y)<=farthest&&y-item.up>=2&&y+item.down<=height-2){item.y=y;item.moved=item.plated=true}
      }
      settled.push(box(item))
    }
  }
  const loose=items.filter(i=>!i.fixed)
  place(loose.filter(i=>i.y<height*.56).sort((a,b)=>a.y-b.y||b.size-a.size),1)
  place(loose.filter(i=>i.y>=height*.56).sort((a,b)=>b.y-a.y||b.size-a.size),-1)
  for(const item of items){
    if(!item.moved)continue
    const limit=Math.max(1,Math.ceil(item.right-item.left)+1)
    const place={x:item.x,y:item.y,size:item.size,limit,backed:item.fixed||item.plated,
      ...(item.plated?{plate:{left:item.left-7,top:item.y-item.up-3,width:item.right-item.left+14,height:item.up+item.down+6}}:{})}
    labels.set(item.command,place)
    const [,x,y]=item.command.args as [unknown,number,number]
    for(const echo of echoes.get(item)??[])
      labels.set(echo,{...place,plate:undefined,x:item.x+Number(echo.args[1])-x,y:item.y+Number(echo.args[2])-y})
  }
}

const channel=(v:number)=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4}
export function luminance(hex:string){
  if(!/^#[a-f0-9]{6}$/i.test(hex))return
  const n=parseInt(hex.slice(1),16)
  return .2126*channel(n>>16)+.7152*channel(n>>8&255)+.0722*channel(n&255)
}
export const contrast=(a:number,b:number)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05)

/** Keep the hue of an author's ink, and move it well away from what is behind it when it cannot be read. */
export function readableInk(ink:string,behind:number|undefined){
  const own=luminance(ink)
  if(own===undefined||behind===undefined||contrast(own,behind)>=2.6)return ink
  const light=contrast(1,behind)>=contrast(.004,behind)
  const n=parseInt(ink.slice(1),16),rgb=[n>>16,n>>8&255,n&255],goal=light?255:14
  for(let step=1;step<=10;step++){
    const mixed='#'+rgb.map(v=>Math.round(v+(goal-v)*step/10).toString(16).padStart(2,'0')).join('')
    if(contrast(luminance(mixed)!,behind)>=Math.min(9,.85*contrast(light?1:.004,behind))||step===10)return mixed
  }
  return ink
}

/** What a line of flat text stands on: the last solid shape under its middle, or the backdrop. */
export function backing(commands:DrawCommand[],until:number,x:number,y:number,color:(v?:string|number)=>string,scene:(x:number,y:number)=>number|undefined){
  for(let i=until-1;i>=0;i--){
    const {op,args}=commands[i],a=args as number[]
    if(op==='rect'&&x>=a[0]&&x<=a[0]+a[2]&&y>=a[1]&&y<=a[1]+a[3]){
      const solid=luminance(color(args[4]))
      if(solid!==undefined)return {luma:solid,panel:a[3]<=160}
    }else if(op==='circle'&&Math.hypot(x-a[0],y-a[1])<=Math.abs(a[2])){
      const solid=luminance(color(args[3]))
      if(solid!==undefined)return {luma:solid,panel:false}
    }
  }
  return {luma:scene(x,y),panel:false}
}
