import {describe,expect,it} from 'vitest'
import {Color,Fog,Mesh,PerspectiveCamera,Scene} from 'three'
import {getTile,worldHeight,type WorldSpec} from './worldTiles'
import {terrainIndex,makeTerrainGrid,meshHeight} from './terrainGrid'
import {terrainLayer} from './terrainLayer'
import {terrainShade} from './terrainShade'

const spec:WorldSpec={biome:'alpine',seed:9127,amplitude:37}
const edges=(x:number,z:number)=>x===0||x===32||z===0||z===32
describe('Streamed landscape topology',()=>{
  it.each([1,2,4] as const)('level %i covers each square exactly once and keeps all 128 boundary segments',step=>{
    const tile=getTile(spec,-2,3)
    const data=terrainIndex(step).array
    const linked=new Map<string,number>()
    let area=0,min=Infinity,error=0
    for(let i=0;i<data.length;i+=3){
      const a=data[i],b=data[i+1],c=data[i+2]
      const x0=a%33,z0=Math.floor(a/33),x1=b%33,z1=Math.floor(b/33),x2=c%33,z2=Math.floor(c/33)
      const triangle=(x2-x0)*(z1-z0)-(x1-x0)*(z2-z0)
      min=Math.min(min,triangle)
      area+=triangle*.5
      for(const [p,q] of [[a,b],[b,c],[c,a]]){
        const k=p<q?p+':'+q:q+':'+p
        linked.set(k,(linked.get(k)??0)+1)
      }
      const x=tile.col*64+(x0+x1+x2)*2/3,z=tile.row*64+(z0+z1+z2)*2/3
      const mid=(tile.heights[a]+tile.heights[b]+tile.heights[c])/3
      error=Math.max(error,Math.abs(meshHeight(tile,step,x,z)-mid))
      if(step===1)error=Math.max(error,Math.abs(mid-worldHeight(spec,x,z)))
    }
    const open=[...linked].filter(([,n])=>n!==2)
    expect(min).toBeGreaterThan(0)
    expect(area).toBe(1024)
    expect(error).toBeLessThan(.000001)
    expect(open).toHaveLength(128)
    expect(open.every(([k,n])=>{
      const [u,v]=k.split(':').map(Number)
      return n===1&&edges(u%33,Math.floor(u/33))&&edges(v%33,Math.floor(v/33))&&[1,33].includes(v-u)
    })).toBe(true)
  })
  it.each(['desert','alpine','islands'] as const)('shares %s heights, normals and shade across negative and positive borders',biome=>{
    const tile=makeTerrainGrid(),east=makeTerrainGrid(),south=makeTerrainGrid()
    try{
      for(const k of [-79,-1,0,91]){
        const world={...spec,biome}
        tile.fill(getTile(world,k,k))
        east.fill(getTile(world,k+1,k))
        south.fill(getTile(world,k,k+1))
        for(const [name,attr] of Object.entries(tile.geometry.attributes)){
          const read=(g:typeof tile,i:number)=>g.geometry.attributes[name].array.slice(i*attr.itemSize,(i+1)*attr.itemSize)
          const pairs=Array.from({length:33},(_,i)=>[
            read(tile,33*i+32),read(tile,1056+i),read(east,33*i),read(south,i)])
          expect(pairs.every(([a,b,c,d])=>a.every((v,i)=>v===c[i])&&b.every((v,i)=>v===d[i]))).toBe(true)
        }
      }
    }finally{for(const g of [tile,east,south])g.geometry.dispose()}
  })
  it('clears silhouette data on reuse and keeps the boundary texels neutral',()=>{
    const tile=getTile(spec,0,0)
    const shade=terrainShade()
    try{
      const {width:n}=shade.texture.image
      const data=shade.texture.image.data as Uint8Array
      const props=[.5,63.5].flatMap(x=>[.5,63.5].map(z=>({x,z,y:0,kind:'pine' as const,size:1.6,yaw:0})))
      shade.fill({...tile,props})
      expect(data.some(v=>v>0)).toBe(true)
      expect(data.every((v,k)=>!v||k%n!==0&&k%n!==n-1&&k>=n&&k<n*(n-1))).toBe(true)
      shade.fill({...tile,props:[]})
      expect(shade.texture.image.data).toBe(data)
      expect(data.every(v=>v===0)).toBe(true)
    }finally{shade.texture.dispose()}
  })
  it.each([true,false])('reuses geometry while traveling, culls behind the camera and releases all buffers (compact %s)',compact=>{
    const world=new Scene(),camera=new PerspectiveCamera(62,16/9,.05,2000)
    world.fog=new Fog(0xffffff,30,200)
    const layer=terrainLayer(world,compact)
    const radius=compact?1:2
    const total=(radius*2+1)**2
    let disposed=0,freedMaps=0
    for(let offset=0;offset<12;offset++){
      if(offset)for(let j=-radius;j<=radius;j++)layer.remove([offset-radius-1,j].join())
      for(let i=offset?radius:-radius;i<=radius;i++)for(let j=-radius;j<=radius;j++)layer.load(getTile(spec,offset+i,j))
      camera.position.set(offset*64+32,36,32)
      camera.lookAt(offset*64+32,18,0)
      layer.draw(spec,camera,new Color(0x59bef0),new Color(0xd7eafa),offset,true)
      if(!offset)for(const object of world.children){
        if(object instanceof Mesh&&object.name==='landscape-ground'){
          object.geometry.addEventListener('dispose',()=>disposed++)
          object.material.uniforms.shadowField.value.addEventListener('dispose',()=>freedMaps++)
        }
      }
      expect(layer.stats.active).toBe(total)
      expect(layer.stats.allocations).toBe(total)
      expect(layer.stats.visible).toBeGreaterThan(0)
      expect(layer.stats.visible).toBeLessThan(total)
      expect(layer.stats.instances).toBeGreaterThan(0)
      expect(layer.stats.ocean).toBe(0)
      expect(layer.stats.gridTriangles).toBeLessThan(2048*total)
    }
    expect(layer.stats.reuses).toBe(11*(2*radius+1))
    expect(disposed).toBe(0)
    layer.dispose()
    expect(disposed).toBe(total)
    expect(freedMaps).toBe(total)
    expect(world.children).toHaveLength(0)
  })
})
