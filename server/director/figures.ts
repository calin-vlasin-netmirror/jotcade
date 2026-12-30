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
/** How many groups of parts do not touch each other. */
function pieces(rows:Row[]){
  const left=rows.map(edges)
  let count=0
  while(left.length){
    count++
    const group=[left.pop()!]
    for(const [l,t,r,b] of group)for(let k=left.length-1;k>=0;k--){
      const box=left[k]
      if(box[0]<r+.03&&box[2]>l-.03&&box[1]<b+.03&&box[3]>t-.03)group.push(...left.splice(k,1))
    }
  }
  return count
}
/** Most drawings give the middle of a rect. One that gives its corner is even only when it is read that way, or falls apart when it is not. */
function middles(rows:Row[]){
  const rects=rows.filter(row=>row[0]===1) as number[][]
  if(!rects.length)return rows
  const even=(at:(r:number[])=>number)=>rects.filter(one=>Math.abs(at(one))<.04||
    rects.some(other=>other!==one&&Math.abs(other[4]-one[4])<.04&&Math.abs(other[5]-one[5])<.04&&Math.abs(at(other)+at(one))<.04)).length
  const middle=even(r=>r[3]),corner=even(r=>r[3]+r[5]/2)
  const moved=rows.map(row=>row[0]!==1?row:
    row.map((n,k)=>k===3?(n as number)+(row[5] as number)/2:k===4?(n as number)+(row[6] as number)/2:n))
  return corner>middle&&corner*2>rects.length||pieces(rows)>1&&pieces(moved)===1?moved:rows
}
const inside=([shape,,,...n]:Row,x:number,y:number)=>{
  const v=n as number[]
  if(shape===0)return Math.hypot(x-v[0],y-v[1])<v[2]
  if(shape===1)return Math.abs(x-v[0])<v[2]/2&&Math.abs(y-v[1])<v[3]/2
  if(shape===2){
    const side=(a:number,b:number)=>(x-v[a])*(v[b+1]-v[a+1])-(y-v[a+1])*(v[b]-v[a]),s=[side(0,2),side(2,4),side(4,0)]
    return s.every(d=>d>=0)||s.every(d=>d<=0)
  }
  const dx=v[2]-v[0],dy=v[3]-v[1],at=Math.max(0,Math.min(1,((x-v[0])*dx+(y-v[1])*dy)/(dx*dx+dy*dy||1)))
  return Math.hypot(x-v[0]-dx*at,y-v[1]-dy*at)<v[4]/2
}
/** A body from above has its nose at the top. Some are drawn like a side view, facing right, and would drive sideways. */
function ahead(rows:Row[]){
  const boxes=rows.map(edges),[left,top]=[0,1].map(k=>Math.min(...boxes.map(box=>box[k]))),[right,bottom]=[2,3].map(k=>Math.max(...boxes.map(box=>box[k])))
  const wide=right-left,tall=bottom-top,cells=36
  if(wide<tall*1.25)return rows
  const grid=Array.from({length:cells},(_,j)=>Array.from({length:cells},(_,k)=>
    rows.some(row=>inside(row,left+(k+.5)/cells*wide,top+(j+.5)/cells*tall))))
  let across=0,along=0,all=0
  for(let j=0;j<cells;j++)for(let k=0;k<cells;k++)if(grid[j][k]){all++;if(grid[j][cells-1-k])across++;if(grid[cells-1-j][k])along++}
  // Wings are even from left to right, a body that lies on its side is even from top to bottom.
  if(!all||along<=across+all*.04)return rows
  const thick=(from:number)=>grid.reduce((n,row)=>n+row.slice(from,from+cells/3).filter(Boolean).length,0)
  const back=thick(0)<thick(cells*2/3)*.85?-1:1
  return rows.map(([shape,motion,ink,...n])=>{
    const v=n as number[],turned=(k:number)=>[v[k+1]*back,-v[k]*back]
    return [shape,motion,ink,...(shape===0?[...turned(0),v[2]]:shape===1?[...turned(0),v[3],v[2],v[4]]:shape===2?[0,2,4].flatMap(turned):[...turned(0),...turned(2),v[4]])]
  })
}
export function fitted(lines:string[],stands=false,above=false):string[]{
  const read=lines.map(readPart),whole=middles(read),rows=above?ahead(whole):whole,boxes=rows.map(edges)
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
    return [{id:id.toLowerCase(),turn:above,parts:fitted(good,stands&&!above,above)}]
  }).filter((item,k,all)=>all.findIndex(other=>other.id===item.id)===k&&!names.includes(item.id)&&!spriteKinds.some(kind=>kind===item.id))
}
