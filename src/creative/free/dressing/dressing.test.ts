import {readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {buildAction} from '../../../bases/action'
import {buildAim} from '../../../bases/aim'
import {buildBuild} from '../../../bases/build'
import {buildPlatform} from '../../../bases/platform'
import {buildRace} from '../../../bases/race'
import {buildStory} from '../../../bases/story'
import {setDirection,artStyle,projectDirection} from '../../../graphicsDirector'
import {library,loadModels,packModels} from '../../../models3d/library'
import {mendAction} from '../../../../server/director/waveAction'
import {mendAim} from '../../../../server/director/aimBoard'
import {mendBuild} from '../../../../server/director/buildBoard'
import {mendPlatform} from '../../../../server/director/platformBoard'
import {mendRace} from '../../../../server/director/raceBoard'
import {mendStory} from '../../../../server/director/storyBoard'
import {aimSamples} from '../../../../server/director/aimSamples'
import {buildSamples} from '../../../../server/director/buildSamples'
import {platformSamples} from '../../../../server/director/platformSamples'
import {raceSamples} from '../../../../server/director/raceSamples'
import {storySamples} from '../../../../server/director/storySamples'
import {waveSamples} from '../../../../server/director/waveSamples'
import type {CreativeProject} from '../../types'
import {createFree} from '../game'
import {keepModels} from '../castModels'
import {dresser,sceneModels,type Dressed} from '.'
import {kits} from './kits'
import {merge} from './layer'
import {isPlain,setPlain} from './plain'
import {boxOf,girth,readNote} from './stage'

const games:[string,CreativeProject][]=[
  ...waveSamples.map((s,k):[string,CreativeProject]=>['action'+k,buildAction(mendAction(s.answer,s.title,'3d'))]),
  ...aimSamples.map((s,k):[string,CreativeProject]=>['aim'+k,buildAim(mendAim(s.answer,s.title,'3d'))]),
  ...buildSamples.map((s,k):[string,CreativeProject]=>['build'+k,buildBuild(mendBuild(s.answer,s.title,'3d'))]),
  ...platformSamples.map((s,k):[string,CreativeProject]=>['platform'+k,buildPlatform(mendPlatform(s.answer,s.title,'3d'))]),
  ...raceSamples.map((s,k):[string,CreativeProject]=>['race'+k,buildRace(mendRace(s.answer,s.title,'3d'))]),
  ...storySamples.map((s,k):[string,CreativeProject]=>['story'+k,buildStory(mendStory(s.answer,s.title,'3d'))]),
]
async function furnish(project:CreativeProject){
  const plan=dresser(project)!
  packModels(Object.fromEntries(plan.models.map(kind=>[kind,readFileSync('public/models/'+library[kind].file+'.jcm').toString('base64')])))
  await plan.load()
  expect(plan.ready).toBe(true)
  return plan
}
/** The furnished frames of a short run. */
async function run(project:CreativeProject){
  const plan=await furnish(project),sim=createFree(project),out:(Dressed|undefined)[]=[]
  for(let n=0;n<241;n++){
    if(n)sim.step(n===20||n===60?16:n%80<40?2:0)
    if(n%40)continue
    const {commands}=sim.frame(),before=structuredClone(commands)
    out.push(plan.frame(commands,'High'))
    // The picture reads the frame and leaves it as it was.
    expect(commands).toEqual(before)
  }
  return out
}
const high=(t:{kind:string;sy:number})=>boxOf(t.kind)[1]*t.sy

test('every kit uses models of the library, with small things in front',()=>{
  for(const list of Object.values(kits))for(const kit of list){
    const picks=[...kit.marks,...kit.tall,...kit.mid,...kit.low,...kit.cover,...kit.post?[kit.post]:[]]
    for(const [kind,least,most] of picks){expect(library[kind],kind).toBeTruthy();expect(most).toBeGreaterThanOrEqual(least)}
    for(const kind of [kit.fence?.[0],kit.pillar])if(kind)expect(library[kind],kind).toBeTruthy()
    for(const [kind,,most] of kit.low)expect(boxOf(kind)[1]*most,kind).toBeLessThan(1.35)
    for(const [kind,,most] of kit.cover)expect(boxOf(kind)[1]*most,kind).toBeLessThan(.95)
  }
})
test.each(games)('%s gets a full place that stays the same',async(name,project)=>{
  const frames=await run(project),first=frames.find(f=>f)
  // The void of a bare planet has no ground that could carry anything.
  if(!first){expect(['race7'],name).toContain(name);return}
  expect(Math.max(...frames.map(f=>f?.chunks.reduce((n,c)=>n+c.things.length,0)??0)),name).toBeGreaterThan(name.startsWith('story')?2:20)
  for(const frame of frames)for(const chunk of frame?.chunks??[]){
    expect(Number.isFinite(chunk.x+chunk.z+chunk.reach)).toBe(true)
    for(const t of chunk.things){
      expect(Number.isFinite(t.x+t.y+t.z+t.sx+t.sy+t.sz+t.yaw),JSON.stringify(t)).toBe(true)
      expect(t.kind==='block'||!!library[t.kind],t.kind).toBe(true)
      expect(Math.min(t.sx,t.sy,t.sz)).toBeGreaterThan(0)
    }
  }
  const again=await run(project)
  expect(again.map(f=>f?.chunks.map(c=>[c.key,c.things]))).toEqual(frames.map(f=>f?.chunks.map(c=>[c.key,c.things])))
})
test('an arena keeps its field free and its pillars as wide as before',async()=>{
  for(const [name,project] of games){
    if(!name.startsWith('action')||readNote(project)!.view.startsWith('scroll'))continue
    const plan=await furnish(project),{commands}=createFree(project).frame(),set=plan.frame(commands,'High')
    if(!set)continue
    const base=commands.find(c=>c.op==='box'&&c.material&&c.args[1]===-.25)!,x=(Number(base.args[3])-13)/2,z=(Number(base.args[5])-13)/2
    const pillars=commands.filter(c=>c.op==='cylinder'&&c.args[1]===.9&&c.args[4]===1.8)
    for(const {key,things} of set.chunks)for(const t of things){
      const inside=Math.abs(t.x)<x-.3&&Math.abs(t.z)<z-.3
      if(inside&&!key.startsWith('cover')){
        const own=pillars.find(c=>c.args[0]===t.x&&c.args[2]===t.z)!
        expect(own,name+' '+JSON.stringify(t)).toBeTruthy()
        expect(t.sx*boxOf(t.kind)[0]/2).toBeCloseTo(Number(own.args[3]),3)
        expect(t.sz*boxOf(t.kind)[2]/2).toBeCloseTo(Number(own.args[3]),3)
      }
      if(t.z>z+.3)expect(high(t),name+' '+t.kind).toBeLessThan(1.6)
      if(key.startsWith('cover'))expect(high(t)).toBeLessThan(.95)
    }
  }
})
test('nothing stands on a road',async()=>{
  for(const [name,project] of games){
    if(!name.startsWith('race'))continue
    const {tracks,wide}=readNote(project)!,frames=await run(project)
    expect(tracks.length,name).toBeGreaterThan(0)
    for(const frame of frames)for(const {key,things} of frame?.chunks??[]){
      const rows=tracks[+key.split('/')[0]]
      for(const t of things){
        const d=Math.min(...rows.map((p,k)=>{
          const q=rows[(k+1)%rows.length],u=q[0]-p[0],v=q[1]-p[1],s=Math.max(0,Math.min(1,((t.x-p[0])*u+(t.z-p[1])*v)/(u*u+v*v||1)))
          return Math.hypot(p[0]+u*s-t.x,p[1]+v*s-t.z)
        }))
        expect(d+.01,name+' '+t.kind).toBeGreaterThan(wide/2+(t.kind==='sandbar'?0:Math.min(1,girth(t.kind,t.sx)*.5)))
      }
    }
  }
})
test('lower levels show fewer things',async()=>{
  const project=games[0][1],plan=await furnish(project),{commands}=createFree(project).frame()
  const count=(level:'Low'|'Medium'|'High')=>plan.frame(commands,level)!.chunks.reduce((n,c)=>n+c.things.length,0)
  expect(count('Low')).toBeLessThan(count('Medium'))
  expect(count('Medium')).toBeLessThan(count('High'))
})
test('a part of a place becomes one mesh in the colours of the place',async()=>{
  const plan=await furnish(games[0][1]),set=plan.frame(createFree(games[0][1]).frame().commands,'High')!
  const near=set.chunks.find(c=>c.key.startsWith('near'))!,mesh=merge(near.things,set.paints)!
  expect(mesh.getAttribute('position').count).toBeGreaterThan(2000)
  expect(mesh.getAttribute('coat').count).toBe(mesh.getAttribute('position').count)
  const index=mesh.getIndex()!
  expect(Math.max(...Array.from({length:500},(_,k)=>index.getX(index.count-1-k)))).toBeLessThan(mesh.getAttribute('position').count)
  expect(merge([],set.paints)).toBeUndefined()
})
test('other games stay as they are',()=>{
  const [,project]=games[0]
  expect(dresser(undefined)).toBeUndefined()
  expect(dresser({...project,format:'2d'})).toBeUndefined()
  expect(dresser({...project,scripts:[{...project.scripts[0],source:'let x=1'},...project.scripts.slice(1)]})).toBeUndefined()
  expect(dresser({...project,scripts:[{...project.scripts[0],source:'// @jotcade-base {broken\n'},...project.scripts.slice(1)]})).toBeUndefined()
})
test('a creator can turn the scenery off and on again',()=>{
  const [,project]=games[0],lit=setDirection(project,artStyle('polar'))
  for(const game of [project,lit]){
    const plain=setPlain(game,true)
    expect(isPlain(plain)).toBe(true)
    expect(dresser(plain)).toBeUndefined()
    expect(projectDirection(plain)?.id).toBe(projectDirection(game)?.id)
    expect(sceneModels(plain).length).toBeLessThan(sceneModels(game).length)
    expect(setPlain(plain,true)).toBe(plain)
    expect(setPlain(plain,false)).toEqual(game)
    // An AI edit writes a new draw file.
    expect(isPlain(keepModels(game,plain))).toBe(true)
    expect(keepModels(game,game)).toBe(game)
    const [a,b]=[plain,game].map(g=>{const sim=createFree(g);for(let n=0;n<90;n++)sim.step(n%30<9?2:0);return sim.frame().commands})
    expect(a).toEqual(b)
  }
})
