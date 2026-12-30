import {even} from './exact'
import {tokenizer,tokTypes} from 'acorn'
import {HZ,MAX_TICKS} from '../tape'
import type {Fields,Value} from './language'
import {prepareExchange,resourceCall} from './resources'
import {component} from './components'
import {worldCall,worldWrites} from './worldRules'

// A catalog of building blocks, not a list of allowed genres. Entries may
// overlap. Free scripts can combine them or supply their own implementations.
export const mechanicCatalog={
  movement:['body','moveBody','stepBodies','stepBodies3D','ecsDrive','ecsStep','seekPoint'],
  combat:['strike','damageBody','ecsDamage','ecsHeal','ecsUse','raycast3D'],
  inventory:['resource','exchange','canExchange','ecsStock','ecsGive','ecsTransfer','harvestNode'],
  quests:['completeQuest','hasFlag','once','advancePattern'],
  vehicle:['drive','boardVehicle','pilotVehicle','leaveVehicle'],
  ai:['seekPoint','nextCell','navField','followField'],
  terrain:['heightAt','terrainHeight','nearbyChunks','streamWorld','worldHeight'],
  dialogue:['dialogueText','dialogueChoice'],
  economy:['trade','ecsTransfer'],
  construction:['placeTile','fortify'],
  survival:['survivalTick'],
  crafting:['exchange','ecsCraft'],
  weather:['weatherAt','dayPhase'],
  turns:['advanceTurn'],
  persistent:['worldData','worldRule','worldValue','marketQuote','scheduleEvent','takeEvent','eventIn','cancelEvent'],
} as const
export type MechanicId=keyof typeof mechanicCatalog

// Discovery hint only. A call site can be unreachable, or a project may
// implement a system from scratch. Never use this as a playtest result.
export function usedMechanics(code:string):MechanicId[]{
  const calls=new Set<string>(),declared=new Set<string>()
  let candidate='',prev=''
  try{
    for(const t of tokenizer(code,{ecmaVersion:2022})){
      if(candidate&&t.type===tokTypes.parenL)calls.add(candidate)
      candidate=''
      if(t.type===tokTypes.name&&prev!=='.'){
        const name=code.slice(t.start,t.end)
        if(prev==='function')declared.add(name)
        else candidate=name
      }
      prev=t.type.label
    }
  }catch{ /* A not-yet-complete script may still contain usable hints. */ }
  return (Object.keys(mechanicCatalog) as MechanicId[]).filter(id=>
    mechanicCatalog[id].some(name=>calls.has(name)&&!declared.has(name)))
}

export const persistentGuide=`For persistent state init s.book={}; s.events={}; s.ada=worldData(s.book,'npc','ada',{trust:0,friend:false}); s.mine=worldData(s.book,'zone','east',{ore:3}). Repeat same kind/id/schema to reopen a record across scenes. Use any short keys, <=24 scalar fields. worldValue(s.book,'npc','ada','trust',0) reads with fallback. marketQuote(base,stock,demand,trust) returns a price. Atomic update: if(worldRule([[s.mine,'ore','>=',2]],[[s.mine,'ore','-',2],[s.ada,'trust','+',1],[s.ada,'friend','=',true]])){score(s.ada.trust)}. Rules return success. Compare == != >= <= > <. Change = + - *. scheduleEvent(s.events,'ore',90,150) in init, then if(takeEvent(s.events,'ore'))s.mine.ore++ in update. First delay 90 ticks, optional repeat 150. cancelEvent(s.events,'ore') removes. eventIn(s.events,'ore') reads ticks left or -1. Only active play time. Use only for requested features.`
export const hybridGuide=`Mix these systems on plain records on s. Use in update. Also read dialogueText, weatherAt, dayPhase and hasFlag in draw.
Free movement on foot and in vehicles: init s.p={id:'driver',x:10,y:40,hp:5}; s.car={id:'van',x:10,y:40,w:30,h:40}; s.walls=[]; use unique string ids. boardVehicle(s.p,s.car,48) within reach sets p.vehicle and car.pilot. While p.vehicle is truthy hide rider and call pilotVehicle(s.p,s.car,i.up-i.down,i.right-i.left,200,s.walls) each tick (top speed/sec, yaw=0 faces up, swept collisions, both positions follow). leaveVehicle(s.p,s.car,s.walls) chooses a free side. For 3D add z to both, use w,d instead of w,h. Walls and car use minimum corners x,y,w,h or x,z,w,d. All return success.
harvestNode(s.p,s.node,s.bag,'wood',1,45,30) on foot spends 1 stock from {x,y,stock:4} in reach 45 and grants 1 wood, cooldown 30 ticks. fortify(s.p,s.base,s.bag,{wood:2},4,50) repairs {x,y,hp:0,maxHp:8} by 4 within 50, charges only on success. Both support z. dayPhase(900) cycles dawn/day/dusk/night over 900 ticks. For board games init s.turn={}; advanceTurn(s.turn,seat,players,actionsPerTurn) consumes one action only for the active zero-based seat and rotates s.turn.seat when s.turn.left hits zero. Round starts at 1.
`
export const mechanicsGuide=`seekPoint(actor,x,y,speed,radius[,z]) moves {x,y[,z]} toward a waypoint at units/sec, returns true at radius, no collisions. Combine nextCell or followField with waypoints. strike(actor,target,damage,range,cooldownTicks) returns true on hit, checks distance, hp and attacker's attackUntil, lowers target.hp to min 0. Initialize hp on both. Match dimensions.
trade(buyer,seller,{gold:2},{wood:1}) transfers both ways only if both have stock. completeQuest(s.flags,'repair',s.bag,{wood:1},{gold:3}) exchanges once and sets repair flag. Optionally append a sixth argument, a required prior flag name. Test hasFlag(s.flags,'repair'). placeTile(rows,col,row,'#',bag,{wood:1}) pays only on an empty '.' in a <=32x32 string grid. Recalculate navigation after building. All return success.
Init s.talk={line:0};s.lines=[['Help?',1,-1],['Thanks!',-1]]; dialogueChoice(s.talk,s.lines,0) follows zero-based choice on current line and returns success. Line -1 closes. Draw dialogueText(s.talk,s.lines). Call survivalTick(actor,90,1) each tick to consume 1 hunger every 90 ticks or damage hp if empty. Init both. weatherAt(0,300,['sun','rain']) cycles labels by ticks with seed offset. Apply the returned label to gameplay and visuals.`

// Indices of every argument a primitive may write. Empty allows use in
// draw. The compiler checks ownership even through a module or an alias.
export const mechanicWrites=new Map<string,readonly number[]>([
  ...worldWrites,
  ['seekPoint',[0]],['strike',[0,1]],['completeQuest',[0,2]],['trade',[0,1]],['placeTile',[0,4]],
  ['dialogueText',[]],['dialogueChoice',[0]],['weatherAt',[]],['survivalTick',[0]],
  ['boardVehicle',[0,1]],['pilotVehicle',[0,1]],['leaveVehicle',[0,1]],
  ['harvestNode',[1,2]],['fortify',[1,2]],['advanceTurn',[0]],['dayPhase',[]],
])

type Spend=(amount:number)=>void
function fail(message:string):never{throw Error('Game mechanics: '+message)}
function record(value:Value):Fields{
  if(!value||typeof value!=='object'||Array.isArray(value))fail('initialize a record with {}')
  return value
}
function number(value:Value,label:string,low=-1000000,high=1000000){
  if(typeof value!=='number'||!Number.isFinite(value)||value<low||value>high)
    fail('use '+label+' from '+low+' to '+high)
  return value
}
function integer(value:Value,label:string,low=0,high=MAX_TICKS){
  const n=number(value,label,low,high)
  if(!Number.isInteger(n))fail('use a whole '+label)
  return n
}
function count(name:string,args:Value[],min:number,max=min){
  if(args.length<min||args.length>max)fail('check arguments for '+name)
}

function inReach(actor:Fields,target:Fields,reach:Value){
  const radius=number(reach,'reach',0),flat=actor.z===undefined&&target.z===undefined
  const dx=number(actor.x,'actor.x')-number(target.x,'target.x')
  const dy=number(actor.y,'actor.y')-number(target.y,'target.y')
  const dz=flat?0:number(actor.z,'actor.z')-number(target.z,'target.z')
  return even(Math.hypot(dx,dy,dz))<=radius
}
function footprint(item:Fields,xyz:boolean,optional=false){
  const base=optional ? .001 : undefined
  return {x:number(item.x,'x'),y:number(xyz?item.z:item.y,'forward position'),
    w:number(item.w??base,'width',.0001),h:number((xyz?item.d:item.h)??base,'length',.0001)}
}
function obstacleSet(walls:Value,car:Fields,p:Fields,xyz:boolean,spend:Spend){
  if(walls===undefined)return []
  if(!Array.isArray(walls)||walls.length>128)fail('use up to 128 walls')
  spend(32*walls.length)
  return walls.filter(v=>v!==car&&v!==p&&record(v).solid!==false).map(v=>footprint(record(v),xyz))
}
function seatId(item:Fields){
  if(typeof item.id!=='string'||!item.id.length||item.id.length>64)fail('use a unique id for each vehicle and driver')
  return item.id
}
function onFoot(actor:Fields){
  return !actor.vehicle&&(actor.hp===undefined||number(actor.hp,'actor.hp',0)>0)
}

function talkLine(lines:Value[],index:number,spend:Spend){
  const row=lines[index]
  if(!Array.isArray(row)||row.length<2||row.length>9||typeof row[0]!=='string')
    fail('use dialogue rows [text, firstDestination, ...] with 1 to 8 choices')
  spend(row.length)
  for(let k=1;k<row.length;k++)integer(row[k],'dialogue destination',-1,lines.length-1)
  return row
}

// No side tables, clocks or secondary RNG. Actor deadlines, dialogue cursors,
// grids, player and NPC stores all live in the same graph as other script data.
export function mechanicCall(name:string,args:Value[],tick:number,spend:Spend,initializing=false,writable?:(item:Value)=>void):Value{
  spend(18)
  const [a,b,c,d,e,f]=args
  switch(name){
    case 'boardVehicle':
    case 'pilotVehicle':
    case 'leaveVehicle':{
      const pilot=name==='pilotVehicle',enter=name==='boardVehicle'
      count(name,args,pilot?5:enter?3:2,pilot?6:3)
      const p=record(a),car=record(b),pid=seatId(p),cid=seatId(car)
      if(pid===cid)fail('use distinct vehicle and driver ids')
      const xyz=car.z!==undefined
      if(xyz!==(p.z!==undefined))fail('match vehicle and driver dimensions')
      const chassis=footprint(car,xyz),axis=xyz?'z':'y'
      const working=car.hp===undefined||number(car.hp,'vehicle hp',0)>0
      if(enter){
        if(!onFoot(p)||!working||car.pilot||!inReach(p,car,c))return false
        p.vehicle=cid;car.pilot=pid
      }else{
        if(car.pilot!==pid||p.vehicle!==cid)return false
        const walls=obstacleSet(pilot?f:c,car,p,xyz,spend)
        if(!pilot){
          const {x,y,w,h}=chassis,person=footprint(p,xyz,true)
          const sides=[[x+w,y],[x-person.w,y],[x,y+h],[x,y-person.h]]
          for(const [left,top] of sides){
            if(Math.abs(left)>1000000||Math.abs(top)>1000000||
              walls.some(r=>left<r.x+r.w&&left+person.w>r.x&&top<r.y+r.h&&top+person.h>r.y))continue
            p.x=left;p[axis]=top;p.vehicle='';car.pilot='';car.speed=0
            return true
          }
          return false
        }
        if(!working||p.hp===0)return false
        const limit=number(e,'top speed',.001,100000)
        // Work on a temporary XY projection for both 2D and XZ. Commit only
        // after both steering and the swept collision pass have succeeded.
        const body:Fields={...chassis,yaw:car.yaw,speed:car.speed}
        component('drive',[body,c,d,limit*1.8,limit,1.4],spend)
        const hit=component('moveBody',[body,walls],spend)
        car.x=body.x;car[axis]=body.y;car.yaw=body.yaw
        car.hit=hit;car.speed=hit?0:body.speed
      }
      p.x=car.x;p.y=car.y
      if(xyz)p.z=car.z
      return true
    }
    case 'harvestNode':
    case 'fortify':{
      const harvest=name==='harvestNode'
      count(name,args,harvest?7:6)
      const actor=record(a),site=record(b),bag=record(c)
      if(site===bag||site===actor||bag===actor)fail('keep actor, site and inventory separate')
      if(!onFoot(actor)||!inReach(actor,site,f))return false
      if(harvest){
        const units=integer(e,'units',1,999999999),stock=integer(site.stock,'stock',0,999999999)
        const duration=integer(args[6],'harvest cooldown',1)
        if(stock<units||tick<integer(site.harvestAt??0,'harvest deadline',0,MAX_TICKS*2))return false
        if(typeof d!=='string')fail('use a resource name')
        const changes=prepareExchange(bag,{},{[d]:units},spend)
        if(!changes)return false
        Object.assign(bag,changes)
        site.stock=stock-units;site.harvestAt=tick+duration
      }else{
        const max=number(site.maxHp,'maxHp',.001),hp=number(site.hp,'hp',0,max)
        const restored=Math.min(max,hp+number(e,'repair amount',.001))
        if(restored<=hp||!resourceCall('exchange',[bag,d,{}],tick,spend))return false
        site.hp=restored;site.solid=true
      }
      return true
    }
    case 'dayPhase':{
      count(name,args,1)
      const period=integer(a,'day length',4)
      return ['dawn','day','dusk','night'][Math.floor((tick%period)*4/period)]
    }
    case 'advanceTurn':{
      count(name,args,4)
      const turn=record(a),players=integer(c,'players',1,256),budget=integer(d,'action budget',1,1000)
      const seat=integer(turn.seat??0,'active seat',0,players-1)
      if(integer(b,'seat',0,players-1)!==seat)return false
      const left=integer(turn.left??budget,'actions left',1,budget)-1
      const round=integer(turn.round??1,'round',1,999999999)
      turn.seat=left?seat:(seat+1)%players
      turn.left=left||budget
      turn.round=round+Number(!left&&!turn.seat)
      return true
    }
    case 'seekPoint':{
      count(name,args,4,6)
      const actor=record(a),x=number(actor.x,'actor.x'),y=number(actor.y,'actor.y')
      const gx=number(b,'x'),gy=number(c,'y'),step=number(d,'speed',0)/HZ
      const radius=args.length>=5?number(e,'radius',0):0,xyz=args.length===6
      const z=xyz?number(actor.z,'actor.z'):0,gz=xyz?number(f,'z'):0
      const dx=gx-x,dy=gy-y,dz=gz-z
      const distance=even(Math.hypot(dx,dy,dz))
      if(distance<=radius)return true
      const arrived=distance-radius<=step,ratio=arrived?1-radius/distance:step/distance
      actor.x=ratio===1?gx:x+ratio*dx
      actor.y=ratio===1?gy:y+ratio*dy
      if(xyz)actor.z=ratio===1?gz:z+ratio*dz
      return arrived
    }
    case 'strike':{
      count(name,args,5)
      const actor=record(a),target=record(b)
      const damage=number(c,'damage',0),range=number(d,'range',0),duration=integer(e,'cooldown ticks',1)
      const x=number(actor.x,'actor.x'),y=number(actor.y,'actor.y')
      const flat=actor.z===undefined&&target.z===undefined
      const z=flat?0:number(actor.z,'actor.z')
      const dx=number(target.x,'target.x')-x,dy=number(target.y,'target.y')-y
      const dz=flat?0:number(target.z,'target.z')-z
      const hp=number(target.hp,'target.hp',0)
      // Reaching a diagonal waypoint may leave a handful of ULPs after
      // subtracting large world coordinates. Include the requested boundary.
      const tolerance=Number.EPSILON*8*Math.max(1,Math.abs(x),Math.abs(y),Math.abs(z),range)
      if(actor===target||!damage||!hp||!number(actor.hp,'actor.hp',0)||even(Math.hypot(dx,dy,dz))>range+tolerance)return false
      if(!resourceCall('cooldown',[actor,'attackUntil',duration],tick,spend))return false
      target.hp=Math.max(0,hp-damage)
      if(!target.hp&&target.solid===true)target.solid=false
      return true
    }
    case 'completeQuest':{
      count(name,args,5,6)
      const flags=record(a),bag=record(c)
      if(flags===bag)fail('keep flags and inventory separate')
      if(args.length===6&&!resourceCall('hasFlag',[flags,f],tick,spend))return false
      if(resourceCall('hasFlag',[flags,b],tick,spend))return false
      const changes=prepareExchange(bag,d,e,spend)
      if(!changes)return false
      resourceCall('once',[flags,b],tick,spend)
      Object.assign(bag,changes)
      return true
    }
    case 'trade':{
      count(name,args,4)
      const buyer=record(a),seller=record(b)
      if(buyer===seller)return false
      const purchase=prepareExchange(buyer,c,d,spend),sale=prepareExchange(seller,d,c,spend)
      if(!purchase||!sale)return false
      Object.assign(buyer,purchase)
      Object.assign(seller,sale)
      return true
    }
    case 'placeTile':{
      count(name,args,6)
      const bag=record(e)
      if(!Array.isArray(a)||!a.length||a.length>32||typeof a[0]!=='string'||!a[0].length||a[0].length>32)
        fail('use 1 to 32 rows and columns')
      const width=a[0].length
      spend(a.length+width)
      if(a.some(row=>typeof row!=='string'||row.length!==width))fail('use a rectangular string grid')
      const col=integer(b,'column',-1000000,1000000),row=integer(c,'row',-1000000,1000000)
      if(typeof d!=='string'||!/^[!-~]$/.test(d)||d==='.')fail('use one visible ASCII tile other than .')
      const line=a[row]
      if(typeof line!=='string'||line[col]!=='.')return false
      if(!resourceCall('exchange',[bag,f,{}],tick,spend))return false
      a[row]=line.slice(0,col)+d+line.slice(col+1)
      return true
    }
    case 'dialogueText':
    case 'dialogueChoice':{
      const read=name==='dialogueText'
      count(name,args,read?2:3)
      const talk=record(a)
      if(!Array.isArray(b)||!b.length||b.length>128)fail('use 1 to 128 dialogue lines')
      const at=integer(talk.line??0,'dialogue line',-1,b.length-1)
      if(at===-1)return read?'':false
      const line=talkLine(b,at,spend)
      if(read)return line[0]
      const choice=integer(c,'dialogue choice',0,7)
      if(choice+1>=line.length)return false
      const destination=line[choice+1] as number
      if(destination!==-1)talkLine(b,destination,spend)
      talk.line=destination
      return true
    }
    case 'survivalTick':{
      count(name,args,3)
      const actor=record(a),period=integer(b,'hunger period',1),damage=number(c,'damage',0)
      const hp=number(actor.hp,'hp',0),hunger=integer(actor.hunger,'hunger',0,999999999)
      if(!hp)return false
      // Init also runs on reset, when the replay clock can be nonzero.
      // Count the current tick only if this is the first *update*.
      if(actor.nextHunger===undefined)actor.nextHunger=(initializing?tick:Math.max(tick-1,0))+period
      if(tick<integer(actor.nextHunger,'nextHunger',0,MAX_TICKS*2))return false
      actor.nextHunger=tick+period
      if(hunger>0)actor.hunger=hunger-1
      else actor.hp=Math.max(0,hp-damage)
      return true
    }
    case 'weatherAt':{
      count(name,args,3)
      const seed=integer(a,'weather seed',0,2147483647),period=integer(b,'weather period',1)
      if(!Array.isArray(c)||!c.length||c.length>32)fail('use 1 to 32 weather labels')
      spend(c.length)
      if(c.some(label=>typeof label!=='string'||!label.length||label.length>40))
        fail('use weather labels of 1 to 40 characters')
      return c[(seed+Math.floor(tick/period))%c.length]
    }
    default:
      if(worldWrites.some(([id])=>id===name))return worldCall(name,args,tick,spend,writable)
      return fail('unknown mechanic')
  }
}
