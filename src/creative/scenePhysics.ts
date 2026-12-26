import {free,HEIGHT,RADIUS,round,type Body} from './collision'

// A push advances only along the attempted axis. Preserve a single
// collision box for bullets, AI navigation and player movement.
export function pushCover(map:string[],bodies:Body[],barriers:Body[],allowed:Set<string>,axis:'x'|'z',
  player:{x:number;y:number;z:number},distance:number){
  if(!distance||!allowed.size)return false
  const x=player.x+(axis==='x'?distance:0),z=player.z+(axis==='z'?distance:0)
  for(const e of barriers){
    if(e.kind!=='crate'||!e.visible||e.open||!allowed.has(e.id)||e.y>0||
      player.y>=e.height||player.y+HEIGHT<=e.y||Math.abs(e.x-x)>=RADIUS+e.width/2||Math.abs(e.z-z)>=RADIUS+e.depth/2)continue
    if((e[axis]-player[axis])*distance<=0||!free(map,barriers,x,player.y,z,e))continue
    const dx=axis==='x'?distance:0,dz=axis==='z'?distance:0
    const nx=round(e.x+dx),nz=round(e.z+dz),w=e.width/2,d=e.depth/2
    // Check the full footprint, including interior wall cells in large crates.
    if(nx-w<1||nz-d<1||nx+w>map[0].length-1||nz+d>map.length-1)return false
    for(let i=Math.floor(nz-d);i<nz+d;i++)for(let j=Math.floor(nx-w);j<nx+w;j++){
      if(map[i][j]!=='.')return false
    }
    if(bodies.some(b=>b!==e&&b.visible&&!b.open&&b.y<e.height&&
      Math.abs(nx-b.x)<w+b.width/2&&Math.abs(nz-b.z)<d+b.depth/2))return false
    e.x=nx;e.z=nz
    return true
  }
  return false
}
