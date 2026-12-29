import {describe,expect,it} from 'vitest'
import type {DrawCommand} from './api'
import {drawFlat} from './drawing'
import {backing,contrast,luminance,readableInk,settleText} from './textFlow'

// Every letter is half as wide as the font is tall, which is close to the real one.
function setup(){
  const calls:unknown[][]=[]
  const ctx=new Proxy({canvas:{width:960,height:540},font:'',
    measureText(s:string){
      const size=Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1]??20)
      return {width:s.length*size*.5,actualBoundingBoxAscent:size*.4,actualBoundingBoxDescent:size*.4}
    }},{
    get(target,key,self){return Reflect.has(target,key)?Reflect.get(target,key,self):(...a:unknown[])=>{calls.push([key,...a])}},
  }) as unknown as CanvasRenderingContext2D
  return {ctx,calls}
}
const text=(s:string,x:number,y:number,size=22,align='center',ink='#ffffff'):DrawCommand=>({op:'text',args:[s,x,y,size,ink,align]})
const rect=(x:number,y:number,w:number,h:number,color='#112233'):DrawCommand=>({op:'rect',args:[x,y,w,h,color]})
function lines(commands:DrawCommand[],tick=0,ctx=setup().ctx){
  const labels:Parameters<typeof settleText>[2]=new Map()
  settleText(ctx,commands,labels,tick)
  return commands.filter(c=>c.op==='text').map(c=>{
    const l=labels.get(c),[s,x,y,size,,align]=c.args as [string,number,number,number,string,string]
    const at={x:l?.x??x,y:l?.y??y,size:l?.size??size},w=Math.min(l?.limit??Infinity,s.length*at.size*.5)
    const left=at.x-w*(align==='left'?0:align==='right'?1:.5)
    return {...at,left,right:left+w,top:at.y-at.size*.4,bottom:at.y+at.size*.4,label:l}
  })
}
const apart=(all:ReturnType<typeof lines>)=>all.every((a,i)=>all.every((b,j)=>i===j||a.right<=b.left||b.right<=a.left||a.bottom<=b.top+1||b.bottom<=a.top+1))

describe('text that a program placed badly',()=>{
  it('leaves a good layout alone',()=>{
    const all=lines([text('Score 10',24,30,24,'left'),text('Lives 3',936,30,24,'right'),text('Collect five gems',480,505)])
    expect(all.every(l=>!l.label)).toBe(true)
  })
  it('moves covered lines apart in their order, at the top and at the bottom',()=>{
    const top=lines([text('First instruction line of the game',480,30),text('Second instruction line here',480,40),text('Shield 5  Panels 0 of 3',480,44)])
    expect(apart(top)).toBe(true)
    expect(top[0].y).toBe(30);expect(top[1].y).toBeLessThan(top[2].y)
    const bottom=lines([text('Aim behind the wall and press Space',480,500),text('Controls: left, right, A to fire',480,512)])
    expect(apart(bottom)).toBe(true)
    expect(bottom[1].y).toBe(512);expect(bottom[0].y).toBeLessThan(500)
  })
  it('brings a line inside the picture and gives it a natural width',()=>{
    const [title,help]=lines([rect(16,12,220,60),text('Museum',126,30,22),text('Arrows or WASD to move. Space takes a photo of a statue.',126,54,20)])
    expect(title.label).toBeUndefined()
    expect(help.left).toBeGreaterThanOrEqual(8)
    expect(help.right-help.left).toBeCloseTo(56*10,0)
    expect(help.label?.plate).toBeTruthy()
    const [long]=lines([text('x'.repeat(120),480,300,20)])
    expect(long.left).toBeGreaterThanOrEqual(7);expect(long.right).toBeLessThanOrEqual(953)
    expect(long.size).toBeGreaterThanOrEqual(10)
  })
  it('keeps a caption on its button and moves the loose line',()=>{
    const [button,loose]=lines([rect(400,480,160,40),text('Build',480,500,20),text('Tap the button to build a tower',480,496,20)])
    expect(button.label).toBeUndefined()
    expect(loose.bottom).toBeLessThanOrEqual(button.top+1)
  })
  it('never moves text that follows an actor, or the HUD because of it',()=>{
    const {ctx}=setup()
    for(let tick=1;tick<20;tick++){
      const [hud,tag]=lines([text('Collect the red keys',480,40),text('Guard',300+tick*12,42,18)],tick,ctx)
      if(tick>1){expect(tag.label).toBeUndefined();expect(hud.label).toBeUndefined()}
    }
  })
  it('forgets the tiles that a large card covers',()=>{
    const tile=rect(440,120,60,60),title=text('A title that is wider than a tile',480,150,30)
    expect(lines([tile,title])[0].label).toBeDefined()
    expect(lines([tile,rect(170,96,620,330),title])[0].label).toBeUndefined()
    expect(lines([tile,rect(170,96,620,330,'rgba(0,0,0,0.2)'),title])[0].label).toBeDefined()
  })
  it('keeps a shadow under its text',()=>{
    const [,shadow,front]=lines([text('A long first line of text',480,40),text('Second line',482,46,22,'center','#000000'),text('Second line',480,44)])
    expect([shadow.x-front.x,shadow.y-front.y]).toEqual([-2,-2].map(Math.abs))
  })
  it('reads what glass panels do to the scene behind a text',()=>{
    const color=(v?:string|number)=>String(v),at=(luma:number|undefined,...list:DrawCommand[])=>backing(list,list.length,50,20,color,()=>luma)
    const glass=rect(0,0,200,60,'rgba(5,6,12,0.88)')
    expect(at(.9,glass).luma).toBeLessThan(.03)
    expect(at(.9,glass).panel).toBe(true)
    expect(at(undefined,glass).luma).toBeLessThan(.03)
    // A light veil hardly changes a bright scene, and is no panel.
    expect(at(.9,rect(0,0,200,60,'rgba(0,0,0,0.2)'))).toMatchObject({panel:false})
    expect(at(.9,rect(0,0,200,60,'rgba(0,0,0,0.2)')).luma).toBeGreaterThan(.4)
    expect(at(undefined,rect(0,0,200,60,'rgba(0,0,0,0.2)')).luma).toBeUndefined()
    // A paddle under one word of a long line is not what the line stands on.
    const paddle=rect(30,10,40,20,'#ffffff')
    expect(backing([paddle],1,50,20,color,()=>.01,300).luma).toBe(.01)
    expect(backing([paddle],1,50,20,color,()=>.01,60).luma).toBe(1)
    // Glass over a solid card shows the card. Glass beside the text does nothing.
    expect(at(.1,rect(0,0,200,60,'#ffffff'),rect(0,0,200,60,'rgba(0,0,0,0.3)')).luma).toBeGreaterThan(.3)
    expect(at(.5,rect(300,0,200,60,'rgba(0,0,0,0.9)')).luma).toBe(.5)
  })
  it('makes dark ink readable on a dark scene and keeps good colors',()=>{
    expect(readableInk('#ffd23f',.02)).toBe('#ffd23f')
    expect(readableInk('#123456',undefined)).toBe('#123456')
    // A bright word on a sunlit wood gets brighter, never suddenly black.
    expect(luminance(readableInk('#66e4ff',.33))!).toBeGreaterThan(.66)
    for(const [ink,behind] of [['#1a2440','#10182d'],['#ffffff','#f5f1dd'],['#777777','#808080']])
      expect(contrast(luminance(readableInk(ink,luminance(behind)))!,luminance(behind)!)).toBeGreaterThan(4)
    const {ctx,calls}=setup()
    drawFlat(ctx,[{op:'clear',args:['#0b1220']},text('Dark on dark',480,270,22,'center','#101a30')],String)
    expect(calls.some(c=>c[0]==='fillText')).toBe(true)
    expect(luminance(String(ctx.fillStyle))).toBeGreaterThan(.3)
  })
})
