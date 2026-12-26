export type RatingSummary = { count: number; average: number | null; written: number }

export type ReviewEntry = {
  id: string
  author: string
  stars: number
  text: string
  release: number
  updated: number
  revision: number
  reported?: boolean
}

export type ReviewPage = {
  summary: RatingSummary
  reviews: ReviewEntry[]
  mine: ReviewEntry | null
  username: string | null
  owner: boolean
  eligibleRelease: number | null
  guest?: boolean
  hidden: boolean
  gameId: string
}

export const issueTopics = {
  play:'Gameplay or loading',
  safety:'Unsafe or abusive content',
  rights:'Copyright or ownership',
  fraud:'Scam, cheating or suspicious purchase',
  other:'Other',
} as const
export type IssueTopic = keyof typeof issueTopics

export type GameIssueReport = {
  id: string
  gameId: string
  slug: string
  title: string
  reporter: string | null
  topic: IssueTopic
  release: number | null
  current: boolean
  paused: boolean
  text: string
  created: number
}
