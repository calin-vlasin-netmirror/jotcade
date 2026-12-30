import {readRecipe,type Piece,type Recipe,type Vec} from './recipe'
import {add,ball,box,cross,dot,lathe,long,plate,ring,sub,times,tube,unit,type Shell} from './shapes'

// Turns the list of shapes into one surface that stands on the ground and
// looks along +Z. Small mistakes of the writer are put right here: eyes that
// float in the air land on the face, and parts that touch nothing move closer.
export type Joint={name:string;kind:Piece['bone'];pair:number;
  /** 1 for the left limb of the figure, which is at +X, -1 for the right one. */
  side:number;parent:number;pivot:Vec
  /** Where the limb ends. */
  end:Vec
  /** The lower half of an arm or a leg. */
  lower?:boolean
  /** An arm that hangs down further than this angle goes into the body. */
  clear?:number}
export type Layer={at:number[];up:number[];paint:number[];glow:number[]
  /** Two joints and the share of the first for each corner. */
  pull:number[];tris:number[]}
export type Figure={name:string;joints:Joint[];near:Layer;far:Layer;box:{low:Vec;high:Vec}
  living:boolean;faults:string[]}
type Part={piece:Piece;side:number;near:Shell;far:Shell;rigid:boolean;joint:number;/** Something in the hand. It does not bend with the elbow. */held?:boolean}
const {PI,sin,cos,abs,max,min,sign,hypot,round}=Math

/** The rows of a rotation about X, then Y, then Z. */
function spin([x,y,z]:Vec):Vec[]{
  const [a,b,c]=[x,y,z].map(v=>v*PI/180),[ca,sa,cb,sb,cc,sc]=[cos(a),sin(a),cos(b),sin(b),cos(c),sin(c)]
  return [[cc*cb,cc*sb*sa-sc*ca,cc*sb*ca+sc*sa],[sc*cb,sc*sb*sa+cc*ca,sc*sb*ca-cc*sa],[-sb,cb*sa,cb*ca]]
}
const apply=(m:Vec[],v:Vec):Vec=>[dot(m[0],v),dot(m[1],v),dot(m[2],v)]
/** A frame whose Z looks along the given way. */
function facing(way:Vec):Vec[]{
  const z=unit(way),x=abs(z[1])>.96?unit(cross([0,0,1],z)):unit(cross([0,1,0],z)),y=cross(z,x)
  return [[x[0],y[0],z[0]],[x[1],y[1],z[1]],[x[2],y[2],z[2]]]
}
function move(shell:Shell,frame:Vec[],to:Vec):Shell{
  const at:number[]=[],up:number[]=[]
  for(let i=0;i<shell.at.length;i+=3){
    at.push(...add(apply(frame,shell.at.slice(i,i+3) as Vec),to))
    up.push(...apply(frame,shell.up.slice(i,i+3) as Vec))
  }
  return {...shell,at,up}
}
const flipped=(shell:Shell):Shell=>({along:shell.along,at:shell.at.map((v,i)=>i%3?v:-v),up:shell.up.map((v,i)=>i%3?v:-v),
  tris:shell.tris.map((_,i,all)=>all[i%3===1?i+1:i%3===2?i-1:i])})
const spot=(shell:Shell,i:number)=>shell.at.slice(i*3,i*3+3) as Vec

/** The first surface that a ray meets, or the last one when asked from inside. */
function hit(parts:Part[],from:Vec,way:Vec){
  let best=Infinity,face:Vec=[0,0,1]
  for(const {far} of parts)for(let k=0;k<far.tris.length;k+=3){
    const a=spot(far,far.tris[k]),e=sub(spot(far,far.tris[k+1]),a),f=sub(spot(far,far.tris[k+2]),a),p=cross(way,f),det=dot(e,p)
    if(det<1e-9)continue
    const t=sub(from,a),u=dot(t,p)/det
    if(u<0||u>1)continue
    const q=cross(t,e),v=dot(way,q)/det
    if(v<0||u+v>1)continue
    const l=dot(f,q)/det
    if(l>=0&&l<best){best=l;face=unit(cross(e,f))}
  }
  return best<Infinity?{at:add(from,times(way,best)),face}:undefined
}
const ways={front:[0,0,-1],back:[0,0,1],top:[0,-1,0],bottom:[0,1,0],side:[-1,0,0]} as const
/** Where a piece lands when it is pressed against what is already there. */
function press(parts:Part[],piece:Piece,at:Vec){
  if(!piece.stick)return
  const way=[...ways[piece.stick]] as Vec
  if(piece.stick==='side')way[0]=at[0]<0?1:-1
  const axis=way.findIndex(v=>v!==0)
  const own=parts.filter(p=>p.piece.bone===piece.bone&&p.piece.shape!=='eyes'),all=parts.filter(p=>p.piece.shape!=='eyes')
  // Slightly beside the body is still meant to be on it.
  for(const list of [own,all])for(const k of [1,.88,.74,.6]){
    if(!list.length)continue
    const from=at.map((v,i)=>i===axis?-way[i]*600:i===0?v*k:v) as Vec
    const found=hit(list,from,way)
    if(found)return {...found,way}
  }
}

const paint=(hex:number):Vec=>[hex>>16&255,hex>>8&255,hex&255]
function shapeOf(piece:Piece,detail:number):Shell{
  const {shape,size,round:r,top}=piece
  if(shape==='ball')return ball(size,detail)
  if(shape==='box')return box(size,r<0?min(...size)*.16:r,detail)
  if(shape==='ring')return ring(size,detail)
  if(shape==='cone'){
    const h=size[1]/2,edge=top>0?min(size[1]*.12,size[0]*.06):0
    return lathe(edge?[[0,-h],[.5-edge/size[0],-h],[.5,-h+edge],[.5*top,h-edge],[max(0,.5*top-edge/size[0]),h],[0,h]]:[[0,-h],[.5,-h],[.5*top,h]],size[0],size[2],detail)
  }
  if(shape==='lathe')return lathe(piece.rings,1,1,detail)
  if(shape==='plate')return plate(piece.outline,max(.4,piece.depth),r,piece.soft,detail)
  return tube(piece.path,detail)
}

type Made={shell:(detail:number)=>Shell;color:number;fade?:number;glow:boolean;rigid:boolean}
/** Eyes with a white, an iris, a pupil and a spark of light. Children draw them first. */
function eye(piece:Piece,side:number):Made[]{
  const [w,h,d]=piece.size,flat=max(1.2,min(d,w*.6)),dark=0x17131c,out:Made[]=[]
  const drop=(size:Vec,at:Vec,color:number,glow=false)=>out.push({shell:k=>move(ball(size,k*1.1),spin([0,0,0]),at),color,glow,rigid:true})
  if(piece.style==='robot'){
    out.push({shell:k=>box([w*1.25,h*1.15,flat*.8],w*.2,k),color:dark,glow:false,rigid:true})
    out.push({shell:k=>move(box([w*.86,h*.72,flat*.8],w*.18,k),spin([0,0,0]),[0,0,flat*.22]),color:piece.color,glow:true,rigid:true})
    return out
  }
  if(piece.style==='dot'){
    drop([w,h,flat],[0,0,0],piece.color)
    drop([w*.3,h*.3,flat*.4],[w*.16,h*.2,flat*.4],0xffffff,true)
    return out
  }
  drop([w,h,flat],[0,0,0],0xfbfaf6)
  // Looking slightly inwards gives a friendly face.
  const inward=-side*w*.05
  drop([w*.66,h*.7,flat*.62],[inward,-h*.02,flat*.26],piece.color)
  drop([w*.4,h*.44,flat*.42],[inward,-h*.02,flat*.42],dark)
  drop([w*.2,h*.2,flat*.24],[inward+w*.12,h*.15,flat*.56],0xffffff,true)
  if(piece.style==='angry'||piece.style==='sleepy'){
    const tilt=piece.style==='angry'?side*24:0,rise=piece.style==='angry'?.34:.24
    out.push({shell:k=>move(box([w*1.22,h*.46,flat*1.35],h*.2,k),spin([0,0,tilt]),[0,h*rise,flat*.08]),color:piece.lid??0x3a2a2a,glow:false,rigid:true})
  }
  return out
}
function smile(all:Part[],piece:Piece):Made[]{
  // A long nose or whiskers in front of the mouth do not carry it.
  const parts=all.filter(({piece:{shape,path}})=>shape!=='tube'||path.reduce((sum,p)=>sum+(p[3]??1),0)/path.length>piece.size[0]*.4)
  const [w,h,d]=piece.size,thick=max(.7,min(d,h)/2.4),bend=piece.style==='sad'?-1:1,[x,y,z]=piece.at
  const flat=Array.from({length:7},(_,i)=>{const t=i/3-1;return [x+t*w/2,y+bend*(t*t-.5)*h] as const})
  const land=(px:number,py:number)=>{const on=press(parts,piece,[px,py,z]);return on?.at??[px,py,z] as Vec}
  if(piece.style==='open'||piece.style==='teeth'){
    const on=press(parts,piece,[x,y,z]),frame=facing(on?.face??[0,0,1]),to=on?.at??piece.at
    const lips:number[][]=[[-w/2,h*.4],[-w*.2,h*.26],[w*.2,h*.26],[w/2,h*.4],[w*.34,-h*.18],[0,-h/2],[-w*.34,-h*.18]]
    const mouth:Made[]=[{shell:k=>move(plate(lips,thick*1.5,thick*.4,true,k),frame,to),color:piece.color,glow:false,rigid:true}]
    if(piece.style==='teeth')mouth.push({shell:k=>move(plate([[-w*.4,h*.32],[-w*.18,h*.2],[w*.18,h*.2],[w*.4,h*.32],[w*.34,h*.06],[-w*.34,h*.06]],thick*2,thick*.3,false,k),frame,to),color:0xfbfaf6,glow:false,rigid:true})
    return mouth
  }
  return [{shell:k=>tube(flat.map(([px,py],i)=>{const p=land(px,py),r=thick*(i===0||i===6?.6:1);return [...p,r,r]}),k*.9),color:piece.color,glow:false,rigid:true}]
}

const bounds=(shells:Shell[])=>{
  const low:Vec=[Infinity,Infinity,Infinity],high:Vec=[-Infinity,-Infinity,-Infinity]
  for(const s of shells)for(let i=0;i<s.at.length;i++){const k=i%3;low[k]=min(low[k],s.at[i]);high[k]=max(high[k],s.at[i])}
  return {low,high}
}
/** From a point to the closest place on a triangle. */
function nearest(p:Vec,a:Vec,b:Vec,c:Vec):Vec{
  const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap)
  if(d1<=0&&d2<=0)return a
  const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp)
  if(d3>=0&&d4<=d3)return b
  const vc=d1*d4-d3*d2
  if(vc<=0&&d1>=0&&d3<=0)return add(a,times(ab,d1/(d1-d3)))
  const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp)
  if(d6>=0&&d5<=d6)return c
  const vb=d5*d2-d1*d6
  if(vb<=0&&d2>=0&&d6<=0)return add(a,times(ac,d2/(d2-d6)))
  const va=d3*d6-d5*d4
  if(va<=0&&d4-d3>=0&&d5-d6>=0)return add(b,times(sub(c,b),(d4-d3)/(d4-d3+d5-d6)))
  const k=1/(va+vb+vc)
  return add(a,add(times(ab,vb*k),times(ac,vc*k)))
}
/** The shortest way from one shell to the other, or nothing when they are farther apart than the limit. */
function gap(a:Shell,b:Shell,limit:number){
  let best=limit,way:Vec|undefined
  const box=bounds([b])
  for(let i=0;i<a.at.length;i+=3){
    const p=a.at.slice(i,i+3) as Vec
    if(p.some((v,k)=>v<box.low[k]-best||v>box.high[k]+best))continue
    for(let k=0;k<b.tris.length;k+=3){
      const t=spot(b,b.tris[k]),q=nearest(p,t,spot(b,b.tris[k+1]),spot(b,b.tris[k+2])),l=long(sub(q,p))
      if(l<best){best=l;way=sub(q,p)}
    }
  }
  return way&&{way,far:best}
}
const inside=(p:Vec,shell:Shell)=>{const {low,high}=bounds([shell]),half=times(sub(high,low),.5),c=add(low,half);return hypot(...p.map((v,k)=>(v-c[k])/max(.01,half[k])))<.95}
const touching=(a:Part,b:Part)=>{
  const x=bounds([a.far]),y=bounds([b.far])
  if(x.low.some((v,k)=>v>y.high[k]+.8||y.low[k]>x.high[k]+.8))return false
  if(inside(times(add(x.low,x.high),.5),b.far)||inside(times(add(y.low,y.high),.5),a.far))return true
  return !!(gap(a.far,b.far,.8)||gap(b.far,a.far,.8))
}
function shift(part:Part,by:Vec){for(const s of [part.near,part.far])s.at=s.at.map((v,i)=>v+by[i%3])}
/** Moves loose groups of pieces onto the rest of the figure. */
function gather(parts:Part[]){
  const group=parts.map((_,i)=>i),root=(i:number):number=>group[i]===i?i:group[i]=root(group[i])
  for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++)if(root(i)!==root(j)&&touching(parts[i],parts[j]))group[root(j)]=root(i)
  const size=(p:Part)=>{const {low,high}=bounds([p.far]);return (high[0]-low[0])*(high[1]-low[1])*(high[2]-low[2])}
  const body=parts.map((p,i)=>({i,v:size(p)*(p.piece.bone==='body'?4:1)})).sort((a,b)=>b.v-a.v)[0]?.i
  let moved=0
  for(let guard=0;guard<30;guard++){
    const main=parts.filter((_,i)=>root(i)===root(body)),others=[...new Set(parts.map((p,i)=>p.piece.loose?-1:root(i)))].filter(r=>r>=0&&r!==root(body))
    if(!others.length)break
    let best:{r:number;way:Vec;far:number}|undefined
    for(const r of others){
      const mine=parts.filter((_,i)=>root(i)===r)
      let limit=best?.far??60
      for(const a of mine)for(const b of main){
        const near=gap(a.far,b.far,limit),back=near?undefined:gap(b.far,a.far,limit)
        const found=near??(back&&{way:times(back.way,-1),far:back.far})
        if(found){limit=found.far;best={r,...found}}
      }
    }
    if(!best)break
    const {r,way,far}=best,push=times(way,(far+1)/max(.001,far))
    for(let i=0;i<parts.length;i++)if(root(i)===r)shift(parts[i],push)
    group[r]=root(body);moved++
  }
  return moved
}

const bend=(t:number)=>{const k=max(0,min(1,t));return k*k*(3-2*k)}
/** Everything the game needs to know about a figure, before anything moves. */
export function buildFigure(recipe:Recipe):Figure{
  const {pieces,faults}=readRecipe(recipe.lines),parts:Part[]=[],colors:Made[]=[]
  // Eyes and buttons look for a surface to sit on, so the large pieces come first.
  const order=[...pieces.filter(p=>!p.stick),...pieces.filter(p=>p.stick&&p.shape!=='eyes'&&p.shape!=='smile'),...pieces.filter(p=>p.shape==='eyes'||p.shape==='smile')]
  const put=(piece:Piece,made:Made,side:number)=>{
    const near=made.shell(1),far=made.shell(.5)
    if(!near.tris.length)return
    parts.push({piece,side,near,far:far.tris.length?far:near,rigid:made.rigid,joint:0});colors.push(made)
  }
  for(const piece of order){
    const sided=piece.shape==='eyes'||piece.mirror
    if(piece.shape==='smile'){for(const made of smile(parts,piece))put(piece,made,0);continue}
    const center=piece.shape==='tube'?piece.path[0]:piece.at,before=parts.length
    const on=piece.shape==='tube'?undefined:press(parts,piece,piece.at),frame=spin(piece.turn)
    if(piece.shape==='eyes'){
      const face=on&&(piece.stick==='side'?on.face:unit(add(on.face,[0,0,.7]))),turn=facing(face??[0,0,1]),side=sign(center[0])||1
      const flat=max(1.2,min(piece.size[2],piece.size[0]*.6)),to=on?add(on.at,times(on.face,flat*.12)):piece.at
      for(const made of eye(piece,side))put(piece,{...made,shell:k=>move(move(made.shell(k),frame,[0,0,0]),turn,to)},side)
      if(abs(to[0])<piece.size[0]*.3)continue
    }else{
      const base:Made={shell:k=>{
        const shell=shapeOf(piece,k)
        if(piece.shape==='tube')return shell
        if(!on)return move(shell,frame,piece.at)
        // The outline of a flat shape hangs from its own point, everything else from its middle.
        return move(move(shell,frame,[0,0,0]),facing(on.face),on.at)
      },color:piece.color,fade:piece.fade,glow:piece.glow,rigid:piece.shape!=='tube'}
      put(piece,base,sign(piece.shape==='tube'?piece.path.reduce((sum,p)=>sum+p[0],0):piece.at[0]))
    }
    if(sided)for(let i=before,last=parts.length;i<last;i++){
      const p=parts[i]
      parts.push({...p,side:-(p.side||1),near:flipped(p.near),far:flipped(p.far)});colors.push(colors[i])
    }
  }
  if(!parts.length)return {name:recipe.name,joints:[],near:empty(),far:empty(),box:{low:[0,0,0],high:[0,0,0]},living:false,faults:[...faults,'No shape could be built.']}
  const moved=gather(parts)
  if(moved)faults.push(moved+' loose '+(moved===1?'part was':'parts were')+' moved onto the figure.')
  const joints=skeleton(parts),{low,high}=bounds(parts.map(p=>p.near)),box={low,high}
  const eyes=parts.some(p=>p.piece.shape==='eyes'),living=eyes||joints.some(j=>!['body','wheel','spin'].includes(j.kind))
  return {name:recipe.name,joints,box,living,faults,near:join(parts,colors,joints,'near',box),far:join(parts,colors,joints,'far',box)}
}
const empty=():Layer=>({at:[],up:[],paint:[],glow:[],pull:[],tris:[]})

function skeleton(parts:Part[]):Joint[]{
  const all=bounds(parts.map(p=>p.far)),trunk=parts.filter(p=>p.piece.bone==='body'),core=bounds((trunk.length?trunk:parts).map(p=>p.far))
  const heart=times(add(core.low,core.high),.5),tall=all.high[1]-all.low[1]
  const joints:Joint[]=[{name:'body',kind:'body',pair:0,side:0,parent:-1,pivot:[heart[0],max(all.low[1],core.low[1]),heart[2]],end:heart}]
  const groups=new Map<string,Part[]>()
  for(const part of parts){
    const {bone,pair}=part.piece
    if(bone==='body')continue
    if(bone==='head'||bone==='tail')part.side=0
    // Every wheel and every propeller turns about its own middle.
    let key=bone+pair+(part.side||'')
    if(bone==='wheel'||bone==='spin'){
      const {low,high}=bounds([part.far]),c=times(add(low,high),.5)
      const same=[...groups.entries()].find(([name,list])=>name.startsWith(bone)&&list.some(q=>{const o=bounds([q.far]),m=times(add(o.low,o.high),.5);return long(sub(m,c))<max(o.high[1]-o.low[1],o.high[0]-o.low[0],high[1]-low[1],4)*.42}))
      key=same?.[0]??bone+pair+(part.side||'')+'-'+groups.size
    }
    groups.set(key,[...groups.get(key)??[],part])
  }
  for(const [name,list] of groups){
    const {bone:kind,pair}=list[0].piece,side=list[0].side,{low,high}=bounds(list.map(p=>p.far)),mid=times(add(low,high),.5)
    const target:Vec=kind==='arm'?[0,core.low[1]+(core.high[1]-core.low[1])*.85,heart[2]]:kind==='leg'?[mid[0]*.6,all.high[1],mid[2]]:heart
    const line=['arm','leg','wing','tail'].includes(kind)?limbOf(list,target,kind==='arm'||kind==='leg',tall):undefined,limb=line?.path
    let pivot:Vec,end:Vec
    if(limb){pivot=limb[0];end=limb[limb.length-1]}
    else if(kind==='head'){pivot=[mid[0],low[1]+(high[1]-low[1])*.08,mid[2]*.7+heart[2]*.3];end=[mid[0],high[1],mid[2]]}
    else if(kind==='leg'){pivot=[mid[0],high[1]-(high[1]-low[1])*.06,mid[2]];end=[mid[0],low[1],mid[2]]}
    else if(kind==='wheel'||kind==='spin'){pivot=mid;end=mid}
    else{
      // The corner of the limb that is closest to the body holds it.
      const corners=list.flatMap(p=>Array.from({length:p.far.at.length/3},(_,i)=>spot(p.far,i))).sort((a,b)=>long(sub(a,target))-long(sub(b,target)))
      const some=corners.slice(0,max(1,round(corners.length*.08)))
      pivot=times(some.reduce((sum,p)=>add(sum,p),[0,0,0] as Vec),1/some.length);end=corners[corners.length-1]
    }
    const at=joints.push({name,kind,pair,side,parent:0,pivot,end,...(kind==='arm'&&side?{clear:clearOf(trunk,pivot,long(sub(end,pivot)),side)}:{})})-1
    for(const p of list)p.joint=at
    // Arms and legs that are long enough get a knee or an elbow.
    if((kind==='arm'||kind==='leg')&&limb&&long(sub(end,pivot))>tall*.16){
      joints.push({name:name+'-lower',kind,pair,side,parent:at,pivot:middle(limb),end,lower:true})
      if(kind==='arm')hold(list,limb,line.thick,tall)
    }
  }
  return joints
}
/** The angle from straight down at which an arm passes the widest part of the body. */
function clearOf(trunk:Part[],pivot:Vec,length:number,side:number){
  let most=0
  for(const {far} of trunk)for(let i=0;i<far.at.length/3;i++){
    const p=spot(far,i),down=pivot[1]-p[1],out=(p[0]-pivot[0])*side,away=hypot(down,out)
    if(down>0&&out>0&&away>length*.35&&away<length&&abs(p[2]-pivot[2])<length*.4)most=max(most,Math.atan2(out,down)+.14)
  }
  return most
}
const reach=(path:Vec[])=>path.slice(1).reduce((sum,p,i)=>sum+long(sub(p,path[i])),0)
/** The line that an arm or a leg follows, from the body to the hand. A broom in the hand can be longer than the arm. */
function limbOf(list:Part[],target:Vec,bends:boolean,tall:number):{path:Vec[];thick:number}|undefined{
  const tubes=list.filter(p=>p.piece.shape==='tube').map(({piece,side})=>{
    const flip=side!==0&&sign(piece.path.reduce((sum,p)=>sum+p[0],0))!==side?-1:1
    const path=piece.path.map(p=>[p[0]*flip,p[1],p[2]] as Vec),thick=piece.path.reduce((sum,p)=>sum+(p[3]??1),0)/path.length
    if(long(sub(path[0],target))>long(sub(path[path.length-1],target)))path.reverse()
    return {path,thick,rank:(bends?long(sub(path[0],target)):0)-reach(path)*(bends?.3:1)}
  }).sort((a,b)=>a.rank-b.rank)
  const [first,...others]=tubes
  if(!first)return
  let path=first.path
  // An upper and a lower arm that were drawn one by one.
  if(bends)for(const next of others){
    const end=path[path.length-1],last=next.path[next.path.length-1]
    if(next.thick>=first.thick*.6&&long(sub(next.path[0],end))<tall*.06&&long(sub(last,path[0]))>long(sub(end,path[0]))+tall*.04)path=[...path,...next.path.slice(1)]
  }
  return {path,thick:first.thick}
}
/** Marks what the hand holds: thin sticks that pass through the hand, and what is fixed to them. */
function hold(list:Part[],limb:Vec[],thick:number,tall:number){
  const hand=limb[limb.length-1],boxes=list.map(p=>bounds([p.far])),apart=(p:Vec)=>min(...limb.slice(1).map((b,i)=>off(p,limb[i],b)))
  const meets=(a:{low:Vec;high:Vec},b:{low:Vec;high:Vec})=>[0,1,2].every(k=>a.low[k]<b.high[k]+1.5&&b.low[k]<a.high[k]+1.5)
  list.forEach((part,k)=>{
    const {piece}=part,path=piece.path,{low,high}=boxes[k]
    if(piece.shape!=='tube'||path.reduce((sum,p)=>sum+(p[3]??1),0)/path.length>thick*.6)return
    const flip=sign(path.reduce((sum,p)=>sum+p[0],0))*part.side<0?-1:1,line=path.map(p=>[p[0]*flip,p[1],p[2]] as Vec)
    part.held=long(sub(high,low))>thick*3&&min(...line.slice(1).map((b,i)=>off(hand,line[i],b)))<tall*.1&&max(...line.map(apart))>thick*2
  })
  for(let round=0;round<3;round++)list.forEach((part,k)=>{
    const {low,high}=boxes[k]
    if(!part.held&&apart(times(add(low,high),.5))>thick*2)part.held=list.some((other,n)=>other.held&&meets(boxes[k],boxes[n]))
  })
}
/** How far a point is from a line between two others. */
function off(p:Vec,a:Vec,b:Vec){
  const d=sub(b,a),t=max(0,min(1,dot(sub(p,a),d)/max(1e-6,dot(d,d))))
  return long(sub(p,add(a,times(d,t))))
}
/** Half way along a limb. */
function middle(path:Vec[]):Vec{
  let left=reach(path)/2
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],l=long(sub(b,a))
    if(l>=left)return [0,1,2].map(k=>a[k]+(b[k]-a[k])*left/max(l,1e-6)) as Vec
    left-=l
  }
  return path[0]
}

/** Soft shade where pieces meet. Every piece counts as a ball of its size. */
function shade(p:Vec,n:Vec,own:number,balls:{c:Vec;half:Vec}[],low:number,tall:number){
  let light=1
  for(const [k,{c,half}] of balls.entries()){
    if(k===own)continue
    const d=sub(c,p),q=hypot(d[0]/half[0],d[1]/half[1],d[2]/half[2]),facing=dot(n,d)/max(.001,long(d))
    if(q>2.6)continue
    if(q<1)light*=1-.24*(1-q*q)*max(.2,facing)
    else if(facing>0)light*=1-.42*facing/(q*q)
  }
  // The ground takes some light from what is close to it.
  return max(.5,light)*(1-.14*max(0,-n[1])-.07*max(0,1-(p[1]-low)/(tall*.3)))
}
function join(parts:Part[],colors:Made[],joints:Joint[],level:'near'|'far',{low,high}:{low:Vec;high:Vec}):Layer{
  const out=empty(),balls=parts.map(p=>{const b=bounds([p.far]);return {c:times(add(b.low,b.high),.5),half:times(sub(b.high,b.low),.5).map(v=>max(.5,v)) as Vec}})
  parts.forEach((part,k)=>{
    const shell=part[level],first=out.at.length/3,made=colors[k],from=paint(made.color),to=made.fade===undefined?from:paint(made.fade)
    const joint=joints[part.joint],lower=joints.findIndex(j=>j.lower&&j.parent===part.joint),knee=joints[lower]
    const axis=knee&&sub(knee.end,joint.pivot),whole=axis?dot(axis,axis):1,bendAt=knee?dot(sub(knee.pivot,joint.pivot),axis!)/whole:0
    const share=(p:Vec)=>1-bend((dot(sub(p,joint.pivot),axis!)/whole-bendAt+.11)/.22)
    const center=balls[k].c,fixed=knee&&part.held?0:knee&&part.rigid?(dot(sub(center,joint.pivot),axis!)/whole<bendAt?1:0):undefined
    for(let i=0;i<shell.along.length;i++){
      const p=spot(shell,i),n=shell.up.slice(i*3,i*3+3) as Vec,t=shell.along[i]
      const lit=made.glow?1:shade(p,n,k,balls,low[1],max(1,high[1]-low[1]))
      out.at.push(...p);out.up.push(...n)
      out.paint.push(...from.map((v,j)=>max(0,min(255,round((v+(to[j]-v)*t)*lit)))))
      out.glow.push(made.glow?1:0)
      if(!knee)out.pull.push(part.joint,part.joint,1)
      else out.pull.push(part.joint,lower,fixed??share(p))
    }
    for(const v of shell.tris)out.tris.push(v+first)
  })
  return out
}
