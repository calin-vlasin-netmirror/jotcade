import {describe,expect,it,vi} from 'vitest'
import {gzipSync} from 'node:zlib'
import {fieldContent,fieldLimit,fieldResponse} from '../../src/studio3d/blender/field'
import worker,{BlenderRoom} from '../../cloud/blender/worker'
import {frostSpec} from '../../src/arena/frostveil/spec'
import {mapObjects} from '../../src/arena/mapEdit'
import {defaultScene,newNode,validStudioScene} from '../../src/studio3d/scene'
import {mapExports} from '../../src/studio3d/blender/mapScene'
import {blenderRoute} from './blender'

const origin='https://test.example'
const session=async()=>Response.json({username:'creator'})
const job={version:1,scene:{...defaultScene(),nodes:[newNode('hero','pilot')]},animate:true,quality:'studio',selected:''}
const post=(format='blend',data:unknown=job)=>new Request(origin+'/api/blender',{method:'POST',headers:{
  'Origin':origin,'Content-Type':'application/json','Cookie':'private','Authorization':'Basic test','X-Blender-Format':format
},body:JSON.stringify(data)})
const native=()=>new Response('BLENDER-v402'+'x'.repeat(160),{headers:{'Content-Type':'application/x-blender'}})
function fakeRoom(){
  const fetch=vi.fn(async (url:string,init:RequestInit)=>{
    expect(new Headers(init.headers).get('Cookie')).toBeNull()
    return url.endsWith('/ready')?new Response(null,{status:204}):native()
  })
  const container={running:false,start:vi.fn(()=>{container.running=true}),destroy:vi.fn(async()=>{container.running=false}),
    getTcpPort:vi.fn(()=>({fetch})),setInactivityTimeout:vi.fn(async()=>{})}
  const storage={get:vi.fn(async()=>undefined),put:vi.fn(async()=>{}),setAlarm:vi.fn(async(_timestamp:number)=>{})}
  const room=new BlenderRoom({container,storage})
  const env={ROOM:{getByName:vi.fn(()=>room)}}
  const binding={fetch:vi.fn(async(req:Request)=>worker.fetch(req,env))}
  return {room,container,storage,env,binding,fetch}
}

describe('private full map relay',()=>{
  // The relay checks the envelope only. The isolated converter checks its content.
  const payload=gzipSync('{"version":2}')
  function send(data:Uint8Array=payload,headers:Record<string,string>={},path='/api/blender'){
    return new Request(origin+path,{method:'POST',body:Uint8Array.from(data),headers:{
      Origin:origin,Cookie:'private',Authorization:'Basic test','X-Blender-Format':'field',
      'Content-Type':fieldContent,...headers,
    }})
  }
  it('streams the compressed response unchanged and never forwards visitor or container credentials',async()=>{
    const {binding,container,fetch,storage}=fakeRoom()
    const result=gzipSync('BLENDER-v402'+'x'.repeat(256))
    fetch.mockResolvedValueOnce(new Response(null,{status:204}))
      .mockResolvedValueOnce(new Response(result,{headers:{'Content-Type':fieldResponse,'Set-Cookie':'secret','X-Private':'secret'}}))
    const started=Date.now()
    const out=await blenderRoute(send(),{BLENDER:binding},session)
    expect(out.status).toBe(200)
    expect(out.headers.get('Content-Type')).toBe(fieldResponse)
    expect(out.headers.get('Cache-Control')).toBe('no-store')
    expect(out.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(out.headers.has('Set-Cookie')).toBe(false)
    expect(out.headers.has('X-Private')).toBe(false)
    expect(Buffer.from(await out.arrayBuffer())).toEqual(result)
    const [req]=binding.fetch.mock.calls[0]
    expect(req.url).toBe('https://blender.internal/export')
    expect(req.redirect).toBe('manual')
    for(const header of ['Cookie','Origin','Authorization'])expect(req.headers.has(header)).toBe(false)
    expect(container.start).toHaveBeenCalledWith({enableInternet:false,env:{BLENDER_TOKEN:expect.any(String)}})
    expect(container.setInactivityTimeout).toHaveBeenCalledWith(135000)
    expect(storage.setAlarm).toHaveBeenCalledWith(expect.any(Number))
    expect(storage.setAlarm.mock.calls[0][0]).toBeGreaterThanOrEqual(started+160000)
    expect(fetch).toHaveBeenCalledTimes(2)
    const [url,init]=fetch.mock.calls[1]
    expect(url).toBe('http://container/export')
    expect(init.redirect).toBe('manual')
    expect(Buffer.from(init.body as ArrayBuffer)).toEqual(payload)
    const headers=new Headers(init.headers)
    expect(headers.get('Authorization')).toMatch(/^Bearer [a-f0-9-]{72}$/)
    expect(headers.get('Content-Type')).toBe(fieldContent)
    expect(headers.get('X-Blender-Format')).toBe('field')
  })
  it('rejects untrusted callers, wrong envelope, bad gzip signature and oversized bodies before conversion',async()=>{
    const {binding,container}=fakeRoom(),config={BLENDER:binding}
    expect((await blenderRoute(send(),config,async()=>Response.json({}))).status).toBe(401)
    expect((await blenderRoute(send(payload,{Origin:'https://other.example'}),config,session)).status).toBe(403)
    expect((await blenderRoute(send(),{BLENDER_URL:origin+'/export',BLENDER_TOKEN:'a'.repeat(48)},session)).status).toBe(400)
    const wrong={'Content-Type':'application/x-blender'},large={'Content-Length':String(fieldLimit+1)}
    expect((await blenderRoute(send(payload,wrong),config,session)).status).toBe(415)
    expect((await blenderRoute(send(payload,large),config,session)).status).toBe(400)
    for(const bad of [payload.subarray(0,12),Buffer.from('BLENDER-v402'+'x'.repeat(64))])
      expect((await blenderRoute(send(bad),config,session)).status).toBe(400)
    expect(binding.fetch).not.toHaveBeenCalled()
    expect((await binding.fetch(send(payload,wrong,'/export'))).status).toBe(415)
    expect((await binding.fetch(send(payload,large,'/export'))).status).toBe(413)
    expect((await binding.fetch(send(new Uint8Array(24),{},'/export'))).status).toBe(400)
    expect(container.start).not.toHaveBeenCalled()
  })
  it('sanitizes converter errors and refuses redirects, empty results or a raw native file',async()=>{
    const {binding}=fakeRoom()
    for(const [status,expected] of [[400,400],[413,413],[422,422],[429,429],[503,502],[302,502],[200,502]]){
      binding.fetch.mockResolvedValueOnce(new Response('private diagnostics',{status,headers:{'Content-Type':'application/x-blender'}}))
      const out=await blenderRoute(send(),{BLENDER:binding},session)
      expect(out.status).toBe(expected)
      expect(await out.text()).not.toContain('private')
    }
    binding.fetch.mockResolvedValueOnce(new Response(null,{headers:{'Content-Type':fieldResponse}}))
    expect((await blenderRoute(send(),{BLENDER:binding},session)).status).toBe(502)
    binding.fetch.mockRejectedValueOnce(Error('offline'))
    expect((await blenderRoute(send(),{BLENDER:binding},session)).status).toBe(502)
  })
})

describe('private cloud Blender service',()=>{
  it('keeps every object on the Frostveil map and uses the new authored positions',()=>{
    const spec={...frostSpec,mapEdits:{'core-0':{x:100,y:920}}}
    const layers={...defaultScene(),nodes:[newNode('tree','private_layer')]}
    const pages=mapExports(spec,layers)
    expect(pages.every(validStudioScene)).toBe(true)
    const nodes=pages.flatMap(p=>p.nodes)
    expect(nodes.some(n=>n.id==='private_layer')).toBe(false)
    expect(nodes.find(n=>n.id==='core_0')).toMatchObject({x:-20,z:21})
    expect(nodes.filter(n=>n.kind==='tower')).toHaveLength(8)
    expect(nodes.filter(n=>n.id.startsWith('lane_'))).toHaveLength(12)
    for(const item of mapObjects(spec).filter(i=>i.kind!=='waypoint')){
      expect(nodes.find(n=>n.id===item.id.replaceAll('-','_'))?.name).toBe(item.label)
    }
    expect(new Set(nodes.map(n=>n.id)).size).toBe(nodes.length)
  })
  it('sends only the validated export to one private, offline container and bounds its lifetime',async()=>{
    const {room,container,storage,env,binding,fetch}=fakeRoom()
    const config={BLENDER:binding}
    const status=await blenderRoute(new Request(origin+'/api/blender'),config,session)
    expect(await status.json()).toEqual({configured:true,native:true})
    expect(container.start).not.toHaveBeenCalled()
    const out=await blenderRoute(post(),config,session)
    expect(out.status).toBe(200)
    expect(out.headers.get('Content-Type')).toBe('application/x-blender')
    expect(out.headers.get('Content-Disposition')).toContain('Jotcade.blend')
    expect(binding.fetch.mock.calls[0][0].headers.has('Authorization')).toBe(false)
    expect(env.ROOM.getByName).toHaveBeenCalledWith('studio')
    expect(container.start).toHaveBeenCalledWith({enableInternet:false,env:{BLENDER_TOKEN:expect.stringMatching(/^[a-f0-9-]{72}$/)}})
    expect(container.getTcpPort).toHaveBeenCalledWith(8576)
    expect(container.setInactivityTimeout).toHaveBeenCalledWith(90000)
    expect(storage.setAlarm).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledTimes(2)
    const [url,request]=fetch.mock.calls[1]
    expect(url).toBe('http://container/export')
    expect(await new Response(request.body).json()).toEqual(job)
    const headers=new Headers(request.headers)
    expect(headers.get('Authorization')).toMatch(/^Bearer [a-f0-9-]{72}$/)
    expect(headers.get('X-Blender-Format')).toBe('blend')
    await room.alarm()
    expect(container.destroy).toHaveBeenCalled()
  })
  it('refuses forged jobs, bad paths, output types and malformed native files',async()=>{
    const {binding,container}=fakeRoom()
    const config={BLENDER:binding}
    expect((await blenderRoute(post('exe'),config,session)).status).toBe(400)
    expect((await blenderRoute(post('blend',{...job,script:'bad'}),config,session)).status).toBe(400)
    expect(binding.fetch).not.toHaveBeenCalled()
    expect((await binding.fetch(post())).status).toBe(404)
    expect((await binding.fetch(new Request(origin+'/export',post('blend',{...job,script:'bad'})))).status).toBe(400)
    expect(container.start).not.toHaveBeenCalled()
    binding.fetch.mockResolvedValueOnce(new Response('invalid'.repeat(100),{headers:{'Content-Type':'application/x-blender'}}))
    expect((await blenderRoute(post(),config,session)).status).toBe(502)
    binding.fetch.mockResolvedValueOnce(native())
    expect((await blenderRoute(post('glb'),config,session)).status).toBe(502)
    binding.fetch.mockResolvedValueOnce(new Response(null,{status:429}))
    expect((await blenderRoute(post(),config,session)).status).toBe(429)
  })
  it('serializes conversions and never retries a submitted export',async()=>{
    const {room,fetch}=fakeRoom()
    const a=room.fetch(post()),b=room.fetch(post())
    expect((await b).status).toBe(429)
    expect((await a).status).toBe(200)
    fetch.mockResolvedValueOnce(new Response(null,{status:204})).mockRejectedValueOnce(Error('offline'))
    expect((await room.fetch(post())).status).toBe(503)
    expect(fetch.mock.calls.filter(([u])=>u.endsWith('/export'))).toHaveLength(2)
  })
})
