import {Fog,Frustum,Matrix4,Mesh,type Color,type PerspectiveCamera,type Scene} from 'three'
import {makeTerrainGrid,meshHeight,terrainIndex} from './terrainGrid'
import {terrainSurfaces} from './terrainSurface'
import {terrainFlora} from './terrainFlora'
import {terrainShade} from './terrainShade'
import type {WorldSpec,WorldTile} from './worldTiles'

const strides=[1,2,4] as const

// Owns only visible resources. The stream controls residency and I/O; the
// geometry pool stays allocated across boundary crossings and scene changes.
export function terrainLayer(world:Scene,compact:boolean){
  const maxTiles=compact?9:25,reach=compact?63:127
  const material=terrainSurfaces(reach)
  world.add(material.sky)
  const flora=terrainFlora(world,material.foliage,compact)
  const indices=strides.map(terrainIndex)
  const frustum=new Frustum(),clip=new Matrix4()
  const stats={active:0,visible:0,near:0,medium:0,coarse:0,instances:0,ocean:0,
    allocations:0,reuses:0,loads:0,removals:0,gridTriangles:0}
  function slot(){
    const grid=makeTerrainGrid()
    const shadow=terrainShade()
    const ground=material.ground.clone()
    ground.uniforms={...material.ground.uniforms,shadowField:{value:shadow.texture}}
    const surface=new Mesh(grid.geometry,ground)
    const water=new Mesh(grid.geometry,material.water)
    surface.name='landscape-ground';water.name='landscape-sea'
    surface.frustumCulled=water.frustumCulled=false
    surface.visible=water.visible=false
    world.add(surface,water)
    stats.allocations++
    return {grid,surface,water,shadow,lod:-1,wet:false,land:false,tile:undefined as WorldTile|undefined}
  }
  type Slot=ReturnType<typeof slot>
  const active=new Map<string,Slot>(),pool:Slot[]=[]
  function remove(key:string){
    const previous=active.get(key)
    if(!previous)return
    active.delete(key)
    previous.tile=undefined
    previous.surface.visible=previous.water.visible=false
    pool.push(previous)
    stats.removals++
    stats.active=active.size
  }
  function load(tile:WorldTile){
    const {key}=tile
    if(active.has(key))remove(key)
    if(active.size>=maxTiles)return
    if(pool.length)stats.reuses++
    const entry=pool.pop()??slot()
    const {min,max}=entry.grid.fill(tile)
    entry.shadow.fill(tile)
    entry.tile=tile
    entry.wet=tile.spec.biome==='islands'&&min<=0
    entry.land=tile.spec.biome!=='islands'||max>0
    entry.lod=-1
    active.set(key,entry)
    stats.active=active.size
    stats.loads++
  }
  const nearRange=compact?17:33
  function draw(spec:WorldSpec,camera:PerspectiveCamera,top:Color,bottom:Color,seconds:number,showSky:boolean){
    const eye=camera.position
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    material.set(spec,top,bottom,seconds,eye.y)
    material.sky.visible=showSky
    material.sky.position.copy(eye)
    // Preserve distant scripted objectives on compact screens even though
    // their ground tiles are streamed over a shorter radius.
    if(world.fog instanceof Fog){
      world.fog.near=Math.min(world.fog.near,reach*.46)
      world.fog.far=Math.min(world.fog.far,Math.max(136,reach))
    }
    stats.visible=stats.near=stats.medium=stats.coarse=stats.ocean=stats.gridTriangles=0
    flora.begin()
    for(const entry of active.values()){
      const tile=entry.tile!,{col,row,props}=tile
      const dx=Math.max(0,Math.abs(col*64+32-eye.x)-32)
      const dz=Math.max(0,Math.abs(row*64+32-eye.z)-32)
      const distance=Math.sqrt(dx*dx+dz*dz)
      if(distance>reach+6||!frustum.intersectsBox(entry.grid.bounds)){
        entry.surface.visible=entry.water.visible=false
        continue
      }
      // Small hysteresis windows keep the same index buffer near a threshold.
      const near=nearRange+(entry.lod===0?4:0)
      const mid=reach*.67+(entry.lod===1?5:0)
      const lod=distance<=near?0:distance<=mid?1:2
      const step=strides[lod]
      if(entry.lod!==lod){
        entry.lod=lod
        entry.grid.geometry.setIndex(indices[lod])
      }
      entry.surface.visible=entry.land
      entry.water.visible=entry.wet
      stats.visible++
      if(lod===0)stats.near++
      else if(lod===1)stats.medium++
      else stats.coarse++
      if(entry.wet)stats.ocean++
      stats.gridTriangles+=(Number(entry.wet)+Number(entry.land))*indices[lod].count/3
      for(const prop of props){
        const {kind,size,yaw,x,z}=prop
        const y=step===1?prop.y:meshHeight(tile,step,x,z)
        flora.submit(kind,x,y,z,size,yaw,eye,frustum)
        if(lod!==0||compact&&kind!=='stone')continue
        // Ground cover is visual only and follows the same shared grid.
        const px=x+Math.cos(yaw)*.9,pz=z+Math.sin(yaw)*.9
        const py=meshHeight(tile,1,px,pz)
        if(spec.biome==='islands'&&py<.4)continue
        flora.submit(spec.biome==='desert'?'yucca':'tuft',px,py,pz,size*.86,yaw*3,eye,frustum)
      }
    }
    stats.instances=flora.flush()
  }
  function clear(){
    for(const key of active.keys())remove(key)
  }
  return {load,remove,draw,stats,clear,dispose(){
    clear()
    flora.dispose()
    world.remove(material.sky)
    material.dispose()
    for(const {surface,water,grid,shadow} of pool){
      world.remove(surface,water)
      grid.geometry.dispose()
      surface.material.dispose()
      shadow.texture.dispose()
    }
    pool.length=0
  }}
}
