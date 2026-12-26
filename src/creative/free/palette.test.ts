import {describe,it,expect} from 'vitest'
import {changeLook,inspectLook,verifyLook} from './look'
import {paletteOf,paletteHeader,paintSlot,recolor} from './palette'
import {lighthouse} from './lighthouse'
import {createFree} from './game'
import {compatibilitySource} from '../../catalog'
import {creativeWorld} from '../project'
import {inputs} from '../interactions'

describe('Art across files',()=>{
  it('recolors animated objects in a full game without modifying helper files or changing replay compatibility',()=>{
    const look=inspectLook(lighthouse)
    expect(look.groups.length).toBeGreaterThan(20)
    const amber=look.groups.find(g=>g.color==='#ffb025')!
    const block=look.groups.find(g=>g.finish==='plain'&&g!==amber)!
    expect(amber.layer).toBeDefined()
    expect(block.layer).toBeDefined()
    const edits=look.groups.map(g=>g===amber?{color:'#10fedc',finish:g.finish}:
      g===block?{color:'#106610',finish:'moss' as const}:g)
    const game=verifyLook(changeLook(lighthouse,look,undefined,edits))
    const edited=inspectLook(game)
    expect(changeLook(game,edited,undefined,edited.groups)).toBe(game)
    expect(compatibilitySource(creativeWorld(game))).toEqual(compatibilitySource(creativeWorld(lighthouse)))
    expect(game.scripts.filter(f=>f.id!=='draw')).toEqual(lighthouse.scripts.filter(f=>f.id!=='draw'))
    const g=createFree(game),ref=createFree(lighthouse)
    const marks=g.frame().commands
    expect(marks.filter(c=>c.args.includes('#10fedc'))).toHaveLength(amber.layer!.indices.length)
    expect(marks.some(c=>c.material==='moss'&&c.args.includes('#106610'))).toBe(true)
    for(const {bits,duration} of inputs('right 42;up 64;down 34;left 42;left 42;up 34;down 64;up 30;right 42')!){
      for(let i=0;i<duration;i++){
        g.step(bits);ref.step(bits)
        if(!(i%6)){g.frame();ref.frame()}
      }
      expect(g.snapshot()).toEqual(ref.snapshot())
    }
    expect(g.state.status).toBe('won')
    expect(changeLook(game,edited,undefined,look.groups)).toEqual(lighthouse)
    const shifted=changeLook(game,edited,'skyline',edited.groups)
    expect(shifted.scripts[2].source.match(/jotcade-palette-v1/g)).toHaveLength(1)
    expect(createFree(shifted).frame().commands[0].args[0]).toBe('skyline')
  })
  it('refuses malformed palettes without modifying the input or interpreting arbitrary data',()=>{
    for(const source of ['{}','[[1]]','[["box::#888888","#fefefe","void"]]','[["text::#112233","win()"]]','[["__proto__","#111111"]]']){
      expect(paletteOf(paletteHeader+source+'\n')).toBeUndefined()
    }
    expect(paintSlot({op:'text',args:['hi',1,1,18,'#00ff00']})).toBeUndefined()
    const key='box:water:#987654'
    const project=paletteOf(paletteHeader+JSON.stringify([[key,'#1fefef','plain']])+'\n')!
    const water={op:'box',args:[0,0,0,1,1,1,'#987654'],material:'water' as const}
    const sand={...water,material:'sand' as const,args:[...water.args]}
    recolor(water,project);recolor(sand,project)
    expect(water.material).toBeUndefined()
    expect(sand.args.at(-1)).toBe('#987654')
  })
})
