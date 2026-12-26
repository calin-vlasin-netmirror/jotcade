import {expect,test} from 'vitest'
import {checkProject} from '../project'
import {orbit} from './examples'
import {createFree} from './game'
import {programGuide} from './guide'
import {sprite,spriteStamps} from './sprites'

test('2D animal aliases survive validation and select the right sprite on every frame',()=>{
  const kinds=['bunny','hare','iepure','rabbit','wolf','LUP','wolves','lupi']
  const project={...orbit,scripts:[
    {id:'init',source:'s.x=40'},
    {id:'update',source:'s.x++;if(i.pressA)win()'},
    {id:'draw',source:kinds.map((kind,n)=>"sprite('"+kind+"',s.x+"+n*85+",260,64,'#fefefe')").join(';')},
  ]}
  expect(checkProject(project)).toEqual([])
  const sim=createFree(project)
  for(let frame=0;frame<2;frame++){
    const commands=sim.frame().commands
    expect(commands.map(c=>c.args[0])).toEqual(['rabbit','rabbit','rabbit','rabbit','wolf','wolf','wolf','wolf'])
    expect(commands[0].args[1]).toBe(40+frame)
    sim.step()
  }
  expect(programGuide('2d')).toContain("sprite('rabbit'")
  expect(programGuide('auto',true)).toContain("sprite('wolf'")
})

function canvas(){
  const ops:unknown[][]=[]
  const ctx=new Proxy({canvas:{},fillStyle:''},{
    get(target,key){
      if(Reflect.has(target,key))return Reflect.get(target,key)
      return (...args:unknown[])=>ops.push([key,...(key==='fill'?[target.fillStyle]:args)])
    },
  }) as unknown as CanvasRenderingContext2D
  return {ctx,ops}
}

test('animal silhouettes keep the requested fur color, distinct features and the 100-unit decal frame',()=>{
  for(const name of ['rabbit','wolf']){
    const {ctx,ops}=canvas()
    sprite(ctx,name,0,0,100,'#84b6ca',0)
    expect(ops).toContainEqual(['fill','#84b6ca'])
    expect(ops.at(-1)).toEqual(['restore'])
    for(const [op,...args] of ops){
      if(op==='ellipse'){
        const [x,y,rx,ry]=args.map(Number)
        expect(Math.max(Math.abs(x)+rx,Math.abs(y)+ry)).toBeLessThanOrEqual(48)
      }else if(['moveTo','lineTo','quadraticCurveTo','bezierCurveTo'].includes(String(op)))
        expect(args.every(n=>Math.abs(Number(n))<=48)).toBe(true)
    }
    const wheels=ops.filter(([op,,,rx,ry])=>op==='ellipse'&&rx===5&&ry===5)
    expect(wheels).toHaveLength(name==='rabbit'?4:0)
    if(name==='wolf')expect(ops).toContainEqual(['fill','#ffba32'])
    expect(ops.filter(([op])=>op==='fill').length).toBeLessThan(60)
  }
})

test('repeated small actors reuse stamps without mixing the player and the pack',()=>{
  const {ctx}=canvas()
  Object.assign(ctx.canvas,{ownerDocument:{createElement:()=>({getContext:()=>canvas().ctx})}})
  const stamp=spriteStamps(ctx,1)!
  const get=(kind:string)=>stamp(kind,'#ffe2bb',56)
  expect(get('rabbit')).toBeUndefined()
  const rabbit=get('rabbit')
  expect(rabbit).toBeDefined()
  expect(get('rabbit')).toBe(rabbit)
  expect(get('wolf')).toBeUndefined()
  const wolf=get('wolf')
  expect(wolf).toBeDefined()
  expect(wolf).not.toBe(rabbit)
})
