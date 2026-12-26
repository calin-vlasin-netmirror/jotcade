import {expect,test,vi} from 'vitest'
import {deployment} from './deployment'
import site from './site'
import ai from './ai'

const origin='https://staging.jotcade.com'
function descriptor(id:string) {
  return {
    CF_VERSION_METADATA:{id,timestamp:'2026-12-24T01:02:03.456Z'},
    JOTCADE_DEPLOYMENT:Buffer.from(JSON.stringify({
      ref:crypto.randomUUID(),date:'2026-12-24T00:55:00.000Z',notes:['New level controls.','<img>',42],
      buildTime:'2026-12-24 00:54:00',areas:{Studio:'a'.repeat(64),Secret:'invalid'},
    })).toString('base64'),
  }
}

test('release metadata is bounded and attached to the revision actually running',()=>{
  const id=crypto.randomUUID(),env=descriptor(id)
  expect(deployment(env,'site')).toEqual({
    target:'site',id,ref:expect.any(String),date:env.CF_VERSION_METADATA.timestamp,
    buildTime:'2026-12-24 00:54:00',areas:{Studio:'a'.repeat(64)},notes:['New level controls.'],
  })
  expect(deployment(env,'ai')?.buildTime).toBeUndefined()
  expect(deployment({},'site')).toBeNull()
  expect(deployment({...env,JOTCADE_DEPLOYMENT:'*'},'ai')).toMatchObject({id,notes:[],areas:{}})
})

test('a guest can only read release notes, without credentials or generative requests crossing services',async()=>{
  const siteId=crypto.randomUUID(),aiId=crypto.randomUUID()
  const quota=vi.fn(()=>{throw Error('Unexpected usage reservation')})
  const generator=vi.fn(async (request:Request)=>{
    expect(request.url).toBe('https://ai.internal/internal/deployment')
    expect(request.headers.has('cookie')).toBe(false)
    return ai.fetch(request,{...descriptor(aiId),PREVIEW_QUOTA:{getByName:quota}})
  })
  const store=vi.fn(async (request:Request)=>{
    expect(request.url).toBe('https://studio.internal/internal/app-releases')
    expect(request.headers.has('cookie')).toBe(false)
    const {active}=await request.json()
    expect(active.map((d:{id:string})=>d.id)).toEqual([siteId,aiId])
    return Response.json({releases:[]})
  })
  const env={...descriptor(siteId),GENERATOR:{fetch:generator},ASSETS:{fetch:vi.fn()},
    STUDIO:{getByName:()=>({fetch:store})}}
  const path=origin+'/api/app-releases'
  const view=await site.fetch(new Request(path,{headers:{cookie:'session=private'}}),env)
  expect(view.status).toBe(200)
  expect(view.headers.get('cache-control')).toContain('no-store')
  expect(await view.json()).toEqual({releases:[]})
  for(const url of [path,origin+'/internal/app-releases']){
    const attempt=await site.fetch(new Request(url,{method:'POST',headers:{origin},body:'{}'}),env)
    expect(attempt.ok).toBe(false)
  }
  expect(store).toHaveBeenCalledTimes(1)
  expect(generator).toHaveBeenCalledTimes(1)
  expect(quota).not.toHaveBeenCalled()
})

test('site releases are available during generator downtime',async()=>{
  const env={...descriptor(crypto.randomUUID()),GENERATOR:{fetch:vi.fn().mockRejectedValue(Error('offline'))},
    ASSETS:{fetch:vi.fn()},STUDIO:{getByName:()=>({fetch:async (req:Request)=>{
      const {active}=await req.json()
      return Response.json({targets:active.map((d:{target:string})=>d.target)})
    }})}}
  const res=await site.fetch(new Request(origin+'/api/app-releases'),env)
  expect(await res.json()).toEqual({targets:['site']})
})
