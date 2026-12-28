// Independent, offline audit. Only the checked-in Jotcade interpreter is
// bundled. Saved drafts are parsed as JSON and never imported as JavaScript.
// node scripts/bench62-replay.mjs --self-test   (no files read or written)
// node scripts/bench62-replay.mjs               (writes only audit.json)
import assert from 'node:assert/strict'
import {readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'
import {run as benchmark} from './bench62-run.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const directory=join(root,benchmark.folder)
const code=buildSync({
  stdin:{resolveDir:root,contents:[
    "export {playScenarios} from './server/creativeScenarios'",
    "export {checkProject} from './src/creative/project'",
  ].join('\n')},
  bundle:true,write:false,platform:'node',format:'esm',target:'node22',
}).outputFiles[0].contents
const {playScenarios,checkProject}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))

const failure=reason=>({passed:false,runs:0,reason})
export function replay(spec,row,game){
  if(!row)return failure('missing-result')
  if(row.id!==spec.id||row.prompt!==spec.prompt)return failure('identity-mismatch')
  if(!row.terminal)return failure('unfinished')
  if(!game)return failure('missing-game')
  if(!row.saved)return failure('not-saved')
  const project=game.config?.creative
  if(!['2d','3d'].includes(project?.format))return failure('no-compatible-engine')
  if(!Array.isArray(spec.tests)||spec.tests.length!==4||
    !spec.tests.every(t=>Array.isArray(t)&&t.length===3&&typeof t[0]==='string'&&t[0].length&&t[0].length<=200&&
      ['running','won','lost'].includes(t[1])&&Number.isSafeInteger(t[2])))return failure('invalid-tests')
  if(checkProject(project).length)return failure('invalid-project')
  // Replay each route from a fresh spawn with its own work limit. A difficult
  // route must not consume the budget of a later negative or loss test.
  const checks=spec.tests.map(([actions,expect,finalScore],i)=>{
    const [trial]=playScenarios(project,[{name:spec.id,actions,expect,score:0,finalScore}])
    return {route:i+1,passed:trial.result==='matched'&&trial.status===expect&&trial.finalPoints===finalScore,
      result:trial.result,status:trial.status,score:trial.finalPoints,ticks:trial.ticks}
  })
  const failed=checks.find(c=>!c.passed)
  const reason=project.format!==spec.dimension?'dimension-mismatch':failed?.result
  const verdict={passed:!reason,runs:checks.length,...(reason?{reason}:{}),checks}
  // The old Lantern Market matrix has a disputed expectation documented
  // in studio-audit76.mjs. Preserve the frozen verdict and expose the
  // sensitivity to the alternative expectation separately, without retrying.
  if(spec.id==='studio76-complex-17'&&
    JSON.stringify(spec.tests[2])==='["a;wait;a;wait;a;b;right;down;c","running",0]'){
    const third=checks[2]
    verdict.alternativePassed=project.format===spec.dimension&&['miss','matched'].includes(third.result)&&
      third.status==='won'&&third.score===195&&checks.every(c=>c.route===3||c.passed)
  }
  return verdict
}

function read(name){
  try{return JSON.parse(readFileSync(join(directory,name+'.json'),'utf8'))}
  catch(error){if(error.code==='ENOENT')return;throw error}
}

export function auditCases(cases,load=read){
  const output=Object.create(null)
  for(const spec of cases){
    if(spec.tests===undefined)continue
    const {id}=spec
    assert(/^[\w-]+$/.test(id)&&!Object.hasOwn(output,id),'Invalid or duplicate audit ID')
    let source='result'
    try{
      const row=load(id)
      source='game'
      const game=row&&load(id+'-game')
      output[id]=replay(spec,row,game)
    }catch(error){
      if(!(error instanceof SyntaxError))throw error
      output[id]=failure('malformed-'+source)
    }
  }
  return output
}

function selfTest(){
  const spec={id:'synthetic',prompt:'Independent replay',dimension:'2d',tests:[
    ['wait 30','running',0],['b','lost',0],['a','running',0],['a;right','won',37],
  ]}
  const row={id:spec.id,prompt:spec.prompt,saved:true,terminal:true,checks:[{passed:false}]}
  const project={format:'2d',version:1,title:'Test',objective:'Space then right',memory:'',scenes:[],scripts:[
    {id:'init',source:'s.open=0;'},
    {id:'update',source:'if(i.a)s.open=1;if(i.b)lose();if(i.right&&s.open){score(37);win();}'},
    {id:'draw',source:"circle(120+s.open*100,200,35,'#4488ff');"},
  ]}
  const game={config:{creative:project}}
  const files={synthetic:row,'synthetic-game':game}
  const result=auditCases([spec,{id:'unscored'}],name=>files[name])
  assert.deepEqual(Object.keys(result),['synthetic'])
  assert.equal(result.synthetic.passed,true,JSON.stringify(result.synthetic))
  assert.equal(result.synthetic.runs,4)
  assert.deepEqual(result.synthetic.checks.map(c=>[c.status,c.score]),spec.tests.map(t=>t.slice(1)))
  assert.equal(replay(spec).reason,'missing-result')
  assert.equal(replay(spec,row).reason,'missing-game')
  assert.equal(replay(spec,row,{config:{arena:{}}}).reason,'no-compatible-engine')
  assert.equal(replay(spec,{...row,prompt:'Wrong'},game).reason,'identity-mismatch')
  assert.equal(replay(spec,{...row,terminal:false},game).reason,'unfinished')
  assert.equal(replay({...spec,dimension:'3d'},row,game).reason,'dimension-mismatch')
  assert.equal(auditCases([spec],()=>JSON.parse('{')).synthetic.reason,'malformed-result')
  assert.throws(()=>auditCases([{...spec,id:'../invalid'}],()=>row))
  const wrong=structuredClone(spec)
  wrong.tests[0][1]='won'
  wrong.tests[3][2]=36
  const mismatch=replay(wrong,row,game)
  assert.equal(mismatch.passed,false)
  assert.deepEqual(mismatch.checks.map(t=>t.passed),[false,true,true,false])
  project.scripts[1].source="throw Error('never execute untrusted code');"
  assert.equal(replay(spec,row,game).reason,'invalid-project')
  console.log('Offline synthetic checks passed.')
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv[2]==='--self-test')selfTest()
  else{
    assert.equal(process.argv.length,2,'Use node scripts/bench62-replay.mjs [--self-test]')
    const {cases}=await import('./bench62-corpus.mjs')
    const audit=auditCases(cases)
    const rows=Object.values(audit)
    assert.equal(rows.length,200,'Expected exactly 200 hidden test cases')
    const out=join(directory,'audit.json')
    const tmp=out+'.'+process.pid+'.part'
    writeFileSync(tmp,JSON.stringify(audit,null,2)+'\n',{flag:'wx'})
    renameSync(tmp,out)
    const reasons={}
    for(const {reason} of rows)if(reason)reasons[reason]=(reasons[reason]??0)+1
    console.log({total:rows.length,passed:rows.filter(r=>r.passed).length,
      runs:rows.reduce((n,r)=>n+r.runs,0),reasons})
  }
}
