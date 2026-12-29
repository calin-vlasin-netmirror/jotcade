import {expect,test} from 'vitest'
import {figureCatalog,readPart} from '../../src/bases/action/figures'
import {drawings,fitted} from './figures'

const span=(lines:string[])=>{
  const at=lines.map(readPart).map(([shape,,,...n])=>{
    const v=n as number[]
    return shape===0?[v[0]-v[2],v[1]-v[2],v[0]+v[2],v[1]+v[2]]:shape===1?[v[0]-v[2]/2,v[1]-v[3]/2,v[0]+v[2]/2,v[1]+v[3]/2]:
      shape===2?[Math.min(v[0],v[2],v[4]),Math.min(v[1],v[3],v[5]),Math.max(v[0],v[2],v[4]),Math.max(v[1],v[3],v[5])]:
        [Math.min(v[0],v[2])-v[4]/2,Math.min(v[1],v[3])-v[4]/2,Math.max(v[0],v[2])+v[4]/2,Math.max(v[1],v[3])+v[4]/2]
  })
  return [0,1].map(k=>Math.min(...at.map(box=>box[k]))).concat([2,3].map(k=>Math.max(...at.map(box=>box[k]))))
}
const squirrel=['circle 0.15 -0.05 0.22 #8a5a3b','circle -0.02 -0.08 0.16 #a46a45','triangle -0.16 -0.02 -0.36 -0.18 -0.1 0.12 #8a5a3b flap','line 0.1 0.1 0.28 0.34 0.06 trim']

test('a drawing that is far too small fills the box like the built-in ones',()=>{
  const parts=fitted(squirrel),[left,top,right,bottom]=span(parts)
  expect(Math.max(right-left,bottom-top)).toBeCloseTo(1.8,1)
  expect(left+right).toBeCloseTo(0,1)
  expect(top+bottom).toBeCloseTo(0,1)
  expect(parts[2]).toMatch(/#8a5a3b flap$/)
  expect(parts[3]).toMatch(/ trim$/)
})
test('a figure that stands keeps its feet on the ground',()=>{
  expect(span(fitted(squirrel,true))[3]).toBeCloseTo(1,1)
  expect(span(fitted(['rect 0 0 1.8 .4 .1 body','circle .5 0 .3 trim'],true))[3]).toBeCloseTo(1,1)
})
test('rects that were given by their corner are drawn around their middle',()=>{
  const [left,top,right,bottom]=span(fitted(['rect -0.32 -0.32 0.64 0.64 0.03 #c58a4f','rect -0.28 -0.28 0.56 0.56 0.02 #d7a15f','line -0.32 0 0.32 0 0.03 dark']))
  for(const edge of [left,top])expect(edge).toBeCloseTo(-.9,1)
  for(const edge of [right,bottom])expect(edge).toBeCloseTo(.9,1)
  // Two halves beside each other are meant that way.
  const halves=['rect -.4 0 .8 1.8 0 body','rect .4 0 .8 1.8 0 trim']
  expect(fitted(halves)).toEqual(halves)
})
test('drawings of the right size stay as they are',()=>{
  for(const {parts} of figureCatalog)expect(fitted(parts).every(part=>readPart(part))).toBe(true)
  const kept=figureCatalog.filter(({parts})=>fitted(parts)===parts)
  expect(kept.length).toBeGreaterThan(figureCatalog.length*.7)
})
test('every mended line can be read again, however wild the drawing',()=>{
  let seed=7
  const luck=(a:number,b:number)=>{seed=seed*16807%2147483647;return (a+(b-a)*seed/2147483647).toFixed(2)}
  for(let k=0;k<400;k++){
    const parts=[`circle ${luck(-1.8,1.8)} ${luck(-1.8,1.8)} ${luck(.01,1.8)} body`,`rect ${luck(-1.8,1.8)} ${luck(-1.8,1.8)} ${luck(.02,1.8)} ${luck(.02,1.8)} ${luck(0,1)} trim bob`,
      `triangle ${luck(-1.8,1.8)} ${luck(-1.8,1.8)} ${luck(-1.8,1.8)} ${luck(-1.8,1.8)} ${luck(-1.8,1.8)} ${luck(-1.8,1.8)} #aabbcc`,`line ${luck(-.1,.1)} ${luck(-.1,.1)} ${luck(-.1,.1)} ${luck(-.1,.1)} ${luck(.01,.1)} dark`]
    const chosen=parts.slice(k%3,k%3+2)
    for(const stands of [false,true])expect(()=>fitted(chosen,stands).map(readPart)).not.toThrow()
  }
})
test('names that exist, lines that cannot be read and doubles go',()=>{
  const parts=['circle 0 0 .9 body','circle 0 0 .4 trim'],list=drawings([
    {id:'Lantern2',turn:true,parts:[...parts,'star 0 0 1 body']},{id:'lantern2',turn:false,parts},{id:'taken',turn:false,parts},{id:'gem',turn:false,parts},{id:'thin',turn:false,parts:parts.slice(1)},null,
  ],{names:['taken']})
  expect(list).toEqual([{id:'lantern2',turn:true,parts}])
  expect(drawings([{id:'seal',turn:true,parts}],{names:[],turns:false})[0].turn).toBe(false)
})
