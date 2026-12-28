import {blenderJobBytes,blenderMeshBytes,validBlenderJob} from '../../src/studio3d/blenderJob'

import {fieldContent,fieldResponse,fieldLimit} from '../../src/studio3d/blender/field'

type Config={BLENDER_URL?:string;BLENDER_TOKEN?:string;BLENDER?:{fetch:(request:Request)=>Promise<Response>}}
const fail=(status:number,error:string)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}})

function configured(env:Config){
  if(!env.BLENDER_URL||!env.BLENDER_TOKEN||!/^[a-zA-Z0-9._~-]{32,256}$/.test(env.BLENDER_TOKEN))return
  try {
    const url=new URL(env.BLENDER_URL)
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/export')
      return url
  }catch{ /* invalid configuration disables remote processing */ }
}

async function bounded(body:Request|Response,limit:number) {
  if(!body.body||Number(body.headers.get('content-length'))>limit)return
  const reader=body.body.getReader(),out=new Uint8Array(limit)
  let n=0
  try {
    while(true){
      const {value,done}=await reader.read()
      if(done)return out.subarray(0,n)
      if(value.length+n>limit){await reader.cancel();return}
      out.set(value,n)
      n+=value.length
    }
  }finally{reader.releaseLock()}
}

// Called behind the same-origin, private Studio gate. A job is pure scene data.
// No visitor-controlled URLs, Python, cookies, usernames or paths are forwarded.
export async function blenderRoute(req:Request,env:Config,session:()=>Promise<Response>) {
  if(req.method!=='GET'&&req.method!=='POST')return fail(405,'Use GET or POST.')
  if(req.method==='POST'&&req.headers.get('Origin')!==new URL(req.url).origin)return fail(403,'Invalid request origin.')
  const who=await session()
  if(who.status===429)return who
  if(!who.ok||!(await who.json() as {username?:string}).username)return fail(401,'Sign in to export.')
  const url=configured(env),cloud=env.BLENDER
  if(req.method==='GET')return Response.json(cloud?{configured:true,native:true}:{configured:!!url},{headers:{'Cache-Control':'no-store'}})
  if(!url&&!cloud)return fail(503,'Use the Blender kit for local export.')
  const format=req.headers.get('X-Blender-Format')??'glb'
  if(cloud&&format==='field'){
    if(req.headers.get('content-type')!==fieldContent)return fail(415,'Send a compressed map.')
    const body=await bounded(req,fieldLimit)
    if(!body||body.length<18||body[0]!==31||body[1]!==139)return fail(400,'Check the compressed map file.')
    try{
      // Only the isolated converter inflates scene data. Never submit a .blend
      // or other native file to the server. The browser handles return imports.
      const result=await cloud.fetch(new Request('https://blender.internal/export',{method:'POST',redirect:'manual',
        body,headers:{'Content-Type':fieldContent,'X-Blender-Format':'field'},signal:AbortSignal.timeout(130000)}))
      if(result.status===429)return fail(429,'Blender is busy. Please try again shortly.')
      if([400,413,422].includes(result.status))return fail(result.status,'Blender could not convert this map. Check the geometry or use the local kit.')
      if(result.status!==200||result.headers.get('Content-Type')!==fieldResponse||!result.body)
        return fail(502,'The map converter is unavailable. Try again or download the kit.')
      return new Response(result.body,{headers:{'Content-Type':fieldResponse,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
    }catch{return fail(502,'Blender could not finish the map. Retry or download the kit.')}
  }
  if(format!=='glb'&&(format!=='blend'||!cloud))return fail(400,'Select a supported export format.')
  if(req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return fail(415,'Send a scene as JSON.')
  const raw=await bounded(req,blenderJobBytes)
  if(!raw)return fail(413,'Export a smaller scene.')
  let json:unknown
  try{
    json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))
    if(!validBlenderJob(json))throw Error()
  }catch{return fail(400,'Select visible geometry in a valid scene.')}
  try{
    // workerd accepts manual redirects. Reject every non-2xx response below.
    const init:RequestInit={method:'POST',redirect:'manual',signal:AbortSignal.timeout(cloud?85000:55000),body:JSON.stringify(json)}
    const res=cloud?await cloud.fetch(new Request('https://blender.internal/export',{...init,
      headers:{'Content-Type':'application/json','X-Blender-Format':format}}))
      :await fetch(url!,{...init,headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.BLENDER_TOKEN}})
    if(res.status===429)return fail(429,'Blender is busy. Try again or download the kit.')
    if(cloud&&!res.ok){
      const stage=res.headers.get('X-Blender-Step')
      const step=['binding','room','starting container','opening port','readiness','credentials','validation','export'].includes(stage??'')?stage:'conversion'
      return fail(502,'Blender could not finish the export ('+step+' '+res.status+'). Try again or download the kit.')
    }
    const native=format==='blend'
    const type=native?'application/x-blender':'model/gltf-binary'
    if(!res.ok||res.headers.get('Content-Type')!==type)return fail(502,'Blender returned an unexpected file type.')
    const bytes=await bounded(res,native?16*1024*1024:blenderMeshBytes)
    if(!bytes||bytes.byteLength<28)return fail(502,'Blender returned an empty or oversized file.')
    if(native){
      if(!/^BLENDER-v4\d\d$/.test(new TextDecoder().decode(bytes.subarray(0,12))))throw Error()
    }else{
      const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
      if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||header.getUint32(8,true)!==bytes.length)throw Error()
    }
    return new Response(bytes,{headers:{'Content-Type':type,'Cache-Control':'no-store',
      'Content-Disposition':'attachment; filename="Jotcade.'+format+'"','X-Content-Type-Options':'nosniff'}})
  }catch(e){
    const reason=e instanceof Error?e.name:'Unknown'
    console.warn('Blender export failed',reason)
    return fail(502,reason==='TimeoutError'?'Blender took too long. Try exporting a smaller selection.':'Blender could not deliver this file. Try again or download the kit.')
  }
}
