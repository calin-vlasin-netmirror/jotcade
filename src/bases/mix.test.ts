import {afterEach,expect,test,vi} from 'vitest'
import {platformSamples} from '../../server/director/platformSamples'
import {mendPlatform} from '../../server/director/platformBoard'
import {seeded} from './kit'
import {jumbled,mixing} from './mix'
import {buildPlatform,changePlatform,readPlatform} from './platform'
import {buildParty} from './party'

afterEach(()=>{vi.restoreAllMocks()})
test('a mixed list keeps everything, and the same numbers always give the same order',()=>{
  const list=['a','b','c','d','e','f','g','h','i','j','k']
  expect(jumbled(list,seeded('Moon')).join('')).toBe('fgejdhicbak')
  expect([...jumbled(list,seeded('Moon'))].sort()).toEqual(list)
  expect(jumbled([1],seeded('x'))).toEqual([1])
  expect(jumbled([],seeded('x'))).toEqual([])
  const first=new Set(Array.from({length:60},(_,k)=>jumbled(list,seeded('seed'+k))[0]))
  expect(first.size).toBeGreaterThan(6)
})
test('a browser that sorts in another way reads the same games, and older ones keep their levels',()=>{
  const {answer,title}=platformSamples[0],spec=mendPlatform(answer,title,'2d'),project=buildPlatform(spec)
  const native=Array.prototype.sort
  // Another engine asks from the end of the list.
  vi.spyOn(Array.prototype,'sort').mockImplementation(function(this:unknown[],ask){
    if(!ask||ask.length)return native.call(this,ask)
    for(let n=0;n<2;n++)for(let k=this.length-1;k>0;k--)if(ask(this[k],this[k-1])<0)[this[k],this[k-1]]=[this[k-1],this[k]]
    return this
  })
  expect(buildPlatform(spec)).toEqual(project)
  expect(readPlatform(project)).toEqual(spec)
  mixing.byBrowser=true
  let older;try{older=buildPlatform(spec)}finally{mixing.byBrowser=false}
  expect(older.scripts[0].source).not.toBe(project.scripts[0].source)
  expect(readPlatform(older)).toEqual(spec)
  const levels=(source:string)=>source.slice(source.indexOf('s.levels=['),source.indexOf('\n];'))
  const faster=changePlatform(older,{...spec,tune:{...spec.tune,power:120}})
  expect(levels(faster.scripts[0].source)).toBe(levels(older.scripts[0].source))
  expect(readPlatform(faster)?.tune.power).toBe(120)
  expect(buildParty(older,3)).toBeTruthy()
})
