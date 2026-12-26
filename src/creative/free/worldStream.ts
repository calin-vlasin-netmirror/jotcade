import {getTile,type WorldSpec,type WorldTile} from './worldTiles'
import {batchSize,decodeTiles,type Cell} from './tileCodec'

export function createWorldStream(compact:boolean,onLoad:(tile:WorldTile)=>void,onRemove:(key:string)=>void){
  const radius=compact?1:2,limit=compact?18:40
  const active=new Set<string>(),cache=new Map<string,WorldTile>(),wanted=new Map<string,Cell>()
  const flights=new Map<AbortController,Cell[]>()
  let spec:WorldSpec|undefined,lastX=Infinity,lastZ=Infinity,disposed=false
  let requests=0,received=0,bytes=0,fallback=0,hits=0,aborted=0,offlineUntil=import.meta.env?.MODE==='portable'?Infinity:0
  let timer:ReturnType<typeof setTimeout>|undefined,windowStart=0,used=0
  const stats=()=>({active:active.size,cache:cache.size,pending:flights.size,requests,received,bytes,fallback,hits,aborted})
  function mount(tile:WorldTile){
    const {key}=tile
    if(!wanted.has(key)||active.has(key))return
    cache.delete(key);cache.set(key,tile)
    while(cache.size>limit)cache.delete(cache.keys().next().value!)
    active.add(key);onLoad(tile)
  }
  function cancel(){
    for(const [controller,cells] of flights){
      if(cells.some(c=>wanted.has(c.join())))continue
      flights.delete(controller);controller.abort();aborted++
    }
  }
  async function fetchBatch(s:WorldSpec,cells:Cell[]){
    const controller=new AbortController()
    flights.set(controller,cells)
    requests++
    const timeout=setTimeout(()=>controller.abort(),2500)
    let tiles:WorldTile[]
    try{
      const r=await fetch('/api/world/tiles',{method:'POST',credentials:'omit',redirect:'error',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({...s,cells}),signal:controller.signal})
      if(!r.ok||r.headers.get('content-type')!=='application/octet-stream')throw Error('Unavailable')
      const buffer=await r.arrayBuffer()
      if(!flights.has(controller))return
      tiles=decodeTiles(buffer,s,cells)
      bytes+=buffer.byteLength;received+=tiles.length
    }catch{
      if(!flights.has(controller))return
      offlineUntil=Date.now()+5000
      tiles=cells.filter(c=>wanted.has(c.join())).map(([x,z])=>getTile(s,x,z))
      fallback+=tiles.length
    }finally{clearTimeout(timeout);flights.delete(controller)}
    for(const tile of tiles)mount(tile)
    pump()
  }
  function pump(){
    if(!spec||disposed||flights.size>=2)return
    const pending=new Set([...flights.values()].flat().map(c=>c.join()))
    const missing=Array.from(wanted).filter(([k])=>!active.has(k)&&!pending.has(k)).map(([,c])=>c)
    if(!missing.length)return
    const now=Date.now()
    if(now-windowStart>=1000){windowStart=now;used=0}
    if(now<offlineUntil){
      for(const [x,z] of missing.splice(0,3)){fallback++;mount(getTile(spec,x,z))}
    }else{
      while(used<8&&flights.size<2&&missing.length){
        used++
        void fetchBatch(spec,missing.splice(0,batchSize))
      }
    }
    if(missing.length&&!timer&&flights.size<2)timer=setTimeout(()=>{timer=undefined;pump()},now<offlineUntil?16:Math.max(1,1000-(now-windowStart)))
  }
  function update(next:WorldSpec,x:number,z:number){
    if(disposed||!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>1e6||Math.abs(z)>1e6)return
    const col=Math.floor(x/64),row=Math.floor(z/64)
    const reset=!spec||spec.seed!==next.seed||spec.amplitude!==next.amplitude||spec.biome!==next.biome
    if(!reset&&col===lastX&&row===lastZ)return
    spec={seed:next.seed,amplitude:next.amplitude,biome:next.biome};lastX=col;lastZ=row
    wanted.clear()
    if(reset){cancel();cache.clear()}
    for(let ring=0;ring<=radius;ring++){
      for(let i=-ring;i<=ring;i++)for(let j=-ring;j<=ring;j++){
        if(Math.max(Math.abs(i),Math.abs(j))!==ring)continue
        const c:Cell=[col+i,row+j]
        wanted.set(c.join(),c)
      }
    }
    for(const key of active)if(reset||!wanted.has(key)){active.delete(key);onRemove(key)}
    cancel()
    for(const k of wanted.keys()){
      if(active.has(k))continue
      const tile=cache.get(k)
      if(tile){hits++;mount(tile)}
    }
    // The centre is always playable even before the first packet arrives.
    if(!active.has(col+','+row))mount(getTile(spec,col,row))
    pump()
  }
  function dispose(){
    disposed=true
    clearTimeout(timer)
    wanted.clear();cancel()
    for(const k of active)onRemove(k)
    cache.clear();active.clear()
  }
  return {update,stats,dispose}
}
