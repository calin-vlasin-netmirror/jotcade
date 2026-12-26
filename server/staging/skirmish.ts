import {BASE_HP,homes,LAST_TICK,MAX_ARMY,squads,towers,validOrder,type Battle,type Position,type Troop} from '../../src/creative/duo/skirmish'
import type {DuoFrame,DuoResult} from '../../src/creative/duo/protocol'
import {HZ} from '../../src/creative/tape'
import type {DuoSnapshot} from './duoPlay'

const distance=(p:Position,q:Position)=>Math.hypot(p.x-q.x,p.y-q.y)
const point=({x,y}:Position)=>({x,y})
const clamp=(v:number,max:number)=>Math.min(max-14,Math.max(14,v))
const score=(s:Battle,i:number)=>s.armies[i].points+BASE_HP-s.armies[1-i].hp
function spawn(s:Battle,side:number,type:number){
  const count=s.units.filter(t=>t.side===side&&t.type===type).length
  s.units.push({x:homes[side].x+(side?-1:1)*(44+14*(count%2)),y:210+60*type+14*(count%3),
    type,side,hp:squads[type].hp,cooldown:0,id:++s.next})
}
function initial():Battle{
  const state:Battle={armies:homes.map((home,i)=>({hp:BASE_HP,energy:60,ready:0,points:0,
    targets:squads.map((_,type)=>({x:home.x+(i?-90:90),y:210+type*60}))})),
    tick:0,units:[],pylons:[-1,-1],shots:[],next:0}
  for(let side=0;side<2;side++)for(let i=0;i<3;i++)spawn(state,side,i)
  return state
}
function order(s:Battle,side:number,n:number){
  if(!n||!validOrder(n))return
  const army=s.armies[side]
  if(n<=3){
    const cost=squads[n-1].cost
    if(s.tick<army.ready||army.energy<cost||s.units.filter(t=>t.side===side).length>=MAX_ARMY)return
    army.ready=s.tick+HZ
    army.energy-=cost
    spawn(s,side,n-1)
  }else{
    const target={x:clamp(n&1023,960),y:clamp((n>>10)&1023,540)}
    const group=(n>>20)-1
    army.targets.forEach((_,i)=>{if(!group||group===i+1)army.targets[i]=target})
  }
}
function march(s:Battle,u:Troop){
  const stats=squads[u.type],target=s.armies[u.side].targets[u.type]
  const d=distance(target,u),speed=Math.min(d,stats.speed/HZ)
  let vx=d?(target.x-u.x)*speed/d:0,vy=d?(target.y-u.y)*speed/d:0
  // Personal space keeps a force readable even with one rally point.
  for(const other of s.units){
    if(other===u)continue
    const gap=distance(other,u)
    if(gap>=27)continue
    const force=(27-gap)*.09
    vx+=gap?(u.x-other.x)*force/gap:u.id>other.id?1:-1
    vy+=gap?(u.y-other.y)*force/gap:0
  }
  u.x=Math.round(clamp(u.x+vx,960)*10)/10
  u.y=Math.round(clamp(u.y+vy,540)*10)/10
}

export function skirmish(saved?:DuoSnapshot){
  const s=saved?.battle?structuredClone(saved.battle):initial()
  let result:DuoResult|undefined=saved?.result
  function step(a:number,b:number){
    if(result!==undefined)return
    s.tick++
    order(s,0,a);order(s,1,b)
    s.shots=s.shots.filter(v=>v.until>s.tick)
    for(const u of s.units)march(s,u)
    if(s.tick%HZ===0){
      s.pylons=towers.map(t=>{
        const nearby=new Set(s.units.filter(u=>distance(u,t)<64).map(u=>u.side))
        return nearby.size===1?[...nearby][0]:-1
      })
      s.armies.forEach((army,i)=>{army.energy=Math.min(120,army.energy+3+3*s.pylons.filter(p=>p===i).length)})
    }
    // Determine all attacks before casualties. A simultaneous final hit
    // never becomes a win solely because the first seat was processed first.
    const damage=new Map<Troop,number>()
    function attack(side:number,origin:Position,range:number,power:number,base:boolean){
      let target:Troop|undefined,nearest=range
      for(const other of s.units){
        if(side===other.side)continue
        const d=distance(origin,other)
        if(d<=nearest){nearest=d;target=other}
      }
      if(target)damage.set(target,(damage.get(target)??0)+power)
      else if(base&&distance(origin,homes[1-side])<=range+37){
        const army=s.armies[1-side];army.hp=Math.max(0,army.hp-power)
      }else return false
      s.shots.push({from:point(origin),to:point(target??homes[1-side]),side,until:s.tick+5})
      return true
    }
    for(const t of s.units){
      const stats=squads[t.type]
      if(t.cooldown>s.tick)continue
      if(attack(t.side,t,stats.range,stats.damage,true))t.cooldown=s.tick+stats.delay
    }
    if(s.tick%HZ===0)homes.forEach((home,i)=>attack(i,home,170,10,false))
    for(const [u,loss] of damage){
      u.hp-=loss
      if(u.hp<=0)s.armies[1-u.side].points+=squads[u.type].cost
    }
    s.units=s.units.filter(t=>t.hp>0)
    const [left,right]=s.armies
    if(!left.hp||!right.hp||s.tick>=LAST_TICK){
      const diff=left.hp-right.hp||left.points-right.points
      result=diff>0?0:diff<0?1:'draw'
    }
  }
  function render():DuoFrame{return {type:'frame',frame:s,scores:[score(s,0),score(s,1)],cue:'',result}}
  return {idle:0,paired:true,step,render:(_seat:number)=>render(),get result(){return result},get tick(){return s.tick},
    snapshot:():DuoSnapshot=>({rounds:[],battle:structuredClone(s),result})}
}
