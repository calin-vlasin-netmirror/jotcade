import {readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {importProject} from './source'
import {runLab,describeReport,showKeys,goal,repairRequest} from './lab'
import {framingNotes} from './framing'
import {runInteractions,type Interaction} from './interactions'

const sample=(name='arhiva-zorilor')=>importProject(readFileSync('docs/examples/'+name+'.json','utf8'))
const win:Interaction={actions:'a;a;b;c',field:'won',op:'eq',value:1}

test.each(['arhiva-zorilor','cloud-circuit'])('saved lab simulations agree with release checks and the server in %s',name=>{
  const project=sample(name)
  const before=JSON.stringify(project)
  const {source,rows}=runLab({project})
  expect(source).toBe('saved')
  expect(rows.every(r=>r.passed&&r.frames[0].frame.tick===0&&r.frames.at(-1)?.frame.tick===r.ticks)).toBe(true)
  expect(rows.map(({frames,...row})=>({...row,frames:[]}))).toEqual(runLab({project,summary:true}).rows)
  const basic=rows.map(({ticks,actions,field,outcome,passed})=>({ticks,actions,field,outcome,passed}))
  expect(basic).toEqual(runInteractions(project,rows.map(r=>r.check)))
  expect(JSON.stringify(project)).toBe(before)
})
test('custom runs show releases, actual status and score without carrying over state',()=>{
  const project=sample()
  const report=runLab({project,custom:win})
  const row=report.rows[0]
  expect(row.frames.map(s=>s.keys)).toEqual([0,16,0,16,32,64])
  expect(row.status).toBe('won')
  expect(row.score).toBe(100)
  expect(row.passed).toBe(true)
  const fail=runLab({project,custom:{...win,actions:'a 2;b;c'}})
  expect(fail.rows[0].status).toBe('running')
  expect(describeReport(fail)).toContain('REVIEW')
  expect(repairRequest(fail.rows[0])).toContain('a 2;b;c')
  expect(repairRequest(row)).toBeUndefined()
  expect(describeReport(fail)).not.toContain('PASS')
  expect(showKeys(17)).toBe('← + Space')
  expect(goal(win)).toBe('Reach victory')
  expect(goal({...win,field:'score',op:'gte'})).toBe('Score ≥ 1')
})
test('simulation never trusts the claim, duration or property path in a file',()=>{
  const project=sample()
  const bad={...win,actions:'wait 601'}
  expect(()=>runLab({project,custom:bad})).toThrow()
  expect(()=>runLab({project,custom:{...win,field:'s.constructor'}})).toThrow()
  for(const raw of ['{}','not-json',JSON.stringify({tests:[bad]}),JSON.stringify({tests:Array(5).fill(win)})]){
    const script=project.scripts[1]
    script.source='// @jotcade-composition-v1 '+raw+script.source.slice(script.source.indexOf('\n'))
    const report=runLab({project})
    expect(report.source).toBe('warmup')
    expect(report.rows).toHaveLength(1)
    expect(report.rows[0].ticks).toBe(30)
  }
})
test('inspection of opening text and terrain stays advisory and avoids normal spacing',()=>{
  const line=(y:number)=>({op:'text',args:['Find the hidden key',480,y,24,'#fff']})
  const floor={op:'box',args:[0,0,0,40,.8,8,'#abc']}
  const actor=(y:number)=>({op:'model',args:['hero',0,y,0,2,'#def']})
  expect(framingNotes([line(420),line(460),floor,actor(1.4)])).toEqual([])
  const notes=framingNotes([line(420),line(421),line(421),floor,actor(.3)])
  expect(notes).toHaveLength(2)
  expect(notes.join(' ')).toMatch(/overlapping.*floor/)
})
