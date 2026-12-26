export type CupRank={username:string;titles:number;wins:number;games:number}
export type Bracket={
  code:string
  expires:number
  names:string[]
  seat:number
  matches:{round:number;a:number;b:number;winner:number;room?:string}[]
}
export type CupView={season:string;leaders:CupRank[];bracket?:Bracket}
