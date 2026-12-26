import {MAX_TICKS} from '../tape'
import type {Fields,Value} from './language'

// Plain records on s (or a scene, player, etc.) are the entire store. This
// keeps ownership, aliases and the reset/save lifecycle in the interpreter.
export const resourceReads=['resource','canExchange','ready','ticksLeft','timerExpired','hasFlag']
export const resourceCalls=[...resourceReads,'exchange','cooldown','once','startTimer','cancelTimer']
type Spend=(work:number)=>void
const limit=999999999
function fail(message:string):never{throw Error('Game resources: '+message)}
function record(value:Value):Fields{
  if(!value||typeof value!=='object'||Array.isArray(value))fail('initialize a record with {}')
  return value
}
function key(value:Value){
  if(typeof value!=='string'||!/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(value)||value==='prototype'||value==='constructor')
    fail('use a short name starting with a letter')
  return value
}
function count(store:Fields,id:string){
  if(!Object.hasOwn(store,id))return 0
  const n=store[id]
  if(typeof n!=='number'||!Number.isInteger(n)||n<0||n>limit)
    fail('use whole amounts from 0 to '+limit+' for '+id)
  return n
}
function keys(store:Fields,spend:Spend,max:number){
  const names=Object.keys(store)
  if(names.length>max)fail('use at most '+max+' fields in one record')
  spend(1+names.length)
  return names
}
function room(store:Fields,growth:number,spend:Spend){
  if(growth&&keys(store,spend,128).length+growth>128)fail('use at most 128 fields in one record')
}

// All validation and work charging happens before the caller commits. This
// lets a trade preflight *both* ledgers and a quest preflight its reward.
export function prepareExchange(store:Fields,costValue:Value,gainValue:Value,spend:Spend):Fields|false{
  const cost=record(costValue),gain=record(gainValue)
  const names=new Set([...keys(cost,spend,32),...keys(gain,spend,32)])
  const changes:Fields=Object.create(null)
  let growth=0,ok=true
  spend(names.size*8)
  for(const id of names){
    const balance=count(store,key(id)),paid=count(cost,id)
    const value=balance-paid+count(gain,id)
    if(paid>balance||value>limit)ok=false
    if(value!==balance){
      if(!Object.hasOwn(store,id))growth++
      changes[id]=value
    }
  }
  if(!ok)return false
  room(store,growth,spend)
  return changes
}

export function resourceCall(name:string,args:Value[],tick:number,spend:Spend){
  spend(6)
  const [first,second,third]=args
  const trade=name==='exchange'||name==='canExchange'
  const start=name==='cooldown'||name==='startTimer'
  if(args.length!==(trade||start?3:2))fail('check arguments for '+name)
  const store=record(first)
  if(trade){
    // Preflight every field before committing anything. Even if costs and
    // rewards overlap, rewards cannot finance their own prerequisites.
    const changes=prepareExchange(store,second,third,spend)
    if(!changes)return false
    if(name==='exchange')Object.assign(store,changes)
    return true
  }
  const id=key(second)
  if(name==='resource')return count(store,id)
  if(name==='once'||name==='hasFlag'){
    if(Object.hasOwn(store,id)){
      if(typeof store[id]!=='boolean')fail('use a boolean flag for '+id)
      if(name==='hasFlag')return store[id]
      if(store[id])return false
    }else{
      if(name==='hasFlag')return false
      room(store,1,spend)
    }
    store[id]=true
    return true
  }
  // A deadline is an absolute simulation tick, shared by every system
  // and draw. Repeated reads cannot shorten its duration. Zero is unarmed.
  const due=count(store,id)
  if(name==='ready')return tick>=due
  if(name==='ticksLeft')return Math.max(0,due-tick)
  if(name==='timerExpired')return due>0&&tick>=due
  if(name==='cancelTimer'){
    if(!due)return false
    delete store[id]
    return true
  }
  if(!start||typeof third!=='number'||!Number.isInteger(third)||third<1||third>MAX_TICKS)
    fail('use a duration of 1 to '+MAX_TICKS+' ticks')
  if(name==='cooldown'&&tick<due)return false
  if(!Object.hasOwn(store,id))room(store,1,spend)
  store[id]=tick+third
  return true
}
