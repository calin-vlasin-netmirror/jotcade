// The repeat uses the exact same prompt IDs, test cases and digest. Namespace
// generated files and transient logins independently of the corpus identity.
import assert from 'node:assert/strict'

export function runPaths(name='bench62'){
  assert(name==='bench62'||name==='bench63','JOTCADE_BENCH_RUN must be bench62 or bench63')
  return {name,folder:'local-report/quality/'+name+'/'}
}

export const run=runPaths(process.env.JOTCADE_BENCH_RUN)
