import {decorateTile,gridHeights,worldSpec,type WorldSpec} from './worldTiles'
export type Cell=[number,number]
const stride=4+1089*2
export const batchSize=6
export function encodeTiles(input:unknown){
  if(!input||typeof input!=='object'||Object.keys(input).length!==4)throw Error('Expected terrain parameters')
  const {seed,amplitude,biome,cells}=input as Record<string,unknown>
  const spec=worldSpec(seed,amplitude,biome)
  if(!Array.isArray(cells)||!cells.length||cells.length>batchSize)throw Error('Invalid batch')
  const seen=new Set<string>()
  for(const cell of cells){
    if(!Array.isArray(cell)||cell.length!==2||!cell.every(v=>Number.isInteger(v)&&Math.abs(v)<=15630)||seen.has(cell.join()))throw Error('Invalid cell')
    seen.add(cell.join())
  }
  const data=new DataView(new ArrayBuffer(cells.length*stride))
  cells.forEach(([x,z],i)=>{
    const pos=i*stride
    data.setInt16(pos,x,true);data.setInt16(pos+2,z,true)
    const heights=gridHeights(spec,x,z)
    for(let j=0;j<1089;j++)data.setInt16(pos+4+j*2,heights[j]*128,true)
  })
  return data.buffer
}
export function decodeTiles(buffer:ArrayBuffer,spec:WorldSpec,cells:Cell[]){
  if(buffer.byteLength!==cells.length*stride)throw Error('Incomplete terrain')
  const data=new DataView(buffer)
  return cells.map(([x,z],i)=>{
    const pos=i*stride
    if(data.getInt16(pos,true)!==x||data.getInt16(pos+2,true)!==z)throw Error('Mismatched cell')
    const heights=new Float32Array(1089)
    for(let j=0;j<1089;j++){
      const h=data.getInt16(pos+4+j*2,true)
      if(h>Math.round(spec.amplitude*128)||h<(spec.biome==='islands'?Math.round(-spec.amplitude*0.7*128):0))throw Error('Invalid height')
      heights[j]=h/128
    }
    return decorateTile(spec,x,z,heights)
  })
}
