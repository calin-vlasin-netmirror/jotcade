import {expect,test} from 'vitest'
import {readFileSync} from 'node:fs'
import {importProject} from '../src/creative/source'
import {withoutGesture,checkVariations} from '../src/creative/variations'
import {inputs} from '../src/creative/interactions'
import {reviewRequest} from './creativeReview'
import {probeCreative} from './creativeProbe'

const original='a;a;b;c'
const project=importProject(readFileSync('docs/examples/arhiva-zorilor.json','utf8'))
const length=(s:string)=>inputs(s)!.reduce((n,t)=>n+t.duration,0)

test.each(['a;a;a','a;a;b;c','tap 0 0;tap 50 90;wait 15','left+right 11;a 3;wait;up;right 30','a 600'])(
  'skipping a move preserves release timing and total duration of %s',actions=>{
    const variants=withoutGesture(actions)
    expect(variants.length).toBeGreaterThan(0)
    for(const row of variants){
      expect(length(row.actions)).toBe(length(actions))
      expect(row.actions.split(';')[row.step-1]).toMatch(/^wait/)
    }
  })
test('no empty, overlong or malformed routes and bounded coverage of both ends',()=>{
  for(const s of ['','wait 12','a 601','tap 960 540','test','b;b;??'])expect(withoutGesture(s)).toEqual([])
  const long=withoutGesture(Array(32).fill('up').join(';'))
  expect(long).toHaveLength(4)
  expect(long[0].step).toBe(1)
  expect(long[3].step).toBe(32)
})
test('replace each required action independently and report actual game outcomes',()=>{
  const snapshot=JSON.stringify(project)
  const observed=checkVariations(project,original)
  expect(observed.map(t=>[t.status,t.ticks,t.score])).toEqual(Array(4).fill(['running',5,0]))
  expect(checkVariations(project,'left;'+original)[0]).toMatchObject({step:1,omitted:'left',status:'won',score:100})
  expect(JSON.stringify(project)).toBe(snapshot)
})
test('add measured outcomes to independent review without crowding out source or altering pinned tests',()=>{
  const probe=probeCreative(project,'collect')
  const replay={actions:original,ticks:5,status:'won',score:100}
  const graph={mechanics:[],tests:[{actions:original,passed:true,outcome:'Observed 1',field:'won',ticks:5}]}
  const get=(n:number,actions=original)=>reviewRequest({history:[],intent:'collect'},project,probe,[],n,[],graph,[{...replay,actions}])
  const full=get(100000)
  const body=JSON.parse(full.body)
  const actual=JSON.parse(body.input)
  expect(actual.variations.skipped).toHaveLength(4)
  expect(actual.combination).toEqual(graph)
  expect(actual.replayed).toEqual([replay])
  const low=get(Buffer.byteLength(full.body)-1)
  expect(low.partial).toBe(false)
  expect(JSON.parse(JSON.parse(low.body).input)).toEqual({...actual,variations:undefined})
  expect(JSON.parse(JSON.parse(get(100000,'a').body).input)).not.toHaveProperty('variations')
})
