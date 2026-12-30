import {even} from './exact'
import type {Fields,Value} from './language'
import {HZ} from '../tape'

// Script modules define systems over stable IDs. No script receives a mutable
// reference into this store, including during draw and while iterating a query.
export const ecsReads=['ecsQuery','ecsGet','ecsHas','ecsNear','ecsStock','ecsReady','ecsEvents']
export const ecsCalls=[...ecsReads,'ecsSpawn','ecsDestroy','ecsAttach','ecsDetach','ecsSet',
  'ecsDrive','ecsStep','ecsDamage','ecsHeal','ecsGive','ecsTransfer','ecsCraft','ecsUse','ecsEmit']

type Atom=number|boolean|string|null
type Component=Record<string,Atom>
type Entity=Record<string,Component>
type Entities=Record<string,Entity>
type Spend=(cost:number)=>void

function fail(msg:string):never{throw Error('Entities: '+msg)}
function key(v:Value){
  if(typeof v!=='string'||!/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(v)||v==='constructor'||v==='prototype')
    fail('use a short name starting with a letter')
  return v
}
function num(v:Value){
  if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1000000)fail('expected a number within ±1000000')
  return v
}
function positive(v:Value){
  const n=num(v)
  if(n<0)fail('use a nonnegative number')
  return n
}
function count(v:Value){
  const n=positive(v)
  if(!Number.isInteger(n))fail('use a whole quantity')
  return n
}
function scalar(v:Value):Atom{
  if(typeof v==='number')return num(v)
  if(v===null||typeof v==='boolean'||typeof v==='string'&&v.length<=160)return v
  return fail('use scalar values and strings up to 160 characters')
}
function record(v:Value):Fields{
  if(!v||typeof v!=='object'||Array.isArray(v))fail('expected a record')
  return v
}
function component(kind:string,value:Value,spend:Spend):Component{
  const fields=record(value),keys=Object.keys(fields)
  if(keys.length>24)fail('use at most 24 fields per component')
  spend(2+keys.length*2)
  const result:Component=Object.create(null)
  for(const name of keys){
    const k=key(name),v=fields[k]
    if(kind==='inventory'||kind==='cooldown')result[k]=count(v)
    else if(kind==='position'||kind==='motion'||kind==='health'){
      const allowed=kind==='position'?['x','y','z']:kind==='health'?['hp','max']:['vx','vy','vz','speed']
      if(!allowed.includes(k))fail('unknown '+kind+' field '+k)
      result[k]=k==='speed'||kind==='health'?positive(v):num(v)
    }else result[k]=scalar(v)
  }
  if(kind==='health'&&(!result.max||typeof result.hp!=='number'||result.hp>num(result.max)))fail('use health {hp,max} with 0 <= hp <= max and max > 0')
  if(kind==='position'&&(result.x===undefined||result.y===undefined))fail('use position {x,y} with optional z')
  return result
}
function copy(value:Component):Component{return Object.assign(Object.create(null),value)}
function get(entity:Entity,kind:string){
  return entity[kind]??fail('missing '+kind+' component')
}
function move(pos:Component,x:number,y:number,z:number){
  const nx=num(num(pos.x)+x/HZ),ny=num(num(pos.y)+y/HZ),nz=num(num(pos.z??0)+z/HZ)
  pos.x=nx;pos.y=ny
  if(nz||pos.z!==undefined)pos.z=nz
}
function balance(bag:Component,item:string){
  return (bag[item]??0) as number
}
function put(bag:Component,item:string,n:number){
  if(!n)delete bag[item]
  else {
    if(n>1000000)fail('inventory capacity exceeded')
    if(!Object.hasOwn(bag,item)&&Object.keys(bag).length>=24)fail('use at most 24 different items')
    bag[item]=n
  }
}
export function ecsMemory(saved?:Fields){
  let entities:Entities=saved?.entities as Entities??Object.create(null)
  let events:Component[]=saved?.events as Component[]??[]
  let total=Object.keys(entities).length,stepped=false
  function requireEntity(id:string){
    return entities[id]??fail('unknown entity '+id)
  }
  function access(name:string,args:Value[],tick:number,spend:Spend):Value{
    spend(6)
    function arity(min:number,max=min){
      if(args.length<min||args.length>max)fail('check arguments for '+name)
    }
    const [a,b,c,d]=args
    if(name==='ecsQuery'){
      arity(0,12)
      const names=args.map(key)
      spend(total*(1+names.length))
      return Object.keys(entities).filter(id=>names.every(n=>Object.hasOwn(entities[id],n)))
    }
    if(name==='ecsEvents'){
      arity(0,1)
      const topic=args.length?key(a):null
      spend(events.length*4)
      return events.filter(e=>!topic||e.topic===topic).map(copy)
    }
    if(name==='ecsEmit'){
      arity(3)
      if(events.length>=32)fail('use at most 32 events per tick')
      const value=scalar(c)
      events.push({topic:key(a),id:key(b),value})
      return value
    }
    if(name==='ecsStep'){
      arity(0)
      if(stepped)fail('use ecsStep once per tick')
      stepped=true
      spend(total*12)
      for(const e of Object.values(entities)){
        const m=e.motion
        if(m&&e.position)move(e.position,num(m.vx??0),num(m.vy??0),num(m.vz??0))
      }
      return total
    }
    const id=key(a)
    if(name==='ecsHas'){
      arity(1,2)
      return Object.hasOwn(entities,id)&&(args.length===1||Object.hasOwn(entities[id],key(b)))
    }
    if(name==='ecsSpawn'){
      arity(1,2)
      if(entities[id])fail('duplicate entity '+id)
      if(total>=256)fail('use at most 256 entities')
      const data=args.length===2?record(b):{},names=Object.keys(data)
      if(names.length>12)fail('use at most 12 components per entity')
      const entity:Entity=Object.create(null)
      for(const n of names)entity[key(n)]=component(n,data[n],spend)
      entities[id]=entity
      total++
      return id
    }
    if(name==='ecsDestroy'){
      arity(1)
      if(!entities[id])return false
      delete entities[id]
      total--
      return true
    }
    if(name==='ecsGet'){
      arity(2,3)
      const data=entities[id]?.[key(b)]
      if(!data)return null
      if(args.length===3)return data[key(c)]??null
      spend(Object.keys(data).length)
      return copy(data)
    }
    const e=requireEntity(id)
    switch(name){
      case 'ecsAttach':{
        arity(3)
        const n=key(b)
        if(!e[n]&&Object.keys(e).length>=12)fail('use at most 12 components per entity')
        e[n]=component(n,c,spend)
        return id
      }
      case 'ecsDetach':{
        arity(2)
        const n=key(b)
        if(!e[n])return false
        delete e[n]
        return true
      }
      case 'ecsSet':{
        arity(4)
        const n=key(b),k=key(c),data=copy(get(e,n))
        data[k]=scalar(d)
        e[n]=component(n,data,spend)
        return d
      }
      case 'ecsNear':{
        arity(3)
        const p=get(e,'position'),q=get(requireEntity(key(b)),'position')
        return even(Math.hypot(num(p.x)-num(q.x),num(p.y)-num(q.y),num(p.z??0)-num(q.z??0)))<=positive(c)
      }
      case 'ecsDrive':{
        arity(3,4)
        const x=num(b),y=num(c),z=args.length===4?num(d):0
        const scale=positive(get(e,'motion').speed)/Math.max(1,even(Math.hypot(x,y,z)))
        move(get(e,'position'),x*scale,y*scale,z*scale)
        return id
      }
      case 'ecsDamage':case 'ecsHeal':{
        arity(2)
        const h=get(e,'health'),delta=positive(b)*(name==='ecsHeal'?1:-1)
        h.hp=Math.max(0,Math.min(num(h.max),num(h.hp)+delta))
        return h.hp
      }
      case 'ecsStock':{
        arity(2)
        return balance(get(e,'inventory'),key(b))
      }
      case 'ecsGive':{
        arity(3)
        const bag=get(e,'inventory'),item=key(b),delta=num(c)
        if(!Number.isInteger(delta))fail('use a whole quantity')
        const next=balance(bag,item)+delta
        if(next<0)return false
        put(bag,item,next)
        return true
      }
      case 'ecsTransfer':{
        arity(4)
        const from=get(e,'inventory'),to=get(requireEntity(key(b)),'inventory')
        const item=key(c),n=count(d),left=balance(from,item)-n
        if(left<0||from===to||!n)return false
        put(to,item,balance(to,item)+n)
        put(from,item,left)
        return true
      }
      case 'ecsCraft':{
        arity(3)
        const cost=component('inventory',b,spend),output=component('inventory',c,spend)
        const bag=copy(get(e,'inventory'))
        spend(Object.keys(bag).length)
        for(const [item,n] of Object.entries(cost)){
          const left=balance(bag,item)-num(n)
          if(left<0)return false
          put(bag,item,left)
        }
        for(const [item,n] of Object.entries(output))put(bag,item,balance(bag,item)+num(n))
        e.inventory=bag
        return true
      }
      case 'ecsReady':case 'ecsUse':{
        arity(name==='ecsReady'?2:3)
        const timers=get(e,'cooldown'),ability=key(b)
        if(num(timers[ability]??0)>tick)return false
        if(name==='ecsUse'){
          if(!Object.hasOwn(timers,ability)&&Object.keys(timers).length>=24)fail('use at most 24 timers')
          timers[ability]=count(tick+Math.ceil(positive(c)*HZ))
        }
        return true
      }
    }
    return fail('unknown operation')
  }
  return {
    access,
    get active(){return !!total||!!events.length},
    pack:():Fields=>({entities,events}),
    begin(){if(events.length)events=[];stepped=false},
    clear(){entities=Object.create(null);events=[];total=0;stepped=false},
  }
}
