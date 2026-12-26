// Only accessible through the site's private BLENDER binding. Never proxy a
// caller's URL, headers or paths directly to the container.
import {blenderJobBytes,validBlenderJob} from '../../src/studio3d/blenderJob'

import {fieldContent,fieldLimit} from '../../src/studio3d/blender/field'
type Port={fetch:(url:string,init:RequestInit)=>Promise<Response>}
type Context={
  container?:{
    running:boolean
    start:(options:{enableInternet:boolean;env:Record<string,string>})=>void
    setInactivityTimeout?:(ms:number)=>Promise<void>
    getTcpPort:(port:number)=>Port
    destroy:()=>Promise<void>
  }
  storage:{
    get:(key:string)=>Promise<string|undefined>
    put:(key:string,value:string)=>Promise<void>
    setAlarm:(timestamp:number)=>Promise<void>
  }
}
type Env={ROOM:{getByName:(name:string)=>{fetch:(request:Request)=>Promise<Response>}}}
const empty=(status:number,stage='validation')=>{
  console.warn('Blender service',status,stage)
  return new Response(null,{status,headers:{'X-Blender-Step':stage}})
}
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))
const url='http://container'

export class BlenderRoom {
  private busy=false
  constructor(private ctx:Context){}
  async alarm(){
    if(this.ctx.container?.running)await this.ctx.container.destroy()
  }
  async fetch(request:Request){
    if(this.busy)return empty(429)
    this.busy=true
    let step='validation'
    try{
      const format=request.headers.get('X-Blender-Format')
      const map=format==='field'
      if(!map&&format!=='glb'&&format!=='blend')return empty(400)
      const body=await request.arrayBuffer()
      if(body.byteLength>(map?fieldLimit:blenderJobBytes))return empty(413)
      if(map){
        const b=new Uint8Array(body)
        if(b.length<18||b[0]!==31||b[1]!==139)return empty(400)
      }else try{if(!validBlenderJob(JSON.parse(new TextDecoder().decode(body))))return empty(400)}catch{return empty(400)}
      const {container,storage}=this.ctx
      if(!container)return empty(503,'binding')
      // Per-room random credential survives a DO eviction. It only crosses
      // the private port and never reaches the Blender subprocess or client.
      let token=await storage.get('token')
      if(!token){
        token=crypto.randomUUID()+crypto.randomUUID()
        await storage.put('token',token)
      }
      step='starting container'
      if(!container.running)container.start({enableInternet:false,env:{BLENDER_TOKEN:token}})
      // Avoid keeping CPUs alive between creators' editing sessions. An alarm
      // also bounds a failed cold start on runtimes lacking native idle timers.
      await storage.setAlarm(Date.now()+(map?160000:120000))
      await container.setInactivityTimeout?.(map?135000:90000)
      step='opening port'
      const port=container.getTcpPort(8576)
      const headers={Authorization:'Bearer '+token}
      const deadline=Date.now()+30000
      while(Date.now()<deadline&&container.running){
        try{
          const ready=await port.fetch(url+'/ready',{method:'GET',headers,signal:AbortSignal.timeout(1800)})
          if(ready.status===204){
            // Readiness probes can retry. Never submit the job twice.
            break
          }
          await ready.body?.cancel()
          if(ready.status===401)return empty(503,'credentials')
        }catch{ /* port is still opening */ }
        await pause(450)
      }
      if(Date.now()>=deadline||!container.running){
        console.warn('Blender service readiness timeout',container.running)
        return empty(503,'readiness')
      }
      step='export'
      const result=await port.fetch(url+'/export',{method:'POST',redirect:'manual',body,
        headers:{...headers,'Content-Type':map?fieldContent:'application/json','X-Blender-Format':format},
        signal:AbortSignal.timeout(map?99000:50000)})
      console.log('Blender service response',format,result.status,result.headers.get('x-blender-failure'))
      return result
    }catch(e){
      console.warn('Blender service failure',step,e instanceof Error?e.name:'unknown')
      return empty(503,step)
    }
    finally{this.busy=false}
  }
}
export default {
  async fetch(req:Request,env:Env){
    const path=new URL(req.url)
    if(path.pathname!=='/export'||path.search||req.method!=='POST')return empty(404)
    const map=req.headers.get('X-Blender-Format')==='field'
    if(req.headers.get('content-type')!==(map?fieldContent:'application/json'))return empty(415)
    if(Number(req.headers.get('content-length'))>(map?fieldLimit:blenderJobBytes))return empty(413)
    try{
      const response=await env.ROOM.getByName('studio').fetch(req)
      console.log('Blender service room',response.status)
      return response
    }catch(e){
      console.warn('Blender service room error',e instanceof Error?e.name:'unknown')
      return empty(503,'room')
    }
  },
}
