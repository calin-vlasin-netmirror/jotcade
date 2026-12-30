import {round,seeded} from '../kit'
import type {RaceSpec,Shape} from './types'

// Closed tracks. A shape is a handful of corners. Each title turns, mirrors and
// bends them a little, so two games with one shape do not share a track.
const corners:Record<Shape,[number,number][]>={
  oval:[[-1,-.45],[-.4,-.62],[.4,-.62],[1,-.45],[1.15,.1],[.8,.55],[0,.66],[-.8,.55],[-1.15,.1]],
  bean:[[-1,-.4],[-.45,-.75],[.1,-.35],[.6,-.7],[1.1,-.3],[1,.4],[.3,.62],[-.5,.6],[-1.1,.25]],
  hook:[[-1,-.7],[.2,-.75],[1,-.6],[1.1,.1],[.55,.3],[.1,-.1],[-.35,.05],[-.2,.65],[-.85,.7],[-1.15,0]],
  crown:[[-1.1,.6],[-1.05,-.3],[-.6,-.7],[-.35,-.05],[0,-.65],[.35,-.05],[.6,-.7],[1.05,-.3],[1.1,.6],[0,.75]],
  snake:[[-1.1,-.75],[.8,-.8],[1.05,-.45],[.7,-.15],[-.3,-.2],[-.5,.05],[-.2,.3],[.8,.25],[1.1,.55],[.8,.9],[-.8,.85],[-1.2,.3]],
  zigzag:[[-1.1,-.5],[-.65,-.85],[-.25,-.4],[.2,-.85],[.6,-.4],[1.1,-.7],[1.2,.2],[.7,.6],[.25,.2],[-.25,.65],[-.7,.25],[-1.15,.35]],
  street:[[-1.1,-.7],[-.2,-.7],[.05,-.6],[.05,-.2],[.2,-.05],[.9,-.05],[1.1,.1],[1.1,.65],[.95,.8],[-1,.8],[-1.15,.65],[-1.15,-.55]],
  eight:[[-.45,-.62],[.45,.62],[.95,.62],[1.2,0],[.95,-.62],[.45,-.62],[-.45,.62],[-.95,.62],[-1.2,0],[-.95,-.62]],
}
export const roadWidth={narrow:7.5,normal:10,wide:13.5}
const reach={short:290,medium:430,long:600}
export type Track={rows:[x:number,y:number,angle:number,bend:number][];gap:number;length:number;width:number}
const turn=(a:number,b:number)=>{const d=(b-a)%(2*Math.PI);return d>Math.PI?d-2*Math.PI:d<-Math.PI?d+2*Math.PI:d}
type Point=[number,number]
const spread=(points:Point[],count:number)=>{
  const n=points.length,steps=points.map((p,k)=>Math.hypot(points[(k+1)%n][0]-p[0],points[(k+1)%n][1]-p[1])),whole=steps.reduce((a,b)=>a+b,0)
  const list:Point[]=[];let k=0,done=0
  for(let j=0;j<count;j++){
    const want=j*whole/count
    while(done+steps[k]<want){done+=steps[k];k++}
    const t=(want-done)/steps[k],a=points[k],b=points[(k+1)%n]
    list.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])
  }
  return {list,whole}
}
/** The nearest that two places of the track come, when they are not neighbours. */
export function closest(points:readonly (readonly number[])[],gap:number,width:number,skip:(a:number,b:number)=>boolean=()=>false){
  const n=points.length,far=Math.ceil(width*2.4/gap)
  let best=1e9
  for(let a=0;a<n;a++)for(let b=a+far;b<n&&b-a<=n-far;b++)if(!skip(a,b))best=Math.min(best,Math.hypot(points[a][0]-points[b][0],points[a][1]-points[b][1]))
  return best
}
export function trackOf({title,track}:Pick<RaceSpec,'title'|'track'>,named=title):Track{
  const random=seeded(named+track.shape),width=roadWidth[track.width],mirror=random()<.5?-1:1,angle=random()*6.283,stretch=.88+random()*.24
  const base=corners[track.shape].map(([x,y]):Point=>[(x+(random()-.5)*.1)*stretch,(y+(random()-.5)*.1)*mirror])
  const smooth:Point[]=base.flatMap((p1,k)=>{
    const n=base.length,p0=base[(k+n-1)%n],p2=base[(k+1)%n],p3=base[(k+2)%n]
    return Array.from({length:12},(_,j):Point=>{
      const t=j/12,q=(a:number,b:number,c:number,d:number)=>.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t*t*t)
      return [q(p0[0],p1[0],p2[0],p3[0]),q(p0[1],p1[1],p2[1],p3[1])]
    })
  })
  const c=Math.cos(angle),s=Math.sin(angle)
  // A wider road needs a longer track, so that no two parts of it touch.
  for(let length=reach[track.length];;length*=1.12){
    const count=Math.round(length/5.2),gap=length/count
    let {list}=spread(smooth,count)
    const bends=(points:Point[])=>points.map((p,k)=>{
      const n=points.length,a=points[(k+n-1)%n],b=points[(k+1)%n]
      return turn(Math.atan2(p[1]-a[1],p[0]-a[0]),Math.atan2(b[1]-p[1],b[0]-p[0]))
    })
    for(let round=0;round<60&&Math.max(...bends(list).map(Math.abs))>.36;round++)
      list=spread(list.map((p,k)=>{const n=list.length,a=list[(k+n-1)%n],b=list[(k+1)%n];return [(a[0]+p[0]*2+b[0])/4,(a[1]+p[1]*2+b[1])/4]}),count).list
    const {whole}=spread(list,count),scale=length/whole
    const points=list.map(([x,y]):Point=>[(x*c-y*s)*scale,(x*s+y*c)*scale])
    const crossing=track.shape==='eight'?(a:number,b:number)=>Math.hypot(points[a][0]-points[b][0],points[a][1]-points[b][1])<width*2.6&&Math.abs(Math.sin(turn(way(points,a),way(points,b))))>.45:undefined
    if(closest(points,gap,width,crossing)<width+4&&length<reach.long*2.2)continue
    const list2=bends(points)
    // The start is on the straightest part.
    const calm=points.map((_,k)=>[-3,-2,-1,0,1,2,3].reduce((sum,j)=>sum+Math.abs(list2[(k+j+points.length)%points.length]),0))
    const first=calm.indexOf(Math.min(...calm))
    const rows=points.map((_,k):Track['rows'][number]=>{
      const j=(k+first)%points.length,p=points[j]
      return [round(p[0]),round(p[1]),round(way(points,j),3),round(list2[(j+1)%points.length],3)]
    })
    return {rows,gap:round(gap,4),length:round(gap*count,2),width}
  }
}
const way=(points:readonly Point[],k:number)=>{const a=points[k],b=points[(k+1)%points.length];return Math.atan2(b[1]-a[1],b[0]-a[0])}
/** The nearest place on the track, as `spot` counts it, and how far it is from the middle of the road. */
export function closeTo(track:Track,x:number,y:number){
  const {rows,gap}=track,n=rows.length
  let best={d:0,o:0,far:Infinity}
  for(let k=0;k<n;k++){
    const p=rows[k],q=rows[(k+1)%n],u=q[0]-p[0],v=q[1]-p[1],t=Math.max(0,Math.min(1,((x-p[0])*u+(y-p[1])*v)/(u*u+v*v||1))),far=Math.hypot(p[0]+u*t-x,p[1]+v*t-y)
    if(far<best.far)best={d:(k+t)*gap,o:(x-p[0]-u*t)*-v+(y-p[1]-v*t)*u<0?-far:far,far}
  }
  return best
}
/** The place at distance d along the track and o to its right. */
export function spot({rows,gap}:Track,d:number,o:number){
  const n=rows.length,f=((d/gap)%n+n)%n,k=Math.floor(f),t=f-k,p=rows[k],q=rows[(k+1)%n],a=p[2]+turn(p[2],q[2])*t
  return {x:p[0]+(q[0]-p[0])*t-Math.sin(a)*o,y:p[1]+(q[1]-p[1])*t+Math.cos(a)*o,a}
}
