// Profile the real encoder, decoder and moving window without network jitter.
// Virtual time controls only the request limiter. Durations are real CPU wall times.
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
const code=buildSync({write:false,bundle:true,format:'esm',stdin:{resolveDir:process.cwd(),contents:`
  export {createWorldStream} from './src/creative/free/worldStream'
  export {encodeTiles,decodeTiles} from './src/creative/free/tileCodec'
  export {worldHeight} from './src/creative/free/worldTiles'
`}})
const {createWorldStream,encodeTiles,decodeTiles,worldHeight}=await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].contents).toString('base64'))
const p95=durations=>+durations.sort((a,b)=>a-b)[Math.ceil(.95*durations.length)-1].toFixed(3)
const enc=[],dec=[],heights=[],spec={seed:105841,amplitude:33,biome:'alpine'}
let checksum=0
for(let i=0;i<650;i++){
  const s={...spec,biome:['alpine','desert','islands'][i%3]}
  const cells=Array.from({length:6},(_,j)=>[i-325,j-5])
  const start=performance.now()
  const data=encodeTiles({...s,cells})
  const encoded=performance.now()
  const tiles=decodeTiles(data,s,cells)
  const decoded=performance.now()
  for(let j=0;j<256;j++)checksum+=worldHeight(s,i*64+j/4-2,i*3-j/5)
  const sampled=performance.now()
  assert.equal(tiles.length,6)
  if(i>=50){enc.push(encoded-start);dec.push(decoded-encoded);heights.push(sampled-decoded)}
}
assert(checksum>0)
console.log('CPU p95 ms',JSON.stringify({encode6:p95(enc),decode6:p95(dec),height256:p95(heights)}))
assert(p95(enc)<12&&p95(dec)<4&&p95(heights)<4)
const original=globalThis.fetch,now=Date.now
let ms=1000
try{
  Date.now=()=>ms
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,'/api/world/tiles')
    return new Response(encodeTiles(JSON.parse(options.body)),{headers:{'content-type':'application/octet-stream'}})
  }
  for(const compact of [false,true]){
    const visible=new Set(),cost=[]
    const size=compact?9:25
    let peak=0
    const stream=createWorldStream(compact,t=>{visible.add(t.key);peak=Math.max(peak,visible.size)},k=>visible.delete(k))
    for(let n=0;n<=512;n++){
      ms+=1250
      const start=performance.now()
      stream.update(spec,0,-n*64)
      while(stream.stats().pending)await new Promise(r=>setImmediate(r))
      cost.push(performance.now()-start)
      assert.equal(visible.size,size)
      assert(stream.stats().cache<=(compact?18:40))
    }
    const state=stream.stats()
    assert.equal(peak,size)
    assert.equal(state.fallback,0)
    assert.equal(state.received,size-1+512*Math.sqrt(size))
    console.log(compact?'Compact':'Desktop','32768m traversal, loopback p95 ms',p95(cost),JSON.stringify(state))
    assert(p95(cost)<15)
    stream.dispose()
    assert.equal(visible.size,0)
  }
}finally{Date.now=now;globalThis.fetch=original}
