import {describe,it,expect,vi,afterEach} from 'vitest'
import {defaultScene,newNode} from '../../src/studio3d/scene'
import {blenderJobBytes,blenderMeshBytes,exportedNodes,validBlenderJob,type BlenderJob} from '../../src/studio3d/blenderJob'
import {blenderRoute} from './blender'

const hero={...newNode('hero','pilot'),motion:'walk' as const}
const tree={...newNode('tree','pine'),parent:'pilot'}
const scene={...defaultScene(),nodes:[hero,tree,newNode('road','track')]}
const job:BlenderJob={version:1,scene,selected:'pilot',quality:'mobile',animate:true}
const origin='https://test.example'
const env={BLENDER_URL:'https://processing.example/export',BLENDER_TOKEN:'x'.repeat(48)}
const who=async()=>Response.json({username:'creator'})
const req=(data:unknown,forOrigin=origin)=>new Request(origin+'/api/blender',{method:'POST',headers:{
  Origin:forOrigin,Cookie:'session=test','Content-Type':'application/json'},body:JSON.stringify(data)})
const fakeMesh=()=>{
  const header=new Uint8Array(28)
  const view=new DataView(header.buffer)
  view.setUint32(0,0x46546c67,true)
  view.setUint32(4,2,true)
  view.setUint32(8,28,true)
  return new Response(header,{headers:{'Content-Type':'model/gltf-binary'}})
}

afterEach(()=>vi.unstubAllGlobals())

describe('Blender scene export',()=>{
  it('selects a visible subtree and enforces fixed, finite declarative scene data',()=>{
    expect(validBlenderJob(job)).toBe(true)
    expect(exportedNodes(job)).toEqual([hero,tree])
    expect(validBlenderJob({...job,selected:'missing'})).toBe(false)
    expect(validBlenderJob({...job,scene:{...scene,nodes:[{...hero,hidden:true},tree]}})).toBe(false)
    expect(validBlenderJob({...job,scene:{...scene,nodes:[{...hero,model:{uri:'https://test.example'}}]}})).toBe(false)
    expect(validBlenderJob({...job,scene:{...scene,nodes:[{...hero,rx:NaN}]}})).toBe(false)
    expect(validBlenderJob({...job,scene:{...scene,nodes:[{...hero,parent:tree.id},tree]}})).toBe(false)
    expect(validBlenderJob({...job,scene:{...scene,nodes:[{...hero,kind:'group'}]}})).toBe(false)
    expect(validBlenderJob({...job,selected:'',scene:{...scene,nodes:[]}})).toBe(false)
  })
  it('requires a creator and protects origin, token, payload size and service address',async()=>{
    const remote=vi.fn()
    vi.stubGlobal('fetch',remote)
    expect((await blenderRoute(req(job),env,async()=>Response.json({username:null}))).status).toBe(401)
    expect((await blenderRoute(req(job,'https://wrong.example'),env,who)).status).toBe(403)
    expect((await blenderRoute(req(job),{},who)).status).toBe(503)
    expect((await blenderRoute(req('x'.repeat(blenderJobBytes)),env,who)).status).toBe(413)
    for(const data of [{...job,source:'unsafe'}, {...job,selected:{url:origin}}, {...job,animate:1}])
      expect((await blenderRoute(req(data),env,who)).status).toBe(400)
    for(const url of ['http://processing.example/export','https://processing.example/export?token=x']){
      const res=await blenderRoute(new Request(origin+'/api/blender'),{...env,BLENDER_URL:url},who)
      expect(await res.json()).toEqual({configured:false})
    }
    expect(remote).not.toHaveBeenCalled()
  })
  it('sends no browser credentials to the processor and returns a GLB attachment',async()=>{
    const remote=vi.fn(async(_url:URL,_init:RequestInit)=>fakeMesh())
    vi.stubGlobal('fetch',remote)
    const status=await blenderRoute(new Request(origin+'/api/blender'),env,who)
    expect(await status.json()).toEqual({configured:true})
    const result=await blenderRoute(req(job),env,who)
    expect(result.status).toBe(200)
    expect(result.headers.get('Content-Disposition')).toContain('Jotcade.glb')
    expect(result.headers.get('Cache-Control')).toBe('no-store')
    expect(result.headers.has('Authorization')).toBe(false)
    const [url,init]=remote.mock.calls[0]
    expect(String(url)).toBe(env.BLENDER_URL)
    expect(init.redirect).toBe('manual')
    expect(init.headers).toEqual({'Content-Type':'application/json',Authorization:'Bearer '+env.BLENDER_TOKEN})
    expect(JSON.parse(String(init.body))).toEqual(job)
  })
  it('reports unavailable renderers without disclosing processing logs, and rejects malformed files',async()=>{
    for(const bad of [
      Response.json({error:'private diagnostics'},{status:500}),
      new Response('private diagnostics',{headers:{'Content-Type':'model/gltf-binary'}}),
      new Response('x',{headers:{'Content-Type':'model/gltf-binary','Content-Length':String(blenderMeshBytes+1)}}),
    ]){
      vi.stubGlobal('fetch',async()=>bad)
      const result=await blenderRoute(req(job),env,who)
      expect(result.status).toBe(502)
      expect(await result.text()).not.toContain('private')
    }
  })
})
