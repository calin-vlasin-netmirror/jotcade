import { useEffect, useId, useState, type RefObject } from 'react'
import { Backpack, Check, CirclePause, Coins, Feather, Heart, Magnet, Play, Shield, Store, X } from 'lucide-react'
import { offer, SHOP, type Inventory, type ShopId } from './shop'
import { useRunModal, useRunPanel } from './useRunPanel'
import './run-shop.css'

const icons={shield:Shield,life:Heart,magnet:Magnet,boots:Feather}
const keys={KeyB:'Shop',KeyI:'Inventory'} as const
const tabs=['Shop','Inventory'] as const
type Tab=typeof tabs[number]
type Session={pause:()=>void;resume:()=>void;buy:(id:ShopId)=>boolean}
type Effects={magnet:number;doubleJump:boolean;air:number}

export function useRunShop(bag:Inventory|undefined,paused:boolean,session:RefObject<Session|undefined>,
  scope:RefObject<HTMLElement|null>|undefined,effects:Effects){
  const {open,view,close}=useRunPanel(keys,!!bag,paused,session,scope)
  return {
    launchers:bag && <div className="run-tools">
      <button type="button" aria-label="Open shop" aria-haspopup="dialog" title="Shop (B)" onClick={()=>open('Shop')}>
        <Store aria-hidden="true"/><b>Shop</b>
        <output data-testid="shop-wallet" aria-live="off" aria-label="Available coins">{bag.wallet}</output>
      </button>
      <button type="button" aria-label="Open inventory" aria-haspopup="dialog" title="Inventory (I)" onClick={()=>open('Inventory')}>
        <Backpack aria-hidden="true"/><b>Inventory</b>
      </button>
    </div>,
    dialog:bag && view && <ShopDialog initial={view.tab} bag={bag} effects={effects}
      buy={id=>!!session.current?.buy(id)} resume={view.resume} close={close}/>,
  }
}

function itemStatus(id:ShopId,bag:Inventory,effects:Effects){
  switch(id){
    case 'life':return bag.lives+' '+(bag.lives===1?'life':'lives')+' left · '+bag.hearts+' of 3 bought'
    case 'boots':return bag.boots
      ? (effects.doubleJump?'Triple':'Double')+' jump · '+effects.air+(effects.air===1?' air jump ready':' air jumps ready')
      : 'Buy once for an extra jump on every stage.'
    case 'shield':return bag.ward ? (bag.guard?'Blocks the next hit, even after a gate.':'Blocks one hit on this stage.') : 'No shield active.'
    case 'magnet':return (bag.pull?'Level '+bag.pull+' of 2 · '+(bag.pull===1?84:128)+' px range':'No permanent upgrade')+
      (effects.magnet?' · Boost for '+effects.magnet+'s':'')
  }
}

type Props={initial:Tab;bag:Inventory;effects:Effects;buy:(id:ShopId)=>boolean;resume:boolean;close:()=>void}
function ShopDialog({initial,bag,effects,buy,resume,close}:Props){
  const [pending,setPending]=useState<{id:ShopId;wallet:number}>()
  const [notice,setNotice]=useState('')
  const panel=useId()
  const {dialog,tab,select,dismiss}=useRunModal(keys,initial,!!pending,close,()=>setNotice(''))
  const shopping=tab==='Shop'
  useEffect(()=>{
    if(!pending || pending.wallet<=bag.wallet)return
    const item=SHOP.find(item=>item.id===pending.id)!
    setNotice(item.name+' purchased · '+(pending.wallet-bag.wallet)+' coins spent')
    setPending(undefined)
  },[pending,bag.wallet])
  function purchase(id:ShopId){
    if(pending)return
    if(!buy(id)){setNotice('Purchase unavailable. Try again.');return}
    // The worker owns the balance. Re-enable purchases after its frame arrives.
    setPending({id,wallet:bag.wallet})
  }
  return <dialog className="run-shop" ref={dialog} aria-label="Shop and inventory" data-testid="run-shop"
    onCancel={event=>{event.preventDefault();dismiss()}}>
    <div className="run-shop-top">
      <div role="tablist" aria-label="Shop and inventory" onKeyDown={e=>{
        if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
          e.preventDefault()
          select(shopping?'Inventory':'Shop')
        }
      }}>
        {tabs.map(name=><button key={name} type="button" role="tab" aria-selected={tab===name}
          data-tab={name} aria-controls={panel} tabIndex={tab===name?0:-1} onClick={()=>select(name)}>
          {name==='Shop'?<Store/>:<Backpack/>}{name}
        </button>)}
      </div>
      <div className="run-wallet" title="Available coins"><Coins aria-hidden="true"/>
        <output data-testid="shop-balance" aria-label="Coins available to spend">{bag.wallet}</output>
      </div>
      <button type="button" className="icon" aria-label="Close shop" disabled={!!pending} data-testid="shop-close" onClick={dismiss}><X/></button>
    </div>
    <div className="run-items" id={panel} role="tabpanel" aria-label={tab} tabIndex={0} key={tab}>
      <p>{shopping?'Spend coins without changing your stage goal.':'Upgrades last until the end of this run.'}</p>
      {SHOP.map(({id,name,description})=>{
        const {level,max,reason,price}=offer(id,bag)
        const Icon=icons[id]
        const owned=level>0
        const active=owned || (id==='magnet' && effects.magnet>0)
        const done=level===max
        return <article key={id} data-item={id} data-active={active}
          data-testid={!shopping && active?'owned-'+id:undefined}>
          <div className="run-emblem"><Icon aria-hidden="true"/></div>
          <div className="run-item-copy">
            <h3>{name}</h3>
            <p>{shopping?description:itemStatus(id,bag,effects)}</p>
          </div>
          {shopping ? <button type="button" data-testid={'buy-'+id} disabled={!!reason || !!pending}
            aria-label={done?name+' · '+reason:'Buy '+name+' for '+price+' coins'+(reason?' · '+reason:'')}
            onClick={()=>purchase(id)}>
            {done ? <><Check/>{reason}</> : <>
              <span>{!reason && (level && id==='magnet'?'Upgrade':'Buy')} <Coins/>{price}</span>
              {reason && <small>{reason}</small>}
            </>}
          </button> : <strong>{id==='life'?'+'+bag.hearts:id==='magnet'?'Lv. '+level:active?'Active':'Inactive'}</strong>}
        </article>
      })}
    </div>
    <div className="run-shop-bottom">
      <p role="status">{pending?'Purchasing…':notice || <><CirclePause aria-hidden="true"/>Game paused</>}</p>
      <button type="button" disabled={!!pending} data-testid="shop-return" onClick={dismiss}>
        {resume?<><Play fill="currentColor"/>Back to game</>:'Back to pause'}
      </button>
    </div>
  </dialog>
}
