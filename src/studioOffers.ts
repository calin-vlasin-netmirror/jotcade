// USD cents. Both checkout and settlement look up a server-owned SKU.
export const offers={
  creator:{name:'Creator',amount:1299,credits:20,coins:1500},
  pro:{name:'Pro',amount:2999,credits:60,coins:3750},
  studio:{name:'Studio',amount:7999,credits:160,coins:11000},
  pack:{name:'Extra credits',amount:499,credits:10,coins:500},
}
export type SKU=keyof typeof offers
export const isSku=(key:unknown):key is SKU=>typeof key==='string'&&Object.hasOwn(offers,key)
export type PlanStatus={mode:'preview'|'test'|'live'|'off';unlimited:boolean;canManage:boolean;credits:number;
  /** Stripe sells in its own name and takes care of VAT. */
  seller?:string;
  /** False once the buyer cancelled. Missing when nobody asked Stripe or it did not answer. */
  renews?:boolean;
  plan?:SKU;expires?:number;coins?:import('./coins').CoinStatus;history:{sku:SKU;amount:number;at:number;remaining:number;expires:number;voided:number}[]}
