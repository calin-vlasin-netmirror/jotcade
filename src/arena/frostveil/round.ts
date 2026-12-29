import {type ArenaInput,type ArenaSpec,type Unit,type Point,HZ,rule} from '../types'
import {getHero,getItem} from '../catalog'
import {stepArena} from '../simulation'
import {viewArena,point,towards,sq,lineClear,laneNames,teamNames} from '../world'
import {draftFrost} from './spec'
import {buyItem,sellItem,ultimateLevel} from '../units'
import {supportsFrost} from './compatible'
import {bossName} from '../boss'
import {gateAt} from '../tunnels'

export const hotkeys=['Q','W','E','R']
export const colors=['#4bead7','#ff6957','#ffd467']
export const bound=(v:number,low=0,high=1000)=>Math.max(low,Math.min(v,high))
export const clock=(ticks:number)=>[Math.floor(ticks/600),Math.floor(ticks/10)%60].map(n=>('0'+n).slice(-2)).join(':')
export type Overlay='guide'|'scores'|'shop'|'pause'|'quit'|''
type Tape={inputs:Map<number,ArenaInput>;trades:Map<number,(number|string)[]>}
export class Round {
  state
  view
  me
  hero
  aim=-1
  panel:Overlay=''
  queue:ArenaInput[]=[]
  notice=''
  noticeUntil=0
  feed:{message:string,until:number,team:number}[]=[]
  center:Point
  follow=true
  cinema=false
  pushing=false
  waypoint=1
  zoom=1
  drag:Point|null=null
  marker?:Point & {until:number}
  resetView(){this.cinema=false;this.follow=true;this.drag=null}
  focus(p:Point){this.cinema=false;this.follow=false;this.center=point(p)}
  readonly tape:Tape={inputs:new Map(),trades:new Map()}
  readonly seed:number
  readonly lane:number
  readonly lanes:string[]
  readonly factions:string[]
  readonly source?:Round
  speed=1
  constructor(id:string,lane:number,seed:number,spec:ArenaSpec,source?:Round){
    this.seed=seed
    this.lane=lane
    this.lanes=laneNames(spec)
    this.factions=teamNames(spec,supportsFrost(spec)?['Frostguard','Emberfall']:undefined)
    this.source=source
    this.state=draftFrost(id,lane,seed,spec)
    this.me=this.state.units[0]
    this.hero=getHero(spec,this.me.hero)!
    this.view=viewArena(this.state,0)
    this.center=point(this.me)
    if(source)this.applyTrades()
  }
  get ended(){return this.source!==undefined&&this.state.tick>=this.source.state.tick}
  get paused(){return !!this.panel||this.state.winner!==null||this.ended}
  // Re-run the original simulation. A tape stores applied commands (including
  // assisted lane orders) and trades between ticks, never rendered frames.
  replay(){
    const original=this.source??this
    return new Round(original.hero.id,original.lane,original.seed,original.state.spec,original)
  }
  private applyTrades(){
    for(const order of this.source?.tape.trades.get(this.state.tick)??[])this.equip(order)
    this.view=viewArena(this.state,0)
  }
  private equip(order:string|number){
    return typeof order==='string'?buyItem(this.state,this.me,order):sellItem(this.state,this.me,order)
  }
  trade(order:string|number){
    if(this.source||!this.equip(order))return false
    const at=this.state.tick
    this.tape.trades.set(at,[...this.tape.trades.get(at)??[],order])
    return true
  }
  tell(message:string){this.notice=message;this.noticeUntil=this.state.tick+22}
  issue(input:ArenaInput){
    if(this.source)return
    if(this.me.hp<=0||this.me.stun){this.tell(this.me.stun?'Stunned':'Waiting to respawn');return}
    const last=this.queue.at(-1)
    const movement=(i:ArenaInput)=>i.cast===undefined&&(i.move||i.chop||i.target!==undefined)
    if(movement(input)||input.cast!==undefined&&['blink','dash'].includes(this.hero.abilities[input.cast].kind))this.pushing=false
    if(last&&movement(last)&&movement(input))this.queue.pop()
    this.queue.push(input)
    if(input.target!==undefined)this.marker=undefined
    if(input.move)this.marker={...input.move,until:this.state.tick+7}
  }
  pushLane(){
    if(this.source||!this.me.hp||this.me.stun)return
    this.aim=-1
    if(this.pushing){this.issue({move:point(this.me)});return}
    this.resetView()
    this.pushing=true
    const path=this.state.paths[this.me.lane]
    let best=Infinity
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      const f=bound(((this.me.x-a.x)*(b.x-a.x)+(this.me.y-a.y)*(b.y-a.y))/sq(a,b),0,1)
      const d=sq(this.me,{x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f})
      if(d<=best){this.waypoint=i;best=d}
    }
  }
  // Only issue the same move/attack orders a human can give. Never chase a
  // retreating unit out of the wave or lock onto enemies hidden by fog.
  private advanceLane():ArenaInput|undefined{
    const p=this.me,path=this.state.paths[p.lane]
    if(p.stun||!p.hp)return
    const attackable=this.view.units.filter(u=>u.team===1&&u.hp>0&&sq(u,p)<=(Math.max(58,p.range)+u.radius)**2)
    const target=attackable.find(u=>u.id===p.target)??attackable.sort((a,b)=>sq(a,p)-sq(b,p))[0]
    if(target)return p.target===target.id?undefined:{target:target.id}
    while(this.waypoint<path.length-1&&sq(path[this.waypoint],p)<18**2)this.waypoint++
    const move=path[this.waypoint]
    return p.goal&&sq(move,p.goal)<1?undefined:{move:point(move)}
  }
  use(i:number){
    const item=getItem(this.state.spec,this.me.items[i])
    if(!item)return
    if(!item.active||this.me.itemCd){this.tell(item.active?'Items cooling down':item.name+' · '+item.description);return}
    this.issue({use:i})
  }
  ready(i:number){
    const a=this.hero.abilities[i],u=this.me
    if(u.hp<=0||u.stun)this.tell(u.stun?'Stunned':'Waiting to respawn')
    else if(i===3&&u.level<ultimateLevel(this.state.spec))this.tell('Ultimate unlocks at level '+ultimateLevel(this.state.spec))
    else if(u.cooldowns[i])this.tell(a.name+' · '+Math.ceil(u.cooldowns[i]/HZ)+'s remaining')
    else if(u.mana<a.mana)this.tell('Not enough mana')
    else return true
    return false
  }
  skill(i:number){
    if(this.source)return
    this.noticeUntil=0
    if(this.aim===i){this.aim=-1;return}
    this.aim=-1
    if(!this.ready(i))return
    if(this.hero.abilities[i].target==='self')this.issue({cast:i})
    else this.aim=i
  }
  order(p:Point,enemy?:Unit){
    if(this.source)return
    const i=this.aim
    if(i===-1){
      const mouth=!enemy&&gateAt(this.state,p)
      if(mouth)this.tell('Mountain passage · Travel to the opposite gate')
      this.issue(enemy?{target:enemy.id}:{move:point(mouth||p)})
      return
    }
    if(!this.ready(i)){this.aim=-1;return}
    const a=this.hero.abilities[i]
    if(a.target==='enemy'){
      if(!enemy||enemy.kind==='core'||enemy.kind==='tower'){this.tell('Select an enemy hero or creature');return}
      if(sq(this.me,enemy)>(a.range+enemy.radius)**2){this.tell('Enemy out of range');return}
      if(!lineClear(this.state,this.me,enemy)){this.tell('No clear shot · move around cover');return}
      this.issue({cast:i,target:enemy.id,aim:point(enemy)})
    }else this.issue({cast:i,aim:towards(this.me,p,a.range)})
    this.aim=-1
    this.noticeUntil=0
  }
  advance(){
    if(this.paused)return
    const s=this.state
    const before=s.units.filter(u=>u.hp>0&&['hero','tower','core'].includes(u.kind))
    const wasDead=this.me.hp<=0,oldLevel=this.me.level
    const windup=this.me.windup
    const buffering=windup&&windup.kind!=='attack'&&windup.until>s.tick+1&&this.queue[0]?.cast!==undefined
    const command=this.source?this.source.tape.inputs.get(s.tick):buffering?undefined:
      this.queue.shift()??(this.pushing?this.advanceLane():undefined)
    if(command&&!this.source)this.tape.inputs.set(s.tick,structuredClone(command))
    if(command?.cast!==undefined){
      const kind=this.hero.abilities[command.cast].kind
      if((kind==='dash'||kind==='blink')&&this.ready(command.cast)){
        this.me.target=-1;this.me.goal=null;this.me.route=undefined;this.marker=undefined
      }
    }
    stepArena(s,command?{0:this.source?structuredClone(command):command}:{})
    if(this.source)this.applyTrades()
    else this.view=viewArena(s,0)
    if(command?.cast!==undefined&&!this.me.cooldowns[command.cast])this.tell('Cast missed · try again')
    if(this.me.hp<=0){this.aim=-1;this.queue.length=0;this.pushing=false}
    else if(wasDead)this.resetView()
    else if(this.me.level>oldLevel)this.tell(this.me.level===ultimateLevel(s.spec)?'Level '+this.me.level+' · Ultimate unlocked':'Level '+this.me.level)
    this.feed=this.feed.filter(f=>f.until>s.tick)
    const boss=s.advanced?.boss
    if(boss?.spawnAt===s.tick)this.feed.unshift({message:bossName(s.spec)+' awakens · Find the crown',team:2,until:s.tick+48})
    if(boss&&boss.spawnAt===s.tick+rule(s.spec,'bossRespawn')*HZ){
      const mob=s.units.find(u=>u.id===boss.unitId)
      const team=s.units.find(h=>h.id===mob?.lastBy)?.team
      this.feed.unshift({message:bossName(s.spec)+' fell · Team gold, XP & shields',team:team??2,until:s.tick+48})
    }
    for(const u of before)if(u.hp<=0){
      const k=s.units.find(t=>t.id===u.lastBy)
      const message=u.kind==='hero'?(k?.hero?getHero(s.spec,k.hero)!.name:k?.kind??'Wave')+'  ✦  '+getHero(s.spec,u.hero)!.name
        :this.factions[u.team]+' '+this.lanes[u.lane].toLowerCase()+' '+u.kind+' fell'
      this.feed.unshift({message,team:k?.team??2,until:s.tick+44})
    }
  }
}
