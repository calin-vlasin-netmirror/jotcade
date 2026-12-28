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
