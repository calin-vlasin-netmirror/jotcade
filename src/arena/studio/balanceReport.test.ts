import {describe,it,expect} from 'vitest'
import {draftSeed,estimate,report,summary,type Result} from './balanceReport'
import {createPairedArena,defaultArena} from '..'
function sample(winner:0|1,mirror=false,extra=false):Result{
  return {winner,seconds:120,atLimit:false,heroes:[
    {team:mirror?1:0,hero:'tide',kills:4,deaths:1},
    {team:mirror?0:1,hero:'flint',kills:1,deaths:1},
    ...(extra?[{team:(mirror?0:1) as 0|1,hero:'tide',kills:3,deaths:4}]:[]),
  ]}
}
describe('arena balance report',()=>{
  it('counts a lineup win twice but one draft only',()=>{
    const r=report([sample(0),sample(1,true)],10)
    expect(r).toMatchObject({done:2,pairs:1,blue:1,blueSweeps:0,redSweeps:0})
    expect(r.results.find(h=>h.id==='tide')).toMatchObject({picks:2,wins:2,pairs:1,pairedWins:2,kills:8,deaths:2})
  })
  it('excludes unfinished pairs and duplicated opposing heroes from the paired estimate',()=>{
    const r=report([sample(0,false,true),sample(0,true,true),sample(1)],10)
    expect(r).toMatchObject({pairs:1,blueSweeps:1,redSweeps:0})
    expect(r.results.find(h=>h.id==='tide')).toMatchObject({picks:5,wins:2,pairs:0,pairedWins:0})
    expect(r.results.find(h=>h.id==='flint')).toMatchObject({picks:3,pairs:1,pairedWins:1})
    expect(estimate(0,0)).toBeUndefined()
  })
  it('shows appropriately wide ranges and keeps creator chat bounded',()=>{
    expect(estimate(2,1)).toEqual({percent:100,low:0,high:100})
    expect(estimate(50,50)).toEqual({percent:50,low:30,high:70})
    expect(estimate(23,20)?.percent).toBe(58)
    const r=report([sample(1)],1)
    r.results=Array.from({length:30},()=>({id:'x'.repeat(24),picks:1000,wins:500,kills:150000,deaths:150000,pairs:50,pairedWins:100}))
    expect(summary(r)).toContain('Blue wins 0')
    expect(summary(r).length).toBeLessThanOrEqual(2400)
  })
  it('spreads first picks across reproducible seeds and swaps heroes between matching seats',()=>{
    const spec=defaultArena(),n=spec.teamSize
    const openers=new Set<string>()
    for(let i=0;i<50;i++){
      const a=createPairedArena(spec,draftSeed(i),false),b=createPairedArena(spec,draftSeed(i),true)
      for(let seat=0;seat<n;seat++)expect(b.units[seat+n].hero).toBe(a.units[seat].hero)
      openers.add(a.units[0].hero)
    }
    expect(openers.size).toBeGreaterThan(10)
  })
})
