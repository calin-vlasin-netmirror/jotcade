import {readPart,type Row} from '../../src/bases/action/figures'
import {spriteKinds} from '../../src/creative/free/api'

// Figures that the model draws for one game, mended for free before they are
// used: lines that cannot be read go, and a drawing that is too small, too
// large or beside the middle is brought to the size of the built-in ones.
export type Drawn={id:string;turn:boolean;parts:string[]}
type Way={/** Names that are taken. */names:readonly string[];/** The figure stands on the ground with its lowest point. */stands?:boolean;/** Figures seen from above exist. */turns?:boolean}

const shapes=['circle','rect','triangle','line'],motions=['still','bob','flap','spin','pulse','step'],inks=['body','trim','dark','light']
/** The width and height of a drawing after it was fitted. A part may not be larger. */
const full=1.8
const tidy=(n:number)=>String(+n.toFixed(2))
/** [left, top, right, bottom] of one part. */
function edges([shape,,,...n]:Row):[number,number,number,number]{
  const v=n as number[]
  if(shape===0)return [v[0]-v[2],v[1]-v[2],v[0]+v[2],v[1]+v[2]]
  if(shape===1)return [v[0]-v[2]/2,v[1]-v[3]/2,v[0]+v[2]/2,v[1]+v[3]/2]
  const xs=shape===2?[v[0],v[2],v[4]]:[v[0],v[2]],ys=shape===2?[v[1],v[3],v[5]]:[v[1],v[3]],half=shape===3?v[4]/2:0
  return [Math.min(...xs)-half,Math.min(...ys)-half,Math.max(...xs)+half,Math.max(...ys)+half]
}
/** Most drawings give the middle of a rect. One that gives its corner has rects that would end exactly in the middle of the figure. */
function middles(rows:Row[]){
  const rects=rows.filter(row=>row[0]===1) as number[][]
  const cornered=rects.filter(([,,,x,,w])=>w>.1&&Math.abs(x+w/2)<.03&&!rects.some(other=>Math.abs(other[3]+x)<.03))
  return cornered.length*2<=rects.length?rows:rows.map(row=>row[0]!==1?row:
    row.map((n,k)=>k===3?(n as number)+(row[5] as number)/2:k===4?(n as number)+(row[6] as number)/2:n))
}
export function fitted(lines:string[],stands=false):string[]{
  const read=lines.map(readPart),rows=middles(read),boxes=rows.map(edges)
  const [left,top]=[0,1].map(k=>Math.min(...boxes.map(box=>box[k]))),[right,bottom]=[2,3].map(k=>Math.max(...boxes.map(box=>box[k])))
  const size=Math.max(right-left,bottom-top),x=(left+right)/2,y=(top+bottom)/2
  const good=size>1.5&&size<2.7&&Math.abs(x)<.3&&(stands?Math.abs(bottom-.95)<.2:Math.abs(y)<.3)
  if(good&&rows===read)return lines
  const scale=good?1:full/size,toX=good?0:-x*scale,toY=good?0:stands?1-bottom*scale:-y*scale
  return rows.map(([shape,motion,ink,...n])=>{
    const across=(at:number)=>shape===2||shape===3&&at<4?true:at<2
    const moved=(n as number[]).map((v,at)=>across(at)?v*scale+(at%2?toY:toX):Math.max(.02,v*scale)*(shape===1&&at===4&&v===0?0:1))
    return [shapes[shape as number],...moved.map(v=>tidy(Math.max(-1.8,Math.min(1.8,v)))),typeof ink==='number'?inks[ink]:ink,...(motion?[motions[motion as number]]:[])].join(' ')
  })
}
export function drawings(value:unknown,{names,stands,turns=true}:Way):Drawn[]{
  return (Array.isArray(value)?value:[]).flatMap(item=>{
    const {id,turn,parts}=(item&&typeof item==='object'?item:{}) as Record<string,unknown>
    const good=(Array.isArray(parts)?parts:[]).map(String).filter(line=>{try{readPart(line);return true}catch{return false}}).slice(0,14)
    if(typeof id!=='string'||good.length<2)return []
    const above=turns&&turn===true
    return [{id:id.toLowerCase(),turn:above,parts:fitted(good,stands&&!above)}]
  }).filter((item,k,all)=>all.findIndex(other=>other.id===item.id)===k&&!names.includes(item.id)&&!spriteKinds.some(kind=>kind===item.id))
}
