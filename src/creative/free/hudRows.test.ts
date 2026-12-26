import {describe,expect,it} from 'vitest'
import type {DrawCommand} from './api'
import {layoutHUD} from './hud'

const panel=(x:number,y:number,w:number,h:number):DrawCommand=>({op:'rect',args:[x,y,w,h,'#112233',10]})
const text=(s:string,x:number,y:number,size=22,align='center'):DrawCommand=>({op:'text',args:[s,x,y,size,'#ffffff',align]})
const ctx={
  font:'',
  measureText(this:{font:string},s:string){
    const size=Number(this.font.split(' ')[1].slice(0,-2))
    const width=[...s].reduce((sum,char)=>sum+size*(char==='i'?.2:char==='W'?.9:.52),0)
    return {width,actualBoundingBoxAscent:size*.51,actualBoundingBoxDescent:size*.46}
  },
} as unknown as CanvasRenderingContext2D

describe('screen-edge status rows',()=>{
  it.each([320,390,864])('keeps the full hint on a shared banner and moves the side counters together at %i px',display=>{
    const hint=text('Hold both arrows to charge the pump. Space waters. E turns on the light.',480,506)
    const status=text('Crystals 2     Light out     Score 15',480,470,24)
    const left=text('Pump 12 / 15',160,510,22,'left')
    const right=text('Hold both arrows',800,510,22,'right')
    const commands=[panel(74,468,812,48),hint,status,left,right]
    const original=structuredClone(commands)
    const hud=layoutHUD(ctx,commands,display)
    const above=hud.get(status)!,middle=hud.get(hint)!,below=hud.get(left)!
    expect(above.y+above.size/2+3).toBeLessThan(middle.y-middle.size/2)
    expect(middle.y+middle.size/2+3).toBeLessThan(below.y-below.size/2)
    expect(middle).toMatchObject({x:480,backed:true,limit:802})
    expect(above.backed||below.backed).toBe(false)
    expect(below.x).toBe(160)
    expect(below.y+below.size/2).toBeLessThan(540)
    expect(hud.get(right)).toMatchObject({x:800,y:below.y})
    expect(commands).toEqual(original)
  })

  it('uses rendered widths and preserves a separate button and graphics',()=>{
    const button=text('Dash',850,490,24)
    const props=[panel(16,460,660,60),panel(740,460,200,64),button]
    const near=text('Readout',120,494,22,'left')
    const narrow=text('i'.repeat(36),350,494)
    const wide=text('W'.repeat(36),350,494)
    const clear=layoutHUD(ctx,[...props,near,narrow],864)
    expect(clear.get(near)?.y).toBe(494)
    expect(clear.get(narrow)?.y).toBe(494)
    const crowded=layoutHUD(ctx,[...props,near,wide],864)
    expect(crowded.get(button)).toEqual(clear.get(button))
    expect(Math.abs(crowded.get(near)!.y-crowded.get(wide)!.y)).toBeGreaterThan(22)
  })

  it('prevents mobile scaling from merging vertically stacked readouts inside a small panel',()=>{
    const labels=[text('Air',134,35,24),text('Light',134,63),text('Treasure',134,89)]
    const hud=layoutHUD(ctx,[panel(24,24,220,76),...labels],320)
    for(const item of labels){
      expect(hud.get(item)).toMatchObject({x:134,y:item.args[2],size:item.args[3],backed:true})
    }
  })

  it('leaves nearby world text in place and fits the HUD before it',()=>{
    const lines=[text('Heading',480,34,28),text('Directions',480,64),text('Status',480,92)]
    const world=text('Goal',480,120)
    const hud=layoutHUD(ctx,[...lines,world],320)
    expect(hud.has(world)).toBe(false)
    const [a,b,c]=lines.map(line=>hud.get(line)!)
    expect(a.y-a.size/2).toBeGreaterThan(0)
    expect(b.y-a.y).toBeGreaterThanOrEqual(30)
    expect(c.y-b.y).toBeGreaterThanOrEqual(30)
    expect(c.y+c.size/2).toBeLessThan(109)
  })

  it('keeps authored shadow layers together and never moves a control label off its own panel',()=>{
    const shadow=text('W'.repeat(27),482,499)
    const primary=text('W'.repeat(27),480,497)
    const button=text('Shield',858,497,24)
    const hud=layoutHUD(ctx,[panel(70,466,820,56),panel(766,468,174,54),shadow,primary,button],864)
    expect(hud.get(primary)).toMatchObject({x:480,y:497,backed:true})
    expect(hud.get(shadow)).toMatchObject({x:482,y:499,backed:true})
    expect(hud.get(button)).toMatchObject({x:858,y:497,backed:true})
  })

  it('makes no partial move if a stack cannot fit or is a large grid',()=>{
    for(const n of [5,15]){
      const lines=Array.from({length:n},(_,i)=>text('W'.repeat(20)+i,480,22,36))
      const hud=layoutHUD(ctx,[panel(32,0,896,70),...lines],864)
      for(const line of lines)expect(hud.get(line)).toMatchObject({x:480,y:22})
    }
  })
})
