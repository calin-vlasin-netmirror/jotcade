// Paid live benchmark. No automatic repeat of a start or failed build.
import assert from 'node:assert/strict'
import {cases,digest} from './bench62-corpus.mjs'
import {meteredBenchmark} from './benchmark-live.mjs'
import {run} from './bench62-run.mjs'

const [option]=process.argv.slice(2)
assert(process.argv.length===3&&['--validate','--metered-staging'].includes(option))
console.log('Validated',cases.length,'fixed briefs',digest,'for',run.name)
if(option==='--metered-staging'){
  await meteredBenchmark({root:run.folder.slice(0,-1),cases,digest,slots:20,foreground:true})
}
