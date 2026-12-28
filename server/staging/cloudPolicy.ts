import type {CloudTask} from './cloudTasks'

// The ledger and the internal generator must independently reach the same
// decision. Never accept a client-supplied model name or price.
export function plannerModel(task:CloudTask){
  if(task.kind!=='design'||!task.inferredPlan||task.engine||task.revision||task.editing||
    task.base||task.memory||task.directorBrief||task.priorRequests?.length||task.design||
    task.prompt.length>180)return 'gpt-5.4-mini'
  const brief=task.prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  // Only delegate short, explicitly 2D, single-scene plans. Keep code,
  // re-plans, mixed mechanics and all verification on the stronger model.
  return /\b2d\b/.test(brief)&&!/\b(?:3d|fps|moba|multiplayer|boss|shop|upgrade\w*|invent\w*|quest\w*|misiun\w*|levels|stages|waves|niveluri|nivele|stagii|valuri|apoi|then|sequence|order|ordine)\b|[;\n]/.test(brief)
    ?'gpt-5.4-nano':'gpt-5.4-mini'
}
