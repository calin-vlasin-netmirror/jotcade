import {HZ,type ArenaState,type Team,type Point,type Unit} from './types'
import {getHero} from './catalog'
import {homeBase,canSee,coreOpen,guardedTower,lineClear,point,sq,towards,laneNames} from './world'

// All decisions survive a JSON checkpoint. Contacts contain only values sampled
// while visible. A missing rival's ID may identify a report, never a live target.
type Contact=Point & {id:number;tick:number;lane:number;threat:number;range:number;health:number}
type Call='lanes'|'defend'|'rescue'|'gank'|'ambush'|'push'
export type Order={kind:Call|'farm';lane:number;target:number;at:Point}
export type TeamTactics={
  tick:number
  known:Record<number,Contact>
  call:Order
  orders:Record<number,Order>
}
const health=(u:Unit)=>u.hp/u.maxHp
const role=(s:ArenaState,u:Unit)=>getHero(s.spec,u.hero)!.role
const order=(kind:Order['kind'],lane:number,p:Point,target=-1):Order=>({kind,lane,at:point(p),target})
export function teamCall(s:ArenaState,team:Team=0){
  const call=s.advanced?.tactics?.[team]?.call
  if(!call)return ''
  const lane=laneNames(s.spec)[call.lane]?.toLowerCase()??'mid'
  switch(call.kind){
    case 'defend':return call.lane<0?'Defend the core':'Defend '+lane
    case 'push':return call.lane<0?'Siege the core':'Push '+lane
    case 'rescue':{
      const ally=s.units.find(u=>u.team===team&&u.id===call.target)
      return ally?'Protect '+getHero(s.spec,ally.hero)!.name:'Regroup'
    }
    case 'gank':return 'Gank '+lane
    case 'ambush':return 'Ambush '+lane
    default:return 'Hold lanes'
  }
}

// Use actual sightings, not a unit's lane assignment. Track rotations even
// when a player enters a different lane from the one chosen at draft time.
function closestSegment(path:Point[],p:Point){
  let distance=Infinity,index=1
  for(let j=1;j<path.length;j++){
    const a=path[j-1],b=path[j]
    const t=Math.max(0,Math.min(1,((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/sq(a,b)))
    const d=(p.x-a.x-t*(b.x-a.x))**2+(p.y-a.y-t*(b.y-a.y))**2
    if(d<distance){distance=d;index=j}
  }
  return {distance,index}
}
export function rejoinLane(s:ArenaState,h:Unit){
  const path=s.paths[h.lane]
  const {index}=closestSegment(path,h)
  h.waypoint=h.team===0?index:path.length-index
}
function laneAt(s:ArenaState,p:Point){
  let best=Infinity,lane=0
  for(const [i,path] of s.paths.entries()){
    const {distance}=closestSegment(path,p)
    if(distance<best){best=distance;lane=i}
  }
  return lane
}

function chooseCall(s:ArenaState,team:Team,allies:Unit[],contacts:Contact[]){
  const home=homeBase(s,team),away=homeBase(s,1-team)
  const friends=allies.filter(h=>h.hp>0&&health(h)>.32)
  const fortifications=s.units.filter(u=>u.kind==='tower'||u.kind==='core')
  const late=s.tick>s.spec.minutes*60*HZ*.55
  const recent=contacts.filter(c=>s.tick-c.tick<=2*HZ)
  const threats=(p:Point,r:number)=>recent.filter(c=>sq(c,p)<=r*r)
  let priority=0,call=order('lanes',s.paths.length===3?1:0,home)
  function consider(score:number,proposal:Order){
    if(priority<score){priority=score;call=proposal}
  }
  for(const t of fortifications){
    if(!t.hp)continue
    const own=t.team===team,core=t.kind==='core'
    // The intact ring protects the core. Avoid sending an army on an
    // impossible siege, even when a friendly wave has slipped behind a tower.
    if(core?!coreOpen(s,t.team):guardedTower(s,t))continue
    if(own){
      const attackers=threats(t,180)
      if(s.tick-t.lastHit<2*HZ||attackers.length>=2||core&&attackers.length){
        consider(core?100:48+attackers.length*4-10*health(t),order('defend',core?-1:t.lane,t,t.id))
      }
    }else{
      const wave=s.units.filter(c=>c.team===team&&c.kind==='creep'&&c.hp>0&&sq(c,t)<205**2).length
      // Once a breach opens, rally behind the foremost siege creep instead
      // of waiting until a lightly defended wave has already reached the core.
      if(core&&late&&!wave){
        let vanguard:Unit|undefined
        for(const c of s.units){
          if(c.team!==team||c.kind!=='creep'||c.hp<=0||c.radius<=8||sq(c,t)>610**2)continue
          if(!vanguard||sq(c,t)<sq(vanguard,t))vanguard=c
        }
        if(vanguard)consider(66,order('push',vanguard.lane,towards(vanguard,t,45),t.id))
      }
      if(!wave||!friends.some(h=>sq(h,t)<410**2))continue
      consider(core?86:26+Math.min(wave,6)+10*(1-health(t))+(late?18:0)-threats(t,175).length*3,
        order('push',core?-1:t.lane,t,t.id))
    }
  }
  for(const h of allies){
    if(!h.hp||health(h)>.47||sq(h,home)<118**2||s.tick-h.lastHit>3*HZ)continue
    if(!friends.some(a=>a!==h&&sq(a,h)<270**2))continue
    if(threats(h,185).length||h.stun||h.poison)
      consider(45+10*(1-health(h)),order('rescue',laneAt(s,h),h,h.id))
  }
  for(const c of contacts){
    if(s.tick-c.tick>9*HZ||sq(c,away)<260**2||threats(c,185).some(t=>t!==c))continue
    if(!friends.some(h=>sq(h,c)<295**2))continue
    if(fortifications.some(t=>t.team!==team&&t.hp>0&&sq(t,c)<178**2))continue
    if(s.tick-c.tick>HZ){
      // Reached a blind corner after a sighting. Wait briefly at cover
      // on the likely retreat route, never track through terrain or fog.
      consider(12+c.threat,order('ambush',c.lane,c,c.id))
    }else if(c.health<.67||sq(c,home)<sq(c,away)||c.threat>=4){
      consider(20+(1-c.health)*15+c.threat,order('gank',c.lane,c,c.id))
    }
  }
  return call
}

function cover(s:ArenaState,at:Point,hero:Unit){
  let best=Infinity,spot=point(at)
  for(const t of s.terrain){
    if((t.kind!=='tree'&&t.kind!=='rock')||sq(t,at)>145**2)continue
    const p=towards(t,{x:2*t.x-at.x,y:2*t.y-at.y},27)
    const cost=sq(hero,p)+.6*sq(t,at)
    if(cost>=best||p.x<10||p.x>990||p.y<10||p.y>990||lineClear(s,p,at))continue
    best=cost;spot=p
  }
  return spot
}

function assign(s:ArenaState,team:Team,allies:Unit[],call:Order,known:Contact[]){
  const orders:Record<number,Order>={}
  const claimed=new Set<number>()
  const camps=s.units.filter(t=>t.kind==='neutral')
  for(const h of allies){
    if(!h.bot||!h.hp)continue
    const job=role(s,h),near=sq(h,call.at),local=h.lane===call.lane
    const guard=job==='support'||job==='warden'
    const roam=job==='assassin'||job==='mage'
    let task=order('lanes',h.lane,h)
    if(call.kind==='defend'&&(call.lane<0||local||near<310**2||guard&&near<510**2))task=call
    if(call.kind==='rescue'&&h.id!==call.target&&near<(guard?330:180)**2)task=call
    if(call.kind==='push'&&(call.lane<0||local||near<245**2||guard&&near<375**2||s.units[call.target]?.kind==='core'))task=call
    if(call.kind==='gank'&&(local&&near<255**2||roam&&near<420**2||near<160**2)){
      // Cut off the retreat towards the rival core. The other laner keeps
      // pressure from the front while the assassin rotates from the side.
      task=job==='assassin'&&near>120**2?order('gank',call.lane,towards(call.at,homeBase(s,1-team),65),call.target):call
    }
    if(call.kind==='ambush'&&roam&&near<245**2)
      task=order('ambush',call.lane,cover(s,call.at,h),call.target)
    // Farmers only divert from a quiet lane and only to a known camp.
    // The neutral must be in shared vision before it can be targeted.
    if(task.kind==='lanes'&&(job==='assassin'||job==='ranger')&&health(h)>.72&&
        !known.some(c=>s.tick-c.tick<3*HZ&&sq(c,h)<195**2)){
      let best=job==='assassin'?170**2:104**2
      for(const mob of camps){
        const d=sq(mob.home,h)
        if(d>=best||claimed.has(mob.id)||!mob.hp||!canSee(s,team,mob))continue
        best=d;task=order('farm',h.lane,mob,mob.id)
      }
      if(task.kind==='farm')claimed.add(task.target)
    }
    orders[h.id]=task
  }
  return orders
}

export function coordinate(s:ArenaState,team:Team):TeamTactics{
  const tactics=s.advanced!.tactics??={}
  const prior=tactics[team]
  if(prior&&s.tick-prior.tick<(s.spec.difficulty==='hard'?4:7))return prior
  const known:Record<number,Contact>={}
  for(const c of Object.values(prior?.known??{}))if(s.tick-c.tick<30*HZ)known[c.id]=c
  const allies:Unit[]=[]
  for(const h of s.units){
    if(h.kind!=='hero')continue
    if(h.team===team){allies.push(h);continue}
    if(!canSee(s,team,h))continue
    if(!h.hp){delete known[h.id];continue}
    known[h.id]={id:h.id,...point(h),tick:s.tick,lane:laneAt(s,h),health:health(h),range:h.range,
      threat:Math.min(10,Math.max(0,h.kills-h.deaths)+h.level*.4)}
  }
  const contacts=Object.values(known)
  const call=chooseCall(s,team,allies,contacts)
  return tactics[team]={tick:s.tick,known,call,orders:assign(s,team,allies,call,contacts)}
}
