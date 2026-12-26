import type { Entity, SceneFile } from './types'

export const RADIUS=.19, HEIGHT=.81, EYE=.64, WALL_HEIGHT=3.2
export type Vector={x:number;y:number;z:number}
export type Body=Entity & {
  visible:boolean;open:boolean;alert:boolean;seen:boolean;hitAt:number;shotAt:number;alertUntil:number;patrol:number
}
export const solid=(e:Body)=>e.visible && !e.open &&
  (e.kind==='door'||e.kind==='glass'||e.kind==='pillar'||e.kind==='crate'||e.kind==='platform')
export const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n))
export const round=(x:number)=>Math.round(x*1e6)/1e6
export function wall(map:string[],x:number,z:number){return map[Math.floor(z)]?.[Math.floor(x)]!=='.'}

export function free(map:string[],bodies:Body[],x:number,y:number,z:number,actor?:Body){
  if(wall(map,x-RADIUS,z-RADIUS)||wall(map,x+RADIUS,z-RADIUS)||
    wall(map,x-RADIUS,z+RADIUS)||wall(map,x+RADIUS,z+RADIUS))return false
  for(const e of bodies)if(e!==actor && solid(e) &&
    e.y+e.height>y+.00001 && e.y<y+HEIGHT &&
    Math.abs(e.x-x)<RADIUS+e.width/2 && Math.abs(e.z-z)<RADIUS+e.depth/2)return false
  return true
}

// A ray passes through the same boxes used for clipping, including their
// vertical extents. A raised platform can provide real cover. Direction
// need not be unit length (LOS vectors use an end parameter of 1).
function slab(a:number,b:number,n:number,dx:number){
  return dx===0 ? n<a || n>b ? Infinity : -Infinity : ((dx>0?a:b)-n)/dx
}
export function intersection(p:Vector,v:Vector,e:Entity){
  const left=e.x-e.width/2,right=e.x+e.width/2,near=e.z-e.depth/2,far=e.z+e.depth/2
  const enter=Math.max(0,slab(left,right,p.x,v.x),slab(e.y,e.y+e.height,p.y,v.y),slab(near,far,p.z,v.z))
  if(!Number.isFinite(enter))return Infinity
  const end=Math.min(
    v.x===0?Infinity:((v.x>0?right:left)-p.x)/v.x,
    v.z===0?Infinity:((v.z>0?far:near)-p.z)/v.z,
    v.y===0?Infinity:((v.y>0?e.y+e.height:e.y)-p.y)/v.y)
  return end>=enter?enter:Infinity
}

// DDA grid traversal, including both walls at a diagonal corner.
export function wallHit(map:string[],p:Vector,v:Vector,limit:number){
  let x=Math.floor(p.x),z=Math.floor(p.z)
  const sx=Math.sign(v.x),sz=Math.sign(v.z)
  const dx=v.x?Math.abs(1/v.x):Infinity,dz=v.z?Math.abs(1/v.z):Infinity
  let tx=v.x?(sx>0?x+1-p.x:p.x-x)*dx:Infinity
  let tz=v.z?(sz>0?z+1-p.z:p.z-z)*dz:Infinity
  for(let i=0;i<=map.length+map[0].length;i++){
    const t=Math.min(tx,tz)
    if(t>limit)return Infinity
    if(Math.abs(tx-tz)<1e-8){
      if(wall(map,x+sx,z)||wall(map,x,z+sz))return t
      x+=sx;z+=sz;tx+=dx;tz+=dz
    }else if(tx<tz){x+=sx;tx+=dx}
    else{z+=sz;tz+=dz}
    if(wall(map,x,z))return t
  }
  return Infinity
}

export function unobstructed(scene:SceneFile,bodies:Body[],p:Vector,target:Body){
  const v={x:target.x-p.x,z:target.z-p.z,y:target.y+target.height*.55-p.y}
  if(wallHit(scene.map,p,v,1)<=1)return false
  for(const e of bodies)if(e!==target&&solid(e)&&intersection(p,v,e)<1)return false
  return true
}

// One reverse breadth-first field shared by all guards. Changing a gate,
// moving a crate or crossing a cell boundary invalidates the cached field.
export function navigation(scene:SceneFile,bodies:Body[]){
  const map=scene.map,w=map[0].length,n=w*map.length
  const field=new Int32Array(n),queue=new Int32Array(n)
  let goal=-1
  return {
    invalidate(){goal=-1},
    next(p:Vector,g:Body){
      const target=Math.floor(p.x)+w*Math.floor(p.z)
      if(target!==goal){
        goal=target
        field.fill(-1)
        field[target]=target
        queue[0]=target
        let count=1
        for(let i=0;i<count;i++){
          const here=queue[i]
          for(const cell of [here-1,here+1,here-w,here+w]){
            if(field[cell]!==-1||Math.abs(cell%w-here%w)>1)continue
            const x=cell%w+.5,z=Math.floor(cell/w)+.5
            if(!free(map,bodies,x,0,z)){field[cell]=-2;continue}
            field[cell]=here
            queue[count++]=cell
          }
        }
      }
      const current=Math.floor(g.x)+w*Math.floor(g.z)
      const next=field[current]
      if(next<0)return
      const x=next%w+.5,z=Math.floor(next/w)+.5
      if(!free(map,bodies,x,g.y,z))return
      // Centre the guard before taking a turn in a one-cell-wide bend.
      const centerX=current%w+.5,centerZ=Math.floor(current/w)+.5
      if((x===centerX&&Math.abs(g.x-x)>.04)||(z===centerZ&&Math.abs(g.z-z)>.04))
        return {x:centerX,z:centerZ}
      return {x,z}
    },
  }
}
