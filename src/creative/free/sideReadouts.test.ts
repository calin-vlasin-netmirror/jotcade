import {describe,expect,it} from 'vitest'
import type {DrawCommand} from './api'
import {drawFlat} from './drawing'
import {contrast,luminance} from './textFlow'
import {keyline} from './hud'

const rect=(x:number,y:number,w:number,h:number,color='#b6fff8'):DrawCommand=>({op:'rect',args:[x,y,w,h,color]})
const text=(s:string,x=24,y=146,color='#ffffff',align='left'):DrawCommand=>({op:'text',args:[s,x,y,24,color,align]})
const field=rect(130,130,700,280)

function draw(commands:DrawCommand[],overlay=false,display=864){
  const calls:unknown[][]=[]
  const ctx=new Proxy({
    canvas:{width:display,height:display*9/16},
    measureText:(s:string)=>({width:s.length*12,actualBoundingBoxAscent:10,actualBoundingBoxDescent:10}),
    getImageData(){throw Error('Unexpected pixel read')},
  },{
    get(target,key){
      return Reflect.has(target,key)?Reflect.get(target,key):(...args:unknown[])=>calls.push([key,...args])
    },
  }) as unknown as CanvasRenderingContext2D
  drawFlat(ctx,commands,String,overlay,undefined,0,display)
  return {text:calls.filter(c=>c[0]==='strokeText'||c[0]==='fillText'),ink:ctx.strokeStyle,fill:String(ctx.fillStyle)}
}

describe('contrast for 2D side readouts',()=>{
  it.each([320,864])('outlines only the text runs crossing a similar fill at %i px, at the original anchors',display=>{
    const commands=[rect(110,110,740,320,'#1cc9c0'),field,text('Floare: mugure',24,116),text('Pompare: 0/15'),text('XP',24,176)]
    const original=structuredClone(commands)
    const result=draw(commands,false,display)
    expect(result.text).toEqual([
      ['strokeText','Floare: mugure',24,116],['fillText','Floare: mugure',24,116],
      ['strokeText','Pompare: 0/15',24,146],['fillText','Pompare: 0/15',24,146],
      ['fillText','XP',24,176],
    ])
    expect(result.ink).toBe(keyline('#ffffff'))
    expect(commands).toEqual(original)
  })
  it('checks the left end of a right-aligned counter and lightens dark ink over a dark scene',()=>{
    const result=draw([rect(130,130,700,280,'#151525'),text('Time left: 24',936,250,'#171829','right')])
    expect(result.text.at(-1)).toEqual(['fillText','Time left: 24',936,250])
    expect(contrast(luminance(result.fill)!,luminance('#151525')!)).toBeGreaterThan(4.4)
  })
  it('respects draw order, panels, shadow layers, translucent effects and non-HUD text',()=>{
    const label=text('Time left: 24')
    for(const commands of [
      [label,field],[field,rect(0,0,960,540,'#112233'),label],[field,rect(10,122,230,48),label],
      [field,text('Time left: 24',26,148,'#001122'),label],[field,text('Time left: 24',24,146,'rgba(240,250,254,0.5)')],
      [field,text('World object',480,240,'#ffffff','center')],[field,text('World object',320,220)],
    ])expect(draw(commands).text.some(c=>c[0]==='strokeText')).toBe(false)
    expect(draw([field,label],true).text).toEqual([['fillText','Time left: 24',24,146]])
  })
})
