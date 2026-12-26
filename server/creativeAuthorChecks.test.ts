import {describe,test,expect,vi} from 'vitest'
import {prepareCreative,generateCreative} from './creative'
import {readComposition} from './creativeComposition'
import {programSamples} from './creativeProgram'
import {authorChecks,checkCommands} from '../src/creative/authorChecks'
import {inputs,runInteractions} from '../src/creative/interactions'
import {suggestStudioEngine} from '../src/studioChat'

const check='Play check 2D: right 144 = win'
const prompt='Run to the beacon for 100 points.\n'+check+'\nPlay check 2D: left 10 = 0 points'
const review={checks:[{requirement:'Timing',status:'matched',evidence:'Tested.'}],problems:[],tests:[]}
const ready={...programSamples['2d'],format:'2d',title:'Short run',result:'project',objective:'Reach the beacon.',memory:''}
function server(...items:object[]){
  const fetcher=vi.fn<typeof fetch>()
  for(const data of items)fetcher.mockResolvedValueOnce(Response.json({status:'completed',
    usage:{input_tokens:125,output_tokens:220,input_tokens_details:{cached_tokens:0}},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(data)}]}]}))
  return fetcher
}
describe('creator-defined acceptance checks',()=>{
  test('client and interpreter use identical timing for taps, chords and waits',()=>{
    for(const route of ['right 144','a;a;b','a;a;a;a','up+left 15;wait 12; a; b; c','down+right+a 120','wait 600']){
      const command=checkCommands(route)!
      expect(command.ticks).toBe(inputs(command.actions)!.reduce((n,s)=>n+s.duration,0))
    }
    expect(authorChecks('ordinary play checks').format).toBeUndefined()
    expect(authorChecks(prompt).tests).toEqual([
      {field:'won',op:'eq',actions:'right 144',value:1},{field:'score',op:'eq',actions:'left 10',value:0},
    ])
    expect(suggestStudioEngine(prompt,'auto','auto')?.format).toBe('2d')
    expect(suggestStudioEngine('Play check 3D: left 1 = lose','creative','3d')?.format).toBe('3d')
  })
  test('rejects conflicting, non-canonical or oversized requests before generation',()=>{
    for(const extra of ['a+a = win','hold = win','up 600; a = running','b = win()','b = -1 points','a; b = 1000000000 points','wait 0 = lose','a;'.repeat(16)+'b = win']){
      expect(()=>prepareCreative('challenge\nPlay check 2D: '+extra)).toThrow()
    }
    expect(()=>prepareCreative(check,undefined,[],'3d')).toThrow()
    expect(()=>prepareCreative(check+'\n'+check.replace('2D','3D'))).toThrow()
    expect(()=>prepareCreative(check+'\n'+check.replace('win','lose'))).toThrow()
    expect(()=>prepareCreative(prompt+'\nPlay check 2D: b = lose')).toThrow()
  })
  test('saves measured creator goals first and preserves them in the report',async()=>{
    const request=prepareCreative(prompt)
    expect(JSON.parse(JSON.parse(request.body).input).creatorChecks).toEqual(request.creatorChecks)
    const result=await generateCreative(request,'fixture',server(ready,review),vi.fn())
    const game=result.config.creative!
    expect(readComposition(game)!.tests.slice(0,2)).toEqual(request.creatorChecks)
    expect(result.playtest.checks.slice(0,2).map(c=>c.requirement)).toEqual(['Your play check 1','Your play check 2'])
    expect(runInteractions(game,request.creatorChecks).every(t=>t.passed)).toBe(true)
  })
  test('neither author nor evaluator model can replace a creator assertion with an easier sequence',async()=>{
    const wrong={...review,retests:[{index:0,test:{field:'won',op:'eq',value:1,actions:['right 144']}}]}
    const request=prepareCreative(prompt.replace('right 144','right 10'))
    const send=server(ready,wrong,ready,wrong)
    await expect(generateCreative(request,'fixture',send,vi.fn())).rejects.toThrow(/right 10/)
    expect(send).toHaveBeenCalledTimes(3)
  })
  test('accepts real code repair without changing the original target',async()=>{
    const request=prepareCreative(prompt.replace('right 144','right 72'))
    const patch=structuredClone(ready)
    patch.composition.systems[0].update.then=['s.x=clamp(s.x+(i.right?10:i.left?-10:0),20,940);']
    const result=await generateCreative(request,'fixture',server(ready,review,patch,review),vi.fn())
    expect(result.repaired).toBe(true)
    expect(readComposition(result.config.creative!)!.tests[0]).toEqual(request.creatorChecks[0])
  })
})
