import type {Fields,Value} from './language'
import {MAX_TICKS} from '../tape'

// Every record, pending event and deadline is plain data inside the game's
// already-budgeted state. Replay, saves and shared rooms use the same clock.
type Spend=(n:number)=>void
type Atom=number|boolean|string
function bad(hint:string):never{throw Error('World rules: '+hint)}
function record(v:Value):Fields{
  if(!v||typeof v!=='object'||Array.isArray(v))bad('use a plain record')
  return v
}
function key(v:Value){
  if(typeof v!=='string'||!/^[a-zA-Z0-9_-]{1,32}$/.test(v)||v==='prototype'||Object.hasOwn(Object.prototype,v))
    bad('use short, distinct identifiers')
  return v
}
function number(v:Value){
  if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1e9)bad('use a number within ±1 billion')
  return v
}
function atom(v:Value):Atom{
  if(typeof v==='string'&&v.length<=160||typeof v==='boolean')return v
  return number(v)
}
function compatible(v:Value,other:Atom){
  const item=atom(v)
  if(typeof other!==typeof item)bad('match the initial field type')
  return item
}
function positive(v:Value){
  const n=number(v)
  if(!Number.isInteger(n)||n<1||n>MAX_TICKS)bad('use a positive delay in ticks')
  return n
}
function slots(record:Fields,limit:number,spend:Spend){
  const list:string[]=[]
  // Count without allocating all the keys of an arbitrary input record.
  for(const id in record){
    spend(4)
    if(list.length>=limit)bad('too many fields or records')
    list.push(id)
  }
  return list
}
function entry(namespace:Value,id:Value){return key(namespace)+':'+key(id)}
function data(args:Value[],spend:Spend){
  const book=record(args[0]),schema=record(args[3]),name=entry(args[1],args[2])
  const fields=slots(schema,24,spend)
  if(args.length!==4||!fields.length)bad('use worldData(book, kind, id, defaults) with one to 24 scalar fields')
  const stored=Object.hasOwn(book,name)?record(book[name]):undefined
  if(stored){
    if(slots(stored,24,spend).length!==fields.length)bad('match the existing schema')
    for(const field of fields){
      if(!Object.hasOwn(stored,key(field)))bad('match the existing schema')
      compatible(stored[field],atom(schema[field]))
    }
    return stored
  }
  slots(book,127,spend)
  const result:Fields=Object.create(null)
  for(const field of fields)result[key(field)]=atom(schema[field])
  return book[name]=result
}
function field(obj:Fields,id:string){
  if(!Object.hasOwn(obj,id))bad('initialize '+id+' in your record first')
  return atom(obj[id])
}
function compare(left:Atom,op:Value,right:Atom){
  if(op==='==')return left===right
  if(op==='!=')return left!==right
  const a=number(left),b=number(right)
  if(op==='<')return a<b
  if(op==='<=')return a<=b
  if(op==='>')return a>b
  if(op==='>=')return a>=b
  return bad('compare fields with ==, !=, <, <=, > or >=')
}
function change(left:Atom,op:Value,right:Atom){
  if(op==='=')return right
  const a=number(left),b=number(right)
  if(op==='+')return number(a+b)
  if(op==='-')return number(a-b)
  if(op==='*')return number(a*b)
  return bad('change fields with =, +, - or *')
}
// Evaluate all preconditions on the same unmodified state. Resolve repeated
// writes in order, including aliases. Never leave a partial transaction.
function rule(args:Value[],spend:Spend,writable?:(v:Value)=>void){
  const [guards,updates]=args
  if(args.length!==2||!Array.isArray(guards)||!Array.isArray(updates)||guards===updates||!updates.length||guards.length>24||updates.length>24)
    bad('worldRule needs at most 24 conditions and 1 to 24 changes')
  spend((guards.length+updates.length)*24)
  const pending=new Map<Fields,Map<string,Atom>>()
  let matches=true
  for(const group of [guards,updates]){
    for(const row of group){
      if(!Array.isArray(row)||row.length!==4)bad('use [record, field, operator, value]')
      const item=record(row[0]),id=key(row[1]),prev=field(item,id),operand=compatible(row[3],prev)
      if(group===guards){
        if(!compare(prev,row[2],operand))matches=false
      }else{
        writable?.(item)
        const writes=pending.get(item)??new Map<string,Atom>()
        writes.set(id,change(writes.get(id)??prev,row[2],operand))
        pending.set(item,writes)
      }
    }
  }
  if(matches)for(const [item,pairs] of pending)for(const [id,value] of pairs)item[id]=value
  return matches
}
export const worldWrites:[string,readonly number[]][]=[
  ['worldData',[0]],['worldValue',[]],['worldRule',[1]],['marketQuote',[]],
  ['scheduleEvent',[0]],['takeEvent',[0]],['cancelEvent',[0]],['eventIn',[]],
]
export function worldCall(name:string,args:Value[],tick:number,spend:Spend,writable?:(v:Value)=>void):Value{
  if(name==='worldData')return data(args,spend)
  if(name==='worldRule')return rule(args,spend,writable)
  if(name==='worldValue'){
    if(args.length!==5)bad('use worldValue(book, kind, id, field, fallback)')
    const item=record(args[0])[entry(args[1],args[2])],prop=key(args[3]),fallback=atom(args[4])
    return item===undefined?fallback:compatible(field(record(item),prop),fallback)
  }
  if(name==='marketQuote'){
    const [base,stock,demand,reputation]=args
    if(args.length<3||args.length>4||number(base)<=0||number(stock)<0||number(demand)<0)
      bad('use marketQuote(base, stock, demand, reputation) with nonnegative stock and demand')
    const pressure=Math.max(.5,Math.min(3,(number(demand)+1)/(number(stock)+1)))
    const discount=Math.max(-100,Math.min(100,number(reputation??0)))/500
    return Math.max(1,Math.min(1e9,Math.round(number(base)*pressure*(1-discount))))
  }
  // The prefix cannot be a record kind, even when a queue aliases a book.
  const queue=record(args[0]),id='!event:'+key(args[1])
  if(name==='scheduleEvent'){
    if(args.length<3||args.length>4)bad('use scheduleEvent(queue, id, delay, optionalRepeat)')
    if(Object.hasOwn(queue,id))return false
    slots(queue,63,spend)
    queue[id]={due:tick+positive(args[2]),period:args.length===4?positive(args[3]):0}
    return true
  }
  if(args.length!==2)bad('use a queue and event id')
  if(!Object.hasOwn(queue,id))return name==='eventIn'?-1:false
  if(name==='cancelEvent'){delete queue[id];return true}
  const {due,period}=record(queue[id])
  const delay=number(due)-tick
  if(name==='eventIn')return Math.max(0,delay)
  if(delay>0)return false
  if(period===0)delete queue[id]
  else {
    // Skip missed periods, preserving cadence. Never catch up in a burst.
    const interval=positive(period)
    queue[id]={due:tick+interval-((-delay)%interval),period:interval}
  }
  return true
}
