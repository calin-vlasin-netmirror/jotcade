import {Box3,DynamicDrawUsage,type Color,type InstancedMesh,type Matrix4,type PlaneGeometry} from 'three'
import type {Terrain} from '../types'

// The field camera looks along -Z with no yaw. Coordinates here describe
// the orthographic footprint on the Y=0 plane, before relief and props.
export type TerrainWindow={left:number;right:number;near:number;far:number}
export function terrainWindow(previous:TerrainWindow|undefined,x:number,z:number,w:number,h:number){
  const left=x-w/2,right=x+w/2,near=z-h/2,far=z+h/2
  // Reuse the same packed buffers for shake, smooth following and small zoom
  // changes. Also shrink the window after zooming in.
  if(previous&&left>=previous.left&&right<=previous.right&&near>=previous.near&&far<=previous.far
    &&previous.right-previous.left<w+80&&previous.far-previous.near<h+80)return previous
  return {left:left-20,right:right+20,near:near-20,far:far+20}
}

// PlaneGeometry emits six indices per cell in row order. Preserve the original
// vertices, normals and shared cell edges, pack just the visible rows into
// one draw. The ground does not cast shadows. Its height stays inside
// [-8, 23] plus sculpt edits. Projection displaces Z by at most 1.58*Y.
export function groundWindow(bed:PlaneGeometry,sculpted=false){
  const index=bed.index!.setUsage(DynamicDrawUsage)
  const source=index.array.slice(),steps=bed.parameters.widthSegments
  const cell=(v:number)=>Math.max(0,Math.min(steps,(v+12)*steps/1024))
  return (area:TerrainWindow)=>{
    const left=Math.floor(cell(area.left)),right=Math.ceil(cell(area.right))
    const pad=sculpted?38:0
    const near=Math.floor(cell(area.near-14-pad)),far=Math.ceil(cell(area.far+38+pad))
    let n=0
    for(let row=near;row<far;row++){
      const start=row*steps
      index.array.set(source.subarray(6*(start+left),6*(start+right)),n)
      n+=6*(right-left)
    }
    bed.setDrawRange(0,n)
    index.clearUpdateRanges()
    if(n){index.addUpdateRange(0,n);index.needsUpdate=true}
  }
}

// Compact a whole prop family into the existing instanced draw. Three's
// default sphere would enclose the entire arena or get stale when panning.
export function propWindow(mesh:InstancedMesh,matrices:Matrix4[],colors:Color[],trees:Map<Matrix4,Terrain>,
  wind:boolean,shadows:boolean){
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  const geometry=mesh.geometry,box=new Box3()
  if(!geometry.boundingBox)geometry.computeBoundingBox()
  const local=geometry.boundingBox!
  const bend=wind?.19*Math.max(0,local.max.y)**2:0
  const props=matrices.map((matrix,i)=>{
    box.copy(local).applyMatrix4(matrix)
    if(bend)box.expandByScalar(bend*1.08*matrix.getMaxScaleOnAxis())
    // For any sun phase the horizontal offset per unit height on each
    // axis is <= 410/430. Include casters outside the view whose shadows
    // reach the field. Camera pitch never exceeds 1.58.
    const top=Math.max(0,box.max.y)
    const shadow=shadows&&mesh.castShadow?.96*(top+24):0
    const tree=trees.get(matrix)
    return {matrix,color:colors[i],tree,cut:undefined as number|undefined,
      left:box.min.x-shadow,right:box.max.x+shadow,
      near:box.min.z-1.6*top-shadow,far:box.max.z-1.6*Math.min(0,box.min.y)+shadow}
  })
  const trunks=props.filter(p=>p.tree)
  const falling=new Set<typeof props[number]>()
  let previous:TerrainWindow|undefined
  let previousTerrain:Terrain[]|undefined
  let first=true
  function update(area:TerrainWindow|undefined,time:number,terrain:Terrain[]){
    if(trunks.length&&terrain!==previousTerrain){
      previousTerrain=terrain
      for(const p of trunks)if(p.cut===undefined&&!terrain.includes(p.tree!)){
        p.cut=time
        falling.add(p)
      }
    }
    if(!first&&area===previous&&!falling.size)return
    first=false
    previous=area
    let n=0
    for(const p of props){
      let m=p.matrix
      if(p.cut!==undefined){
        const k=Math.max(0,(time-p.cut)*1.8)
        if(k>=1){falling.delete(p);continue}
        // Never clip a falling crown against its upright bounds.
        const s=1-k**5
        m=pose.makeRotationZ(-k*k*1.42).multiply(m).copyPosition(m).scale(scale.setScalar(s))
      }else if(area&&(p.right<area.left||p.left>area.right||p.far<area.near||p.near>area.far))continue
      mesh.setMatrixAt(n,m)
      mesh.setColorAt(n++,p.color)
    }
    mesh.visible=n>0
    mesh.count=n
    if(!n)return
    for(const attr of [mesh.instanceMatrix,mesh.instanceColor!]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,n*attr.itemSize)
      attr.needsUpdate=true
    }
  }
  const pose=mesh.matrix.clone(),scale=mesh.scale.clone()
  return update
}
