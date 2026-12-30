import type {Vec} from './recipe'

/** A closed surface: corners, the way each corner faces, and triangles. */
export type Shell={at:number[];up:number[];tris:number[]
  /** How far along the piece a corner is, from 0 to 1. Colors fade along it. */
  along:number[]}
const {PI,sin,cos,sqrt,abs,max,min,round,hypot,sign}=Math
export const add=(a:Vec,b:Vec):Vec=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
export const sub=(a:Vec,b:Vec):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
export const times=(a:Vec,k:number):Vec=>[a[0]*k,a[1]*k,a[2]*k]
export const dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
export const long=(a:Vec)=>hypot(a[0],a[1],a[2])
export const unit=(a:Vec):Vec=>{const l=long(a);return l>1e-9?times(a,1/l):[0,1,0]}

const shell=():Shell=>({at:[],up:[],tris:[],along:[]})
const corner=(s:Shell,p:Vec,n:Vec,t:number)=>{s.at.push(...p);s.up.push(...n);s.along.push(t);return s.along.length-1}
/** Corners for a circle. Small things need few, a large body needs more. */
export const circle=(size:number,detail:number)=>max(5,min(28,round((5+sqrt(max(0,size))*1.75)*detail)))

/** Joins rows of a closed band. A row of one corner is a tip. */
function band(s:Shell,low:number[],high:number[],flip=false){
  const n=max(low.length,high.length)
  for(let k=0;k<n;k++){
    const a=low[k%low.length],b=low[(k+1)%low.length],c=high[(k+1)%high.length],d=high[k%high.length]
    const tri=(x:number,y:number,z:number)=>{if(x!==y&&y!==z&&x!==z)s.tris.push(...flip?[x,z,y]:[x,y,z])}
    tri(a,c,b);tri(a,d,c)
  }
}
export function ball([w,h,d]:Vec,detail:number):Shell{
  const s=shell(),n=circle(max(w,h,d),detail),rows=max(4,round(n*.58)),rings:number[][]=[]
  for(let j=0;j<=rows;j++){
    const v=-PI/2+PI*j/rows,y=sin(v),r=j===0||j===rows?0:cos(v),ring:number[]=[]
    for(let i=0;i<(r?n:1);i++){
      const u=2*PI*(i+(j%2)*.5)/n,x=cos(u)*r,z=sin(u)*r
      ring.push(corner(s,[x*w/2,y*h/2,z*d/2],unit([x/w,y/h,z/d]),(y+1)/2))
    }
    rings.push(ring)
    if(j)band(s,rings[j-1],ring)
  }
  return s
}
/** A box is a ball whose eight corners have been pulled apart. */
export function box([w,h,d]:Vec,rounding:number,detail:number):Shell{
  const s=shell(),r=max(.012*max(w,h,d),min(rounding,w/2,h/2,d/2)),half:Vec=[max(0,w/2-r),max(0,h/2-r),max(0,d/2-r)]
  const k=r<max(w,h,d)*.03?1:max(1,round(3*detail)),angles:[number,number,number][]=[],heights:[number,number][]=[]
  for(let q=0;q<4;q++)for(let i=0;i<=k;i++){const a=PI/2*(q+i/k),mid=PI/2*(q+.5);angles.push([a,sign(cos(mid)),sign(sin(mid))])}
  for(const side of [-1,1])for(let i=0;i<=k;i++)heights.push([side<0?-PI/2+PI/2*i/k:PI/2*i/k,side])
  let before:number[]|undefined
  for(const [v,side] of heights){
    const ring=angles.map(([a,sx,sz])=>{
      const n:Vec=[cos(a)*cos(v),sin(v),sin(a)*cos(v)],p:Vec=[sx*half[0]+n[0]*r,side*half[1]+n[1]*r,sz*half[2]+n[2]*r]
      return corner(s,p,n,p[1]/h+.5)
    })
    if(before)band(s,before,ring)
    else for(let i=1;i+1<ring.length;i++)s.tris.push(ring[0],ring[i],ring[i+1])
    before=ring
  }
  for(let i=1;i+1<before!.length;i++)s.tris.push(before![0],before![i+1],before![i])
  return s
}
/** A shape as it leaves a potter's wheel. Sharp bends of the outline stay sharp. */
export function lathe(rings:number[][],sx:number,sz:number,detail:number):Shell{
  const s=shell(),rows=rings.map(([r,y])=>[max(0,r),y]).filter((row,i,all)=>!i||hypot(row[0]-all[i-1][0],row[1]-all[i-1][1])>1e-6)
  if(rows.length<2)return s
  if(rows[0][1]>rows[rows.length-1][1]||rows[0][1]===rows[rows.length-1][1]&&rows[0][0]>rows[rows.length-1][0])rows.reverse()
  // Open ends would show the inside.
  if(rows[0][0]>0)rows.unshift([0,rows[0][1]])
  if(rows[rows.length-1][0]>0)rows.push([0,rows[rows.length-1][1]])
  const n=circle(2*max(...rows.map(r=>r[0]))*max(sx,sz),detail),low=min(...rows.map(r=>r[1])),tall=max(1e-6,max(...rows.map(r=>r[1]))-low)
  const face=rows.slice(1).map((row,i)=>{const dr=row[0]-rows[i][0],dy=row[1]-rows[i][1],l=hypot(dr,dy)||1;return [dy/l,-dr/l]})
  const make=([r,y]:number[],[nr,ny]:number[])=>r<=0?[corner(s,[0,y,0],[0,sign(ny)||1,0],(y-low)/tall)]:
    Array.from({length:n},(_,i)=>{const u=2*PI*i/n;return corner(s,[cos(u)*r*sx,y,sin(u)*r*sz],unit([cos(u)*nr/sx,ny,sin(u)*nr/sz]),(y-low)/tall)})
  let before=make(rows[0],face[0])
  for(let i=1;i<rows.length;i++){
    const here=face[i-1],next=face[i],smooth=next&&here[0]*next[0]+here[1]*next[1]>.72
    const normal=smooth?[here[0]+next[0],here[1]+next[1]]:here
    const ring=make(rows[i],normal)
    band(s,before,ring)
    before=smooth||!next?ring:make(rows[i],next)
  }
  return s
}
export function ring([w,h,d]:Vec,detail:number):Shell{
  // The hole looks to the front. The third size is how thick the ring is.
  const s=shell(),thick=min(d,min(w,h)*.48),n=max(8,round(circle(max(w,h),detail)*1.2)),m=max(5,round(circle(thick,detail)*.8)),rows:number[][]=[]
  for(let i=0;i<n;i++){
    const u=2*PI*i/n
    rows.push(Array.from({length:m},(_,j)=>{
      const v=2*PI*j/m,out=thick/2*cos(v),nx=cos(u)*cos(v),ny=sin(u)*cos(v)
      return corner(s,[cos(u)*(w/2-thick/2+out),sin(u)*(h/2-thick/2+out),thick/2*sin(v)],[nx,ny,sin(v)],sin(u)/2+.5)
    }))
  }
  rows.forEach((row,i)=>band(s,row,rows[(i+1)%n]))
  return s
}
const spline=(p:number[],a:number[],b:number[],q:number[],t:number)=>a.map((v,i)=>{
  // Gentle tangents keep a bend from overshooting.
  const m=(b[i]-p[i])*.5,o=(q[i]-v)*.5,t2=t*t,t3=t2*t
  return (2*t3-3*t2+1)*v+(t3-2*t2+t)*m+(-2*t3+3*t2)*b[i]+(t3-t2)*o
})
/** Gives every corner the mean direction of the triangles around it. */
function smooth(s:Shell){
  s.up=s.at.map(()=>0)
  const p=(i:number)=>s.at.slice(i*3,i*3+3) as Vec
  for(let k=0;k<s.tris.length;k+=3){
    const [a,b,c]=s.tris.slice(k,k+3),n=cross(sub(p(b),p(a)),sub(p(c),p(a)))
    for(const i of [a,b,c])for(let j=0;j<3;j++)s.up[i*3+j]+=n[j]
  }
  for(let i=0;i<s.up.length;i+=3){const n=unit(s.up.slice(i,i+3) as Vec);s.up[i]=n[0];s.up[i+1]=n[1];s.up[i+2]=n[2]}
  return s
}
/** A soft tube along points. Its ends are round unless their radius is 0. */
export function tube(path:number[][],detail:number):Shell{
  const s=shell(),rows:number[][]=[]
  const spots=path.filter((p,i)=>!i||hypot(p[0]-path[i-1][0],p[1]-path[i-1][1],p[2]-path[i-1][2])>1e-4)
  if(spots.length<2)return s
  const wide=max(...spots.map(p=>max(p[3],p[4]))),n=circle(wide*2,detail)
  for(let i=0;i+1<spots.length;i++){
    const a=spots[i],b=spots[i+1],gap=hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    const steps=spots.length===2?max(1,round(3*detail)):max(1,min(6,round(gap/max(3,wide)*2.2*detail)))
    for(let k=0;k<steps;k++)rows.push(spline(spots[i-1]??a,a,b,spots[i+2]??b,k/steps))
  }
  rows.push(spots[spots.length-1])
  const at=(i:number)=>rows[i].slice(0,3) as Vec,ways=rows.map((_,i)=>unit(sub(at(min(rows.length-1,i+1)),at(max(0,i-1)))))
  // The first radius counts across, the second one the other way.
  const mean=ways.reduce((sum,w)=>sum+abs(w[0]),0)/ways.length,side:Vec=mean>.75?[0,0,1]:[1,0,0]
  let u:Vec=side
  const frames=ways.map(way=>{
    const flat=sub(side,times(way,dot(side,way)))
    if(long(flat)>.25)u=unit(flat)
    else{const kept=sub(u,times(way,dot(u,way)));if(long(kept)>1e-3)u=unit(kept)}
    return [u,cross(u,way)] as const
  })
  const turned=(i:number,grow:number,push:number,t:number)=>{
    const [a,b]=frames[i],[,,,rx,ry]=rows[i],c=add(at(i),times(ways[i],push))
    if(grow<=0||rx<=0&&ry<=0)return [corner(s,c,ways[i],t)]
    return Array.from({length:n},(_,k)=>{const v=2*PI*k/n;return corner(s,add(c,add(times(a,cos(v)*rx*grow),times(b,sin(v)*ry*grow))),[0,1,0],t)})
  }
  const caps=max(2,round(3*detail)),bands:number[][]=[],last=rows.length-1
  const cap=(i:number,way:number,t:number)=>{
    const r=min(rows[i][3],rows[i][4])
    if(r>0)for(let k=way<0?0:caps-1;way<0?k<caps:k>=0;way<0?k++:k--){const v=PI/2*(1-k/caps);bands.push(turned(i,k?cos(v):0,way*r*sin(v),t))}
  }
  cap(0,-1,0)
  rows.forEach((_,i)=>bands.push(turned(i,1,0,i/last)))
  cap(last,1,1)
  for(let i=1;i<bands.length;i++)band(s,bands[i-1],bands[i])
  // Pointed or flat ends have to be closed as well.
  for(const [ring,flip] of [[bands[0],false],[bands[bands.length-1],true]] as const)if(ring.length>1)
    for(let k=1;k+1<ring.length;k++)s.tris.push(...flip?[ring[0],ring[k+1],ring[k]]:[ring[0],ring[k],ring[k+1]])
  return smooth(s)
}

const area=(p:number[][])=>p.reduce((sum,a,i)=>{const b=p[(i+1)%p.length];return sum+a[0]*b[1]-b[0]*a[1]},0)/2
/** Cuts ears off a flat outline until only triangles are left. */
export function triangles(points:number[][]):number[]{
  const left=points.map((_,i)=>i),out:number[]=[]
  const turn=(a:number[],b:number[],c:number[])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  for(let guard=points.length*points.length;left.length>3&&guard>0;guard--){
    let cut=-1
    for(let i=0;i<left.length&&cut<0;i++){
      const [a,b,c]=[left[(i+left.length-1)%left.length],left[i],left[(i+1)%left.length]].map(k=>points[k])
      if(turn(a,b,c)<=1e-9)continue
      if(left.every(k=>{const p=points[k];return p===a||p===b||p===c||!(turn(a,b,p)>=0&&turn(b,c,p)>=0&&turn(c,a,p)>=0)}))cut=i
    }
    // An outline that crosses itself still gets a surface.
    if(cut<0)cut=0
    out.push(left[(cut+left.length-1)%left.length],left[cut],left[(cut+1)%left.length])
    left.splice(cut,1)
  }
  if(left.length===3)out.push(...left)
  return out
}
/** A flat outline with thickness and soft edges. It looks to the front. */
export function plate(outline:number[][],depth:number,rounding:number,soft:boolean,detail:number):Shell{
  const s=shell()
  let points=outline.filter((p,i)=>hypot(p[0]-outline[(i+1)%outline.length][0],p[1]-outline[(i+1)%outline.length][1])>1e-4)
  if(points.length<3||abs(area(points))<1e-3)return s
  if(area(points)<0)points=[...points].reverse()
  if(soft){
    const n=points.length,steps=max(1,round(3*detail))
    points=points.flatMap((p,i)=>Array.from({length:steps},(_,k)=>spline(points[(i+n-1)%n],p,points[(i+1)%n],points[(i+2)%n],k/steps)))
  }
  const n=points.length,edges=points.map((p,i)=>{const q=points[(i+1)%n],l=hypot(q[0]-p[0],q[1]-p[1])||1;return [(q[1]-p[1])/l,-(q[0]-p[0])/l]})
  const out=points.map((_,i)=>{
    const a=edges[(i+n-1)%n],b=edges[i],x=a[0]+b[0],y=a[1]+b[1],l=hypot(x,y)||1
    // A long miter at a thin tip would push the edge through the other side.
    return {way:[x/l,y/l],reach:min(1.6,1/max(.35,l/2))}
  })
  const wide=max(...points.map(p=>p[0]))-min(...points.map(p=>p[0])),lows=points.map(p=>p[1]),low=min(...lows),tall=max(1e-6,max(...lows)-low)
  const bevel=min(depth/2,rounding<0?min(depth*.3,max(wide,tall)*.06):rounding,min(wide,tall)*.18)
  const level=(p:number[])=>(p[1]-low)/tall
  const inner=points.map((p,i)=>[p[0]-out[i].way[0]*bevel*out[i].reach,p[1]-out[i].way[1]*bevel*out[i].reach]),flat=triangles(inner)
  for(const side of [1,-1]){
    const face=inner.map((p,i)=>corner(s,[p[0],p[1],side*depth/2],[0,0,side],level(points[i])))
    for(let k=0;k<flat.length;k+=3)s.tris.push(...side>0?[face[flat[k]],face[flat[k+1]],face[flat[k+2]]]:[face[flat[k]],face[flat[k+2]],face[flat[k+1]]])
  }
  const z=depth/2-bevel,sharp=(i:number)=>{const a=edges[(i+n-1)%n],b=edges[i];return a[0]*b[0]+a[1]*b[1]<.72}
  // Walk around the edge. A sharp corner belongs to both of its sides.
  points.forEach((_,i)=>{
    const j=(i+1)%n
    const na=sharp(i)?edges[i]:out[i].way,nb=sharp(j)?edges[i]:out[j].way
    const rows=[[inner,depth/2,.75],[points,z,.2],[points,-z,-.2],[inner,-depth/2,-.75]] as const
    const made=rows.map(([line,at,lean])=>[corner(s,[line[i][0],line[i][1],at],unit([na[0],na[1],lean*(bevel>0?1:0)]),level(points[i])),
      corner(s,[line[j][0],line[j][1],at],unit([nb[0],nb[1],lean*(bevel>0?1:0)]),level(points[j]))])
    for(let k=0;k<3;k++){const [a,b]=made[k],[c,d]=made[k+1];s.tris.push(a,c,d,a,d,b)}
  })
  return s
}
