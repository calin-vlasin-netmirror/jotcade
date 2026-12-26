import {it,expect,vi,afterEach} from 'vitest'
import {getTile,worldHeight,worldSpec} from './worldTiles'
import {decodeTiles,encodeTiles,type Cell} from './tileCodec'
import {createWorldStream} from './worldStream'
import {createFree,packFree} from './game'
import {worldDemo} from './worldDemo'
import {programGuide} from './guide'
import {checkProject} from '../project'
import {worldTiles} from '../../../server/staging/worldTiles'

const spec=worldSpec(50,23,'alpine')
it('teaches AI both parts of the terrain API and the physics update in compatible formats',()=>{
  for(const format of ['3d','auto'] as const){
    const guide=programGuide(format)
    for(const call of ['streamWorld(','worldHeight(','stepBodies3D('])expect(guide).toContain(call)
  }
  expect(programGuide('2d')).not.toMatch(/streamWorld|worldHeight|stepBodies3D/)
})
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()})
it.each(['alpine','desert','islands'])('matches terrain replay and shared boundaries for %s',biome=>{
  const s=worldSpec(43,33.7,biome)
  const cells:Cell[]=[[-1,-1],[-1,0],[0,-1],[15625,-15625]]
  const data=encodeTiles({...s,cells})
  const tiles=decodeTiles(data,s,cells)
  expect(tiles).toEqual(cells.map(([x,z])=>getTile(s,x,z)))
  for(const t of tiles)for(const p of t.props)expect(p.y).toBeCloseTo(worldHeight(s,p.x,p.z),10)
  for(let i=0;i<=32;i++){
    expect(tiles[0].heights[i+32*33]).toBe(tiles[1].heights[i])
    expect(tiles[0].heights[i*33+32]).toBe(tiles[2].heights[i*33])
  }
  expect(()=>decodeTiles(data.slice(0,-1),s,cells)).toThrow()
  expect(()=>decodeTiles(data,s,cells.reverse())).toThrow()
})
it('bounds requests and rejects corrupt tiles',async()=>{
  const send=(body:unknown)=>worldTiles(new Request('https://staging.jotcade.com/api/world/tiles',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}))
  const input={...spec,cells:[[0,0]]}
  expect((await send(input)).status).toBe(200)
  for(const cells of [[],[[0,0],[0,0]],[[15631,2]],[[0,0,0]],[[1.5,0]],[[null,null]],Array.from({length:7},(_,i)=>[i,0])]){
    expect((await send({...spec,cells})).status).toBe(400)
  }
  for(const bad of [{seed:-1},{seed:'3'},{amplitude:61},{biome:'file'},{url:'x'}])expect((await send({...input,...bad})).status).toBe(400)
  expect((await send('x'.repeat(520))).status).toBe(413)
  const bad=encodeTiles(input)
  new DataView(bad).setInt16(4,32767,true)
  expect(()=>decodeTiles(bad,spec,[[0,0]])).toThrow()
})
it('uses only missing cells, caps active GPU tiles and reuses old tiles on return',async()=>{
  const active=new Set<string>()
  vi.stubGlobal('fetch',(url:string,opts:RequestInit)=>worldTiles(new Request('https://staging.jotcade.com'+url,opts)))
  const stream=createWorldStream(false,t=>{active.add(t.key);expect(active.size).toBeLessThanOrEqual(25)},k=>active.delete(k))
  for(let i=0;i<=10;i++){
    stream.update(spec,i*64,0)
    await vi.waitFor(()=>expect(stream.stats().active).toBe(25),{timeout:2000,interval:5})
    expect(stream.stats().cache).toBeLessThanOrEqual(40)
  }
  const stats=stream.stats()
  expect(stats.received).toBe(74)
  expect(stats.fallback).toBe(0)
  stream.update(spec,576,0)
  expect(stream.stats().requests).toBe(stats.requests)
  expect(stream.stats().hits).toBe(5)
  stream.dispose()
  expect(active.size).toBe(0)
})
it('ignores old replies on world changes and disposal, even without transport cancellation',async()=>{
  const jobs:(()=>void)[]=[],seen:number[]=[]
  vi.stubGlobal('fetch',(_:string,opts:RequestInit)=>new Promise(resolve=>jobs.push(()=>resolve(new Response(encodeTiles(JSON.parse(String(opts.body))),{headers:{'content-type':'application/octet-stream'}})))))
  const stream=createWorldStream(true,t=>seen.push(t.spec.seed),()=>{})
  stream.update(spec,-78,-78)
  stream.update({...spec,seed:71},-78,-78)
  expect(stream.stats().aborted).toBe(2)
  jobs.forEach(f=>f())
  await vi.waitFor(()=>expect(stream.stats().active).toBe(9))
  expect(seen.slice(1)).toEqual(Array(9).fill(71))
  stream.update(spec,9999,9999)
  stream.dispose()
  jobs.slice(4).forEach(f=>f())
  await new Promise(r=>setTimeout(r,5))
  expect(stream.stats().active).toBe(0)
})
it('recovers locally if the service is down and avoids repeated failures',async()=>{
  vi.stubGlobal('fetch',async()=>new Response(null,{status:503}))
  const stream=createWorldStream(true,()=>{},()=>{})
  stream.update(spec,0,0)
  await vi.waitFor(()=>expect(stream.stats().fallback).toBe(8))
  stream.update(spec,64,0)
  expect(stream.stats()).toMatchObject({requests:2,active:9,fallback:11,received:0})
  stream.dispose()
})
it('plays a full 1.8 km flight and restores deterministic display without terrain network access',()=>{
  expect(checkProject(worldDemo)).toEqual([])
  const game=createFree(worldDemo)
  let x=0,turn=0,resumed=game
  for(let n=0;n<1100&&game.state.status==='running';n++){
    const aim=16*Math.sin(Math.floor((n*52/30+50)/100)*1.25)
    const dir=Math.sign(aim-x)
    turn+=(dir-turn)*0.22;x+=turn*21/30
    const bits=packFree(16+(dir===1?2:dir===-1?1:0))
    game.step(bits)
    if(n===300)resumed=createFree(worldDemo,'',game.snapshot())
    else if(n>300)resumed.step(bits)
    if(n%30===0)expect(resumed.frame()).toEqual(game.frame())
  }
  expect(game.state.status).toBe('won')
  expect(game.state.score).toBe(1800)
  expect(game.snapshot()).toEqual(resumed.snapshot())
})
it('does not allow a draw program to multiplex streams or request arbitrary biomes',()=>{
  for(const extra of ["streamWorld(10,5,'desert')","streamWorld(10,5,'unsupported')","streamWorld(500,90,'desert')"]){
    const scripts=worldDemo.scripts.map(f=>f.id==='draw'?{...f,source:extra+'\n'+f.source}:f)
    expect(()=>createFree({...worldDemo,scripts}).frame()).toThrow()
  }
})
