import {afterEach,describe,expect,it,vi} from 'vitest'
import type {InstancedMesh} from 'three'
import type {Recipe} from '../../figures/recipe'
import {loadArtwork} from '../../loadArtwork'
import {isModelSpec} from '../../modelSpec'
import {getHero} from '../catalog'
import type {ArenaSpec} from '../types'
import {registerHeroModels} from './heroImport'
import {makeUnitVisual} from './models'
import {draftFrost,frostSpec} from './spec'

afterEach(()=>{vi.unstubAllGlobals()})
const id=frostSpec.heroes[0]
const child:Recipe={figure:1,name:'Child',lines:[
  'tube body #3a7bd5 path 0,34,0,10,8 0,56,0,12,8','ball head #f2c9a0 at 0,78,0 size 34','eyes head #223344 at 7,80,14 size 6 style dot',
  'tube arm #f2c9a0 path 12,56,0,4 34,58,0,3.5 mirror','box arm #888888 at 38,66,0 size 3,26,3','tube leg #333355 path 6,34,0,5 6,18,0,4.5 6,3,1,5 mirror']}
function dressed(){
  const spec:ArenaSpec={...structuredClone(frostSpec),modelSlots:{modelHero:id}}
  registerHeroModels(spec,{recipes:{modelHero:child}})
  const unit=draftFrost(id,0,52,spec).units[0],visual=makeUnitVisual(unit,spec)
  const mesh=()=>visual.root.children.find(c=>(c as InstancedMesh).isInstancedMesh&&c.visible) as InstancedMesh
  const play=()=>Array.from(mesh().geometry.getAttribute('play').array.slice(0,4))
  return {unit,visual,mesh,play}
}
describe('a hero made to order',()=>{
  it('arrives with its recipe, next to the plain parts for the other games',async()=>{
    vi.stubGlobal('fetch',async()=>new Response(JSON.stringify(child),{headers:{'content-type':'application/json'}}))
    const loaded=await loadArtwork({modelHero:'model-child'})
    expect(loaded.recipes).toEqual({modelHero:child})
    expect(isModelSpec(loaded.modelHero)).toBe(true)
  })
  it('is drawn with its own moves, which follow the clock of the match',()=>{
    const {unit,visual,play,mesh}=dressed()
    expect(visual.root.name).toBe('Custom '+getHero(frostSpec,id)!.name)
    visual.pose(1,false,0,{unit,tick:20})
    const calm=play()
    visual.pose(1.2,true,0,{unit,tick:24})
    visual.pose(1.4,true,0,{unit,tick:28})
    expect(play()[0]).not.toBe(calm[0])
    unit.windup={kind:'attack',aim:{x:0,y:0},target:-1,start:30,until:40,power:1}
    const drawn=[30,34,37].map((tick,i)=>{visual.pose(2+i*.2,false,0,{unit,tick});return play()[0]+play()[2]})
    expect(drawn[0]).toBeLessThan(drawn[1]);expect(drawn[1]).toBeLessThan(drawn[2])
    unit.windup=undefined
    visual.pose(2.65,false,0,{unit,tick:41})
    const after=play()
    expect(after[0]+after[2]).toBeGreaterThan(drawn[2])
    // A blow that was called off has no follow-through.
    visual.pose(4,false,0,{unit,tick:60})
    unit.windup={kind:'attack',aim:{x:0,y:0},target:-1,start:60,until:70,power:1}
    visual.pose(4.2,false,0,{unit,tick:64})
    unit.windup=undefined
    visual.pose(4.3,false,0,{unit,tick:66});visual.pose(4.5,false,0,{unit,tick:70})
    expect(play()[1]).toBeLessThan(drawn[0])
    unit.hp-=5
    visual.pose(5,false,0,{unit,tick:80})
    expect(play()[3]).toBeGreaterThan(.4)
    expect(mesh().castShadow).toBe(true)
  })
  it('falls, fades and frees its memory once',()=>{
    const {unit,visual,mesh}=dressed()
    const gone=vi.fn();mesh().geometry.addEventListener('dispose',gone)
    unit.hp=0
    visual.pose(1,false,0);visual.pose(1.8,false,0)
    expect(visual.expired()).toBe(false)
    visual.pose(2.5,false,0)
    expect(visual.expired()).toBe(true)
    visual.dispose();visual.dispose()
    expect(gone).toHaveBeenCalledTimes(1)
  })
})
