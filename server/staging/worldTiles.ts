import {encodeTiles} from '../../src/creative/free/tileCodec'

// No player, game or save data crosses this endpoint. Shared games work for guests.
export async function worldTiles(req:Request){
  if(req.headers.get('content-type')!=='application/json'||!req.body)return new Response(null,{status:415})
  const reader=req.body.getReader()
  const raw=new Uint8Array(512)
  let used=0
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      if(used+value.length>raw.length){
        await reader.cancel()
        return new Response(null,{status:413})
      }
      raw.set(value,used);used+=value.length
    }
    const bytes=encodeTiles(JSON.parse(new TextDecoder().decode(raw.subarray(0,used))))
    return new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}})
  }catch{return new Response(null,{status:400})}
}
