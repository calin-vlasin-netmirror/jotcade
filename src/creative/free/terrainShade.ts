import {DataTexture,LinearFilter,RedFormat} from 'three'
import type {WorldTile} from './worldTiles'

// A fixed 16 KiB penumbra map per GPU slot. Project a silhouette onto the
// surface in world space, so foliage can cast a contact shadow on sloping
// ground without depth fighting or a second mesh pass. The first and last
// texel remain clear so independent tiles always agree at their boundaries.
export function terrainShade(){
  const n=128
  const values=new Uint8Array(n*n)
  const texture=new DataTexture(values,n,n,RedFormat)
  texture.minFilter=texture.magFilter=LinearFilter
  function fill(tile:WorldTile){
    values.fill(0)
    for(const p of tile.props){
      const x=(p.x-tile.col*64)*2-.5,z=(p.z-tile.row*64)*2-.5
      function shadow(offset:number,along:number,across:number,strength:number){
        const cx=x+offset*1.32*p.size,cz=z+offset*1.5*p.size
        const r=2*Math.max(along,across)*p.size+.7
        const a=1/(along*2*p.size+.32),b=1/(across*2*p.size+.32)
        for(let j=Math.max(1,Math.floor(cz-r));j<=Math.min(n-2,cz+r);j++){
          for(let i=Math.max(1,Math.floor(cx-r));i<=Math.min(n-2,cx+r);i++){
            const dx=i-cx,dz=j-cz
            const u=(dx*.66+dz*.75)*a,v=(dx*.75-dz*.66)*b
            const weight=Math.min(1,(1-u*u-v*v)*2.2)
            const k=j*n+i
            if(weight>0)values[k]=Math.max(values[k],Math.round(255*weight*strength))
          }
        }
      }
      shadow(.09,.84,.68,.52)
      if(p.kind==='stone'){shadow(.39,1.14,.89,.42);continue}
      if(p.kind==='pine'){
        shadow(1.32,1.98,1.3,.42)
        shadow(2.87,1.72,.84,.38)
        shadow(4.16,1.1,.44,.33)
      }else if(p.kind==='palm'){
        shadow(1.83,2.39,.26,.41)
        shadow(4.22,1.82,1.56,.36)
        shadow(4.12,.43,2.14,.34)
        shadow(4.27,2.48,.34,.35)
      }else{
        shadow(1.29,1.91,.37,.41)
        shadow(1.63,.45,.89,.34)
      }
    }
    texture.needsUpdate=true
  }
  return {fill,texture}
}
