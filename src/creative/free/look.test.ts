import {describe,it,expect} from 'vitest'
import {rally,orbit} from './examples'
import {changeLook,inspectLook,verifyLook} from './look'
import {createFree,packFree} from './game'
import type {CreativeProject} from '../types'

const custom=(draw:string)=>({...rally,scripts:rally.scripts.map(f=>f.id==='draw'?{...f,source:draw}:f)})
const source=(p:CreativeProject)=>p.scripts.find(f=>f.id==='draw')!.source
describe('Studio art direction',()=>{
  it.each([orbit,rally])('preserves gameplay and unrelated files for $title',game=>{
    const look=inspectLook(game)
    expect(look.groups.length).toBeGreaterThan(0)
    expect(changeLook(game,look,look.sky?.kind,look.groups)).toBe(game)
    const updated=verifyLook(changeLook(game,look,'grove',look.groups.map(g=>({color:'#ff7744',finish:g.finish&&'wood'}))))
    expect(source(updated)).toContain("backdrop('grove')")
    expect(updated.scripts.filter(f=>f.id!=='draw')).toEqual(game.scripts.filter(f=>f.id!=='draw'))
    const a=createFree(game),b=createFree(updated)
    for(const mask of [0,2,4,0,16,1,64,8]){
      a.step(packFree(mask))
      b.step(packFree(mask))
      expect({...b.frame(),commands:[]}).toEqual({...a.frame(),commands:[]})
    }
    expect(b.frame().commands.some(c=>c.material==='wood')).toBe(game.format==='3d')
  })
  it('preserves parentheses, comments, text and dynamic colors while replacing material groups',()=>{
    const p=custom("// box('old')\nbox ((1+2),0,0,3,1,3,'#abc123');\nbox(0,1,1,1,1,1,'#ABC123');\ntext('red',1,2,10,'#abc123');\nbox(2,3,4,2,4,2,tick?'#123456':'#abcdef')")
    const look=inspectLook(p)
    expect(look.groups).toHaveLength(1)
    expect(look.groups[0].chips).toHaveLength(2)
    const next=verifyLook(changeLook(p,look,'orbit',[{color:'#dd1199',finish:'lava'}]))
    expect(source(next)).toContain("surface('lava',(1+2)")
    expect(source(next)).toContain("text('red',1,2,10,'#abc123')")
    expect(source(next)).toContain("tick?'#123456':'#abcdef'")
    const back=verifyLook(changeLook(next,inspectLook(next),'dunes',[{color:'#116688',finish:'plain'}]))
    expect(source(back)).not.toContain('surface(')
    expect(source(back)).toContain("box((1+2)")
  })
  it('only clears a full-screen opaque fill when a different panorama is chosen explicitly',()=>{
    const p=custom("backdrop('reef');rect(0,0,960,540,'#172331');rect(0,380,960,160,'#283050');")
    const look=inspectLook(p)
    expect(changeLook(p,look,'reef',look.groups)).toBe(p)
    expect(source(changeLook(p,look,'grove',look.groups))).toBe("backdrop('grove');;rect(0,380,960,160,'#283050');")
  })
  it('respects authored backgrounds and helper declarations',()=>{
    for(const draw of ["if(tick)sky('red');","clear('red');sky('blue');","function backdrop(x){}","streamWorld(3,8,'alpine');","sky(tick?'red':'blue');"]){
      expect(inspectLook(custom(draw)).sky).toBeUndefined()
    }
    expect(inspectLook(orbit,true).sky).toBeUndefined()
    expect(inspectLook(custom("function surface(a){}box(1,2,3,4,5,6,'#111111')")).groups[0].finish).toBeUndefined()
  })
  it('does not inject free text from edited controls',()=>{
    const look=inspectLook(rally)
    expect(()=>changeLook(rally,look,'aurora',[{color:"');win()"}])).toThrow(/color/)
    expect(()=>changeLook(rally,look,'unlisted' as 'reef',[])).toThrow(/backdrop/)
  })
})
