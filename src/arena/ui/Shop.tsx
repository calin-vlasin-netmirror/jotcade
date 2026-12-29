import {useState} from 'react'
import {Coins,Feather,Heart,Gem,Shield,Sword,Flame,Wind,Leaf,Sparkles,Zap,ArrowUp,X} from 'lucide-react'
import {rule} from '../types'
import {itemFacts,ownItem} from '../facts'
import {arenaItems,getItem,itemPrice,inShop,type Item,type Unit,type ArenaInput,type ArenaState} from '../index'

const icons={hp:Heart,mana:Gem,damage:Sword,armor:Shield,speed:Feather,attackSpeed:Wind,regen:Leaf,spell:Sparkles,lifesteal:Flame,crit:Zap}
const categories={hp:'Health',mana:'Mana',damage:'Damage',armor:'Armor',speed:'Speed',attackSpeed:'Attack speed',regen:'Regen',spell:'Spell',lifesteal:'Lifesteal',crit:'Critical'}
export function Relic({item}:{item:Item}){
  const Icon=icons[item.stat]
  return <Icon color={item.color}/>
}
type Props={s:ArenaState;me:Unit;send:(input:ArenaInput)=>void;close:()=>void}
export function Shop({s,me,send,close}:Props){
  const [category,choose]=useState('all')
  const [query,filter]=useState('')
  const ok=inShop(s,me)
  const options=arenaItems(s.spec).filter(i=>(category==='all'||i.stat===category)
    &&(i.name+' '+i.description).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>itemPrice(me,a,s.spec)-itemPrice(me,b,s.spec))
  return <div className="rf-pop rf-shop" role="dialog" aria-label="Item shop">
    <div className="rf-line">
      <h3>Item shop</h3><strong><Coins/>{me.gold}</strong>
      <button className="rf-btn" onClick={close} aria-label="Close shop"><X/></button>
    </div>
    <p>{ok?'Owned components reduce upgrade prices.':'Return to base or a gold diamond on the map to trade.'}</p>
    <div className="rf-filters">
      <input type="search" aria-label="Find items" value={query} onChange={e=>filter(e.target.value)} placeholder="Find items"/>
      <select value={category} aria-label="Item stat" onChange={e=>choose(e.target.value)}>
        <option value="all">All stats</option>
        {Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select>
    </div>
    <div className="rf-products">
      {options.map(i=>{
        const price=itemPrice(me,i,s.spec)
        const upgrade=price<i.cost
        const disabled=!ok||me.gold<price||me.items.length===6&&!upgrade
        return <button key={i.id} disabled={disabled} data-testid={'arena-buy-'+i.id} onClick={()=>send({buy:i.id})}
          aria-label={(upgrade?'Upgrade to ':'Buy ')+i.name+' for '+price+' gold'}>
          <Relic item={i}/>
          <div>
            <b>{i.name}</b>
            <p>{i.description}</p>
            {ownItem(s.spec,i)&&<p className="rf-from">{itemFacts(i)}</p>}
            {!!i.recipe.length&&<p className="rf-from">From {i.recipe.map(k=>getItem(s.spec,k)?.name).join(' + ')}</p>}
          </div>
          <strong>{upgrade?<ArrowUp/>:<Coins/>}{price}</strong>
        </button>
      })}
      {!options.length&&<p>No matching items.</p>}
    </div>
    <div className="rf-bag">
      {me.items.length?me.items.map((id,i)=>{
        const item=getItem(s.spec,id)!
        return <button className="rf-btn" key={i} title={item.name+' · '+item.description} disabled={!ok}
          aria-label={'Sell '+item.name} onClick={()=>send({sell:i})}><Relic item={item}/>Sell {Math.floor(item.cost*rule(s.spec,'sellBack')/100)}</button>
      }):<p>Six free slots</p>}
    </div>
  </div>
}
