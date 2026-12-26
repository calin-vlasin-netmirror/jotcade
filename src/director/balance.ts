// All metrics use completed pairs with the two lineups swapping sides.
export type BalanceSample={
  matches:number; blueWins:number; redWins:number; clockDecisions:number
  meanSeconds:number; sweeps:number; earlyFinishes:number
}
export type BalanceReport={
  status:'adjusted'|'kept'|'limited'
  reason:string
  // Comparisons are over identical seeds. The holdout is excluded from both
  // training summaries and is only run on a candidate that improved training.
  before:BalanceSample
  candidate?:BalanceSample
  holdout?:{before:BalanceSample;candidate:BalanceSample}
  changes:{setting:string;from:number;to:number}[]
  matches:number; ticks:number
}
