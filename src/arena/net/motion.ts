import {HZ,type ArenaInput,type ArenaState,type Point,type Unit} from '../types'
import {point,sq,walk} from '../world'

type Order={seq:number;at:number;move?:Point}
type Anchor={state:ArenaState;actor:Unit;at:number}
const horizon=150
const maxAge=300
const correctionMs=90

// Only presentation of the local walking hero is predicted. Never run combat,
// reveal new terrain, commit a teleport or write coordinates into a packet.
// The authoritative snapshot supplies movement speed, terrain and weather.
export class LocalMotion {
  private base?:Anchor
  private sequence=0
  private confirmed=0
  private orders:Order[]=[]
  private lag=0
  private offset:Point={x:0,y:0}
  private correctionAt=0
  get ack(){return this.confirmed}
  get pending(){return this.orders.length}
  get pendingMove(){
    const last=this.orders.at(-1)
    return last?.move?last.seq:0
  }
  reset(){
    this.base=undefined
    this.orders=[]
    this.sequence=this.confirmed=this.lag=0
    this.offset={x:0,y:0}
  }
  ping(ms:number){
    if(Number.isFinite(ms)&&ms>=0)this.lag=Math.min(horizon,ms/2)
  }
  // Called only after the client's socket/backpressure checks. An unsent
  // order must never move the hero or wait for a nonexistent acknowledgement.
  submit(input:ArenaInput,now:number){
    if(!this.base)return
    const seq=++this.sequence
    if(input.move||input.target!==undefined||input.chop||input.cast!==undefined){
      this.orders.push({seq,at:now,move:input.move&&point(input.move)})
      if(this.orders.length>8)this.orders.shift()
    }
    return seq
  }
  receive(state:ArenaState,seat:number|null,ack:number|undefined,now:number){
    if(state.hz!==20||seat===null||state.winner!==null){this.reset();return}
    const actor=state.units.find(u=>u.id===seat&&u.kind==='hero')
    if(!actor){this.reset();return}
    const old=this.base
    if(old&&old.actor.id!==seat)this.reset()
    else if(old&&old.state.tick>=state.tick)return
    const valid=old&&this.base&&now-old.at<maxAge&&sq(old.actor,actor)<50**2&&
      !this.locked(actor)&&!this.locked(old.actor)
    const prior=valid?this.sample(now):undefined
    if(ack!==undefined&&Number.isSafeInteger(ack)&&ack<=this.sequence&&ack>this.confirmed)this.confirmed=ack
    this.orders=valid?this.orders.filter(o=>o.seq>this.confirmed&&now-o.at<maxAge):[]
    this.base={actor,state,at:now}
    this.offset={x:0,y:0}
    if(!prior)return
    const next=this.project(now)
    // Blend small residuals to zero. Death, respawn, teleports, stalls and
    // large corrections always resolve immediately to the server position.
    if(sq(prior,next)<=10**2){
      this.offset={x:prior.x-next.x,y:prior.y-next.y}
      this.correctionAt=now
    }
  }
  private locked(u:Unit){
    return u.bot||!u.hp||!!u.stun||!!u.chop||!!u.windup&&u.windup.kind!=='attack'
  }
  private project(now:number):Point{
    const {state,actor,at}=this.base!
    if(this.locked(actor)||now-at>=maxAge)return actor
    if(!this.orders.length&&(!actor.goal||actor.windup||actor.target>=0))return actor
    const sim={...state}
    const u={...actor,route:actor.route?.slice()}
    let goal=u.goal
    const hz=state.hz??HZ
    const dt=1000/hz
    // Replay only outstanding input, in order, over the latest observed
    // position. Interpolate the final fraction of a simulation step.
    let cursor=Math.max(now-horizon,Math.min(at-this.lag,this.orders[0]?.at??at))
    function travel(until:number){
      while(goal&&cursor<until&&!u.windup){
        const span=Math.min(dt,until-cursor)
        const x=u.x,y=u.y
        sim.tick+=HZ/hz
        u.haste=Math.max(0,u.haste-HZ/hz)
        u.slow=Math.max(0,u.slow-HZ/hz)
        walk(sim,u,goal)
        u.x=x+(u.x-x)*span/dt
        u.y=y+(u.y-y)*span/dt
        cursor+=span
        if(sq(u,goal)<1||u.route?.length===0&&sq(u,goal)<32**2)goal=null
      }
      cursor=Math.max(cursor,until)
    }
    for(const order of this.orders){
      travel(Math.min(now,order.at))
      if(order.at>now)break
      if(!goal||!order.move||sq(order.move,goal)>20**2)u.route=undefined
      if(order.move&&u.windup?.kind==='attack')u.windup=undefined
      goal=order.move??null
    }
    travel(now)
    return u
  }
  sample(now:number):Point|undefined{
    if(!this.base)return
    const p=this.project(now)
    const weight=Math.max(0,Math.min(1,1-(now-this.correctionAt)/correctionMs))
    return {x:p.x+this.offset.x*weight,y:p.y+this.offset.y*weight}
  }
}
