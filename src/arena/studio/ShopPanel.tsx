import {Fragment,useRef,useState} from 'react'
import {Plus,RotateCcw,Trash2,X} from 'lucide-react'
import type {ArenaSpec,Item} from '../types'
import {arenaItems,items as standard} from '../catalog'
import {itemLimits,itemPowerLimits} from '../spec'
import {itemPower} from '../units'
import {itemFacts} from '../facts'
import {Choice,NumberField,TextField} from './controls'

const stats=[['hp','Health'],['mana','Mana'],['damage','Attack damage'],['armor','Armor value'],['speed','Movement speed'],['attackSpeed','Attack speed (%)'],
  ['regen','Health back every second'],['spell','Ability power (%)'],['lifesteal','Lifesteal (%)'],['crit','Critical hits (%)']] as const
const powers=[['none','None'],['heal','Heal'],['shield','Shield'],['haste','Haste']] as const
const powerNames={heal:'Heals health (%)',shield:'Shield points',haste:'Haste lasts (s)'} as const
const limit=(e:{stat:Item['stat'];amount:number})=>({stat:e.stat,amount:Math.min(itemLimits(e.stat)[1],e.amount)})

/** Every fact on its own, so each one can be translated. */
const Facts=({item}:{item:Item})=><>{itemFacts(item).split(' · ').map((fact,i)=><Fragment key={i}>{i>0&&' · '}<span>{fact}</span></Fragment>)}</>

export function ShopPanel({spec,edit}:{spec:ArenaSpec;edit:(s:ArenaSpec)=>void}){
  const top=useRef<HTMLDivElement>(null)
  const shop=arenaItems(spec),custom=spec.customItems??[]
  const [selected,pick]=useState(custom[0]?.id??shop[0].id)
  const item=shop.find(i=>i.id===selected)??shop[0]
  const others=custom.filter(i=>i.id!==item.id),base=standard.find(i=>i.id===item.id)
  const own=others.length<custom.length
  const cost=(id:string)=>shop.find(i=>i.id===id)?.cost??0
  const parts=item.recipe.reduce((sum,id)=>sum+cost(id),0)
  function change(patch:Partial<Item>){
    const next={...item,...patch}
    for(const key of ['active','extra','power'] as const)if(next[key]===undefined||Array.isArray(next[key])&&!next[key].length)delete next[key]
    next.description=itemFacts(next)
    edit({...spec,customItems:[...others,next]})
  }
  function create(){
    let n=1
    while(shop.some(i=>i.id==='item-'+n))n++
    const next:Item={id:'item-'+n,name:'New item '+n,cost:600,color:'#8fd8ff',recipe:[],stat:'damage',amount:20,description:'+20 attack'}
    edit({...spec,customItems:[...custom,next]})
    pick(next.id)
  }
  function remove(){
    // Another item may need this one as a part.
    const clear=(i:Item)=>i.recipe.includes(item.id)&&!base?{...i,recipe:i.recipe.filter(id=>id!==item.id)}:i
    const next={...spec,customItems:others.map(clear)}
    if(!next.customItems.length)delete (next as ArenaSpec).customItems
    edit(next)
  }
  const extra=item.extra??[]
  const candidates=shop.filter(i=>i.id!==item.id&&!i.recipe.includes(item.id)&&!item.recipe.includes(i.id)&&parts+i.cost<item.cost)
  return <div className="rd-stack" ref={top}>
    <div className="rd-tools">
      <label>Edit an item<select aria-label="Item to edit" value={item.id} onChange={e=>pick(e.target.value)}>
        {[...custom,...shop.filter(i=>!custom.some(c=>c.id===i.id))].map(i=><option key={i.id} value={i.id}>{i.name+' · '+i.cost}</option>)}
      </select></label>
      <button disabled={custom.length>=20} onClick={create}><Plus size={15}/>New item</button>
      {own&&<button onClick={remove}>{base?<><RotateCcw size={15}/>Restore the original</>:<><Trash2 size={15}/>Delete this item</>}</button>}
    </div>
    {!own&&custom.length>=20?<p>All twenty custom items are in use. Restore or delete one to change another.</p>:<div className="rd-spell">
      <b style={{color:item.color}}>{item.name}</b>
      <p><Facts item={item}/></p>
      <div className="rd-grid">
        <TextField label="Item name" value={item.name} max={38} change={name=>change({name})}/>
        <NumberField label="Price" value={item.cost} usual={base?.cost} range={[Math.max(10,parts+1),7500]} change={price=>change({cost:price})}/>
        <label>Color<input type="color" value={item.color} onChange={e=>change({color:e.target.value})}/></label>
        <Choice label="Gives" value={item.stat} options={stats} change={stat=>change(limit({stat,amount:item.amount}))}/>
        <NumberField label="Amount" value={item.amount} usual={base?.stat===item.stat?base.amount:undefined} range={itemLimits(item.stat)} change={amount=>change({amount})}/>
      </div>
      {extra.map((e,i)=><div className="rd-lane" key={i}>
        <Choice label="Also gives" value={e.stat} options={stats} change={stat=>change({extra:extra.map((x,n)=>n===i?limit({...x,stat}):x)})}/>
        <NumberField label="Amount" value={e.amount} range={itemLimits(e.stat)} change={amount=>change({extra:extra.map((x,n)=>n===i?{...x,amount}:x)})}/>
        <button aria-label="Remove this bonus" onClick={()=>change({extra:extra.filter((_,n)=>n!==i)})}><X size={16}/></button>
      </div>)}
      <div className="rd-tools"><button disabled={extra.length===3} onClick={()=>change({extra:[...extra,{stat:'hp',amount:100}]})}><Plus size={15}/>Add a bonus</button></div>
      <div className="rd-grid">
        <Choice label="When used" value={item.active??'none'} options={powers} change={active=>change({active:active==='none'?undefined:active,power:undefined})}/>
        {item.active&&<NumberField label={powerNames[item.active]} value={item.power??itemPower[item.active]} usual={itemPower[item.active]} range={itemPowerLimits[item.active]} change={power=>change({power})}/>}
        {item.recipe.length<3&&<label>Built from<select value="" disabled={!candidates.length} onChange={e=>change({recipe:[...item.recipe,e.target.value]})}>
          <option value="">Add a part</option>{candidates.map(i=><option key={i.id} value={i.id}>{i.name+' · '+i.cost}</option>)}</select></label>}
      </div>
      {item.recipe.length>0&&<div className="rd-tools">{item.recipe.map((id,i)=><button key={i} aria-label={'Remove the part '+(shop.find(x=>x.id===id)?.name??id)}
        onClick={()=>change({recipe:item.recipe.filter((_,n)=>n!==i)})}>{shop.find(x=>x.id===id)?.name??id}<X size={14}/></button>)}</div>}
    </div>}
    <div className="rd-list">{shop.map(i=><button key={i.id} aria-pressed={i.id===item.id} onClick={()=>{pick(i.id);top.current?.scrollIntoView({block:'start'})}}><b style={{color:i.color}}>{i.name} · {i.cost} gold</b>
      <small><Facts item={i}/></small>{i.recipe.length>0&&<small>Requires {i.recipe.map(id=>shop.find(x=>x.id===id)?.name??id).join(' + ')}</small>}</button>)}</div>
  </div>
}
