// The creator opts into one new build. The server receives a known category,
// never the rejected response, model instructions or a new system prompt.
const kinds=['playtest_behavior','playtest_presentation','playtest_rules','playtest_brief','playtest_map'] as const
export type BuildRetry=typeof kinds[number]
export function isBuildRetry(value:unknown):value is BuildRetry{
  return typeof value==='string'&&kinds.some(kind=>kind===value)
}
export function retryFromDiagnostic(reason:unknown):BuildRetry|undefined{
  if(typeof reason!=='string'||reason.length>60)return
  if(/^playtest_(behavior|interaction|input|target|ending|points|trigger)$/.test(reason))return 'playtest_behavior'
  if(/^(drawing(_[a-z_]+)?|draw_call|draw_variable|appearance|model|audio|hidden_playfield|environment|playtest_(appearance|feedback|sound))$/.test(reason))return 'playtest_presentation'
  if(/^(composition(_[a-z_]+)?|runtime(_[a-z_]+)?|script|copy|complexity|size|events|linked_events|ids|api|syntax|files|helper|counter|program|project|simulation|action|playtest_runtime|(init|update)_(call|variable))$/.test(reason))return 'playtest_rules'
  if(/^(exit_path|placement|layout|grid|spawn|object_format|early_end|scene_files|playtest_(geometry|partition))$/.test(reason))return 'playtest_map'
  if(/^(playtest_other|prompt_mismatch|game_format|objective|interaction)$/.test(reason))return 'playtest_brief'
}
