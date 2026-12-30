import {expect,test} from 'vitest'
import {figureCatalog,readPart} from '../../src/bases/action/figures'
import {vehicleCatalog} from '../../src/bases/race/shapes'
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
test('rects that fall apart around their middle, or are only even by their corner, were given by the corner',()=>{
  // An owl with two feet, each given by its left upper corner.
  const owl=fitted(['circle 0 .1 .9 #8a6a4a','rect -0.51 0.61 0.39 0.43 0.11 #8a6a4a','rect 0.13 0.61 0.39 0.43 0.11 #8a6a4a'])
  const [left,right]=owl.slice(1).map(line=>readPart(line)[3] as number)
  expect(left+right).toBeCloseTo(0,1)
  expect(right).toBeGreaterThan(.2)
})
test('a vehicle that was drawn facing right gets its nose to the top',()=>{
  const boat=['rect -0.75 -0.15 1.1 0.42 0.08 body','triangle 0.35 -0.22 0.95 0 0.35 0.22 trim','circle -0.25 0 0.16 dark','circle 0.05 0 0.11 light']
  const [drawn]=drawings([{id:'canalboat',turn:true,parts:boat}],{names:[]}),[hull,bow]=drawn.parts.map(readPart)
  const [,,,ax,ay,bx,by,cx,cy]=bow as number[],[,,,hx,hy,w,h]=hull as number[]
  expect(by).toBeLessThan(Math.min(ay,cy))
  expect(Math.abs(bx)).toBeLessThan(.1)
  expect(ax*cx).toBeLessThan(0)
  expect(h).toBeGreaterThan(w*2)
  // The hull ends where the bow begins.
  expect(hy-h/2).toBeCloseTo(ay,1)
  expect(Math.abs(hx)).toBeLessThan(.15)
  // The same boat facing left, and one that already points up.
  const left=boat.slice(1).map(line=>line.replace(/^triangle.*/,'triangle -.35 -.22 -.95 0 -.35 .22 trim')).concat('rect .2 0 1.1 .42 .08 body')
  const nose=readPart(drawings([{id:'leftboat',turn:true,parts:left}],{names:[]})[0].parts[0]) as number[]
  expect(nose[6]).toBeLessThan(Math.min(nose[4],nose[8]))
  // Standing things are side views on purpose.
  expect(readPart(drawings([{id:'train',turn:false,parts:boat}],{names:[]})[0].parts[1])[5]).toBeGreaterThan(.5)
})
test('built-in bodies from above keep their direction, wings and tracks too',()=>{
  for(const {id,turn,parts} of [...figureCatalog,...vehicleCatalog])if(turn)expect(fitted(parts,false,true),id).toEqual(fitted(parts))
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
