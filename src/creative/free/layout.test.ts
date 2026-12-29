import {describe,expect,it} from 'vitest'
import {createFree} from './game'
import {orbit,rally} from './examples'
import {coordinates,initialProp,layoutId,palette,position,propLimit,readLayout,withLayout} from './layout'
import {tide} from './tide'

describe('Creative placement layers',()=>{
  for(const p of [orbit,rally,tide]){
    it('round-trips '+p.title+' with the same simulation and no in-place edits',()=>{
      const f=p.format!,original=structuredClone(p),item=initialProp(f)
      const kinds=palette(f).slice(0,propLimit)
      const list=kinds.map((kind,i)=>({...item,kind,angle:i-4,x:f==='2d'?i*30:i-Math.floor(kinds.length/2)}))
      const edited=withLayout(p,list)
      expect(readLayout(edited)).toEqual(list)
      expect(edited.scripts.at(-1)?.id).toBe(layoutId)
      const sim=createFree(edited)
      const before=createFree(p)
      expect(sim.frame().commands.slice(-list.length).map(c=>c.args[0])).toEqual(kinds)
      expect(sim.frame().commands.slice(0,-list.length)).toEqual(before.frame().commands)
      for(let n=0;n<30;n++){sim.step(2);before.step(2)}
      expect(sim.snapshot()).toEqual(before.snapshot())
      expect(readLayout(withLayout(edited,[item]))).toEqual([item])
      expect(withLayout(edited,[])).toEqual(p)
      expect(p).toEqual(original)
    })
  }
  it('uses screen units and top-down X/Z snapping and clamps out-of-bounds drags',()=>{
    const p=initialProp('3d')
    expect(position('3d',p,515,298,true)).toMatchObject({x:1,y:1,z:1})
    expect(coordinates('3d',position('3d',p,-400,812,false))).toEqual({x:0,y:540})
    expect(position('2d',initialProp('2d'),17,37,true)).toMatchObject({x:30,y:30})
  })
  it('keeps custom code, fails closed if the helper changed and limits generated calls',()=>{
    const item=initialProp('2d')
    const p=withLayout(orbit,[item])
    p.scripts[2].source='// Author note\n'+p.scripts[2].source
    expect(withLayout(p,[item,item]).scripts[2].source).toBe(p.scripts[2].source)
    p.scripts.at(-1)!.source+='\n// Manual edit'
    expect(()=>withLayout(p,[])).toThrow(/edited/)
    const manual=withLayout(orbit,[item])
    manual.scripts[2].source+='\n// Custom code'
    expect(()=>withLayout(manual,[item])).toThrow(/edited/)
    expect(()=>withLayout(orbit,[{...item,kind:'unknown'}])).toThrow()
    expect(()=>withLayout(orbit,[{...item,color:'#112233);win()'}])).toThrow()
    expect(()=>withLayout(orbit,Array(33).fill(item))).toThrow()
    expect(()=>withLayout(orbit,[{...item,x:NaN}])).toThrow()
  })
})
