import type {LocalMotion} from '../net/motion'
import {getHero} from '../catalog'
import {gateAt} from '../tunnels'
import {point,sq,towards,lineClear} from '../world'
import {HZ,type ArenaState,type ArenaInput,type Point,type Terrain,type Unit,type Hero} from '../types'

// Network packets and recorded matches deserialize fresh objects every tick.
// The renderer uses stable identity to avoid replaying sounds, spawning the same
// impact twice, or treating every tree as felled after a full snapshot.
function visualEvents<T extends object>(previous:T[],received:T[],same:(a:T,b:T)=>boolean){
  const used=new Set<T>()
  return received.map(value=>{
    const old=previous.find(p=>!used.has(p)&&same(p,value))
    if(!old)return {...value}
    used.add(old)
    return Object.assign(old,value)
  })
}
const terrainKey=(p:Terrain)=>p.kind+':'+p.x+':'+p.y

/** A presentation of the last filtered authoritative frame. No local combat,
 * AI or inventory changes. LocalMotion only offsets the displayed player. */
export class OnlineRound {
  readonly state:ArenaState
  readonly hero:Hero
  readonly source=undefined
  readonly speed=1
  readonly cinema=false
  private readonly scenery:Map<string,Terrain>
  private pending?:ArenaState
  private lastTerrain:Terrain[]
  me:Unit
  aim=-1
  center:Point
  follow:boolean
  zoom=1
  drag:Point|null=null
  marker?:Point&{until:number}
  blocked=false
  constructor(initial:ArenaState,readonly seat:number|null,readonly seed:number,
    private emit:(input:ArenaInput)=>void,private notify:(text:string)=>void,readonly motion?:LocalMotion){
    const me=initial.units.find(u=>u.kind==='hero'&&(seat===null||u.id===seat))
    if(!me||me.team===2)throw Error('No visible player in this frame.')
    this.me=me
    this.hero=getHero(initial.spec,me.hero)!
    this.center=seat===null?{x:500,y:500}:point(me)
    this.follow=seat!==null
    this.lastTerrain=initial.terrain
    this.scenery=new Map(initial.terrain.map(t=>[terrainKey(t),t]))
    this.state={...initial,spec:{...initial.spec},seed,
      effects:initial.effects.map(e=>({...e})),projectiles:initial.projectiles.map(p=>({...p}))}
  }
  get view(){return this.state}
  get paused(){return this.state.winner!==null}
  get ready(){return !!this.pending}
  receive(next:ArenaState){
    if(next.tick>(this.pending?.tick??this.state.tick))this.pending=next
  }
  // Consume the most recent packet at the next paint, even after a suspended
  // tab. Skipped network ticks must never cause multiple local simulation steps.
  advance(){
    const next=this.pending
    if(!next)return
    this.pending=undefined
    const nextMe=next.units.find(u=>u.id===this.me.id)
    if(!nextMe)throw Error('Incomplete player frame.')
    if(!this.me.hp&&nextMe.hp&&this.seat!==null)this.resetView()
    this.me=nextMe
    const view=this.state,delta=next.tick-view.tick
    if(next.terrain!==this.lastTerrain){
      this.lastTerrain=next.terrain
      const mapped=next.terrain.map(t=>this.scenery.get(terrainKey(t))??t)
      if(mapped.length!==view.terrain.length||mapped.some((t,i)=>t!==view.terrain[i]))view.terrain=mapped
    }
    view.tick=next.tick
    view.units=next.units
    view.advanced=next.advanced
    view.winner=next.winner
    view.kills=next.kills
    view.nextId=next.nextId
    view.effects=visualEvents(view.effects,next.effects,(a,b)=>a.kind===b.kind&&a.team===b.team&&a.ttl-b.ttl===delta&&
      a.x===b.x&&a.y===b.y&&a.from.x===b.from.x&&a.from.y===b.from.y)
    view.projectiles=visualEvents(view.projectiles,next.projectiles,(a,b)=>a.from===b.from&&a.kind===b.kind&&
      a.target===b.target&&a.team===b.team&&sq(a,b)<=(a.speed*delta/HZ+2)**2)
  }
  focus(p:Point){this.follow=false;this.center=point(p)}
  resetView(){this.follow=this.seat!==null;this.drag=null}
  issue(input:ArenaInput){
    if(this.seat===null||this.paused||this.blocked||this.me.hp<=0||this.me.stun)return
    if(input.move)this.marker={...input.move,until:this.state.tick+7}
    else if(input.target!==undefined)this.marker=undefined
    this.emit(input)
  }
  order(p:Point,enemy?:Unit){
    if(this.seat===null||this.paused||this.blocked)return
    if(enemy&&(enemy.team===this.me.team||!enemy.hp||!this.view.units.includes(enemy)))return
    if(this.aim===-1){
      this.issue(enemy?{target:enemy.id}:{move:point(gateAt(this.view,p)??p)})
      return
    }
    const cast=this.aim,spell=this.hero.abilities[cast]
    this.aim=-1
    if(!spell)return
    if(spell.target==='enemy'){
      if(!enemy||enemy.kind==='core'||enemy.kind==='tower')return this.notify('Select an enemy hero or creature.')
      if(sq(this.me,enemy)>(spell.range+enemy.radius)**2)return this.notify('Enemy out of range.')
      if(this.view.advanced&&!lineClear(this.view,this.me,enemy))return this.notify('Move around cover for a clear shot.')
      this.issue({cast,target:enemy.id,aim:point(enemy)})
    }else if(spell.target==='point')this.issue({cast,aim:towards(this.me,p,spell.range)})
    else this.issue({cast})
  }
}
