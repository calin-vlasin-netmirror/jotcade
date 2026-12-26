import {Box3,BufferGeometry,DynamicDrawUsage,Float32BufferAttribute,Uint16BufferAttribute} from 'three'
import {worldHeight,type WorldTile} from './worldTiles'

const cells=32,side=33,n=side*side,metres=2
const index=(i:number,j:number)=>i+j*side

// All levels retain the same 32 segments along every edge. A boundary
// quad at a coarser level becomes a fan around an existing grid vertex.
// Edges facing the interior stay coarse, avoiding internal T-junctions.
export function terrainIndex(step:1|2|4){
  const indices:number[]=[]
  for(let z=0;z<cells;z+=step)for(let x=0;x<cells;x+=step){
    const a=index(x,z),b=index(x,z+step),c=index(x+step,z+step),d=index(x+step,z)
    if(step===1||x&&z&&x+step<cells&&z+step<cells){
      indices.push(a,b,d,b,c,d)
      continue
    }
    const centre=index(x+step/2,z+step/2)
    function edge(start:number,end:number,border:boolean){
      const segments=border?step:1
      const delta=(end-start)/segments
      for(let k=0;k<segments;k++)indices.push(centre,start+k*delta,start+(k+1)*delta)
    }
    edge(a,b,!x);edge(b,c,z+step===cells);edge(c,d,x+step===cells);edge(d,a,!z)
  }
  return new Uint16BufferAttribute(indices,1)
}

// Sample exactly the triangles chosen for this tile. A stone standing on
// the ridge of a coarse fan stays on its surface rather than floating above.
export function meshHeight(tile:WorldTile,step:1|2|4,x:number,z:number){
  const u=(x-64*tile.col)*.5,v=(z-64*tile.row)*.5
  const i=Math.min(cells-step,Math.floor(u/step)*step),j=Math.min(cells-step,Math.floor(v/step)*step)
  const h=tile.heights,a=index(i,j)
  const s=(u-i)/step,t=(v-j)/step
  if(step===1||i&&j&&i+step<cells&&j+step<cells){
    const b=a+step,c=a+step*side,d=c+step
    return s+t<=1?h[a]*(1-s-t)+h[b]*s+h[c]*t:
      h[d]*(s+t-1)+h[c]*(1-s)+h[b]*(1-t)
  }
  const cx=s*2-1,cz=t*2-1
  const weight=Math.max(Math.abs(cx),Math.abs(cz))
  const centre=h[index(i+step*.5,j+step*.5)]
  if(weight<1e-8)return centre
  const vertical=Math.abs(cx)>Math.abs(cz)
  const edge=vertical?(cx<0?i:i+step):(cz<0?j:j+step)
  const subdivisions=edge===0||edge===cells?step:1
  const local=((vertical?cz:cx)/weight+1)*.5*subdivisions
  const offset=Math.max(0,Math.min(subdivisions-1,Math.floor(local)))
  const stride=step/subdivisions
  const from=vertical?index(edge,j+stride*offset):index(i+stride*offset,edge)
  const to=from+stride*(vertical?side:1)
  const boundary=h[from]+(h[to]-h[from])*(local-offset)
  return centre+(boundary-centre)*weight
}

export function makeTerrainGrid(){
  const geometry=new BufferGeometry()
  const position=new Float32BufferAttribute(new Float32Array(n*3),3).setUsage(DynamicDrawUsage)
  const normal=new Float32BufferAttribute(new Float32Array(n*3),3).setUsage(DynamicDrawUsage)
  const shade=new Float32BufferAttribute(new Float32Array(n),1).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position',position)
  geometry.setAttribute('normal',normal)
  geometry.setAttribute('occlusion',shade)
  const bounds=new Box3()
  // Samples just across an edge come from the canonical height function.
  // A later arrival or eviction of the neighbouring tile cannot alter the
  // shared vertex, the central differences, or the resulting surface light.
  function fill(tile:WorldTile){
    const {spec,heights,col,row}=tile
    const left=col*64,back=row*64
    let min=Infinity,max=-Infinity
    for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
      const x=left+i*metres,z=back+j*metres
      const k=index(i,j),y=heights[k]
      const west=i===0?Math.fround(worldHeight(spec,x-metres,z)):heights[k-1]
      const east=i===cells?Math.fround(worldHeight(spec,x+metres,z)):heights[k+1]
      const north=j===0?Math.fround(worldHeight(spec,x,z-metres)):heights[k-side]
      const south=j===cells?Math.fround(worldHeight(spec,x,z+metres)):heights[k+side]
      const dx=west-east,dz=north-south
      const scale=1/Math.sqrt(dx*dx+dz*dz+16)
      min=Math.min(min,y);max=Math.max(max,y)
      position.setXYZ(k,x,y,z)
      normal.setXYZ(k,dx*scale,4*scale,dz*scale)
      const valley=Math.max(0,(north+south+east+west)*.25-y)
      shade.setX(k,Math.max(.74,1-valley*.12))
    }
    // Leave room in the tile culling volume for the tallest visible props.
    let canopy=0
    for(const prop of tile.props){
      const height=prop.size*(prop.kind==='stone'?1.45:5.1)
      canopy=Math.max(canopy,height)
    }
    position.needsUpdate=normal.needsUpdate=shade.needsUpdate=true
    bounds.min.set(left-canopy,Math.min(min,spec.biome==='islands'?0:min)-.4,back-canopy)
    bounds.max.set(left+64+canopy,Math.max(max,spec.biome==='islands'?0:max)+canopy*1.2,back+64+canopy)
    return {min,max}
  }
  return {geometry,bounds,fill}
}
