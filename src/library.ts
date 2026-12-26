import type { Game } from './catalog'
import type { PlayerIdentity, PlaySave } from './progress'
import type { ReleaseIdentity } from './projects'

export const avatars = ['fox', 'cat', 'owl', 'frog', 'panda', 'bot'] as const
export type PlayerProfile = { displayName: string; bio: string; avatar: number }
export type LibraryGame = Game & {
  creator: string
  release: ReleaseIdentity
  favorite: boolean
  lastPlayed: number | null
  save: Pick<PlaySave, 'status' | 'percent' | 'score' | 'best' | 'updated' | 'number'> | null
  incompatible: boolean
  plays: number
  published: number | null
}
export type Dashboard = {
  player: PlayerIdentity
  profile: PlayerProfile
  library: LibraryGame[]
  showcase: LibraryGame[]
  stats: {
    favorites: number
    saved: number
    paused: number
    won: number
    best: number
    created: number
    published: number
    plays: number
  }
}
