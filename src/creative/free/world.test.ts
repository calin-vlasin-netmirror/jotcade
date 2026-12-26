import {describe,expect,it,vi} from 'vitest'
import type {CreativeProject} from '../types'
import type {Fields,Value} from './language'
import {createFree,packFree} from './game'
import {component} from './components'
import {moduleTemplates} from './modules'
import {tide} from './tide'
import {checkProject} from '../project'
import {encode} from '../tape'
import {label,localizedFrame} from './rewards'
import {awardSession,syncAwards} from './achievementSync'
import {worldMemory} from './world'
import {applyProgram,programRequest,programSnapshot} from '../../../server/creativeProgram'

function example(init:string,update='if(i.a)score(1)',draw="circle(0,0,20,'white')"):CreativeProject{
  return {...tide,objective:'Test',scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw}]}
}
const call=(name:string,...a:Value[])=>component(name,a,()=>{})
const rigid=(x=0,y=0,mass=1)=>call('rigidBody',x,y,20,20,mass) as Fields
describe('Persistent maps',()=>{
  it('keeps preexisting helper names and legacy snapshots valid',()=>{
    const p=example('s.count=0','if(i.right)score(music(4))')
    p.scripts.push({id:'theme',source:'function music(v){return timeline(v)} function timeline(v){return v+6}'})
    const game=createFree(p)
    game.step(packFree(2))
    expect(game.state.score).toBe(10)
    expect(game.snapshot()).not.toHaveProperty('hasWorld')
    expect(game.snapshot()).not.toHaveProperty('track')
    expect(createFree(p,'',game.snapshot()).frame()).toEqual(game.frame())
  })
  it('drives a real 3D camera through a timeline over a revisioned river sector',()=>{
    const p=example("enterScene('port',3); chunkState(-1,0).boat=rigidBody(0,1,2,3,5)",
      "const b=chunkState(-1,0).boat;stepBodies([b],8,0,i.right?6:0);if(b.x>4)win()",
      `camera(0,4,timeline(time,[[0,12],[3,6]]),0,0,0)
       box(0,0,0,30,.1,30,'#34acff')
       const b=peekChunk(-1,0).boat
       model('crate',b.x,-b.y,0,2,'#ffad34')
       cinematic(time,1,'Port')`)
    p.format='3d'
    const game=createFree(p)
    for(let n=0;n<30;n++)game.step(packFree(2))
    const [camera,,crate]=game.frame().commands
    expect(Number(camera.args[2])).toBeLessThan(12)
    expect(Number(crate.args[1])).toBeGreaterThan(0)
    expect(createFree(p,'',game.snapshot()).frame()).toEqual(game.frame())
  })
  it('visits two revisions, restores an alias from a packed graph and reads the original sector',()=>{
    const project=example("s.base=enterScene('delta',1);s.c=chunkState(-8,3,2);s.base.found=0;s.c.coins=21",
      `if(i.a){
        enterScene('delta',2)
        chunkState(-8,3,1).coins=91
        s.base.found++
      }else{
        enterScene('delta',1)
        s.c.coins++
        score(sceneState().found+peekChunk(-8,3,2).coins)
      }`,
      "text(sceneId()+sceneRevision(),240,100,26,'red');text(sceneTime(),240,150,18,'blue')")
    const game=createFree(project)
    game.step(packFree(16))
    game.step(packFree(16))
    expect(game.frame().commands[0].args[0]).toBe('delta2')
    expect(Number(game.frame().commands[1].args[0])).toBeCloseTo(1/30)
    const restored=createFree(project,'',JSON.parse(JSON.stringify(game.snapshot())))
    game.step();restored.step()
    expect(restored.state.score).toBe(24)
    expect(restored.snapshot()).toEqual(game.snapshot())
    expect(restored.frame().commands[0].args[0]).toBe('delta1')
    expect(restored.frame().commands[1].args[0]).toBe('0')
  })
  it('limits coordinates, revisions and the entire directory; prevents scene writes in draw',()=>{
    const m=worldMemory()
    const invoke=(name:string,...args:Value[])=>m.access(name,args,0,30)
    expect(()=>invoke('chunkState',1,0)).toThrow()
    expect(()=>invoke('enterScene','home',0)).toThrow()
    invoke('enterScene','home',1)
    expect(invoke('peekChunk',1,0)).toBeNull()
    expect(()=>invoke('chunkState',.5,0)).toThrow()
    for(let n=0;n<256;n++)invoke('chunkState',n,0)
    expect(()=>invoke('chunkState',256,0)).toThrow()
    for(let n=2;n<=32;n++)invoke('enterScene','home',n)
    expect(()=>invoke('enterScene','home',33)).toThrow()
    m.clear();expect(m.active).toBe(false)
    for(const draw of ["enterScene('a',2)",'sceneState().hp=9','chunkState(1,0)','peekChunk(1,0).done=true',"music('calm')"]){
      expect(()=>createFree(example("enterScene('a',1);chunkState(1,0)",undefined,draw)).frame()).toThrow()
    }
  })
  it('keeps 32 large modules through a targeted provider edit, with bounded total source',()=>{
    const project=example('s.x=add0(1)')
    for(let n=0;n<32;n++)project.scripts.push({id:'helper'+n,source:'function add'+n+'(x){return x+1} //'+'.'.repeat(3660)})
    expect(checkProject(project)).toEqual([])
    const wire=programSnapshot(project)
    expect(applyProgram({result:'project',...wire,draw:["circle(2,2,3,'red')"],modules:[]},'2d',project).scripts.slice(3)).toEqual(project.scripts.slice(3))
    expect(programRequest('2d','').schema.properties.modules.maxItems).toBe(32)
    project.scripts[4].source+='.'.repeat(5000)
    expect(checkProject(project).length).toBeGreaterThan(0)
  })
})
describe('Dynamic simulation and cinematic tools',()=>{
  it('moves two boxes apart, transfers momentum and applies friction and angular impulse',()=>{
    const a=rigid(),b=rigid(19,6)
    a.vx=60;a.vy=10;b.angle=.12
    expect(call('stepBodies',[a,b],0)).toBeGreaterThan(0)
    expect(b.vx).toBeGreaterThan(0)
    expect(Math.abs(a.spin as number)+Math.abs(b.spin as number)).toBeGreaterThan(0)
    expect(Number(a.vx)+Number(b.vx)).toBeCloseTo(60)
    expect(Number(a.vy)+Number(b.vy)).toBeCloseTo(10)
    const crate=rigid(0,1),dock=rigid(0,20,0)
    for(let j=0;j<120;j++)call('stepBodies',[crate,dock],300)
    expect(dock.y).toBe(20)
    expect(Math.abs(Number(crate.y))).toBeLessThan(.3)
  })
  it('floats in a current, gives an uphill wheel more spring force, rejects unsafe writes',()=>{
    const boat=rigid(0,33)
    for(let j=0;j<90;j++)call('stepBodies',[boat],125,0,60,2)
    expect(boat.x).toBeGreaterThan(70)
    expect(Math.abs(Number(boat.y))).toBeLessThan(4)
    const car=rigid()
    expect(call('suspension',car,24,30,1,18)).toBe(1)
    expect(car.vx).toBeGreaterThan(0)
    expect(car.vy).toBeLessThan(0)
    expect(car.spin).toBeGreaterThan(0)
    expect(()=>call('stepBodies',[car,car],5)).toThrow()
    expect(()=>call('stepBodies',Array.from({length:25},()=>rigid()),5)).toThrow()
    expect(()=>createFree(example('s.car=rigidBody(0,0,10,10,1)','if(i.paired)score(stepBodies([s.car,i.partner],1))')).step(0,1)).toThrow(/Only write/)
    expect(()=>createFree(example('s.c=rigidBody(0,0,10,10,1)',undefined,'stepBodies([s.c],100)'))).toThrow(/physics/)
  })
  it('clamps timelines, rejects malformed keys and plays all three pack templates',()=>{
    const track=[[0,-3],[1,9],[5,4]]
    expect(call('timeline',-1,track)).toEqual(-3)
    expect(call('timeline',.5,track)).toEqual(3)
    expect(call('timeline',6,track)).toEqual(4)
    expect(()=>call('timeline',1,[[0,0],[0,2]])).toThrow()
    const packs=moduleTemplates.filter(t=>t.id.endsWith('_pack'))
    const p=example('s.danger=.95',packs[0].use+';score(1)',packs.slice(1).map(t=>t.use).join(';')+";cinematic(.9,2,'Go')")
    for(const {id,source} of packs)p.scripts.push({id,source})
    const game=createFree(p)
    game.step(packFree(16))
    expect(game.frame().track).toEqual({style:'battle',intensity:.95})
    expect(game.takeCue()).toBe('spark')
    expect(game.frame().commands.at(-1)?.args[0]).toBe('Go')
    expect(createFree(p,'',game.snapshot()).frame()).toEqual(game.frame())
  })
  it('plays through both maps using keyboard or touch and preserves previously collected cells on return',()=>{
    expect(checkProject(tide)).toEqual([])
    for(const mask of [2,128]){
      const game=createFree(tide)
      const input=packFree(mask)
      let resumed:ReturnType<typeof createFree>|undefined
      const states=new Set<number>()
      for(let tick=0;tick<1450&&game.state.status==='running';tick++){
        game.step(input);resumed?.step(input)
        if(tick===300)resumed=createFree(tide,'',structuredClone(game.snapshot()))
        if(tick%15===0){
          const f=game.frame()
          states.add(game.snapshot().level??1)
          expect(f.commands.length).toBeLessThanOrEqual(600)
          expect(localizedFrame(f,'es').commands.some(c=>String(c.args[0]).includes('[['))).toBe(false)
        }
      }
      expect([...states]).toEqual([1,2,3])
      expect(game.state.status).toBe('won')
      expect(game.state.score).toBe(420)
      expect(resumed?.snapshot()).toEqual(game.snapshot())
      expect(createFree(tide,encode(input).repeat(game.state.tick)).snapshot()).toEqual(game.snapshot())
    }
  })
})
describe('Account cosmetics',()=>{
  it('does not report cloud success on malformed data or failed requests',async()=>{
    const account={slug:'abc',release:3,playerId:'test'}
    vi.stubGlobal('fetch',async()=>Response.json({mask:8}))
    try{await expect(syncAwards(account,2)).rejects.toThrow('Invalid award set')}
    finally{vi.unstubAllGlobals()}
    const update=vi.fn()
    const session=awardSession('guest',account,update,async()=>{throw Error('offline')})
    session.earn(1)
    await Promise.resolve()
    expect(update).toHaveBeenLastCalledWith(1,false)
    session.close()
  })
  it('falls back to English, with each locale selected independently',()=>{
    const labelText='Play[[ro]]Joacă[[de]]Spielen[[fr]]Jouer'
    expect(label(labelText,'es')).toBe('Play')
    expect(label(labelText,'fr')).toBe('Jouer')
    expect(label(labelText,'de')).toBe('Spielen')
  })
  it('merges a late read with an earlier unlock and avoids requests for guest previews',async()=>{
    let read!:(n:number)=>void
    const send=vi.fn(async(_account:Parameters<typeof syncAwards>[0],mask?:number)=>mask??new Promise<number>(r=>{read=r}))
    const account={slug:'abc',release:7,playerId:'test'}
    const update=vi.fn()
    const guest=awardSession('guest',undefined,update,send)
    guest.earn(7)
    expect(send).not.toHaveBeenCalled()
    const cloud=awardSession('guest',account,update,send)
    cloud.earn(1)
    expect(send).toHaveBeenLastCalledWith(account,1)
    read(6);await new Promise<void>(resolve=>setTimeout(resolve,0))
    expect(update).toHaveBeenLastCalledWith(7,true)
    cloud.close()
    cloud.earn(7)
    expect(send).toHaveBeenCalledTimes(2)
  })
})
