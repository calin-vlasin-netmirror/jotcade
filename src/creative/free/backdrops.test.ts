import {expect,test} from 'vitest'
import {backdropKinds,type DrawCommand} from './api'
import {backdropTheme} from './backdrops'
import {drawFlat} from './drawing'
import {orbit} from './examples'
import {createFree} from './game'

const art:DrawCommand={op:'backdrop',args:['grove']}
const actor:DrawCommand={op:'circle',args:[530,210,45,'#fff']}

test('a Creative script can use each flat illustration without changing its simulation',()=>{
  for(const theme of backdropKinds){
    const game=createFree({...orbit,scripts:orbit.scripts.map(script=>
      script.id==='draw'?{...script,source:`backdrop('${theme}');circle(480,220,25,'#fff');`}:script)})
    game.step()
    const saved=game.snapshot()
    const commands=game.frame().commands
    expect(commands.map(c=>c.op)).toEqual(['backdrop','circle'])
    expect(backdropTheme(commands)).toBe(theme)
    expect(game.snapshot()).toEqual(saved)
  }
})

test('the last explicit background wins regardless of intervening gameplay draws',()=>{
  for(const op of ['clear','gradient','sky']){
    const color={op,args:['#112244','#9464cd']}
    expect(backdropTheme([color,actor,art,actor])).toBe('grove')
    expect(backdropTheme([art,actor,color,actor])).toBeUndefined()
  }
  expect(backdropTheme([actor])).toBeUndefined()
  for(const kind of ['toString','constructor','__proto__','',0,'#ffe180']){
    expect(backdropTheme([{op:'backdrop',args:[kind]}])).toBeUndefined()
  }
})

test('fallback, creator art and transparent HUD keep their original composition',()=>{
  const calls:unknown[][]=[]
  const ctx=new Proxy({canvas:{width:960,height:540}},{
    get(target,key){
      return Reflect.has(target,key)?Reflect.get(target,key):(...args:unknown[])=>calls.push([key,...args])
    },
  }) as unknown as CanvasRenderingContext2D
  const color=(v?:number|string)=>String(v)
  const image=(src:string)=>({src,naturalWidth:960,naturalHeight:540}) as HTMLImageElement
  const artwork={background:image('sky'),decoration:image('decal')}
  const events=()=>calls.filter(c=>c[0]==='drawImage'||c[0]==='fillRect')
  const commands=[{op:'clear',args:['#443089']},art,actor]
  // Node has no DOM. The previous flat color still works without Path2D.
  expect(drawFlat(ctx,commands,color)).toBe(2)
  expect(events()).toEqual([['fillRect',0,0,960,540]])
  expect(ctx.fillStyle).toBe('#fff')
  calls.length=0
  expect(drawFlat(ctx,commands,color,false,artwork)).toBe(3)
  expect(events()).toEqual([
    ['drawImage',artwork.background,0,0,960,540],
    ['drawImage',artwork.decoration,796,376,164,164],
  ])
  calls.length=0
  expect(drawFlat(ctx,commands,color,true,artwork)).toBe(1)
  expect(events()).toEqual([])
})
