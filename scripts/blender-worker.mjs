// Private CPU worker. Run behind a TLS proxy as an unprivileged, egress-denied
// process. No external npm dependencies. See docs/blender.md.
import {spawn} from 'node:child_process'
import {gzipSync} from 'node:zlib'
import {decodeField,fieldBytes} from './field-job.mjs'
import {timingSafeEqual} from 'node:crypto'
import {createServer} from 'node:http'
import {mkdtemp,readFile,rm,stat,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {basename,dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const script=fileURLToPath(new URL('../src/studio3d/blender/build_scene.py',import.meta.url))
const fieldScript=fileURLToPath(new URL('../src/studio3d/blender/build_field.py',import.meta.url))
const maxBytes=28*1024
// Never persist raw Blender logs. They can contain paths, scene data and user
// object names. Keep only bounded, allowlisted diagnostics for the private DO.
export function blenderFailure(text,signal,code,killed){
  if(killed)return 'timeout'
  if(['ENOENT','EACCES','EAGAIN','ENOMEM','ENOEXEC','ENOSPC'].includes(code))return code
  if(['SIGKILL','SIGSEGV','SIGBUS','SIGILL','SIGABRT','SIGTERM'].includes(signal))return signal
  const lib=text.match(/error while loading shared libraries: (lib[A-Za-z0-9_.+-]{1,45}\.so(?:\.\d+)*):/)
  if(lib)return 'missing-'+lib[1]
  if(/Permission denied|Operation not permitted/.test(text))return 'permissions'
  if(/No space left on device/.test(text))return 'disk'
  if(/cannot allocate memory|out of memory|std::bad_alloc/i.test(text))return 'memory'
  if(/does not support|requires.*SSE|unsupported CPU/i.test(text))return 'cpu'
  if(/No such file or directory/.test(text))return 'file-not-found'
  if(/No module named|ImportError|ModuleNotFoundError/.test(text))return 'python-module'
  if(/Invalid scene data/.test(text))return 'invalid-job'
  if(/export_scene|gltf/.test(text))return 'gltf'
  if(/Traceback/.test(text))return 'python'
  return Number.isInteger(code)?'exit-'+code:'unknown'
}
function diagnostic(reason){
  const error=Error('Conversion failed')
  error.diagnostic=reason
  return error
}
async function invoke(blender,dir,argv,timeout){
  const env={HOME:dir,TEMP:dir,TMP:dir,TMPDIR:dir,BLENDER_USER_CONFIG:dir,
    BLENDER_USER_SCRIPTS:dir,BLENDER_USER_DATAFILES:dir,OMP_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'1'}
  for(const key of ['SystemRoot','WINDIR','PATH','ProgramFiles','LANG','LD_LIBRARY_PATH'])
    if(process.env[key])env[key]=process.env[key]
  await new Promise((yes,no)=>{
    const child=spawn(blender,['--background','--factory-startup','--disable-autoexec','-t','2',
      '--python-exit-code','1',...argv],{
      cwd:dir,windowsHide:true,env,timeout,killSignal:'SIGKILL',stdio:['ignore','pipe','pipe']})
    let text=''
    const collect=buf=>{text=(text+buf.toString()).slice(-8192)}
    child.stdout.on('data',collect)
    child.stderr.on('data',collect)
    child.once('error',e=>no(diagnostic(blenderFailure('',null,e.code,false))))
    child.once('close',(code,signal)=>code===0?yes():no(diagnostic(blenderFailure(text,signal,code,child.killed))))
  })
}
export async function preflight(blender=process.env.BLENDER_BIN||'blender'){
  const dir=await mkdtemp(join(tmpdir(),'jotcade-blender-'))
  try{
    await stat(script)
    await invoke(blender,dir,['--python-expr',
      'import bpy, bmesh; assert bpy.app.version[:2] == (4, 2); assert bpy.ops.export_scene.gltf.get_rna_type()'],15000)
  }finally{
    if(dirname(resolve(dir))===resolve(tmpdir())&&basename(dir).startsWith('jotcade-blender-'))
      await rm(dir,{recursive:true,force:true,maxRetries:2})
  }
}
export async function processBlenderJob(input,blender=process.env.BLENDER_BIN||'blender',format='glb'){
  const map=format==='field'
  if(!input.length||input.length>(map?54*1024*1024:maxBytes))throw Error('Invalid scene size')
  if(!map&&format!=='glb'&&format!=='blend')throw Error('Unsupported format')
  const dir=await mkdtemp(join(tmpdir(),'jotcade-blender-'))
  try {
    await writeFile(join(dir,'job.json'),input,{mode:0o600})
    if(map){
      await invoke(blender,dir,['--python',fieldScript],92000)
      const output=join(dir,'Jotcade.blend')
      const info=await stat(output)
      if(!info.isFile()||info.size<28||info.size>96*1024*1024)throw diagnostic('output-size')
      const data=await readFile(output)
      if(!/^BLENDER-v4\d\d/.test(data.toString('ascii',0,12)))throw diagnostic('blend-header')
      return gzipSync(data,{level:1})
    }
    await invoke(blender,dir,['--python',script,'--','--'+format+'-only'],45000)
    const path=join(dir,'Jotcade.'+format)
    const info=await stat(path)
    if(!info.isFile()||info.size<28||info.size>(format==='blend'?16:4)*1024*1024)throw diagnostic('output-size')
    const glb=await readFile(path)
    if(format==='blend'){
      if(!/^BLENDER-v4\d\d/.test(glb.toString('ascii',0,12)))throw diagnostic('blend-header')
      return glb
    }
    if(glb.toString('ascii',0,4)!=='glTF'||glb.readUInt32LE(4)!==2||glb.readUInt32LE(8)!==glb.length)throw diagnostic('glb-header')
    return glb
  } finally {
    if(dirname(resolve(dir))===resolve(tmpdir())&&basename(dir).startsWith('jotcade-blender-'))
      await rm(dir,{recursive:true,force:true,maxRetries:2})
  }
}

export function blenderServer(token,run=processBlenderJob) {
  if(!token||!/^[A-Za-z0-9._~-]{32,256}$/.test(token))throw Error('Configure a long random BLENDER_TOKEN')
  const expected=Buffer.from('Bearer '+token)
  let busy=false,starts=[]
  const server=createServer(async(req,res)=>{
    const format=req.headers['x-blender-format']??'glb'
    const map=format==='field',limit=map?fieldBytes:maxBytes
    const finish=(status,data)=>{res.writeHead(status,{'Cache-Control':'no-store',
      'Content-Type':status!==200?'text/plain':map?'application/x-jotcade-blend+gzip':format==='blend'?'application/x-blender':'model/gltf-binary'});res.end(data)}
    const got=Buffer.from(req.headers.authorization||'')
    if(got.length!==expected.length||!timingSafeEqual(expected,got))return finish(401)
    if(req.url==='/ready'&&req.method==='GET')return finish(204)
    if(req.url!=='/export'||req.method!=='POST')return finish(404)
    if(!map&&format!=='glb'&&format!=='blend')return finish(400)
    if(req.headers['content-type']!==(map?'application/x-jotcade-field+gzip':'application/json'))return finish(415)
    if(Number(req.headers['content-length'])>limit)return finish(413)
    const chunks=[]
    let size=0
    try {
      for await(const chunk of req){
        if((size+=chunk.length)>limit)return finish(413)
        chunks.push(chunk)
      }
    }catch{return finish(400)}
    if(!size)return finish(400)
    starts=starts.filter(time=>Date.now()-time<60000)
    if(busy||starts.length>=10)return finish(429)
    let input=Buffer.concat(chunks)
    try {
      if(map)input=decodeField(input)
      else{
        const job=JSON.parse(input)
        if(job?.version!==1||!Array.isArray(job.scene?.nodes)||job.scene.nodes.length>64)return finish(400)
      }
    }catch{return finish(400)}
    starts.push(Date.now())
    busy=true
    try { finish(200,await run(input,undefined,format)) }
    catch(e) {
      const reason=e?.diagnostic??blenderFailure('',null,e?.code,false)
      if(process.env.BLENDER_CONTAINER==='1'){
        console.warn('Blender conversion failed',reason)
        res.setHeader('X-Blender-Failure',reason)
      }
      finish(422)
    }
    finally { busy=false }
  })
  server.requestTimeout=40000
  server.headersTimeout=10000
  return server
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.env.BLENDER_CONTAINER==='1'){
    try{await preflight();console.log('Blender 4.2 preflight OK')}
    catch(e){console.warn('Blender preflight failed',e?.diagnostic??blenderFailure('',null,e?.code,false))}
  }
  const server=blenderServer(process.env.BLENDER_TOKEN)
  const port=Number(process.env.PORT||8576)
  const host=process.env.BLENDER_CONTAINER==='1'?'0.0.0.0':'127.0.0.1'
  server.listen(port,host,()=>console.log('Blender worker ready on port '+port))
}
