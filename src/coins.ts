import {lower,tierInfo,tiers,type Tier} from './modelTiers'

// One coin costs a buyer about one cent and pays for a fifth of a cent of AI.
// The rest covers automatic repairs, reviews and failed attempts, which are
// never charged, plus payment fees, hosting and free coins.
export const coinMicros=2_000
export const coinsFor=(costMicros:number)=>Math.max(1,Math.ceil(costMicros/coinMicros))

/** Free coins, 1,000 in total: at most two dollars of AI for each creator. */
export const gifts={
  welcome:{coins:400,times:1},
  published:{coins:200,times:1},
  return:{coins:40,times:10},
} as const
export type GiftKind=keyof typeof gifts
export const giftTotal=Object.values(gifts).reduce((n,g)=>n+g.coins*g.times,0)
/** Coins for one credit bought before coins existed. */
export const creditCoins=50

// The most one request can cost. The unused part goes back after the request.
export const ceilings={create:2,edit:2,runnerChat:2,discuss:3,research:25,creativeDiscuss:10,
  world:12,worldEdit:12,environment:12,art:30,model3d:6,figure:70,
  // Heroes of a lane battle: a wide painting, a row of four icons, and the texts for up to ten of them.
  splash:35,skills:20,cast:42} as const
/** The texts for fewer heroes cost less. */
export const castCeiling=(heroes:number)=>Math.min(ceilings.cast,16+3*heroes)
export type PaidOperation=keyof typeof ceilings|'plan'|'build'
// A 3D model made to order. The larger model draws finer and thinks longer.
const figures={medium:140_000,complex:300_000}
export const figureCost=(tier?:Tier)=>figures[tier==='complex'?'complex':'medium']
export const figureCeiling=(tier?:Tier)=>coinsFor(figureCost(tier))
const sized:Record<Tier,{plan:number;build:number;game:number}>={
  simple:{plan:5,build:15,game:40},
  medium:{plan:40,build:100,game:250},
  complex:{plan:90,build:250,game:600},
}
export const planCeiling=(tier:Tier)=>sized[tier].plan
export const buildCeiling=(tier:Tier)=>sized[tier].build
/** The most a whole automatic game can cost, including every later step. */
export const gameCeiling=(tier:Tier)=>sized[tier].game
// The most AI money one game may use, repairs and checks included. Bought coins
// bring in more than this for every size, also at the lowest price for a coin.
const costs:Record<Tier,number>={simple:250_000,medium:1_000_000,complex:2_400_000}
export const costCeiling=(tier:Tier)=>costs[tier]
/** What a retry or a new plan that the creator asks for may add to that limit. */
export const extraCost=(tier:Tier,part:'plan'|'build')=>Math.round(costs[tier]*sized[tier][part]/sized[tier].game)
/** Enough for the plan and the first playable step. */
export const gameStart=(tier:Tier)=>sized[tier].plan+sized[tier].build

/** The strongest model that the balance can pay for, never above the one the request needs. */
export function affordable(wanted:Tier,balance:number,price:(tier:Tier)=>number):Tier|undefined{
  return tiers.filter(t=>lower(t,wanted)===t&&price(t)<=balance).at(-1)
}
export const coins=(n:number)=>n.toLocaleString('en')+(n===1?' coin':' coins')

export type CoinStatus={
  /** False for invited testers, who create without coins until they switch them on. */
  active:boolean; tester:boolean
  balance:number; free:number; paid:number
  steps:{kind:GiftKind;coins:number;done:number;of:number;state:'done'|'open'|'locked'|'used'}[]
  recent:{at:number;what:string;model:string;coins:number}[]
}

/** What a build will use, known before it starts. The server repeats the same choice. */
export type Quote={wanted:Tier;tier?:Tier;most:number;start:number;have?:number;held?:number;model:(tier:Tier)=>string;
  /** The creator asked for a complex build, whatever the idea needs. */
  chosen?:boolean}
export type Funds={coins?:number;claude?:boolean;unlimited?:boolean
  /** Coins that paintings in progress hold. What they do not use comes back by itself. */
  held?:number}
/** What stands in the place of "Get coins" while only paintings in progress hold the missing ones. */
export const heldNote=(price:number,have?:number,held=0)=>have!==undefined&&have<price&&have+held>=price?
  'Paintings in progress hold '+coins(held)+' for now.':undefined
/** `first` goes to something else before the build, such as a web search. The prices here include it. */
export function quoteFor(wanted:Tier,funds:Funds,whole:boolean,first=0):Quote{
  const start=whole?gameStart:buildCeiling
  const have=funds.unlimited?undefined:funds.coins
  const tier=have===undefined?wanted:affordable(wanted,have-first,start)
  const shown=tier??'simple'
  return {wanted,tier,have,held:funds.held,most:first+(whole?gameCeiling(shown):buildCeiling(shown)),start:first+start(tier?wanted:'simple'),
    // OpenAI does all the work until a Claude key is installed.
    model:t=>funds.claude?tierInfo[t].model:'GPT-5.4 mini'}
}
/** A complex build that the creator asked for. It never falls back to a smaller model. */
export function complexQuote(funds:Funds,whole:boolean):Quote{
  const quote=quoteFor('complex',funds,whole)
  return {...quote,chosen:true,tier:quote.tier==='complex'?'complex':undefined,
    most:(whole?gameCeiling:buildCeiling)('complex'),start:(whole?gameStart:buildCeiling)('complex')}
}
