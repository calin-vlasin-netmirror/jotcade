import type {R2Bucket} from '@cloudflare/workers-types'
import {expect,test} from 'vitest'
import {checkServices,checkpointURL} from './operations'

const store='example',origin='https://fixture.invalid'
function fixture(){
  const writes=new Map<string,string>()
  const db={at:1700000000000,bookmark:'private-marker',object:'private-object',budget:'ok',paused:false,stale:false,extra:'private-row'}
  const env={
    STUDIO:{getByName:(name:string)=>({fetch:async(r:Request)=>{
      expect(name).toBe(store)
      expect(r.url).toBe(checkpointURL)
      return Response.json(db)
    }})},
    ART_BUCKET:{put:async(k:string,v:string)=>{writes.set(k,v);return {}}} as unknown as R2Bucket,
    GENERATOR:{fetch:async(r:Request)=>{
      expect(r.url).toBe('https://ai.internal/internal/deployment')
      return Response.json({active:true})
    }},
    ASSETS:{fetch:async(r:Request)=>{expect(r.method).toBe('HEAD');return new Response(null)}},
  }
  return {env,db,writes}
}
test('scheduled probes store a rolling private bookmark index without copying studio records',async()=>{
  const {env,db,writes}=fixture()
  const result=await checkServices(env,store,origin)
  expect(result).toMatchObject({checkpoint:true,service:true,assets:true})
  expect(JSON.stringify(result)).not.toContain('private')
  expect(writes.size).toBe(2)
  expect([...writes.values()].join('')).not.toContain('private-row')
  db.at+=28*86400000
  db.bookmark='second'
  await checkServices(env,store,origin)
  expect(writes.size).toBe(2)
  expect([...writes.values()].join('')).toContain('second')
})
test('a missing AI deployment fails the check while still saving the recovery marker',async()=>{
  const {env,writes}=fixture()
  env.GENERATOR.fetch=async()=>Response.json({})
  await expect(checkServices(env,store,origin)).rejects.toThrow('dependency check failed')
  expect(JSON.parse(writes.get('ops/example/health.json')!)).toMatchObject({checkpoint:true,service:false})
})
test('a broken bookmark does not overwrite a usable checkpoint or appear healthy',async()=>{
  const {env,db,writes}=fixture()
  db.bookmark=''
  await expect(checkServices(env,store,origin)).rejects.toThrow('dependency check failed')
  expect(writes.size).toBe(1)
  expect(JSON.parse(writes.get('ops/example/health.json')!)).toMatchObject({checkpoint:false})
})
