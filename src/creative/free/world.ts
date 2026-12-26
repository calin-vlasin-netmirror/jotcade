import type {Fields,Value} from './language'
import {worldHeight,worldSpec} from './worldTiles'

// Keep the directory private. Scripts see only the records under data. Serializing
// them alongside s preserves identity even when s points into a streamed sector.
type Directory=Fields&{current:string;version:number;started:number;scenes:Fields;count:number;sectors:number}
export const worldReads=['sceneId','sceneRevision','sceneTime','sceneState','peekChunk','worldHeight']
export const worldCalls=[...worldReads,'enterScene','chunkState']
function revision(n:Value){
  if(typeof n!=='number'||!Number.isInteger(n)||n<1||n>65535)throw Error('Use a revision from 1 to 65535')
  return n
}
export function worldMemory(restored?:Fields){
  let directory=restored as Directory|undefined
  function access(op:string,a:Value[],tick:number,hz:number):Value{
    if(op==='worldHeight'){
      const [seed,amplitude,biome,x,z]=a
      if(a.length!==5||typeof x!=='number'||typeof z!=='number'||!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>1e6||Math.abs(z)>1e6)
        throw Error('Use worldHeight(seed, amplitude, biome, x, z) with coordinates in ±1000000')
      return worldHeight(worldSpec(seed,amplitude,biome),x,z)
    }
    if(op==='enterScene'){
      const [id,v=1]=a
      if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,40}$/.test(id)||a.length>2)throw Error('Use enterScene(shortName, revision)')
      const version=revision(v),key=id+':'+version
      directory??={current:'',version:0,started:tick,scenes:Object.create(null),count:0,sectors:0}
      const d=directory
      if(!d.scenes[key]){
        if(d.count>=32)throw Error('Keep at most 32 scene revisions')
        d.scenes[key]={data:Object.create(null),chunks:Object.create(null)}
        d.count++
      }
      if(id!==d.current||version!==d.version){
        d.current=id;d.version=version;d.started=tick
      }
    }
    const d=directory
    if(op==='sceneId')return d?.current??''
    if(op==='sceneRevision')return d?.version??0
    if(op==='sceneTime')return (tick-(d?.started??0))/hz
    if(!d)throw Error('Call enterScene in init first')
    const scene=d.scenes[d.current+':'+d.version] as Fields
    if(op==='sceneState'||op==='enterScene')return scene.data
    const [x,y,v=1]=a
    if(a.length>3||typeof x!=='number'||typeof y!=='number'||!Number.isInteger(x)||!Number.isInteger(y)||Math.abs(x)>1e6||Math.abs(y)>1e6)throw Error('Use integer chunk coordinates')
    const key=[x,y,revision(v)].join(':'),chunks=scene.chunks as Fields
    if(op==='peekChunk')return chunks[key]??null
    if(!chunks[key]){
      if(d.sectors>=256)throw Error('Keep at most 256 saved chunk revisions. Rebuild static terrain from seed.')
      chunks[key]=Object.create(null)
      d.sectors++
    }
    return chunks[key]
  }
  return {access,clear(){directory=undefined},pack(s:Fields){return directory?{game:s,directory}:s},get active(){return !!directory}}
}
