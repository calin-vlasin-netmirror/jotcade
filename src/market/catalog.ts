import type {RatingSummary} from '../reviewTypes'
import type {Product} from '../MarketTools'

export const marketGroups={
  contest:{name:'Contest licences',kinds:['contest']},
  games:{name:'Game templates',kinds:['template','maps']},
  code:{name:'Code and sound',kinds:['modules','audio','textures','animations']},
  art:{name:'Art and 3D',kinds:['art','models','prefab','material','scene']},
  players:{name:'For players',kinds:['premium','pass','frame']},
} as const satisfies Record<string,{name:string;kinds:readonly Product[]}>
export type MarketGroup=keyof typeof marketGroups
export const isGroup=(value:unknown):value is MarketGroup=>typeof value==='string'&&Object.hasOwn(marketGroups,value)
export const marketSorts={new:'Newest',popular:'Most bought',low:'Lowest price',high:'Highest price'}
export type MarketSort=keyof typeof marketSorts
export type MarketItem={
  id:string;kind:Product;title:string;description:string;creator:string;slug:string;version:number;price:number;created:number
  // Format covers need no extra request. Other covers are drawn from the public game.
  cover?:string;sold:number;rating:RatingSummary
}
export type MarketPage={items:MarketItem[];next:number|null;total:number;seller?:{name:string;listings:number;sold:number}}
export type MarketDetail={item:MarketItem&{includes?:string[];objective?:string};more:MarketItem[]}
export const playerKind=(kind:Product)=>(marketGroups.players.kinds as readonly Product[]).includes(kind)
/** 100 test coins match 1 US dollar in the sandbox checkout. */
export const priceText=(price:number)=>price?'$'+(price/100).toFixed(2):'Free'
