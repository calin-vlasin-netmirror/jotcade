import {describe,expect,it} from 'vitest'
import {orbit,rally} from '../creative/free/examples'
import {physicsDemo} from '../creative/free/physicsDemo'
import {worldDemo} from '../creative/free/worldDemo'
import {tide} from '../creative/free/tide'
import {skyforge} from '../creative/free/skyforge'
import {inspectProject,patchInspector} from '../creative/free/inspector'
import {createFree,packFree} from '../creative/free/game'
import {initialProp,withLayout} from '../creative/free/layout'
import {convertProject} from './convert'

describe('Creative view conversion',()=>{
  for(const p of [orbit,tide,rally,physicsDemo,skyforge]){
    it('retains '+p.title+' gameplay and replaces drawing with an editable view',()=>{
      const before=structuredClone(p),target=p.format==='2d'?'3d':'2d'
      const changed=convertProject(p,target)
      expect(p).toEqual(before)
      expect(changed).toEqual(convertProject(p,target))
      expect(convertProject(changed,p.format!)).toEqual(p)
      expect(changed.format).toBe(target)
      expect(changed.scripts[1]).toEqual(p.scripts[1])
      const a=createFree(p),b=createFree(JSON.parse(JSON.stringify(changed)))
      const ops=b.frame().commands.map(c=>c.op)
      if(target==='3d'){
        expect(ops).toContain('camera')
        expect(ops.some(op=>['model','cylinder','box'].includes(op))).toBe(true)
      }else{
        expect(ops.some(op=>['camera','box','sphere','model','cone','cylinder'].includes(op))).toBe(false)
        expect(ops.some(op=>['sprite','circle','rect'].includes(op))).toBe(true)
      }
      for(let j=0;j<120;j++){
        const input=packFree(j<60?4:j===60?16:2)
        a.step(input);b.step(input)
        if(j%10===0){
          a.frame()
          for(const {args} of b.frame().commands)for(const v of args)if(typeof v==='number')expect(Number.isFinite(v)).toBe(true)
        }
      }
      expect(a.snapshot()).toEqual(b.snapshot())
    })
  }
  it('does not replace draw-like text in strings or comments',()=>{
    const p=structuredClone(orbit)
    p.scripts[2].source+="\n// circle(4,5,6,c)\ntext('sprite(100)',45,45,20,'#fff');"
    expect(convertProject(p,'3d').scripts[2].source).toContain("// circle(4,5,6,c)\ntext('sprite(100)'")
  })
  it('never discards hand-edited view helpers when returning to the original format',()=>{
    const raised=convertProject(orbit,'3d')
    raised.scripts.at(-1)!.source+='\n// Important edit'
    expect(()=>convertProject(raised,'2d')).toThrow(/edited/)
  })
  it('keeps settings editable in a converted view and retains Inspector edits on return',()=>{
    const raised=convertProject(orbit,'3d')
    const field=inspectProject(raised).find(f=>f.label==='Ship · Color')!
    const painted=patchInspector(raised,new Map([[field.id,'#d417a8']]))
    const restored=convertProject(painted,'2d')
    expect(createFree(restored).frame().commands.find(c=>c.args[0]==='ship')?.args).toContain('#d417a8')
  })
  it('rejects incompatible terrain, generated placement layers and non-programmable formats',()=>{
    expect(()=>convertProject(worldDemo,'2d')).toThrow(/terrain|environment/)
    expect(()=>convertProject(withLayout(orbit,[initialProp('2d')]),'3d')).toThrow(/placement/)
    expect(()=>convertProject({...orbit,format:undefined},'3d')).toThrow(/programmable/)
    expect(convertProject(orbit,'2d')).toBe(orbit)
  })
})
