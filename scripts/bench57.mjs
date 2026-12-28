// Paid opt-in only. One start per held-out brief. A write-ahead ticket
// prevents a second submission after a crash or a lost response.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {meteredBenchmark} from './benchmark-live.mjs'
import {matrix as prior} from './studio-prompts76.mjs'
import {matrix as baseline} from './studio-prompts.mjs'

const [option]=process.argv.slice(2)
assert(process.argv.length===3&&['--validate','--metered-staging'].includes(option))
import {benchmarkPaths} from './bench57-paths.mjs'
const {root,previousRoot,rerun}=benchmarkPaths()
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const canonical=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim()
const seen=new Set([...Object.values(prior),...Object.values(baseline)].map(t=>canonical(t.prompt)))
const pool=['2d','3d'].map(d=>{
  const list=read('scripts/bench57-'+d+'.json')
  assert.equal(list.length,50)
  for(const [i,t] of list.entries()){
    assert.equal(t.id,d+'-'+String(i+1).padStart(2,'0'))
    assert.equal(t.dimension,d)
    assert.equal(t.complex,i%2===1,t.id)
    assert.equal(t.lang,i<30?'ro':'en',t.id)
    assert(t.prompt.trim()===t.prompt&&t.prompt.toLowerCase().includes(d)&&t.genre&&t.prompt.length<2400,t.id)
    const unique=canonical(t.prompt)
    assert(!seen.has(unique),'Repeated prompt '+t.id)
    seen.add(unique)
  }
  return list
})
// Interleave language, dimension and difficulty using a fixed order.
const cases=[]
for(let n=0;n<25;n++){
  const i=2*((n*7)%25)
  cases.push(pool[0][i],pool[1][i+1],pool[1][i],pool[0][i+1])
}
const digest=createHash('sha256').update(JSON.stringify(cases)).digest('hex')
if(rerun){
  const previous=read(previousRoot+'/manifest.json')
  assert.equal(digest,'4467f11f8382dff6c38190e1c6628760d99e6a627dc0b2ddade9008d6572811d')
  assert.equal(previous.digest,digest)
  assert.deepEqual(previous.cases,cases)
}
console.log('Validated',cases.length,rerun?'identical briefs, SHA-256':'new briefs, SHA-256',digest)
if(option==='--validate')process.exit(0)

await meteredBenchmark({root,cases,digest})
