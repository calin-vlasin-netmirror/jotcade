import {describe,it,expect} from 'vitest'
import {buildBrief,editMove,freshStep,nextMove,openBrief,removeCheckLines,type PlayPlan} from './playthroughBrief'
import {joinBrief} from './studioJourney'
import {authorChecks,checkCommands} from './creative/authorChecks'
import {inputs} from './creative/interactions'

const parts=['Grădină','Tastatură','Aprinde farul','Seara','Apasă ambele săgeți','Fără apă pierzi.']
const idea=joinBrief(parts)
const play=['Play check 2D: left+right 15; a; b = win','Play check 2D: left 15; a; b = 0 points']
const prompt=joinBrief([...parts,...play])

describe('Guided playthroughs',()=>{
  it('preserves six answers and reads editable check lines without duplicating them',()=>{
    const {plan,values}=openBrief(prompt,[...parts,...play],'auto')
    expect(values).toEqual(parts)
    expect(plan.format).toBe('2d')
    expect(plan.examples).toEqual([
      {moves:['left+right 15','a','b'],outcome:'win',points:'0'},
      {moves:['left 15','a','b'],outcome:'points',points:'0'},
    ])
    expect(buildBrief(values,plan,true)).toMatchObject({body:prompt,problem:'',hasChecks:true})
    const changed=prompt.replace('0 points','20 points')
    const reopened=openBrief(changed,[...parts,...play],'3d')
    expect(reopened.values).toEqual(parts)
    expect(buildBrief(reopened.values,reopened.plan,true).body).toBe(changed)
    const altered=openBrief(prompt.replace('Grădină','Atelier'),parts,'auto')
    expect(altered.values[0]).toContain('Atelier')
    expect(buildBrief(altered.values,altered.plan,true).body).not.toContain('Grădină')
  })
  it('does not extract or change play checks on an existing game or an unsupported format',()=>{
    const {plan,values}=openBrief(prompt,parts,undefined)
    expect(buildBrief(values,plan,false)).toMatchObject({body:prompt,problem:'',hasChecks:false})
  })
  it('allows removing a malformed check while retaining every non-check line',()=>{
    const {plan,values}=openBrief(idea+'\nPlay check 2D: wrong = win',parts,'auto')
    expect(buildBrief(values,plan,true).problem).toBeTruthy()
    expect(buildBrief(removeCheckLines(values),plan,true)).toMatchObject({body:idea,problem:'',manual:false})
  })
  it('uses the actual replay interpreter for the 600 tick boundary including automatic key releases',()=>{
    const a=editMove('a',2)
    expect(nextMove(['wait 597','a'],a).moves).toEqual(['wait 597','a','a'])
    expect(nextMove(['wait 598','a'],a).error).toContain('20 seconds')
    const commands='wait 597;a;a'
    expect(checkCommands(commands)?.ticks).toBe(600)
    expect(inputs(commands)?.reduce((sum,s)=>sum+s.duration,0)).toBe(600)
    expect(nextMove(Array(16).fill('a'),{...freshStep(),keys:['b']}).error).toContain('16')
    expect(nextMove(Array(7).fill('up+down+left+right+a+b+c 15'),{...freshStep(),keys:['left','right','up','down','a','b','c']}).error).toContain('Shorten')
  })
  it('converts whole ticks and fractional seconds, edits in place and rejects invalid durations',()=>{
    const moves=['a','b','wait']
    const combo={...editMove('left+right',1),duration:'0,5',unit:'seconds' as const}
    expect(nextMove(moves,combo).moves).toEqual(['a','left+right 15','wait'])
    expect(moves).toEqual(['a','b','wait'])
    for(const duration of ['0','-1','601','1e1','2.5','NaN','']){
      expect(nextMove([],{...freshStep(),keys:['c'],duration}).error).toBeTruthy()
    }
    expect(nextMove([],{...combo,duration:'0.05'}).error).toBeTruthy()
  })
  it('rejects duplicate outcomes, out-of-range scores and pending unfinished moves',()=>{
    const {plan}=openBrief(prompt,parts,'auto')
    const change=(patch:Partial<PlayPlan>)=>buildBrief(parts,{...plan,...patch},true)
    expect(change({step:editMove('a',1)}).problem).toContain('cancel')
    expect(change({examples:[plan.examples[0],plan.examples[0]]}).problem).toBeTruthy()
    expect(change({examples:[{...plan.examples[1],points:'1000000000'}]}).problem).toBeTruthy()
    const result=change({format:'3d',examples:[{...plan.examples[1],points:'999999999'}]})
    expect(authorChecks(result.body).tests[0]).toMatchObject({field:'score',value:999999999})
    expect(authorChecks(result.body).format).toBe('3d')
  })
})
