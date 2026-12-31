import {arenaPoster,type PosterJob} from './poster'

export type PosterRequest={id:number;job:PosterJob}
export type PosterReply={id:number;picture?:Blob}
// One at a time. Two pictures at once would share the graphics memory.
let line=Promise.resolve()
self.onmessage=({data:{id,job}}:MessageEvent<PosterRequest>)=>{
  line=line.then(async()=>{
    const reply:PosterReply={id}
    try{
      const canvas=await arenaPoster(job) as unknown as OffscreenCanvas
      reply.picture=await canvas.convertToBlob({type:'image/jpeg',quality:.88})
    }catch{/* The page keeps its simple drawing. */}
    self.postMessage(reply)
  })
}
