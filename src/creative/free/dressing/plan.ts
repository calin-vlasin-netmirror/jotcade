import type {Kit,Pick} from './kits'
import {boxOf,girth,type Chunk,type Random,type Thing} from './stage'

export type Area={x0:number;x1:number;z0:number;z1:number}
type Spot={x:number;z:number;r:number}
/** Which way a thing looks when its front turns to a point. */
export const facing=(x:number,z:number,tx:number,tz:number)=>Math.atan2(x-tx,z-tz)
export const even=(kind:string,size:number,at:{x:number;z:number;y?:number;yaw?:number;far?:boolean;air?:number}):Thing=>
  ({kind,x:at.x,y:at.y??0,z:at.z,sx:size,sy:size,sz:size,yaw:at.yaw??0,far:at.far,air:at.air})

export function pickOf(list:readonly Pick[],next:Random){
  let at=next()*list.reduce((n,p)=>n+(p[3]??1),0)
  return list.find(p=>(at-=p[3]??1)<0)??list[0]
}
const sized=(p:Pick,next:Random,scale:number)=>(p[1]+(p[2]-p[1])*next())*scale

/** Puts things into an area so that no two of them share the ground. */
export function scatter(out:Thing[],taken:Spot[],next:Random,list:readonly Pick[],{area,tries,scale=1,gap=.2,room=()=>true,far,air,turn,most=Infinity,free=false}:{
  area:Area;tries:number;scale?:number
  /** The least way between two things. Below nought, crowns may touch. */
  gap?:number
  room?:(x:number,z:number,r:number)=>boolean;far?:boolean;air?:(x:number,z:number)=>number;turn?:(x:number,z:number)=>number;most?:number
  /** Small things do not keep others away. */
  free?:boolean
}){
  if(!list.length)return
  let count=0
  for(let n=0;n<tries&&count<most;n++){
    const p=pickOf(list,next),size=sized(p,next,scale),r=girth(p[0],size),x=area.x0+next()*(area.x1-area.x0),z=area.z0+next()*(area.z1-area.z0),yaw=turn?.(x,z)??next()*6.283
    if(!room(x,z,r)||taken.some(t=>(t.x-x)**2+(t.z-z)**2<(t.r+r+gap*scale)**2))continue
    if(!free)taken.push({x,z,r})
    out.push(even(p[0],size,{x,z,yaw,far,air:air?.(x,z)}));count++
  }
}

/** Pieces of a fence from one corner to the next, stretched a little so that they end at the corner. */
export function fence(out:Thing[],[kind,along,long]:NonNullable<Kit['fence']>,ax:number,az:number,bx:number,bz:number,scale:number,high=1){
  const length=Math.hypot(bx-ax,bz-az),count=Math.max(1,Math.round(length/(long*scale))),piece=length/count,box=boxOf(kind),size=long*scale
  const stretch=piece/(along==='x'?box[0]:box[2]),yaw=-Math.atan2(bz-az,bx-ax)+(along==='x'?0:Math.PI/2)
  for(let k=0;k<count;k++){
    const t=(k+.5)/count
    out.push({kind,x:ax+(bx-ax)*t,y:0,z:az+(bz-az)*t,sx:along==='x'?stretch:size,sy:size*high,sz:along==='z'?stretch:size,yaw})
  }
}

export type Detail={
  /** Share of the full number of things. */
  many:number
  /** Small things underfoot. */
  cover:boolean
  /** Fine triangles close by. */
  fine:boolean
}
/**
 * A place seen from above and from the south, as arenas, boards and stories show it:
 * something to look at behind it, woods or streets on three sides, only low things in front.
 */
export function around(field:Area,kit:Kit,next:Random,detail:Detail,{scale=1,back=26,side=24,front=8,keep=[],fenced=true,own=[],inside=()=>true,y=0,grass}:{
  scale?:number;back?:number;side?:number;front?:number
  /** What already stands there. */
  keep?:readonly Spot[]
  /** Things of the game itself that move outside, such as its own houses. */
  own?:readonly Thing[]
  fenced?:boolean
  /** Where small things may lie on the field. */
  inside?:(x:number,z:number)=>boolean
  y?:number
  /** The colour of small plants on the field. Left out where the floor is too hard for them. */
  grass?:string
}){
  const {x0,x1,z0,z1}=field,w=x1-x0,h=z1-z0,mx=(x0+x1)/2,mz=(z0+z1)/2,taken:Spot[]=[...keep],near:Thing[]=[...own],wide:Thing[]=[],cover:Thing[]=[]
  for(const t of own)taken.push({x:t.x,z:t.z,r:girth(t.kind,t.sx)})
  const {many}=detail,edge=fenced?1*scale:.3*scale,look=(x:number,z:number)=>facing(x,z,Math.max(x0,Math.min(x1,x)),z<z0?z1:Math.max(z0,Math.min(z1,z)))
  if(fenced&&kit.fence){
    const rail=kit.fence
    fence(near,rail,x0,z0,x1,z0,scale);fence(near,rail,x0,z1,x0,z0,scale);fence(near,rail,x1,z0,x1,z1,scale);fence(near,rail,x1,z1,x0,z1,scale,.6)
  }
  if(fenced&&kit.post){
    const [kind]=kit.post,count=Math.max(2,Math.round(w/(7*scale)))
    const post=(x:number,z:number,yaw:number)=>{const size=sized(kit.post!,next,scale);near.push(even(kind,size,{x,z,yaw}));taken.push({x,z,r:.3*scale})}
    for(let k=0;k<=count;k++)post(x0+w*k/count,z0-.45*scale,Math.PI)
    for(const k of [.33,.66]){post(x0-.45*scale,z0+h*k,-Math.PI/2);post(x1+.45*scale,z0+h*k,Math.PI/2)}
  }
  // Two or three landmarks right behind the fence, never the same one twice.
  const marks=[...kit.marks].sort((a,b)=>(a[0]+x0).length-(b[0]+x0).length),count=many<.5?2:3
  for(let k=0;k<count&&marks.length;k++){
    const [p]=marks.splice(Math.floor(next()*marks.length),1),size=sized(p,next,scale),r=girth(p[0],size)
    const x=x0+w*((k+.5)/count)+(next()-.5)*w*.14,z=z0-edge-r-next()*1.2*scale
    if(taken.some(t=>(t.x-x)**2+(t.z-z)**2<(t.r+r)**2))continue
    taken.push({x,z,r});near.push(even(p[0],size,{x,z,yaw:look(x,z)+(next()-.5)*.5}))
  }
  const outside=(x:number,z:number,r:number)=>x+r<x0-edge||x-r>x1+edge||z+r<z0-edge||z-r>z1+edge
  // Nothing tall may stand in front of the field, also not at its lower corners.
  const behind=(x:number,z:number,r:number)=>outside(x,z,r)&&z<z1-.5*scale
  const tries=(n:number)=>Math.round(n*many*Math.max(.6,(w+h)/54/scale))
  scatter(near,taken,next,kit.mid,{area:{x0:x0-5*scale,x1:x1+5*scale,z0:z0-4*scale,z1},tries:tries(90),most:tries(26),scale,room:behind,turn:kit.rows||kit.neat?look:undefined})
  if(kit.rows)street(near,wide,taken,kit,next,field,{scale,back,side,many,edge})
  else{
    scatter(near,taken,next,kit.tall,{area:{x0:x0-7*scale,x1:x1+7*scale,z0:z0-8*scale,z1},tries:tries(150),scale:scale*.86,gap:kit.neat?.3:-.5,room:behind,far:!detail.fine,turn:kit.neat?look:undefined})
    scatter(wide,taken,next,kit.tall,{area:{x0:x0-side*scale,x1:x1+side*scale,z0:z0-back*scale,z1:z1+2*scale},tries:tries(520),scale:scale*1.12,gap:kit.neat?.3:-.7,far:true,turn:kit.neat?look:undefined,
      room:(x,z,r)=>behind(x,z,r)&&(x<x0-6*scale||x>x1+6*scale||z<z0-7*scale),air:(_x,z)=>Math.max(0,Math.min(.4,(z0-8*scale-z)/(back*scale)*.5))})
  }
  scatter(near,taken,next,kit.low,{area:{x0:x0-10*scale,x1:x1+10*scale,z0:z1+edge*.6,z1:z1+front*scale},tries:tries(150),most:tries(60),scale,room:(x,z,r)=>z-r>z1+edge*.4})
  scatter(near,taken,next,kit.low,{area:{x0:x0-9*scale,x1:x1+9*scale,z0:z0-7*scale,z1},tries:tries(160),most:tries(60),scale,room:outside})
  // Grass and flowers grow in patches, never evenly.
  if(detail.cover&&grass)for(let k=0;k<tries(26);k++){
    const x=x0+next()*w,z=z0+next()*h,wide=(.7+next()*1.5)*scale
    scatter(cover,[],next,kit.cover,{area:{x0:x-wide,x1:x+wide,z0:z-wide,z1:z+wide},tries:3+Math.floor(next()*7),scale,free:true,far:true,room:inside})
  }
  if(grass)for(const t of cover)if(t.kind==='tallgrass'||t.kind==='fern')t.leaf=grass
  if(y)for(const list of [near,wide,cover])for(const t of list)t.y+=y
  const reach=(list:Thing[])=>Math.max(...list.map(t=>Math.hypot(t.x-mx,t.z-mz)+t.sy))
  return ([['near',near,true],['wide',wide,false],['cover',cover,false]] as const).filter(([,list])=>list.length)
    .map(([key,things,shadow]):Chunk=>({key,things,x:mx,z:mz,reach:reach(things),shadow}))
}

/** Houses in two rows with a street between them and the field. */
function street(near:Thing[],wide:Thing[],taken:Spot[],kit:Kit,next:Random,{x0,x1,z0,z1}:Area,{scale,back,side,many,edge}:{scale:number;back:number;side:number;many:number;edge:number}){
  const row=(from:number,to:number,put:(at:number,size:number,p:Pick)=>void,grow:number)=>{
    for(let at=from;at<to;){
      const p=pickOf(kit.tall,next),size=sized(p,next,scale*grow),deep=girth(p[0],size)
      put(at+deep,size,p);at+=deep*2+(next()<.2?1.6:.12)*scale
    }
  }
  const free=(x:number,z:number,r:number)=>!taken.some(t=>(t.x-x)**2+(t.z-z)**2<(t.r+r*.7)**2)
  const line=z0-edge-2.2*scale
  row(x0-side*scale,x1+side*scale,(x,size,p)=>{const r=girth(p[0],size),z=line-r;if(free(x,z,r)){taken.push({x,z,r});near.push(even(p[0],size,{x,z,yaw:Math.PI}))}},1)
  if(many>.5)row(x0-side*scale,x1+side*scale,(x,size,p)=>{const r=girth(p[0],size);wide.push(even(p[0],size,{x,z:line-9*scale-r,yaw:Math.PI,far:true,air:.22}))},1.35)
  if(many>.8&&back>20)row(x0-side*scale,x1+side*scale,(x,size,p)=>{const r=girth(p[0],size);wide.push(even(p[0],size,{x,z:line-19*scale-r,yaw:Math.PI,far:true,air:.4}))},1.7)
  for(const s of [-1,1])row(z0-1*scale,z1+3*scale,(z,size,p)=>{const r=girth(p[0],size),x=(s<0?x0:x1)+s*(edge+2.6*scale+r);if(free(x,z,r)){taken.push({x,z,r});near.push(even(p[0],size,{x,z,yaw:s*Math.PI/2}))}},.9)
}
