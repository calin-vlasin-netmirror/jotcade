export const financePeriods = {
  today: 'Today', month: 'This month', previous: 'Last month', all: 'All time',
} as const
export type FinancePeriod = keyof typeof financePeriods

export type SalesLedger = {
  sales: number
  studioCents: number
  packCents: number
  sponsorshipCents: number
  clubCents: number
  creatorCents: number
  platformCents: number
  reversedCents: number
  reversals: number
}

export type MarketAmounts = {
  orders: number
  grossCents: number
  creatorCents: number
  partnerCents: number
  platformCents: number
}
export type MarketFinance = {
  paid: MarketAmounts
  refunded: MarketAmounts
  pending: number
  refunding: number
  review: number
  reversals: number
}

export type Allocation = {
  account: string | null
  title: string | null
  requests: number
  costMicros: number
  failedMicros: number
  heldMicros: number
  platformCents: number
  creatorCents: number
}
export type Refundable = {
  id:string
  creator:string|null
  kind:'club'|'sponsor'
  amount:number
  refunded:number
  paid:number
  pending?:{request:string;amount:number}
}
export type FinanceReport = {
  refundable:Refundable[]
  period: FinancePeriod
  updated: number
  sales: Record<'preview' | 'test' | 'live', SalesLedger>
  marketplace?: MarketFinance
  unclassified: number
  usage: {
    attempts: number
    failures: number
    failedMicros: number
    costMicros: number
    pendingMicros: number
    reviewMicros: number
    unassignedMicros: number
    unassignedRequests: number
  }
  accounts: Allocation[]
  games: Allocation[]
}
