// Independent and strictly offline. Do not update any first-attempt record.
// Check every received tape from the serialized private draft. A late
// completion is informational only. Only one error in the written oracle
// is adjudicated, separately, without generating the game again.
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {readFileSync,existsSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {matrix} from './studio-prompts76.mjs'
import {editTrack,summarize} from './studio-benchmark.mjs'

const root='local-report/quality/'
const read=f=>JSON.parse(readFileSync(root+f+'.json','utf8'))
const cohort=read('matrix-first76-trials')
const {trials}=cohort
const partial=process.argv[2]==='--partial'
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
assert.deepEqual(read('first76-fixtures'),matrix)
assert.deepEqual(read('matrix-first76-manifest'),Object.entries(matrix).map(([id,row])=>[id,hash(row)]))
assert.equal(new Set(trials.map(r=>r.id)).size,trials.length)
if(!partial)assert.equal(trials.length,100)
const server=await createServer({configFile:false,envDir:false,cacheDir:'.tmp/audit76',optimizeDeps:{noDiscovery:true,include:[]},logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null}})
const missed=[],late=[],settledDifferently=[],replayed=[]
let corrected=null
try{
  const {playScenarios}=await server.ssrLoadModule('/server/creativeScenarios.ts')
  const {runLab}=await server.ssrLoadModule('/src/creative/lab.ts')
  for(const row of trials){
    const {id}=row
    const spec=matrix[id]
    assert.equal(hash(spec),row.hash,id)
    assert.equal(row.tag,'first76')
    assert(row.submitted&&existsSync(root+id+'-first76.attempt'))
    if(!partial){
      assert(row.removed,id+' cleanup')
      assert.deepEqual(row,read(id+'-first76'))
    }
    if(!row.checks?.length)continue
    const game=read(id+'-first76-game')
    const evaluate=(p,[actions,expect,finalScore])=>playScenarios(p,[{name:id,actions,expect,score:0,finalScore}])[0]
    assert.equal(row.checks.length,4)
    for(const [index,test] of spec.tests.entries()){
      const initial=row.checks[index]
      const actual=evaluate(game,test)
      assert.deepEqual([initial.actions,initial.expect,initial.score],test)
      assert.deepEqual([actual.status,actual.finalPoints,actual.ticks,actual.result==='matched'],
        [initial.actual,initial.observed,initial.tick,initial.pass],id+' replay '+index)
      if(!initial.pass)missed.push({id,index:index+1})
      // Check both signs: a late victory may be genuine, or a losing
      // route might mistakenly win after the last recorded sample.
      if(actual.status==='running'){
        const after=evaluate(game,[test[0]+';wait 60',test[1],test[2]])
        if(!initial.pass&&after.result==='matched')late.push({id,index:index+1,tick:after.ticks})
        if(initial.pass&&after.result==='miss')settledDifferently.push({id,index:index+1,tick:after.ticks})
      }
    }
    replayed.push(id)
    if(id==='complex-17'){
      // 4 wax minus 3 purchased lanterns = 1 wax. The pair and final
      // single lantern are sold, so melting an empty inventory has no effect.
      assert.equal(spec.title,'Lantern Market')
      assert.deepEqual(spec.tests[2],['a;wait;a;wait;a;b;right;down;c','running',0])
      const tests=structuredClone(spec.tests)
      tests[2]=[tests[2][0],'won',195]
      const matches=project=>tests.every(t=>evaluate(project,t).result==='matched')
      const run=runLab({project:game,summary:true})
      const valid=!!(row.status===200&&row.saved&&row.frame?.nonFlat&&row.pageErrors===0&&matches(game)&&run.rows.length&&run.rows.every(t=>t.passed))
      const series=valid?await editTrack(server,game,matches):null
      corrected={id,hash:row.hash,original:row.ok,corrected:valid&&series?.passed===10,edits:series?.passed??0}
    }
  }
}finally{await server.close()}
const stats=r=>({n:r.length,passed:r.filter(t=>t.ok).length,direct:r.filter(t=>t.ok&&t.repaired===false).length,
  repaired:r.filter(t=>t.ok&&t.repaired===true).length,saved:r.filter(t=>t.saved).length})
const groups={}
for(const [name,filter] of Object.entries({standard:r=>r.id.startsWith('regular'),complex:r=>r.id.startsWith('complex'),
  ro:r=>r.language==='ro',en:r=>r.language==='en','2d':r=>r.format==='2d','3d':r=>r.format==='3d'}))groups[name]=stats(trials.filter(filter))
const diagnostics={}
for(const r of trials.filter(t=>!t.ok)){
  const reason=r.diagnostic||r.code||r.stage
  diagnostics[reason]=(diagnostics[reason]||0)+1
}
const observed=summarize(trials)
const summary={raw:stats(trials),groups,diagnostics,observed,replayed:replayed.length,missed,late,settledDifferently,corrected,
  withoutBadOracle:stats(trials.filter(r=>r.id!=='complex-17')),adjusted:observed.passed+(corrected?Number(corrected.corrected)-Number(corrected.original):0),
  duplicateDirectionErrors:trials.filter(t=>!t.ok&&t.diagnostic==='playtest_interaction'&&/\b(left|right|up|down) → \1\b/.test(t.detail)).map(t=>t.id),
  pageErrors:trials.reduce((sum,t)=>sum+t.pageErrors,0),removed:trials.filter(t=>t.removed).length}
if(!partial){
  assert.equal(summary.removed,100)
  assert.equal(summary.raw.passed,cohort.passed)
  writeFileSync(root+'audit76.json',JSON.stringify(summary,null,2))
}
console.log(JSON.stringify(summary,null,2))
