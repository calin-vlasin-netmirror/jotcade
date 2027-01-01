import { compatibilitySource, type GameConfig } from './catalog'

export { compatibilitySource, engineVersion, schemaVersion } from './catalog'
export async function gameplayCompatibility(config: GameConfig): Promise<string> {
  const bytes = new TextEncoder().encode(compatibilitySource(config))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export type Draft = { title: string; description: string; prompt: string; config: GameConfig; art?: number; artwork?: import('./artwork').Artwork; kit?: import('./artKits').ArtKit }
export type Revision = Draft & { version: number; updated: number }
export type ReleaseIdentity = {
  gameId: string
  number: number
  compatibility: string
  engine: number
  schema: number
}
export type Release = ReleaseIdentity & {
  version: number
  published: number
  plays?: number
  visibility: 'public' | 'unlisted'
  changelog: string
  gameplayChanged: boolean
  restoredFrom: number | null
  snapshot: Revision
}
export type Project = Revision & {
  verifiedVersion?:number
  reviewPending?:boolean
  review?:import('./releaseReview').ReleaseReview
  /** Explore needs a person's approval for this game. */
  joinsAfterReview?:boolean
  id: string
  rating?: import('./reviewTypes').RatingSummary
  live: null | {
    visibility: 'public' | 'unlisted'
    path: string
    version: number
    number: number
    compatibility: string
  }
  plays: number
}
export type ManagedProject = Project & { token:string; archivedAt:number|null }
export type TrashedProject = {
  id:string; token:string; title:string; version:number; trashedAt:number; expiresAt:number; plays:number
}
export type GameCollection = { games:ManagedProject[]; trash:TrashedProject[] }
import { hosted } from './deploymentTarget'
export { hosted }

/** `patience`: how long to wait for the answer, in milliseconds. */
export async function api<T>(path: string, body?: object, patience = 15000): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(patience),
      ...(body === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      }),
    })
  } catch {
    throw new Error('Connection lost. Check your connection and try again.')
  }
  const json = response.headers.get('content-type')?.includes('application/json')
    ? await response.json().catch(() => null) : null
  if (!response.ok || !json) {
    throw Object.assign(new Error(typeof json?.error === 'string' ? json.error : 'Unable to complete the request. Please reload.'), {
      status: response.status,
    })
  }
  return json as T
}
/** The server answered and said no, so nothing was started. After a lost connection nobody knows. */
export const refused=(reason:unknown)=>{
  const {status=0}=(reason??{}) as {status?:number}
  return status>=400&&status<500
}
