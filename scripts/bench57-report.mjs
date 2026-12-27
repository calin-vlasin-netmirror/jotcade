import assert from 'node:assert/strict'
import {readFileSync,existsSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {benchmarkEvidence,benchmarkKPIs,classify,stats,groups,verifiedGameplay} from './bench57-stats.mjs'

import {benchmarkPaths} from './bench57-paths.mjs'
const {root,previousRoot,rerun}=benchmarkPaths()
const read=name=>JSON.parse(readFileSync(root+'/'+name+'.json','utf8'))
const {cases,digest,started}=read('manifest')
assert.equal(createHash('sha256').update(JSON.stringify(cases)).digest('hex'),digest)
const rows=cases.filter(c=>existsSync(root+'/'+c.id+'.json')).map(c=>{
  const row=read(c.id)
  assert.equal(row.prompt,c.prompt)
  for(const k of ['dimension','complex','id','lang','genre'])assert.equal(row[k],c[k])
  const item=classify(row)
  if(row.goal)Object.assign(item,verifiedGameplay(item))
  return item
})
const total=stats(rows)
const finished=rows.filter(r=>r.terminal)
const inflight=rows.filter(r=>!r.terminal)
const failures=groups(finished.filter(r=>!r.complete),r=>r.failure).sort((a,b)=>b.n-a.n)
const summary={
  all:total,
  byGroup:groups(finished,r=>r.dimension+(r.complex?' complex':' standard')),
  byDimension:groups(finished,r=>r.dimension),byLanguage:groups(finished,r=>r.lang),
  byDifficulty:groups(finished,r=>r.complex?'complex':'standard'),
  byEngine:groups(finished,r=>r.engine),
  failures,
}
if(process.argv[2]==='--status'){
  console.log(JSON.stringify({completed:total.n,active:inflight.map(r=>[r.id,r.phase,r.calls,r.repairs]),first:total.first,
    kpis:benchmarkKPIs(rows,cases.length),
    repaired:total.repaired,rechecked:total.rechecked,success:total.success,failed:total.failed,partial:total.partial,
    dollars:total.cost/1e6,unknown:total.unknown,failures:failures.map(r=>[r.name,r.n]),cleaned:rows.filter(r=>r.removed).length,
    latest:finished.map(r=>r.finished).sort().at(-1)}))
  process.exit(0)
}
assert.equal(process.argv[2],'--final')
assert.equal(cases.length,100)
assert.equal(finished.length,100)
assert.equal(new Set(finished.map(r=>r.id)).size,100)
for(const r of finished){
  assert.equal(r.starts,1)
  assert(r.removed)
  assert(Number.isSafeInteger(r.costMicros)&&r.costMicros>=0)
  assert((r.automaticCostMicros??0)<=r.costMicros)
  assert.equal(r.costMicros,r.events.at(-1).costMicros)
  assert(r.events.every((e,i,a)=>!i||e.seq>a[i-1].seq&&e.costMicros>=a[i-1].costMicros))
}
assert.equal(total.n,total.first+total.repaired+total.rechecked+total.failed)
const versions=[...new Set(finished.map(r=>JSON.stringify(r.deployment)))].map(s=>JSON.parse(s))
const ended=finished.map(r=>r.finished).sort().at(-1)
console.log(JSON.stringify({versions,started,ended,...summary}))
let comparison
if(rerun){
  assert.equal(versions.length,1,'Unexpected staging release during the run')
  const previous=JSON.parse(readFileSync(previousRoot+'/results.json','utf8'))
  assert.equal(previous.digest,digest)
  const before=previous.rows.map(classify)
  assert.equal(before.length,cases.length)
  const baseline=stats(before)
  assert.deepEqual(baseline,previous.all)
  for(const [i,r] of rows.entries()){
    const old=before[i]
    assert.equal(old.id,r.id)
    assert.equal(old.prompt,r.prompt)
    Object.assign(r,{previousOutcome:old.outcome,previousCostUSD:(old.costMicros/1e6).toFixed(6),
      deltaUSD:((r.costMicros-old.costMicros)/1e6).toFixed(6),
      change:r.complete?(old.complete?'both':'gained'):(old.complete?'lost':'neither')})
  }
  let objectives
  if(existsSync(root+'/objective-audit.json')){
    const audit=read('objective-audit'),control=read('objective-baseline')
    const notes=existsSync(root+'/case-notes.json')?read('case-notes'):{}
    assert.deepEqual(audit.map(t=>t.id),rows.filter(t=>t.complete).map(t=>t.id))
    assert.deepEqual(control.map(t=>t.id),before.filter(t=>t.complete).map(t=>t.id))
    for(const r of rows){
      const test=audit.find(t=>t.id===r.id)
      if(test)Object.assign(r,{objectiveProof:test.result,winningInputs:test.actions,winningTicks:test.ticks,
        inputSensitive:test.inputSensitive,visualResponse:test.visualResponse,manualFinding:notes[r.id]})
    }
    const wins=a=>a.filter(t=>t.result==='verified').length
    objectives={after:wins(audit),before:wins(control),first:wins(audit.filter(t=>t.first))}
  }
  const planned=list=>list.reduce((sum,r)=>sum+(r.steps??0),0)
  comparison={versions:previous.versions,baseline,objectives,byGroup:previous.byGroup,
    plannedBefore:planned(before),plannedAfter:planned(rows),
    transitions:groups(rows,r=>r.change).map(({name,n})=>({name,n})),
    failures:previous.failures.map(({name,n})=>({name,n}))}
  console.log(JSON.stringify(comparison.transitions))
}
const quality=rows.some(r=>r.goal)?{
  prompt:rows.filter(r=>r.promptMatched).length,won:rows.filter(r=>r.repeatedWin).length,
  response:rows.filter(r=>r.pixelResponse).length,all:rows.filter(r=>r.verifiedAll).length,
  first:rows.filter(r=>r.verifiedAll&&r.first).length,
  ...(rows.some(r=>r.requiredMechanics)?{
    gamesWithContracts:rows.filter(r=>r.requiredMechanics).length,
    gamesWithLossRules:rows.filter(r=>r.requiredLosses).length,
    gamesWithAllMechanics:rows.filter(r=>r.allMechanics).length,
    requiredMechanics:rows.reduce((n,r)=>n+(r.requiredMechanics??0),0),
    passedMechanics:rows.reduce((n,r)=>n+(r.passedMechanics??0),0),
    requiredLosses:rows.reduce((n,r)=>n+(r.requiredLosses??0),0),
    passedLosses:rows.reduce((n,r)=>n+(r.passedLosses??0),0),
  }:{}),
}:undefined
for(const row of rows)if(row.manualFinding&&row.verifiedAll){
  row.inspection=row.manualFinding.startsWith('Abatere confirmată')?'mismatch':
    row.manualFinding.startsWith('Simplificare.')?'simplified':'reviewed'
}
const kpis=benchmarkKPIs(rows,cases.length)
if(kpis){
  for(const row of rows)Object.assign(row,benchmarkEvidence(row))
  console.log(JSON.stringify({kpis}))
}
const payload={versions,quality,kpis,started,ended,digest,...summary,comparison,rows}
writeFileSync(root+'/results.json',JSON.stringify(payload,null,2))
// Keep captures in the portable report only, outside the CSV and raw JSON.
const screenshots={}
for(const row of rows.filter(r=>r.verifiedAll&&/^[23]d-\d\d$/.test(r.id))){
  const capture=root+'/games/'+row.id+'.png'
  if(existsSync(capture))screenshots[row.id]=readFileSync(capture).toString('base64')
}
let template=readFileSync(new URL('./bench57-template.html',import.meta.url),'utf8')
if(kpis){
  const indicators=[
    ['Joc disponibil după o singură pornire',kpis.playableOnce],
    ['Prima versiune jucabilă fără reparații',kpis.playableWithoutRepair],
    ['Finalizare automată verificată',kpis.autonomousComplete],
    ['Cerințe confirmate prin toate probele',kpis.strictAdherence],
    ['Posibilă intervenție tehnică',kpis.technicalIntervention],
  ]
  const body=indicators.map(([label,m])=>{
    const target=m.op===undefined?'—':(m.op==='<'?'&lt; ':'≥ ')+m.target+'%'
    return '<tr><td>'+label+'</td><td>'+m.count+'/'+kpis.total+'</td><td>'+m.percent+
      '%</td><td>'+target+'</td><td>'+(m.met==null?'—':m.met?'Da':'Nu')+'</td></tr>'
  }).join('')
  const latency=n=>n==null?'—':(n/1000).toLocaleString('ro-RO',{maximumFractionDigits:1})+' s'
  const panel='<h2>Rezultate față de obiective</h2><div class="wrap"><table><thead><tr>'+
    '<th>Indicator</th><th>Jocuri</th><th>Rezultat</th><th>Obiectiv</th><th>Atins</th></tr></thead><tbody>'+
    body+'</tbody></table></div><p>Timp până la prima versiune jucabilă · mediană '+
    latency(kpis.firstPlayableMs.p50)+' · P95 '+latency(kpis.firstPlayableMs.p95)+'. Reverificări ale prototipului · '+
    kpis.verificationRetries+'.</p><small>Prima versiune trece simularea și poate fi jucată în timp ce verificarea continuă. '+
    'Numărăm reparațiile de până la prima salvare separat de cele ulterioare. Pentru cerințe verificăm evaluarea promptului, '+
    'fiecare mecanică și înfrângere planificată, reacția vizibilă și victoria repetabilă când există un final. '+
    'Estimăm intervențiile tehnice prin încercările nefinalizate, cu excepția conflictelor explicite de concept. '+
    'Toate ratele folosesc întregul set de prompturi.</small>'
  template=template.replace('<div id="compare"',panel+'<div id="compare"')
}
writeFileSync(root+'/index.html',template.replace('__RESULTS__',()=>JSON.stringify({...payload,screenshots}).replaceAll('<','\\u003c')))
const columns=['id','lang','dimension','complex','genre','prompt','title','engine','steps','index','version','verifiedVersion','starts','status','outcome','first','complete','saved','persisted','calls','repairs','runs','frames','checks','elapsedMs','costUSD','autoIncludedUSD','unknown','failure','error','review']
if(comparison)columns.push('previousOutcome','previousCostUSD','deltaUSD','change','objectiveProof','winningInputs','winningTicks','inputSensitive','visualResponse','manualFinding')
if(quality)columns.push('goal','promptMatched','repeatedWin','pixelResponse','verifiedAll','winEvidence','responseTick','responsePixels','inspection','requiredMechanics','passedMechanics','requiredLosses','passedLosses','allMechanics')
if(kpis)columns.push('mode','firstPlayableVersion','early','firstPlayableMs','firstPlayableCostMicros','firstPlayableRepairs',
  'verificationCalls','verificationRetries','playableOnce','playableWithoutRepair','autonomousComplete','strictAdherence','technicalIntervention')
function cell(value){
  const text=String(value??'')
  return '"'+(/^[\s]*[-=+@]/.test(text)?"'":'')+text.replaceAll('"','""')+'"'
}
const records=rows.map(r=>{
  const fields={...r,firstPlayableVersion:r.firstPlayable?.version,early:r.firstPlayable?.early,
    firstPlayableRepairs:r.firstPlayable?.repairs,costUSD:(r.costMicros/1e6).toFixed(6),autoIncludedUSD:((r.automaticCostMicros??0)/1e6).toFixed(6)}
  return columns.map(k=>cell(fields[k])).join(',')
})
writeFileSync(root+'/results.csv','\ufeff'+[columns.join(','),...records].join('\r\n')+'\r\n')
