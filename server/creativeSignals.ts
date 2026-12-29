// Evidence is assigned only by the trusted verifier. Never read a tag from
// generated JSON, model-provided descriptions, or another untrusted object.
export type SimulationSignal='gameplay'|'unverified'|'evaluator'
const signals=new WeakMap<object,SimulationSignal>()
export function markSimulationSignal<T extends object>(error:T,signal:SimulationSignal):T{
  signals.set(error,signal)
  return error
}
export function simulationSignal(error:unknown){
  return error!==null&&typeof error==='object'?signals.get(error):undefined
}

/** Opens the private note of a rejection that rests on the reviewer's reading alone. Every measured test passed. */
export const reviewTag='[review-'
export const reviewOpinion=(diagnostic?:string)=>!!diagnostic?.startsWith(reviewTag)
