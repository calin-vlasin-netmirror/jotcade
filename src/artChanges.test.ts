import {describe,expect,it} from 'vitest'
import {lookChanges} from './ArtStudio'
import {frostSpec} from './arena/frostveil/spec'
import type {Artwork} from './artwork'

const [first,second]=frostSpec.customHeroes!
const battle=(artwork:Artwork,modelSlots?:typeof frostSpec.modelSlots)=>({artwork,arena:{...frostSpec,modelSlots}})
const labels=(changes:{label:string}[])=>changes.map(({label})=>label)

describe('What a preview says about changed pictures and models',()=>{
  it('names the hero that gets, changes or loses an own 3D model in a lane battle',()=>{
    const none=battle({}),one=battle({modelHero:'a'},{modelHero:first.id}),other=battle({modelHero:'b'},{modelHero:first.id})
    const label='3D model · '+first.name
    expect(lookChanges(none,one)).toEqual([{label,from:'Default',to:'Custom'}])
    expect(lookChanges(one,other)).toEqual([{label,from:'Custom',to:'New model'}])
    expect(lookChanges(other,none)).toEqual([{label,from:'Custom',to:'Default'}])
    expect(lookChanges(one,one)).toEqual([])
  })
  it('notices two heroes that swap their models, and says nothing when only the place differs',()=>{
    const artwork={modelHero:'a',modelEnemy:'b'}
    expect(labels(lookChanges(battle(artwork,{modelHero:first.id,modelEnemy:second.id}),battle(artwork,{modelHero:second.id,modelEnemy:first.id}))))
      .toEqual(['3D model · '+first.name,'3D model · '+second.name])
    expect(lookChanges(battle({modelHero:'a'},{modelHero:first.id}),battle({modelProp:'a'},{modelProp:first.id}))).toEqual([])
  })
  it('names a hero that left together with its model',()=>{
    const before=battle({modelHero:'a'},{modelHero:first.id})
    const arena={...frostSpec,heroes:frostSpec.heroes.filter(id=>id!==first.id)}
    expect(lookChanges(before,{artwork:{},arena})).toEqual([{label:'3D model · '+first.name,from:'Custom',to:'Default'}])
  })
  it('keeps the lines for pictures, and for models of games without lanes',()=>{
    expect(lookChanges(battle({}),battle({['splash-'+first.id]:'p',background:'x'} as Artwork))).toEqual([
      {label:'Background art',from:'Default',to:'Custom'},{label:'Hero pictures · '+first.name,from:'Default',to:'Custom'}])
    expect(lookChanges({},{artwork:{modelHero:'a'}})).toEqual([{label:'Hero 3D model',from:'Default',to:'Custom'}])
  })
})
