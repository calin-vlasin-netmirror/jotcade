import {expect,test} from 'vitest'
import {amount} from './amounts'
import {ruleHint as action} from './action/twist'
import {locales as actionLocales,triggers as actionTriggers} from './action/types'
import {ruleHint as aim} from './aim/twist'
import {triggers as aimTriggers} from './aim/types'
import {ruleHint as build} from './build/twist'
import {triggers as buildTriggers} from './build/types'
import {ruleHint as platform} from './platform/twist'
import {triggers as platformTriggers} from './platform/types'
import {ruleHint as puzzle} from './puzzle/engine'
import {triggers as puzzleTriggers} from './puzzle/types'
import {ruleHint as race} from './race/twist'
import {triggers as raceTriggers} from './race/types'

test('an amount of one reads like a sentence in every base and language',()=>{
  const all:string[]=[]
  for(const locale of actionLocales.filter(name=>name!=='custom')){
    for(const on of actionTriggers)if(on!=='still')all.push(action(locale,{on,every:1,effect:'nova'}))
    for(const on of puzzleTriggers)all.push(puzzle(locale,{on,every:1,effect:'points'}))
    const spec=(on:string,effect:string)=>({locale,twist:{rule:{on,every:1,effect}},goal:'waves',waves:5,foes:[],buildings:[]}) as never
    for(const on of raceTriggers)all.push(race(spec(on,'turbo')))
    for(const on of platformTriggers)all.push(platform(spec(on,'shield')))
    for(const on of aimTriggers)all.push(aim(spec(on,'shot')))
    for(const on of buildTriggers)all.push(build(spec(on,'money')))
  }
  expect(all.length).toBeGreaterThan(200)
  expect(all.filter(line=>/\d|#|undefined/.test(line))).toEqual([])
})
test('other amounts keep their number',()=>{
  expect(amount('La fiecare # lucruri adunate',1)).toBe('La fiecare lucru adunat')
  expect(amount('La fiecare # lucruri adunate',3)).toBe('La fiecare 3 lucruri adunate')
  expect(amount('An unknown cause of #',1)).toBe('An unknown cause of 1')
})
