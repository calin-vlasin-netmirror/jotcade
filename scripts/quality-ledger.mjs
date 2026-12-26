// Local, read-only summaries of controlled creator evaluations. No web calls.
import {readFileSync,readdirSync,existsSync} from 'node:fs'
import {strict as assert} from 'node:assert'

const read=path=>readFileSync(path,'utf8')
export const data=path=>JSON.parse(read(path))
export const base='local-report/quality'
const numeric=row=>Number(row.tag.slice(1))

export function ledger(){
  // Retain the original paid receipts. Apply the subsequent visual inspection
  // separately so a mechanical success cannot count as matching the full brief.
  const inspection=new Map([
    ['station-r11','Insulele au înlocuit cerul din spațiu, iar etichetele docurilor se suprapun.'],
    ['orbit-r14','Poziția logică se schimbă, dar apar două nave fixe în locul unei singure nave în mișcare.'],
    ['orbit-r13','A fost desenată o bază continuă de piatră sub platforme, deși s-a cerut spațiu liber.'],
  ])
  const rounds=readdirSync(base).filter(name=>/^[a-z]+-r\d+\.json$/.test(name))
    .map(name=>{
      const row=data(base+'/'+name)
      assert.equal(row.name+'-'+row.tag+'.json',name)
      if(row.created)assert(row.removed,'Check cleanup in '+name)
      const finding=inspection.get(row.name+'-'+row.tag)
      return finding&&row.ok?{...row,ok:false,stage:'visual review',diagnostic:finding}:row
    }).sort((a,b)=>numeric(a)-numeric(b)||a.name.localeCompare(b.name))
  const metered=rounds.filter(r=>r.stage!=='signup'&&r.stage!=='setup')
  for(const r of metered)assert(Number.isSafeInteger(r.costMicros)&&r.costMicros>=0,'Check receipt '+r.tag+'/'+r.name)
  const extra=[]
  for(const name of readdirSync('.tmp').filter(name=>/^live50[a-z]\.log$/.test(name))){
    const s=read('.tmp/'+name)
    assert(s.includes('Temporary creator removed.'),'Confirm cleanup of '+name)
    for(const entry of s.matchAll(/costMicros:\s*(\d+)/g))extra.push({name,costMicros:Number(entry[1])})
  }
  const total=[...metered,...extra].reduce((n,x)=>n+x.costMicros,0)
  const summary={
    attempts:metered.length,passed:metered.filter(r=>r.ok).length,
    setup:rounds.length-metered.length,otherReceipts:extra.length,total,
    recent:[...new Set(metered.map(r=>r.tag))].map(tag=>{
      const list=metered.filter(r=>r.tag===tag)
      return {tag,passed:list.filter(r=>r.ok).length,n:list.length,cost:list.reduce((n,t)=>n+t.costMicros,0)}
    })
  }
  return {rounds,metered,extra,summary}
}

export function gates(shards='g',profile='after'){
  if(!/^[a-z]$/.test(shards)||!/^[a-z0-9-]{1,20}$/.test(profile))throw Error('Invalid label')
  const tests=[1,2,3].map(n=>data('.tmp/unit50'+shards+n+'.json'))
  const files=tests.flatMap(t=>t.testResults)
  assert.equal(new Set(files.map(f=>f.name)).size,files.length)
  assert(files.every(f=>f.status==='passed'))
  const passed=tests.reduce((n,t)=>n+t.numPassedTests,0)
  assert.equal(tests.reduce((n,t)=>n+t.numTotalTests,0),passed)
  const flows=data('local-report/journeys/results.json')
  const latest=data('local-report/experience/'+profile+'.json')
  const before=data('local-report/experience/before.json')
  const flight=data('.tmp/creative-panorama-gpu/results.json')
  const deployed=read('dist-staging/index.html').includes(latest.shell)
  const charts=latest.samples.map(s=>{
    const old=before.samples.find(t=>t.route===s.route&&t.width===s.width)
    return {route:s.route,width:s.width,from:old?.transferred,to:s.transferred,js:s.jsGzip,oldJs:old?.jsGzip,
      cls:s.layoutShift,oldCls:old?.layoutShift,overflow:s.overflow,errors:s.errors}
  })
  const {summary}=ledger()
  const meta={passed,files:files.length,flows,charts,deployed,flight:{device:flight.gpu,
    ...flight.timings['northlight-default'],result:flight.flight},summary}
  meta.e2e=[...new Set(ledger().extra.map(x=>x.name))].sort().map(name=>{
    const log=read('.tmp/'+name)
    const failed=log.includes('Composition test failed')
    const won=log.includes('anonymous win with 175, and link withdrawn')
    const passed=won||log.includes('Verified Auto')
    return {label:name.slice(6,7).toUpperCase(),ok:passed&&!failed,won,failed}
  })
  meta.guest175=meta.e2e.at(-1)?.won===true
  if(existsSync('local-report/journeys/targeted.json'))meta.focused=data('local-report/journeys/targeted.json')
  return meta
}
if(process.argv.includes('--summary'))console.log(JSON.stringify(ledger().summary))
