import {MAX_CLOUD_BRIEF} from './director/types'

// Keep unsent messages in this tab. The saved game and conversation stay authoritative.
type ComposerScope = {
  owner?: string
  thread: string
  cursor: number
  version?: number
}
type ComposerDraft = { text: string; search?: boolean }
type TabStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const day = 24 * 60 * 60 * 1000
const key = (scope: ComposerScope) => 'jotcade.composer.v1.' + encodeURIComponent(scope.owner ?? '') + '.' + scope.thread

export function readComposer(scope: ComposerScope, maximum: number, tab?: TabStore): ComposerDraft | undefined {
  if (!scope.owner) return
  try {
    const storage = tab ?? sessionStorage
    const raw = storage.getItem(key(scope))
    if (!raw) return
    const saved = JSON.parse(raw)
    if (saved?.owner !== scope.owner || saved.thread !== scope.thread) return
    if (scope.version !== saved.version || scope.cursor !== saved.cursor ||
        !Number.isFinite(saved.at) || saved.at <= Date.now() - day || saved.at > Date.now() ||
        typeof saved.text !== 'string' || !saved.text.trim() || saved.text.length > maximum ||
        (saved.search !== undefined && typeof saved.search !== 'boolean')) {
      storage.removeItem(key(scope))
      return
    }
    return { text: saved.text, search: saved.search }
  } catch { /* Storage can be disabled or full. Keep the editor usable. */ }
}

export function saveComposer(scope: ComposerScope, draft: ComposerDraft, tab?: TabStore) {
  if (!scope.owner) return
  try {
    const storage = tab ?? sessionStorage
    if (!draft.text.trim() || draft.text.length > MAX_CLOUD_BRIEF) storage.removeItem(key(scope))
    else storage.setItem(key(scope), JSON.stringify({ ...scope, text: draft.text, search: draft.search, at: Date.now() }))
  } catch { /* Optional tab recovery must not block generation. */ }
}

export function joinBrief(parts: string[]) {
  return parts.map(value => value.trim()).filter(Boolean).join('\n')
}
