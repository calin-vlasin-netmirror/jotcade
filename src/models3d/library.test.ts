import {createHash} from 'node:crypto'
import {readdirSync,readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Color,Scene} from 'three'
import {afterEach,beforeEach,describe,expect,test,vi} from 'vitest'
import {assetKind,backdropKinds,modelKinds,spriteKinds,surfaceKinds,type DrawCommand} from '../creative/free/api'
import {usedModels} from '../creative/free/usedModels'
import {makeScene} from '../creative/free/scene'
import {createFree} from '../creative/free/game'
import {orbit} from '../creative/free/examples'
import {programGuide} from '../creative/free/guide'
import {crowd} from './crowd'
import {readModel,unpack} from './format'
import {library,loadModel,loadModels,modelFile,readyModel} from './library'
import {isLibraryKind,libraryActor,libraryGroups,libraryKinds,libraryPoses} from './names'
import {modelCredits,modelFiles} from './travel'

const disk=(path:string)=>readFileSync('public'+path)
const serve=vi.fn(async(path:RequestInfo|URL)=>{
  try{return new Response(new Uint8Array(disk(String(path))))}catch{return new Response(null,{status:404})}
})
beforeEach(()=>{serve.mockClear();vi.stubGlobal('fetch',serve)})
afterEach(()=>{vi.unstubAllGlobals()})

describe('model library',()=>{
  test('lists every file once, with a name that no other drawing uses',()=>{
    expect(Object.keys(library).sort()).toEqual([...libraryKinds].sort())
    expect(new Set(libraryKinds).size).toBe(libraryKinds.length)
    expect(new Set(modelKinds).size).toBe(modelKinds.length)
    for(const kind of libraryKinds){
      expect(kind).toMatch(/^[a-z]{2,20}$/)
      expect(assetKind(kind)).toBe(kind)
      expect([...spriteKinds,...surfaceKinds]).not.toContain(kind)
      expect(library[kind].group in libraryGroups).toBe(true)
    }
    expect(readdirSync('public/models').filter(name=>name.endsWith('.jcm')).sort())
      .toEqual(Object.values(library).map(entry=>entry.file+'.jcm').sort())
    // A backdrop and a building may share a name because different calls take them.
    expect(libraryKinds.filter(kind=>(backdropKinds as readonly string[]).includes(kind))).toEqual(['castle','grove'])
  })
  test('every file is intact, stands on its feet and keeps to its size',()=>{
    let total=0
    for(const [kind,entry] of Object.entries(library)){
      const file=disk(modelFile(kind)),raw=gunzipSync(file)
      total+=file.length
      expect(file.length).toBeLessThan(140_000)
      expect(entry.file).toBe(kind+'-'+createHash('sha256').update(file).digest('hex').slice(0,8))
      const data=readModel(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length) as ArrayBuffer)
      expect(data.near.length%3).toBe(0)
      expect(data.far.length).toBeLessThanOrEqual(data.near.length)
      expect(data.near.every(i=>i<data.corners)&&data.far.every(i=>i<data.corners)).toBe(true)
      expect(data.position.every(Number.isFinite)&&data.poses.every(Number.isFinite)).toBe(true)
      expect([...data.clips.keys()]).toEqual(entry.poses??[])
      if(libraryActor(kind))expect(data.clips.has('idle')).toBe(true)
      if(['people','animals'].includes(entry.group))for(const name of ['walk','run','attack','hit','die'])expect(data.clips.has(name),kind+' '+name).toBe(true)
      for(const name of data.clips.keys())expect(libraryPoses).toContain(name)
      expect(Math.max(...entry.box)).toBeGreaterThan(.9)
      if(!data.bones){
        let low=Infinity,high=-Infinity
        for(let i=1;i<data.position.length;i+=3){low=Math.min(low,data.position[i]);high=Math.max(high,data.position[i])}
        expect(low).toBeCloseTo(-.5,1)
        expect(high-low).toBeCloseTo(entry.box[1],1)
      }
    }
    // The library is served from the site. No game loads more than it names.
    expect(total).toBeLessThan(12*1024*1024)
  })
  test('loads a model once, reports a missing one and tries it again later',async()=>{
    expect(await Promise.all([loadModel('well'),loadModel('well')])).toEqual([true,true])
    expect(await loadModel('well')).toBe(true)
    expect(serve).toHaveBeenCalledTimes(1)
    expect(readyModel('well')!.corners).toBeGreaterThan(50)
    expect(await loadModel('hero')).toBe(false)
    serve.mockImplementationOnce(async()=>new Response(null,{status:503}))
    vi.useFakeTimers({now:Date.now(),toFake:['Date']})
    try{
      expect(await loadModel('church')).toBe(false)
      expect(await loadModel('church')).toBe(false)
      expect(serve).toHaveBeenCalledTimes(2)
      vi.setSystemTime(Date.now()+20_000)
      expect(await loadModel('church')).toBe(true)
    }finally{vi.useRealTimers()}
  })
  test('the AI learns every name, the size rule and the poses only for 3D',()=>{
    for(const format of ['auto','3d'] as const){
      const guide=programGuide(format)
      for(const kind of libraryKinds)expect(guide).toContain(kind)
      for(const pose of libraryPoses)expect(guide).toContain(pose)
      expect(guide).toContain('Y=floorTop+size*.5')
    }
    expect(programGuide('2d')).not.toContain('skeletonwarrior')
  })
})

describe('models of a program',()=>{
  const game=(draw:string,format:'2d'|'3d'='3d')=>({format,scripts:[{id:'draw',source:draw}]})
  test('reads names from calls, choices, variables and helpers but not from comments',()=>{
    expect(usedModels(game("model('Knight',0,0,0,1,'red'); // model('castle',\n/* model('mage' */"))).toEqual(['knight'])
    expect(usedModels(game("model(a?'house':'hero',0,0,0,1,'red')"))).toEqual(['house'])
    expect(usedModels(game("const list=['skeleton','tree','well'];for(let k of list)model(k,0,0,0,1,'red')"))).toEqual(['skeleton','well'])
    expect(usedModels(game("text('castle',1,2,3,'red');model('tree',0,0,0,1,'red')"))).toEqual([])
    expect(usedModels(game("sprite('knight',0,0,1,'red')",'2d'))).toEqual([])
    expect(usedModels()).toEqual([])
  })
  test('a pose is one of the known words and stays optional',()=>{
    const frame=(...pose:string[])=>createFree({...orbit,format:'3d',scripts:[{id:'init',source:''},{id:'update',source:"if(i.a)win()"},
      {id:'draw',source:"model('Knight',0,1,0,2,'#ffffff',0"+pose.map(p=>','+p).join('')+')'}]}).frame().commands[0].args
    expect(frame()).toEqual(['knight',0,1,0,2,'#ffffff',0])
    expect(frame("'Attack'")[7]).toBe('attack')
    expect(frame("''")[7]).toBe('')
    expect(()=>frame("'dance'")).toThrow(/pose dance.*idle, walk/)
    expect(()=>frame('3')).toThrow()
  })
  test('a game takes along only its own models, with credits',async()=>{
    const files=await modelFiles(['knight','well'])
    expect(Object.keys(files).sort()).toEqual(['knight','well'])
    expect((await unpack(new Uint8Array(files.knight).buffer)).clips.has('walk')).toBe(true)
    expect(modelCredits(['knight','well'])).toMatch(/CC0[^]*Kay Lousberg/)
    expect(modelCredits([])).toBe('')
    serve.mockImplementationOnce(async()=>new Response('<html>'))
    await expect(modelFiles(['mage'])).rejects.toThrow(/mage/)
  })
})

describe('bodies in a scene',()=>{
  const color=()=>'#4d8dff',sky=new Color('#335577')
  const at=(x:number,...rest:(string|number)[]):DrawCommand=>({op:'model',args:['knight',x,1,0,2,'#4d8dff',0,...rest]})
  // The two numbers that choose the pose of the first copy.
  function played(scene:ReturnType<typeof makeScene>){
    const mesh=scene.world.children.filter(c=>c.name==='Library model'&&c.visible)
    expect(mesh).toHaveLength(1)
    return ((mesh[0] as unknown as {geometry:{getAttribute:(name:string)=>{array:Float32Array}}}).geometry.getAttribute('play').array)
  }
  test('stands, walks, runs and strikes from its movement and its pose',async()=>{
    const scene=makeScene(false)
    try{
      // Until the file arrives a simple figure takes the place.
      scene.update([at(0)],color,sky)
      expect(Object.values(scene.batches).some(batch=>batch.count)||scene.world.children.length>3).toBe(true)
      expect(scene.world.children.some(c=>c.name==='Library model')).toBe(false)
      await loadModels(['knight'])
      const {clips}=readyModel('knight')!
      let time=0,x=0
      function run(speed:number,frames:number,...pose:string[]){
        for(let i=0;i<frames;i++){time+=1/30;x+=speed/30;scene.update([at(x,...pose)],color,sky,undefined,undefined,undefined,time)}
        const frame=played(scene)[0]
        return [...clips.values()].find(c=>frame>=c.start&&frame<c.start+c.frames)!.name
      }
      expect(run(0,20)).toBe('idle')
      expect(run(1.6,30)).toBe('walk')
      expect(run(6,30)).toBe('run')
      expect(run(0,30)).toBe('idle')
      expect(run(0,10,'attack')).toBe('attack')
      expect(run(0,90,'die')).toBe('die')
      const die=clips.get('die')!
      expect(played(scene)[1]).toBe(die.start+die.frames-1)
      expect(run(0,20)).toBe('idle')
    }finally{scene.dispose()}
  })
  test('a crowd keeps two meshes for a kind and leaves the scene when it is no longer drawn',async()=>{
    await loadModels(['knight'])
    const scene=makeScene(false)
    try{
      scene.update(Array.from({length:300},(_,i)=>at(i%20*2)),color,sky)
      const bodies=()=>scene.world.children.filter(c=>c.name==='Library model')
      expect(bodies().length).toBeLessThanOrEqual(2)
      expect(bodies().reduce((n,c)=>n+(c as unknown as {count:number}).count,0)).toBe(300)
      scene.update([],color,sky)
      expect(bodies().every(c=>!c.visible)).toBe(true)
    }finally{scene.dispose()}
    expect(scene.world.children.some(c=>c.name==='Library model')).toBe(false)
  })
  test('the pool of poses follows a crowd in any order of drawing',async()=>{
    await loadModels(['knight'])
    const world=new Scene(),people=crowd(world,readyModel('knight')!)
    people.start();people.finish()
    expect(world.children.every(c=>!c.visible)).toBe(true)
    people.dispose()
    expect(world.children).toHaveLength(0)
  })
})
