// USD cents. Both checkout and settlement look up a server-owned SKU.
export const offers={
  creator:{name:'Creator',amount:1299,credits:20},
  pro:{name:'Pro',amount:2999,credits:60},
  studio:{name:'Studio',amount:7999,credits:160},
  pack:{name:'Extra credits',amount:499,credits:10},
}
export type SKU=keyof typeof offers
export const isSku=(key:unknown):key is SKU=>typeof key==='string'&&Object.hasOwn(offers,key)
export type PlanStatus={mode:'preview'|'test'|'live'|'off';unlimited:boolean;canManage:boolean;credits:number;
  plan?:SKU;expires?:number;history:{sku:SKU;amount:number;at:number;remaining:number;expires:number;voided:number}[]}
