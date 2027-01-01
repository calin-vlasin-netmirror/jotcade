export type PreviewIssue = 'rights'|'unsafe'|'unsupported'|'maze_options'|'environment'|'environment_scope'|'spatial'|'spatial_scope'|'declined'|'rules'|'playtest'|'no_change'|
  'incomplete'|'format'|'rate'|'timeout'|'provider'|'quota'|'context'|'budget'|'paused'|'duplicate'|
  'painter'|'unavailable'|'roster_full'|'arena_request'|'arena_hero'|'arena_item'|'arena_map'|'arena_roster'
export class PreviewError extends Error {
  constructor(readonly status: number, message: string, readonly issue?:PreviewIssue) {
    super(message)
  }
}

// Keep provider payloads private and distinguish upstream failures with no
// generated output from local validation failures after a completed response.
export class ProviderResponseError extends PreviewError {}
// Only an explicit response token limit is evidence of truncation. Never
// conflate a content filter, failed request or disconnect with this case.
export class OutputLimitError extends ProviderResponseError {}
