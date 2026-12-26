import {test,expect} from 'vitest'
import {worlds} from '../../catalog'
import {showcaseId} from './renderer'
import {carryKit,templateDraft,templateRoute} from '../../artKits'

test('only original catalog games activate kit art implicitly',()=>{
  const [patrol,post]=worlds
  expect(showcaseId(patrol)).toBe('pulse-patrol')
  expect(showcaseId(post)).toBe('petal-post')
  for(const game of [patrol,post]){
    expect(showcaseId({...game,preview:true})).toBeUndefined()
    expect(showcaseId({...game,creator:'test'})).toBeUndefined()
    expect(showcaseId({...game,slug:'other'})).toBeUndefined()
    expect(showcaseId({...game,config:structuredClone(game.config)})).toBeUndefined()
    expect(showcaseId({...game,artwork:{}})).toBeUndefined()
  }
})

test('HD art requires an explicit compatible kit and preserves independent edits',()=>{
  for(const source of worlds){
    const copy=templateDraft(source.slug)!
    const config=structuredClone(source.config)
    config.objects[0].x+=5
    config.instructions='A new objective'
    const game={...copy,config,slug:'my-custom-release',creator:'maker'}
    expect(showcaseId(game)).toEqual(source.slug)
    expect(showcaseId({...game,preview:true})).toEqual(source.slug)
    expect(showcaseId({...game,artwork:{hero:'custom'}})).toBeUndefined()
    expect(showcaseId({...game,kit:undefined})).toBeUndefined()
    expect(showcaseId({...game,config:{...config,mapWidth:1200}})).toBeUndefined()
    config.objects.push({...config.objects[0],id:'trap',shape:'spike'})
    expect(carryKit(game).kit).toBeUndefined()
    expect(showcaseId(game)).toBeUndefined()
    expect(templateDraft(source.slug)!.config).toEqual(source.config)
  }
  expect(templateDraft('../unknown')).toBeUndefined()
})

test('only exact demo paths can carry a template selection through creator login',()=>{
  expect(templateRoute('/studio?template=petal-post')).toBe(true)
  for(const path of ['//evil.example/studio?template=petal-post','/studio?template=petal-post&next=/',
    '/studio?template=petal-post#x','/studio?template=creator-game','/studio?template=%2F'])expect(templateRoute(path)).toBe(false)
})
