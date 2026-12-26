// Exercise both real Request constructors in workerd, including the private
// service hop and the container port. No credentials, Docker or network.
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions,Response as LocalResponse} from 'miniflare'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'

const fieldType='application/x-jotcade-field+gzip'
const fieldBody=gzipSync(JSON.stringify({version:2,identity:'workerd'}))
const fieldOutput=gzipSync('BLENDER-v402'+' '.repeat(120))

const bundle=contents=>buildSync({stdin:{contents,resolveDir:process.cwd()},bundle:true,
  write:false,format:'esm',platform:'browser',target:'es2022'}).outputFiles[0].text
const site=bundle(`
  import {blenderRoute} from './server/staging/blender'
  import {defaultScene,newNode} from './src/studio3d/scene'
  export default {fetch(req,env){
    if(new URL(req.url).pathname==='/fixture')return Response.json({
      version:1,scene:{...defaultScene(),nodes:[newNode('hero','pilot'),newNode('tree','redirect')]},
      selected:'pilot',animate:true,quality:'mobile'
    })
    return blenderRoute(req,env,async()=>Response.json({username:'fixture'}))
  }}
`)
const bridge=bundle(`
  import worker,{BlenderRoom} from './cloud/blender/worker'
  export default {fetch(req,env){
    const container={
      running:false,start(){this.running=true},
      getTcpPort(port){
        if(port!==8576)throw Error('Wrong port')
        return {fetch:(url,init)=>env.PORT.fetch(new Request(url,init))}
      },
    }
    const room=new BlenderRoom({container,storage:{async get(){},async put(){},async setAlarm(){}}})
    return worker.fetch(req,{ROOM:{getByName:()=>room}})
  }}
`)
const engine=`
  export default {async fetch(req){
    if(req.headers.has('cookie')||!req.headers.get('authorization')?.startsWith('Bearer '))return new Response(null,{status:403})
    if(new URL(req.url).pathname==='/ready')return new Response(null,{status:204})
    if(req.headers.get('X-Blender-Format')==='field'){
      const bytes=new Uint8Array(await req.arrayBuffer())
      if(req.headers.get('Content-Type')!=='${fieldType}'||String(bytes)!=='${[...fieldBody]}')return new Response(null,{status:400})
      return new Response(new Uint8Array([${[...fieldOutput]}]),{headers:{'Content-Type':'application/x-jotcade-blend+gzip'}})
    }
    const job=await req.json()
    if(job.selected==='redirect')return Response.redirect('https://blocked.invalid/',307)
    if(req.headers.get('X-Blender-Format')==='blend')return new Response('BLENDER-v402'+' '.repeat(32),{headers:{'Content-Type':'application/x-blender'}})
    return new Response(new Uint32Array([0x46546c67,2,28,0,0,0,0]),{headers:{'Content-Type':'model/gltf-binary'}})
  }}
`

export async function verifyBlenderEdge(){
  let blocked=0
  const common={modules:true,compatibilityDate:'2026-03-01',
    outboundService:()=>{blocked++;return new LocalResponse(null,{status:403})}}
  const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
    {...common,name:'site',script:site,compatibilityFlags:['nodejs_compat'],serviceBindings:{BLENDER:'bridge'}},
    {...common,name:'bridge',script:bridge,serviceBindings:{PORT:'engine'}},
    {...common,name:'engine',script:engine},
  ]}))
  const origin='https://site.example'
  const post=(format,job)=>mf.dispatchFetch(origin+'/api/blender',{method:'POST',
    headers:{Origin:origin,'Content-Type':format==='field'?fieldType:'application/json','X-Blender-Format':format,Cookie:'fixture=private'},
    body:format==='field'?job:JSON.stringify(job)})
  try{
    const fixture=await (await mf.dispatchFetch(origin+'/fixture')).json()
    for(const format of ['blend','glb']){
      const response=await post(format,fixture)
      assert.equal(response.status,200)
      assert.equal(response.headers.get('Content-Disposition'),'attachment; filename="Jotcade.'+format+'"')
      assert((await response.arrayBuffer()).byteLength>=28)
    }
    assert.equal((await post('blend',{...fixture,selected:'redirect'})).status,502)
    const field=await post('field',fieldBody)
    assert.equal(field.status,200)
    assert.equal(field.headers.get('Content-Type'),'application/x-jotcade-blend+gzip')
    assert.deepEqual(Buffer.from(await field.arrayBuffer()),fieldOutput)
    assert.equal((await post('field',Buffer.alloc(20))).status,400)
    assert.equal(blocked,0)
    console.log('workerd verified GLB, native .blend and compressed map exports, including cookie isolation and refused redirects.')
  }finally{await mf.dispose()}
}
