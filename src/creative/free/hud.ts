import {height,width,type DrawCommand} from './api'
import {settleReadouts,type HUDLabel,type Readout} from './hudRows'

type Region={left:number;right:number;center:number;half:number;text?:string;order?:number}
type Piece=Region&{label:HUDLabel;cover:number}
export const gameFont=(size:number)=>'700 '+size+'px "DM Sans Variable", "Outfit", system-ui, sans-serif'

/**
 * Keep screen-edge readouts in bounds. Never reflow the playfield, move a
 * control label off its backing rect or change the game's pointer coordinates.
 * Only consider small HUD groups. Large label grids keep their authored layout.
 */
export function layoutHUD(ctx:CanvasRenderingContext2D,commands:DrawCommand[],displayWidth:number){
  const boxes:Region[]=[],cards:Region[]=[]
  let order=0
  const labels=new Map<DrawCommand,HUDLabel>()
  const readouts:Readout[]=[]
  const rows=new Map<number,Piece[]>()
  const minimum=displayWidth>0?Math.round(10*width/displayWidth):0
  for(const item of commands){
    const {op,args}=item
    if(op==='rect'){
      const [x,y,w,h]=args as number[]
      order++
      if(h>110&&w>=300&&w<width*.98&&cards.length<8)cards.push({left:x,right:x+w,center:y+h/2,half:h/2,order})
      if(w>=30&&h>=14&&h<=110&&(y<96||y+h>height-96)){
        // Readouts are drawn last. A floor of tiles below them must not use up the room.
        if(boxes.length===40)boxes.shift()
        boxes.push({left:x,right:x+w,center:y+h/2,half:h/2,order})
      }
    }
  }
  const panelCount=boxes.length
  for(const item of commands){
    if(item.op!=='text')continue
    const [s,x,y,f,,align]=item.args as [unknown,number,number,number,unknown,string?]
    if(!(x>=0&&x<=width&&y>=0&&y<=height&&f>=12&&f<=48)||y>150&&y<height-150)continue
    const text=String(s)
    if(!text.trim()||text.length>144)continue
    const anchor=align==='left'?0:align==='right'?1:.5
    // The neighbouring row is a fixed obstacle when a mobile HUD expands.
    if(y>96&&y<height-96){
      if(readouts.length<21){
        ctx.font=gameFont(f)
        const metrics=ctx.measureText(text)
        const w=metrics?.width
        const left=x-w*anchor
        if(w>0)readouts.push({text,originalY:y,font:f,left,right:left+w,metrics})
      }
      continue
    }
    if(labels.size>=32){labels.clear();return labels}
    // A dialog hides the tiles below it, so they neither carry nor push its lines.
    const cover=cards.reduce((top,card)=>x>=card.left&&x<=card.right&&Math.abs(y-card.center)<=card.half?Math.max(top,card.order!):top,0)
    const panel=boxes.findLast(box=>!box.text&&box.order!>cover&&x>=box.left&&x<=box.right&&Math.abs(y-box.center)<=box.half&&box.half*2>=f*.8)
    let size=Math.max(f,Math.min(minimum,Math.floor(f*1.48)))
    const room=panel?Math.max(0,Math.min(
      anchor===0?Infinity:(x-panel.left-5)/anchor,
      anchor===1?Infinity:(panel.right-x-5)/(1-anchor),
    )):width-24
    if(panel)size=Math.max(f,Math.min(size,Math.floor(panel.half*1.44)))
    ctx.font=gameFont(size)
    let metrics=ctx.measureText(text)
    const measured=metrics?.width
    if(!(measured>0&&Number.isFinite(measured)))continue
    // Some centered labels cross the seam between two adjacent panels.
    // Don't shift or squash these into a neighboring panel.
    if(room<measured*.55)continue
    if(measured>room&&size>f){
      size=Math.max(f,Math.floor(size*room/measured))
      ctx.font=gameFont(size)
      metrics=ctx.measureText(text)
    }
    const span=Math.min(room,metrics.width)
    if(panel){
      const label={x,y,size,limit:room,backed:true}
      labels.set(item,label)
      const left=x-span*anchor
      readouts.push({text,originalY:y,font:f,left,right:left+span,label,panel,metrics})
      continue
    }
    const left=Math.min(width-12-span,Math.max(12,x-span*anchor))
    const half=size*.53,base=Math.max(6+half,Math.min(height-6-half,y))
    const label={x:left+span*anchor,y:base,size,limit:room,backed:false}
    labels.set(item,label)
    readouts.push({text,originalY:y,font:f,left,right:left+span,label,metrics})
    const piece={left,right:left+span,center:base,half,text,label,cover}
    // Paired counters at opposite ends stay aligned when one side moves.
    // Overlapping readouts on the same baseline can move independently.
    const row=rows.get(y)
    if(row&&row.every(p=>p.right+6<=left||left+span+6<=p.left))row.push(piece)
    else rows.set(row?-rows.size-1:y,[piece])
  }
  for(const row of rows.values()){
    const vacant=(offset:number)=>row.every(piece=>{
      const at=piece.center+offset
      return at>=6+piece.half&&at<=height-6-piece.half&&boxes.every(box=>box.order!<piece.cover||
        box.text===piece.text&&Math.abs(box.center-at)<4||piece.left>=box.right+6||piece.right<=box.left-6||
        Math.abs(at-box.center)>=piece.half+box.half+3)
    })
    let offset=0
    for(let delta=0;delta<=50;delta+=2){
      const step=row[0].center<height/2?delta:-delta
      if(vacant(step)){offset=step;break}
      if(delta&&vacant(-step)){offset=-step;break}
    }
    for(const piece of row){
      piece.label.y=piece.center+=offset
      boxes.push(piece)
    }
  }
  settleReadouts(readouts,boxes.slice(0,panelCount))
  return labels
}

// Leave translucent author effects alone. A narrow keyline keeps opaque
// status text readable against a sky, a bright spell or a moving platform.
export function keyline(ink:string){
  if(!/^#[a-f0-9]{6}$/i.test(ink))return
  const rgb=parseInt(ink.slice(1),16)
  const light=(rgb>>16)*.213+((rgb>>8)&255)*.715+(rgb&255)*.072
  return light>=125?'rgba(10,15,33,0.73)':'rgba(255,255,255,0.8)'
}
