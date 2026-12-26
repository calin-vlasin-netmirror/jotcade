import {describe,it,expect} from 'vitest'
import {rally,orbit} from './examples'
import {createFree,packFree} from './game'
import {artStyles,projectDirection,setDirection} from '../../graphicsDirector'
import {checked,decorate,localEdit,paintSelection,pushEdit,startHistory,travel} from './canvasEdits'
import {anchor,hit,members,pickScene,region,targetBrief} from './pickScene'

function custom(draw:string,game=orbit){
  return {...game,scripts:game.scripts.map(s=>s.id==='draw'?{...s,source:draw}:s)}
}
const source=(game:typeof orbit)=>game.scripts.find(f=>f.id==='draw')!.source
const board=custom("clear('#003456');rect(140,140,120,120,'#fedcba');circle(200,200,40,'#facade');circle(340,200,40,'#facade');")
const room=custom("sky('#345678','#345678');camera(0,4,8,0,1,0,60);box(0,1,0,2,2,2,'#ced987',0.42);box(0,0,-3,2,2,2,'#ced987');",rally)
const patch={area:{x:160,y:180,w:100,h:100}}
const center={x:480,y:270}
describe('Visible part and area editing',()=>{
  it('picks by paint order, shape extents and centers regardless of drag direction',()=>{
    const scene=pickScene(board)
    expect(hit(scene,{x:200,y:200})).toBe(2)
    expect(hit(scene,{x:166,y:166})).toBe(1)
    expect(hit(scene,{x:295,y:200})).toBeUndefined()
    expect(region({x:260,y:280},{x:160,y:180})).toEqual(patch.area)
    expect(members(scene,patch).map(p=>p.index)).toEqual([1,2])
    const brief=targetBrief(scene,patch,'Make them spin')
    expect(brief).toContain('Make them spin')
    expect(brief).toContain('960×540')
    expect(brief).toContain('circle (screen x,y 200, 200, #facade)')
    expect(brief).not.toContain('340, 200')
  })
  it('tests triangles and line segments rather than their full rectangles',()=>{
    const scene=pickScene(custom("triangle(0,0,100,0,0,100,'#888888');line(200,200,260,300,'#999999',8);"))
    expect(hit(scene,{x:20,y:20})).toBe(0)
    expect(hit(scene,{x:90,y:90})).toBeUndefined()
    expect(hit(scene,{x:230,y:250})).toBe(1)
    expect(hit(scene,{x:230,y:280})).toBeUndefined()
  })
  it('projects through the game camera to the closest rotated box and ground',()=>{
    const scene=pickScene(room)
    expect(hit(scene,center)).toBe(2)
    expect(anchor(scene,center)).toEqual([0,0,-2.67])
    expect(anchor(scene,{x:480,y:0})).toBeUndefined()
    const next=localEdit(scene,{index:2},'Fă-l din sticlă')!
    expect(next.frame.commands[2].material).toBe('glass')
    expect(next.frame.commands[3]).toEqual(scene.frame.commands[3])
    expect(targetBrief(scene,{index:2},'Rotate')).toContain('world x,y,z 0, 1, 0')
  })
  it('edits only the selected literal when another call has the same fill',()=>{
    const scene=pickScene(board)
    const next=localEdit(scene,{index:2},'Fă-l roșu!')!
    expect(next.frame.commands[2].args.at(-1)).toBe('#fa494f')
    expect(next.frame.commands[3]).toEqual(scene.frame.commands[3])
    expect(scene.frame.commands[2].args.at(-1)).toBe('#facade')
    const all=localEdit(next,patch,'Make it blue')!
    expect(all.frame.commands.slice(1).map(c=>c.args.at(-1))).toEqual(['#358bff','#358bff','#facade'])
    expect(localEdit(scene,{index:2},'Make it blue and change the rules')).toBeUndefined()
    expect(()=>paintSelection(scene,{index:2},"');win()")).toThrow(/color/)
  })
  it('requires explicit permission for linked loop instances and preserves original source',()=>{
    const game=custom("for(let k=0;k<3;k++){circle(k*50+50,50,20,'#abc123')}")
    const scene=pickScene(game)
    expect(()=>localEdit(scene,{index:1},'#123456')).toThrow(/linked/)
    const changed=localEdit(scene,{index:1},'#123456',true)!
    expect(changed.frame.commands.map(c=>c.args.at(-1))).toEqual(Array(3).fill('#123456'))
    const reset=localEdit(changed,{index:1},'#abc123',true)!
    expect(source(reset.project)).toBe(source(game))
    expect(source(game)).not.toContain('@jotcade')
  })
  it.each([board,room])('places scenery in $format, preserves lighting, audio and gameplay',game=>{
    const marked=custom(source(game)+'\n// @jotcade-audio-v1 2',game)
    const scene=pickScene(setDirection(marked,artStyles[1]))
    const area={area:{x:300,y:290,w:300,h:120}}
    const changed=localEdit(scene,area,'Adaugă 4 copaci aici')!
    expect(changed.items.filter(c=>c.name==='tree')).toHaveLength(4)
    expect(source(changed.project)).toContain('// @jotcade-audio-v1 2\n// @jotcade-light-v1 polar')
    expect(projectDirection(changed.project)).toEqual(artStyles[1])
    const a=createFree(game),b=createFree(changed.project)
    for(const mask of [0,2,4,0,16,1,64,8]){
      a.step(packFree(mask));b.step(packFree(mask))
      expect(b.snapshot()).toEqual(a.snapshot())
    }
    expect(()=>decorate(scene,area,'tree',17)).toThrow(/16/)
    expect(()=>decorate(scene,{index:1},'rock',1)).toThrow(/rectangle/)
    expect(localEdit(scene,area,'Add 4 trees and a dragon')).toBeUndefined()
    expect(()=>checked(scene,scene.project)).toThrow(/already/)
  })
  it('nudges literal geometry in screen and world coordinates, leaving collision rules intact',()=>{
    const a=localEdit(pickScene(board),{index:2},'Mută-l la dreapta')!
    expect(a.frame.commands[2].args[0]).toBe(212)
    const b=localEdit(a,{index:1},'Make it larger')!
    expect(b.frame.commands[1].args.slice(0,4)).toEqual([128,128,144,144])
    const c=localEdit(pickScene(room),{index:2},'Move it forward')!
    expect(c.frame.commands[2].args[2]).toBe(-.25)
    const d=localEdit(c,{index:2},'Fă-l mai mic')!
    expect(d.frame.commands[2].args.slice(3,6)).toEqual([1.67,1.67,1.67])
    expect(d.project.scripts.slice(0,2)).toEqual(room.scripts.slice(0,2))
    const moving=custom("circle(s.x,200,40,'#abcdef');")
    expect(()=>localEdit(pickScene(moving),{index:0},'Move left')).toThrow(/controls/)
    expect(()=>localEdit(pickScene(board),{index:1},'Move back')).toThrow(/3D/)
  })
  it('branches safely after an undo and caps the history',()=>{
    const a=pickScene(board),b=localEdit(a,undefined,'Set lighting to neon')!,c=localEdit(a,undefined,'Schimbă iluminarea în apus')!
    const h=pushEdit(startHistory(a),b)
    const undone=travel(h,-1)
    expect(undone.at).toBe(0)
    expect(travel(undone,1)).toEqual(h)
    const other=pushEdit(undone,c)
    expect(other.frames).toEqual([a,c])
    let many=other
    for(let i=0;i<30;i++)many=pushEdit(many,i%2?b:c)
    expect(many.frames).toHaveLength(21)
    expect(many.at).toBe(20)
  })
})
