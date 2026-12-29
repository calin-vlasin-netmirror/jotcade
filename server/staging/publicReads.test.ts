import {describe,expect,it} from 'vitest'
import {freshFor,publicQuestion,publicReads,shared,slowAfter,spareFor} from './publicReads'

function fixture(){
  let clock=1000,asked=0
  const reads=publicReads(()=>clock)
  const ask=(make:()=>Response=()=>Response.json({n:asked}))=>async()=>{asked++;return make()}
  return {reads,ask,later:(ms:number)=>{clock+=ms},asked:()=>asked}
}
const text=async(r:Promise<Response>)=>(await r).text()

describe('answers that everybody gets',()=>{
  it('come from one question for a few seconds',async()=>{
    const {reads,ask,later,asked}=fixture()
    expect(await text(reads('a',ask()))).toBe('{"n":1}')
    later(freshFor-1)
    const again=await reads('a',ask())
    expect([again.status,again.headers.get('Content-Type'),await again.text()]).toEqual([200,'application/json','{"n":1}'])
    expect(await text(reads('b',ask()))).toBe('{"n":2}')
    later(1)
    expect(await text(reads('a',ask()))).toBe('{"n":3}')
    expect(asked()).toBe(3)
  })
  it('stay for the others while one request fetches the next one, but not for long',async()=>{
    const {reads,ask,later}=fixture()
    await reads('a',ask())
    later(freshFor)
    let go!:(r:Response)=>void
    const next=reads('a',()=>new Promise<Response>(done=>{go=done}))
    expect(await text(reads('a',ask()))).toBe('{"n":1}')
    later(spareFor)
    // The first request hangs, so this one asks by itself.
    expect(await text(reads('a',ask()))).toBe('{"n":2}')
    go(Response.json({n:'late'}))
    expect(await text(next)).toBe('{"n":"late"}')
  })
  it('never keep a refusal, a cookie, a failure or a very large answer',async()=>{
    const {reads,ask,asked}=fixture()
    const cases:(()=>Response)[]=[()=>Response.json({},{status:404}),()=>new Response('',{status:429}),
      ()=>new Response('x',{headers:{'Set-Cookie':'a=b'}}),()=>new Response('x'.repeat(600_000))]
    for(const [k,make] of cases.entries()){await (await reads('k'+k,ask(make))).text();await (await reads('k'+k,ask(make))).text()}
    expect(asked()).toBe(8)
    await expect(reads('e',async()=>{throw Error('down')})).rejects.toThrow('down')
    expect(await text(reads('e',ask()))).toBe('{"n":9}')
  })
  it('go as soon as a game was taken down',async()=>{
    const {reads,ask,later}=fixture()
    await reads('a',ask())
    later(freshFor)
    expect((await reads('a',ask(()=>Response.json({},{status:404})))).status).toBe(404)
    expect((await reads('a',ask(()=>Response.json({},{status:404})))).status).toBe(404)
    await reads('b',ask())
    reads.forget()
    expect(await text(reads('b',ask()))).toBe('{"n":5}')
  })
  it('report a store that is too busy, once a minute',async()=>{
    const {reads,later}=fixture()
    let notes=0
    const wait=(ms:number)=>async()=>{later(ms);return Response.json({})}
    await reads('a',wait(slowAfter),()=>notes++)
    expect(notes).toBe(0)
    for(let k=0;k<3;k++)await reads('b'+k,wait(slowAfter+1),()=>notes++)
    expect(notes).toBe(1)
    later(60_000)
    await reads('c',wait(slowAfter+1),()=>notes++)
    expect(notes).toBe(2)
  })
  it('take a limited amount of room',async()=>{
    const {reads,ask,asked}=fixture()
    for(let k=0;k<201;k++)await reads('k'+k,ask())
    await reads('k200',ask())
    expect(asked()).toBe(201)
    await reads('k0',ask())
    expect(asked()).toBe(202)
  })
  it('are only asked for by questions without anything personal',()=>{
    expect(publicQuestion({action:'feed'})).toBe('["feed",""]')
    expect(publicQuestion({action:'feed',creator:'ana'})).toBe('["feed","ana"]')
    expect(publicQuestion({action:'board',slug:'x',daily:true})).toBe('["board","x",true]')
    for(const data of [{},{action:'feed',creator:3},{action:'board'},{action:'board',slug:'x',friends:true},{action:'like',slug:'x'},{action:'feed',viewer:'a'}])
      expect(publicQuestion(data)).toBeUndefined()
    for(const path of ['/api/explore','/api/play/x-1','/api/play/u/'+'a'.repeat(32)])expect(shared.test(path)).toBe(true)
    for(const path of ['/api/games','/api/session','/api/play/x/y','/api/c/x'])expect(shared.test(path)).toBe(false)
  })
})
