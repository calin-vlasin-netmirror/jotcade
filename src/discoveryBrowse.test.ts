import {describe,expect,it} from 'vitest'
import {catalogPath,creatorQuery,collectionOwner} from './creatorBrowse'
import {allGames,browsePath,matchesFilter,matchesSearch,readBrowse,sharedBrowsePath,views,type BrowseView} from './discoveryBrowse'

describe('Public catalog links',()=>{
  it('canonicalizes creator handles and never turns a search string into a nested route',()=>{
    const search='?creator=Mia_23&filter=3d&view=following&sort=rating&q=cafe'
    expect(creatorQuery(search)).toBe('mia_23')
    expect(collectionOwner(catalogPath(search))).toBe('mia_23')
    expect(readBrowse(search)).toMatchObject({filter:'3D',view:'All games',query:'cafe',order:'rating'})
    expect(sharedBrowsePath('https://jotcade.test',creatorQuery(search),readBrowse(search)))
      .toBe('/explore?creator=mia_23&q=cafe&filter=3d&sort=rating')
    for(const value of ['mia&creator=fox','%2Fplay%2Fu%2Fkey','..','x'.repeat(25),'..%2Fadmin','%40mia','mi%0Aa']){
      expect(catalogPath('?creator='+value)).toBe('/api/explore')
      expect(collectionOwner('/api/explore/'+value)).toBe('')
    }
  })
  it('preserves community views, unicode and selected sorting on refresh',()=>{
    for(const view of Object.keys(views) as BrowseView[]){
      const state={...allGames,view,query:'  Cursă & joc @mia + 2D',order:'rating',filter:'Remixable'} as const
      const href=new URL(browsePath('https://jotcade.test/explore',state),'https://jotcade.test')
      expect(readBrowse(href.search)).toEqual(state)
    }
    expect(readBrowse('?view=personal').view).toBe('For you')
  })
  it('keeps attribution locally and shares only the public creator and filters',()=>{
    const state=readBrowse('?creator=mia&view=following&filter=3d&sort=title')
    const local='https://jotcade.test/explore?ref=from-invite&creator=mia#section'
    expect(browsePath(local,state)).toBe('/explore?ref=from-invite&creator=mia&filter=3d&sort=title#section')
    expect(sharedBrowsePath(local,'mia',state)).toBe('/explore?creator=mia&filter=3d&sort=title')
    expect(browsePath('https://jotcade.test/explore?q=snow&view=new&filter=arena&sort=rating',allGames)).toBe('/explore')
  })
  it('drops invalid filter choices and limits externally supplied search text',()=>{
    expect(readBrowse('?filter=other&view=toString&sort=top')).toEqual(allGames)
    expect(readBrowse('?q='+'z'.repeat(800)).query).toHaveLength(120)
  })
  it('matches words across titles, format, creator and genre with or without accents',()=>{
    const match=matchesSearch('  PADURE    2D   @miA ')
    expect(match('O pădure','@mia','2D')).toBe(true)
    expect(match('O pădure','@mia','3D')).toBe(false)
    expect(matchesSearch('Stiinta')('Știință')).toBe(true)
    expect(matchesSearch(' .+ ')('Any title')).toBe(false)
    expect(matchesSearch('  ')('Any title')).toBe(true)
  })
  it('applies eligibility provided by the catalog to community and template filters',()=>{
    expect(matchesFilter('Remixable','3D',true,false)).toBe(false)
    expect(matchesFilter('Remixable','2D',false,true)).toBe(true)
    expect(matchesFilter('Community','2D',false,true)).toBe(false)
    expect(matchesFilter('Community','3D',true,false)).toBe(true)
    expect(matchesFilter('Arena','3D',true,false)).toBe(false)
    expect(matchesFilter('3D','Arena',true,false)).toBe(true)
    expect(matchesFilter('2D','Arena',true,false)).toBe(false)
  })
})
