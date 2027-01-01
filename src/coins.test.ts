import {describe,expect,test} from 'vitest'
import {buildCeiling,ceilings,complexQuote,gameCeiling,gameStart,heldNote,quoteFor} from './coins'

describe('coins that paintings in progress hold',()=>{
  test('are named only when they are what is missing',()=>{
    expect(heldNote(20,7,105)).toBe('Paintings in progress hold 105 coins for now.')
    expect(heldNote(112,7,105)).toBeDefined()
    // Even with them it would be too little.
    expect(heldNote(113,7,105)).toBeUndefined()
    expect(heldNote(20,20,105)).toBeUndefined()
    expect(heldNote(20,7)).toBeUndefined()
    // An account without coins pays with something else.
    expect(heldNote(20,undefined,105)).toBeUndefined()
  })
  test('do not count as coins that are there',()=>{
    const quote=quoteFor('medium',{coins:7,held:105},false)
    expect([quote.have,quote.held,quote.tier]).toEqual([7,105,undefined])
  })
})

describe('the price of a build',()=>{
  test('includes a web search before it',()=>{
    const search=ceilings.research,plain=quoteFor('medium',{coins:400},false),quote=quoteFor('medium',{coins:400},false,search)
    expect([quote.tier,quote.most,quote.start]).toEqual(['medium',plain.most+search,plain.start+search])
    expect(quote.have).toBe(400)
  })
  test('leaves the coins of the search out of the choice of a model',()=>{
    const medium=buildCeiling('medium'),search=ceilings.research
    expect(quoteFor('medium',{coins:medium+search},false,search).tier).toBe('medium')
    // Enough for the build alone, not for both.
    const less=quoteFor('medium',{coins:medium+search-1},false,search)
    expect([less.tier,less.most]).toEqual(['simple',buildCeiling('simple')+search])
    // Too little for anything: the cheapest way in is named, with the search.
    const none=quoteFor('medium',{coins:search},false,search)
    expect([none.tier,none.start]).toEqual([undefined,buildCeiling('simple')+search])
  })
  test('of a whole game counts its plan, and a complex one never gets smaller',()=>{
    expect(quoteFor('medium',{coins:400},true)).toMatchObject({tier:'medium',most:gameCeiling('medium'),start:gameStart('medium')})
    expect(complexQuote({coins:gameStart('complex')-1},true)).toMatchObject({tier:undefined,most:gameCeiling('complex'),start:gameStart('complex')})
  })
  test('has no end for a tester',()=>{
    expect(quoteFor('complex',{coins:3,unlimited:true},false)).toMatchObject({tier:'complex',have:undefined})
  })
})
