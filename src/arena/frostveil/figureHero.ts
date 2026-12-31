import {Color,Group,Matrix4,Quaternion,Vector3} from 'three'
import {recipeModel} from '../../figures/model'
import type {Recipe} from '../../figures/recipe'
import {crowd,type Member} from '../../models3d/crowd'
import type {Hero,Unit,Windup} from '../types'
import type {UnitVisual} from './models'

// About as tall as a built-in hero, horns and hats included.
const tall=36
/** A hero made to order, drawn as in the other 3D games: soft shading, knees and
 * elbows that bend, and its own moves for walking, striking, casting and falling. */
export function figureHero(unit:Unit,hero:Hero,recipe:Recipe,detailed=true):UnitVisual{
  const root=new Group(),data=recipeModel(recipe),body=crowd(root,data)
  root.name='Custom '+hero.name
  const size=tall*(hero.design?.scale??1),turn=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI)
  const place=new Matrix4(),at=new Vector3(),scale=new Vector3()
  const now:Member={from:0,to:0,mix:0,flash:0,tint:new Color('#fff'),strength:0,far:!detailed}
  let move='',since=0,left=0,shown=0
  let disposed=false,died=Infinity,expired=false,health=unit.hp,hurt=-Infinity
  let pending:Windup|undefined,released=-Infinity,blow:'attack'|'cast'='attack'
  const cooldowns=unit.cooldowns.slice()
  const pose:UnitVisual['pose']=(t,walking,action,frame)=>{
    const u=frame?.unit??unit
    if(u.hp<health)hurt=t
    health=u.hp
    const fallen=health<=0||!!frame?.dead,wind=u.windup,greeting=frame?.intro??0,tick=frame?.tick??0
    // A prepared blow that was cancelled has no follow-through.
    if(pending&&!wind&&tick>=pending.until){released=t;blow=pending.kind==='attack'?'attack':'cast'}
    pending=wind
    for(let i=0;i<u.cooldowns.length;i++){
      if(!wind&&(cooldowns[i]??0)<u.cooldowns[i]){released=t;blow='cast'}
      cooldowns[i]=u.cooldowns[i]
    }
    died=fallen?Math.min(t,died):Infinity
    const fade=Math.min(1,Math.max(0,t-died-.95)/.4)
    expired=fade===1
    // How far a move is. The blow lands when the match says so: the arm goes
    // back during the preparation and comes down with the shot.
    const ready=wind?Math.min(1,Math.max(0,(tick-wind.start)/Math.max(1,wind.until-wind.start))):0,after=(t-released)/.34
    const [wish,part]:[string,number|undefined]=fallen?['die',(t-died)/.9]:
      u.stun?['hit',.3]:
      wind?wind.kind==='attack'?['attack',ready*.42]:['cast',ready*.6]:
      after<1?[blow,blow==='attack'?.42+after*.58:.6+after*.4]:
      !frame&&action>0?['attack',.42+(1-action)*.58]:
      walking?['run',undefined]:
      greeting>0?['cheer',1-greeting]:['idle',undefined]
    const next=data.clips.has(wish)?wish:'idle'
    if(next!==move){move=next;since=t;left=shown}
    const clip=data.clips.get(move)
    if(clip){
      const at=part??t/clip.seconds,beat=(clip.loop?at%1:Math.min(1,at))*(clip.frames-1)
      const first=clip.start+Math.floor(beat),blend=(t-since)/.12
      now.from=first;now.to=Math.min(first+1,clip.start+clip.frames-1);now.mix=beat%1
      shown=Math.round(clip.start+beat)
      // The end of the last move flows into the new one.
      if(blend<1){now.from=left;now.to=shown;now.mix=Math.max(0,blend)}
    }
    now.flash=Math.max(0,1-(t-hurt)/.16)*.55
    const seen=size*(1-.99*fade)
    body.start()
    body.add(place.compose(at.set(0,seen/2,0),turn,scale.setScalar(seen)),now)
    body.finish()
  }
  pose(0,false,0)
  return {root,pose,expired:()=>expired,dispose(){
    if(disposed)return
    disposed=true
    root.removeFromParent()
    body.dispose()
    root.clear()
  }}
}
