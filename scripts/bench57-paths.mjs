// Shared by the paid launcher and every offline tool. Never write a rerun
// into a prior cohort, even if a shell variable was misspelled.
export function benchmarkPaths(id=process.env.JOTCADE_BENCHMARK??'57'){
  if(!['57','58','59','60'].includes(id))throw Error('Unknown benchmark run')
  const dir='local-report/quality/bench'
  return {root:dir+id,previousRoot:id==='57'?undefined:dir+(Number(id)-1),rerun:id!=='57'}
}
