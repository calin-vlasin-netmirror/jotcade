// Position is part of the replay format. Append new items, never reorder.
export type ShopId='shield'|'life'|'magnet'|'boots'
export const SHOP:readonly {id:ShopId;name:string;description:string;prices:readonly number[]}[]=[
  {id:'shield',name:'Shield',description:'Block one hit from an enemy or spike.',prices:[4]},
  {id:'life',name:'Extra life',description:'Gain one life immediately. Up to three per run.',prices:[8,8,8]},
  {id:'magnet',name:'Coin magnet',description:'Pull in nearby coins. Upgrade again for a wider reach.',prices:[6,12]},
  {id:'boots',name:'Wing boots',description:'Gain one extra jump in midair for this run.',prices:[10]},
]
// Every stage can award at most 23 coins. Purchases do not spend playing time.
export const MAX_PURCHASES=Math.floor(15*23/4)
export const BUY=64
export type Inventory={
  wallet:number;guard:number;hearts:number;pull:number;boots:number;lives:number;ward:number
}
export function inventory(v:Record<string,number>):Inventory{
  const {wallet=0,guard=0,hearts=0,pull=0,boots=0,lives=0,ward=0}=v
  return {wallet,guard,hearts,pull,boots,lives,ward}
}
export function offer(id:ShopId,bag:Inventory){
  const {prices}=SHOP.find(o=>o.id===id)!
  const level=id==='shield'?bag.ward:id==='life'?bag.hearts:id==='magnet'?bag.pull:bag.boots
  const max=prices.length,price=prices[Math.min(max-1,level)]
  const reason=level>=max ?
    id==='shield'?'Shield active':id==='life'?'Run limit reached':id==='boots'?'Owned':'Max level'
    : id==='life' && bag.lives>=99?'Lives full'
    : bag.wallet<price?'Need '+(price-bag.wallet)+' more':undefined
  return {price,level,max,reason}
}

// The balance, level and price always come from the simulation itself.
export function purchase(v:Record<string,number>,command:number){
  const item=SHOP[command-BUY]
  if(!item)return false
  const {price,reason}=offer(item.id,inventory(v))
  if(reason)return false
  v.wallet-=price
  switch(item.id){
    case 'shield': v.guard=1;v.ward=1;break
    case 'life': v.hearts++;v.lives++;break
    case 'magnet': v.pull++;break
    case 'boots': v.boots=1;v.air++;break
  }
  return true
}

// A picked-up shield expires at a gate. A bought one lasts until it blocks a hit.
export function carried(bag:Inventory){
  const {wallet,guard,hearts,pull,boots}=bag
  return {wallet,guard,hearts,pull,boots,ward:guard}
}
