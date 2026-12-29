import {expect,test} from 'vitest'
import {dailyCopy,nextRow,outcomeOf,publicLink,readRow,shareText} from './daily'
import {createFree,packFree} from './game'
import {encode} from '../tape'
import {foldLetter,keyLetter,otherDay,packDay,packLetter,readDay,readLetter,usesToday,usesTyping} from './typing'
import {buildPuzzle} from '../../bases/puzzle'
import {mendPuzzle} from '../../../server/director/puzzleBoard'
import {puzzleSamples} from '../../../server/director/puzzleSamples'

const source=(init:string,update:string,draw:string)=>[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw}]
const puzzle=(k:number)=>buildPuzzle(mendPuzzle(puzzleSamples[k].answer,puzzleSamples[k].title))
test('letters travel in the recorded input without their accents',()=>{
  expect(['ă','Ș','é','ñ','ß','ж','7','!'].map(foldLetter)).toEqual(['A','S','E','Ñ','S','Ж','7','!'])
  expect(['a','Enter','Backspace','Shift','ArrowUp',' ','F5'].map(keyLetter)).toEqual(['A','\r','\b','','','',''])
  for(const letter of ['A','Ñ','Ж','7'])expect(readLetter(packLetter(letter))).toBe(letter)
  expect([readLetter(packLetter('\r')),readLetter(packLetter('\b')),readLetter(packFree(128,300,200)),readLetter(packFree(3,300,200))]).toEqual(['Enter','Backspace','',''])
})
test('the day is only read from a word without buttons and inside a sensible range',()=>{
  expect(readDay(packDay(20816))).toBe(20816)
  expect([readDay(packDay(20816)|1),readDay(packDay(5)),readDay(packDay(60000)),readDay(0)]).toEqual([0,0,0,0])
})
test('only games that ask for them get letters and the day',()=>{
  const plain={...puzzle(0),scripts:source('s.n=0;','if(i.left)score(1);','clear("#000000");')}
  expect([usesTyping(puzzle(0)),usesToday(puzzle(0)),usesTyping(plain),usesToday(plain)]).toEqual([true,true,false,false])
  const sim=createFree(puzzle(0))
  sim.step(packDay(20816))
  expect(sim.snapshot().day).toBe(20816)
  const old=createFree(plain)
  old.step(packDay(20816))
  expect(old.snapshot().day).toBeUndefined()
})
test('a puzzle of another day stays out of the ranks of today',()=>{
  const now=20816*86_400_000+5000,tape=(day:number)=>encode(packDay(day))+encode(0)
  expect([20815,20816,20817,20820,20000].map(day=>otherDay(puzzle(0),tape(day),now))).toEqual([false,false,false,true,true])
  expect([otherDay(puzzle(0),encode(0),now),otherDay(puzzle(0),undefined,now)]).toEqual([false,false])
  expect(otherDay({...puzzle(0),scripts:source('','','')},tape(20000),now)).toBe(false)
})
test('days in a row grow only on the next day and only once a day',()=>{
  const one=nextRow(undefined,100,true),two=nextRow(one,101,true)
  expect([one.streak,two.streak,nextRow(two,101,false).streak,nextRow(two,103,true).streak,nextRow(two,102,false).streak]).toEqual([1,2,2,1,0])
  expect(nextRow(nextRow(two,102,false),103,true)).toEqual({day:103,streak:1,best:2,won:true})
  expect(readRow(JSON.stringify(two))).toEqual(two)
  for(const text of [null,'','{}','[1]','{"day":-1,"streak":1,"best":1,"won":true}'])expect(readRow(text)).toBeUndefined()
})
test('a result is only taken when the game really gives one',()=>{
  const from=(values:Record<string,unknown>)=>outcomeOf(name=>values[name])
  expect(from({})).toBeUndefined()
  expect(from({daily:2,share:5})).toBeUndefined()
  expect(from({daily:0})).toEqual({daily:false})
  expect(from({daily:1,share:'🟩'.repeat(100)})?.share).toHaveLength(160)
})
test('the shared text carries only a public address',()=>{
  const origin='https://example.com'
  expect(['/play/word-oven','/play/word-oven/','/c/summer'].map(pathname=>publicLink({origin,pathname}))).toEqual([origin+'/play/word-oven',origin+'/play/word-oven/',origin+'/c/summer'])
  expect(['/','/studio','/try/abc','/play/a/b','/embed/x'].map(pathname=>publicLink({origin,pathname}))).toEqual(['','','','',''])
  expect(shareText('Oven','🟩🟨','')).toBe('Oven\n🟩🟨')
  expect([1,2,19,20,101,120].map(dailyCopy.ro.row)).toEqual(['o zi la rând','2 zile la rând','19 zile la rând','20 de zile la rând','101 zile la rând','120 de zile la rând'])
})
