import {HZ,type Ability,type Unit,type Windup} from '../types'
import type {Rig} from './characterRig'
import type {Wardrobe} from './modelHeroes'
import type {Group} from 'three'
import {deathPhysics} from './heroRagdoll'

export type PoseFrame={unit?:Unit; intro?:number; tick?:number; dead?:boolean; ground?:(x:number,z:number)=>number}
const unitRange=(x:number)=>Math.max(0,Math.min(1,x))
const ease=(x:number)=>unitRange(x)**2*(3-2*unitRange(x))
const tail=(elapsed:number,duration:number)=>1-ease(elapsed/duration)
const tau=2*Math.PI
type Action='attack'|Ability['kind']

// Motion is sampled, never integrated into gameplay. During a wind-up the
// simulation clock drives the pullback. Cancelling before 'until' lowers
// the weapon, and only a completed wind-up plays its follow-through.
export function animateHero(b:Rig['bones'],c:Wardrobe,initial:Unit,phase:number,root:Group){
  const {heavy,caster,hero}=c
  const {form:id,build:role}=c
  const assassin=role==='assassin',ranger=role==='ranger'
  const stride=(heavy?8.27:assassin?13.5:caster?8.82:11.1)*(1+(c.pattern%9)*.014)
  const cooldowns=[...initial.cooldowns]
  let health=initial.hp,hurt=-Infinity,died=Infinity,released=-Infinity,previous=-Infinity
  let action:Action='attack',pending:Windup|undefined
  let expired=false,pace=0
  const scale=hero.design?.scale??1
  const weapon=hero.design?.weapon
  const weaponPose=weapon&&({sword:'knight',hammer:'berserker',bow:'archer',daggers:'rogue',staff:'sorcerer',claws:'witch'} as const)[weapon]
  // Two articulated cloak panels. The hem lags behind the shoulders as
  // direction and stride change. Clamp dt after pausing or seeking replay.
  let mantle=.09,hem=0,speed=0,drift=0,yaw=root.rotation.y
  let torsion=0,twistRate=0,roll=0,rollRate=0,clothSpeed=0
  let puppet:ReturnType<typeof deathPhysics>|undefined
  const upper=Math.hypot(6,1),lower=Math.hypot(4.5,1)
  const bend1=Math.atan2(1,6),bend2=Math.atan2(1,4.5)
  const arc=(x:number)=>Math.acos(Math.min(1,Math.max(-1,x)))
  function pose(time:number,moving:boolean,attack:number,frame?:PoseFrame){
    const unit=frame?.unit??initial
    const tick=frame?.tick??time*HZ
    const dead=unit.hp<=0||frame?.dead
    if(dead)died=Math.min(died,time)
    else{died=Infinity;puppet=undefined}
    expired=time-died>=1.25
    if(unit.hp<health)hurt=time
    health=unit.hp
    const dt=Math.max(0,time-previous)
    previous=time
    pace+=((moving&&!dead&&!unit.stun?1:0)-pace)*(1-Math.exp(-dt*15))
    const wind=unit.windup
    if(pending&&!wind&&tick>=pending.until&&!dead&&!unit.stun){
      action=pending.kind
      released=time-Math.max(0,tick-pending.until)/HZ
    }
    pending=wind
    for(let i=0;i<unit.cooldowns.length;i++){
      if(!wind&&unit.cooldowns[i]>(cooldowns[i]??0)){
        action=hero.abilities[i].kind
        released=time
      }
      cooldowns[i]=unit.cooldowns[i]
    }
    if(dead||unit.stun)released=-Infinity
    const windAge=wind?unitRange((tick-wind.start)/Math.max(1,wind.until-wind.start)):0
    const load=wind?Math.sin(windAge*Math.PI*.8+.21)*tail(windAge-.57,.43):0
    const release=wind?ease((windAge-.69)/.31):tail(time-released,heavy ? .43 : .32)
    const kind=wind?.kind??action
    const strike=kind==='attack'?release:0
    const hit=frame?strike:Math.max(strike,attack)
    const cast=kind==='attack'?0:release
    const surge=(kind==='dash'||kind==='blink')?cast:0
    const guard=(kind==='shield'||kind==='mend'||kind==='haste')?cast:0
    const crush=kind==='nova'||kind==='meteor'
    const ritual=kind==='attack'?0:load
    const flinch=tail(time-hurt,.22)
    const intro=dead?0:unitRange(frame?.intro??0)
    const stagger=unit.stun ? .47+.064*Math.cos(time*29) : 0
    const fall=ease((time-died)/.63)
    const bow=ease((time-died)/.28)*(1-fall)
    const vanish=ease((time-died-.84)/.41)
    const t=time*stride+phase
    const breath=Math.sin((caster?2.13:2.74)*time+phase)
    const step=pace*Math.sin(t),sway=pace*Math.cos(t)
    const swing=step*(caster ? .27 : assassin ? .58 : .49)
    const torso=heavy ? .65 : ranger ? .37 : assassin ? .84 : .54
    const footwork=!caster&&!c.lowDetail&&!!frame?.ground
    const bob=footwork?-.39+.073*breath-.83*Math.abs(step):
      (caster?1.29+.97*breath:.15+.1*breath)+Math.abs(step)*(caster ? .44 : .93)
    const leap=surge*2.27+(caster?3.61*cast:0)
    b.hips.position.set(.4*step,12.5+bob+leap-1.7*bow-7.6*fall-9*vanish,hit*.89+surge*2.07)
    b.hips.rotation.set(-.3*flinch-.12*load,.12*step,.044*sway+1.49*fall)
    b.hips.scale.setScalar(1-.97*vanish)
    b.spine.rotation.set(.096*pace+.026*breath+.35*bow+.15*hit+.31*surge-.14*intro+stagger,
      -.22*step+torso*(load-hit)-.35*cast,.08*step+.07*flinch)
    b.head.rotation.set(-.055*breath-.13*pace-.24*flinch+.19*load+.25*bow+.13*stagger-.19*intro,
      .084*Math.sin(1.27*time+phase)-.45*b.spine.rotation.y,.106*intro+.12*fall)
    const span=Math.min(dt,.1)
    const deltaYaw=root.rotation.y-yaw
    const turn=Math.atan2(Math.sin(deltaYaw),Math.cos(deltaYaw))
    yaw=root.rotation.y
    drift=Math.max(-.5,Math.min(.5,drift*Math.exp(-span*7)-turn*.28))
    const gust=.054*Math.sin(time*3.1+phase)+.026*Math.sin(time*6.36-phase)
    const lift=.075+.065*breath+.33*pace+.24*hit+.16*load+.34*cast
    const kick=flinch*.34+surge*.23
    for(let left=span;left>.00001;left-=1/60){
      const delta=Math.min(left,1/60)
      clothSpeed+=((lift+kick-mantle)*173-clothSpeed*17)*delta
      mantle+=clothSpeed*delta
      speed+=((mantle*.61-hem)*94-speed*9)*delta
      hem+=delta*speed
      twistRate+=((drift+.11*step+gust-torsion)*96-twistRate*8)*delta
      torsion+=twistRate*delta
      rollRate+=((torsion+.09*sway-roll)*72-rollRate*8)*delta
      roll+=rollRate*delta
    }
    b.mantle.rotation.set(mantle,torsion,.059*breath+.2*roll)
    b.hem.rotation.set(.095*Math.sin(time*4.3+phase)+hem,.14*sway+roll*.79,.12*step+.075*Math.cos(time*3.79)+.21*roll)
    if(caster){
      b.orbit.rotation.set(.2*breath,time*1.37+phase+1.73*cast,.13*breath)
      b.orbit.position.y=8+breath+load*2.91+4.45*cast
      b.orbit.scale.setScalar((1+.44*cast+.3*intro)*(1-fall*.99))
    }else{
      const hair=c.form==='archer'||c.form==='witch'
      b.orbit.rotation.set((hair?.52:-.12)*hem+.018*speed,.39*torsion,(hair?.61:.27)*roll)
    }
    for(const s of [-1,1]){
      const side=s<0?'L':'R'
      if(footwork&&!dead){
        // Solve each ankle from the local ground height using the authored
        // thigh and shin lengths. Swing lifts one foot, stance plants the
        // other. No terrain offset is applied to the game simulation.
        // During stance the foot travels backwards at the unit's speed.
        // Swing follows a cubic with matching velocities at both endpoints.
        const cycle=((t/tau+(s>0?.25:.75))%1+1)%1
        const swingPhase=2*cycle
        const travel=Math.min(4.93,unit.speed*Math.PI/(stride*2*scale))
        const planted=travel*pace*(-1-2*swingPhase+4*ease(swingPhase))
        const z=c.highMaterials?planted:s*step*4.12,x=s*2.81
        const sn=Math.sin(yaw),cs=Math.cos(yaw)
        const worldX=root.position.x+scale*(cs*x+sn*z)
        const worldZ=root.position.z+scale*(-sn*x+cs*z)
        const floor=frame!.ground!(worldX,worldZ)
        const offset=Math.max(-1.6,Math.min(1.6,(floor-root.position.y)/scale))
        const groundAngle=Math.atan2(floor-frame!.ground!(worldX+3*sn,worldZ+3*cs),3)
        const down=10.5+bob-offset-1.86*Math.max(0,s*sway)
        const d=Math.min(upper+lower-.004,Math.hypot(down,z))
        const hip=Math.atan2(-z,down)-arc((upper**2+d*d-lower**2)/(2*upper*d))+bend1
        const knee=Math.PI-arc((upper**2+lower**2-d*d)/(2*upper*lower))-bend1-bend2
        b[`thigh${side}`].rotation.set(hip-b.hips.rotation.x,0,s*(.047+.08*load))
        b[`knee${side}`].rotation.set(knee,0,0)
        const toe=c.highMaterials?.29*Math.max(0,s*sway)*Math.cos(cycle*tau):0
        b[`foot${side}`].rotation.x=groundAngle-hip-knee+toe
        continue
      }
      const fold=Math.max(0,-s*sway)*(caster ? .3 : .64)+.19*bow
      const hip=-s*swing-.34*fold-.11*(hit+cast)-.37*bow+.23*fall*s
      b[`thigh${side}`].rotation.set(hip,0,s*(.066+.07*load+.18*fall))
      b[`knee${side}`].rotation.set(fold+.24*bow,0,0)
      b[`foot${side}`].rotation.x=-(hip+fold)*.66
    }
    const left=b.shoulderL.rotation,right=b.shoulderR.rotation
    const le=b.elbowL.rotation,re=b.elbowR.rotation
    const lg=b.gripL.rotation,rg=b.gripR.rotation
    left.set(-.12-swing*.58-.55*guard-.63*ritual-.27*intro,.27*cast,-.13-.24*cast-.31*fall)
    right.set(-.07+swing*.55-.36*ritual-.22*intro,-.15*cast,.14+.26*ritual+.24*fall)
    le.set(-.12-.12*breath-.5*cast,.13*load,-.063)
    re.set(-.08+.081*breath-.3*load,0,.08)
    lg.set(.08+.14*hit,.1*breath,.06*intro)
    rg.set(.066+.12*breath,.065*step,.08*load)
    // Signature silhouettes for the individual weapons. Negative shoulder
    // pitch lifts a hand forward, while positive wrist pitch tips a staff.
    if(id==='dragon'){
      const flap=Math.sin(4.45*time+phase)*(.23+.1*pace)-.42*ritual+.21*cast
      b.mantle.rotation.set(.13+.04*breath,-.38+flap,-flap)
      b.hem.rotation.set(.13+.04*breath,.38-flap,flap)
    }
    switch(id==='dragon'&&weapon==='claws'?'dragon':weaponPose??id){
      case 'dragon':{
        b.spine.rotation.x+=.29*hit+.12*pace
        b.head.rotation.x+=.48*cast-.31*load
        b.head.rotation.y+=.18*intro
        right.x-=.88*load+.21*cast
        left.x-=.52*hit+.71*cast
        rg.y-=.8*load-.63*hit
        lg.y+=.42*hit
        break
      }
      case 'automaton': // hydraulic recoil
        b.spine.rotation.x-=.26*hit
        b.spine.rotation.z+=.07*step
        b.head.rotation.y-=.32*intro
        left.x-=.55*guard+.27*load
        right.x-=.18+.38*load+.34*hit+.76*cast
        right.y-=.31*load
        re.x+=.4*hit
        rg.x+=.18+.34*load+.6*hit+.76*cast
        break
      case 'archer': // half-turn, draw the string and release
        b.spine.rotation.y-=.45*load+.52*hit-.36*intro
        left.x-=.51*(load+hit)+.52*cast
        le.y+=1.03*load+.91*hit
        le.x-=.56*load
        right.x-=.74*(load+hit)+1.29*cast
        right.y-=.43*load
        rg.x+=.65*(load+hit)+.78*cast
        rg.z+=.23*intro
        break
      case 'hunter': // brace then recoil
        b.spine.rotation.x-=.22*hit
        left.x-=.38+.52*(load+hit)
        le.y+=1.11
        right.x-=.4+.33*load+.51*hit+.36*cast
        right.y-=.38
        rg.x+=.46+.21*load+.23*hit
        rg.z-=.33*intro
        break
      case 'berserker': // overhead hammer
        left.x-=.26+.54*load+.59*guard
        right.x-=1.32*load+.39*hit+.92*intro
        right.z+=.49*load
        rg.x+=1.69*hit+1.3*cast-.65*intro
        rg.z-=.45*(1-hit)
        b.spine.rotation.x+=.35*hit+.34*cast
        break
      case 'knight': // lock the shield and level a lance
        left.x-=.52*load+.3*hit
        lg.x+=.33*guard
        right.x+=.5*load-.7*hit
        rg.x+=.41+1.54*hit+1.24*surge
        rg.z-=.36+.51*intro
        b.spine.rotation.x+=.32*hit
        break
      case 'rogue': // low forward thrust with crossed knives
        b.spine.rotation.x+=.2+.22*hit
        left.z-=.53*load
        right.z+=.57*load
        left.y+=.47*(hit+cast)
        right.y-=.74*(hit+cast)
        lg.y+=.69*intro
        rg.y-=.69*intro
        right.x-=.52*hit
        break
      case 'witch': // broad hooked slash
        b.spine.rotation.y+=.53*(load-hit)
        left.x-=.76*hit+.54*intro
        right.x-=.82*load+.34*intro
        right.y-=.93*hit
        le.y+=.56*cast
        lg.z-=.27
        rg.z+=.32
        break
      case 'sorcerer': // orbit expands as the crescent descends
        left.z-=.71*(load+intro)+.41*cast
        right.z+=.49*ritual+.29*intro
        right.x-=.62*load+.27*hit
        rg.x+=1.04*cast+1.23*hit
        b.orbit.rotation.z+=1.12*ritual
        break
      case 'oracle': // pull a burning orb to the chest
        left.x-=.73*load+.88*hit
        le.y+=.67*load
        right.z+=.27*hit+.37*cast
        rg.x+=.63*load+.82*cast+.97*hit
        rg.z-=.45+.39*intro
        b.spine.rotation.x+=.12+.23*cast
        break
      case 'druid': // raise the lantern, beckon with the free hand
        left.x-=.32+.25*breath+.75*hit
        right.x-=.31*intro+.9*guard+.68*load
        rg.x+=.26+.68*guard+.85*hit
        b.head.rotation.z+=.16*intro-.13*guard
        break
      case 'priest': // wide pendulum swing
        left.z-=.44*intro+.61*guard
        right.x-=.53*hit
        right.z+=.36+.24*breath+.62*load
        rg.z-=.46+.43*load+.68*cast
        rg.x+=.93*hit+.63*cast
        break
    }
    if(caster&&id!=='oracle'&&id!=='priest')rg.z-=.41
    if(assassin&&crush&&!wind&&cast>0)b.hips.rotation.y+=tau*(1-cast)
    if(crush){
      b.spine.rotation.x+=.31*cast
      left.z-=.37*cast
      right.z+=.37*cast
    }
    if(c.highMaterials&&!c.lowDetail){
      // Hips, spine and the weapon arcs remain the same at a distance.
      // Keep the detailed motions on child joints so equipment follows.
      b.spine.scale.set(.94,1.12,.94)
      b.head.scale.set(.91,.79,.91)
      const startle=flinch*.62+.31*cast+.14*hit
      const blinkCycle=(time+phase*2.1)%(3.12+(phase%1))
      const blink=Math.max(1-ease(Math.abs(blinkCycle-1.51)/.086),ease((time-died)/.27))
      const focus=wind&&!dead?Math.atan2(wind.aim.x-unit.x,wind.aim.y-unit.y)-yaw:0
      b.head.rotation.y+=Math.sin(focus)*.21*load-.24*drift
      b.spine.rotation.z-=drift*.23*pace
      // Offset the hand and elbow follow-through from torso recovery.
      const recovery=!wind&&!dead?unitRange((time-released)/(heavy?.54:.39)):0
      const follow=recovery>0&&recovery<1?Math.sin(recovery*Math.PI)*Math.sin(recovery*Math.PI*2):0
      if(follow){
        right.x+=(heavy?.19:ranger?.09:-.13)*follow
        rg.z+=(assassin?.37:caster?.23:.14)*follow
        re.x+=(ranger?.24:-.18)*follow
        left.z-=(heavy?.11:.19)*follow
        b.spine.rotation.y-=(ranger?.11:.23)*follow
        b.head.rotation.y+=.08*follow
      }
      b.jaw.rotation.x=(id==='dragon'?.75:.24)*(startle+load*.43+fall*.32+.045*(breath+1))
      for(const s of [-1,1]){
        const side=s<0?'L':'R'
        const eye=b[`eye${side}`]
        eye.scale.y=Math.max(.048,1-.952*blink-.18*load-.08*flinch)
        eye.rotation.y=.065*Math.sin(focus)+.018*Math.sin(time*2.7+phase)
        const fingers=b[`fingers${side}`]
        const free=s<0&&(caster||ranger)
        const spread=free?.29+.11*breath+.55*cast+.24*intro:.05*breath
        fingers.rotation.set(.055*swing,s*(.15*load+.09*hit-spread-.59*fall),-.06*s*cast)
        const pennant=b[`pennant${side}`]
        if(pennant){
          const wave=Math.sin(time*4.45+phase-.91)
          if(id==='dragon')pennant.rotation.set(.14*wave,s*(.13+.23*wave-.29*ritual),s*(.11*wave+.28*cast))
          else pennant.rotation.set(.075+.14*wave+.21*pace+.25*surge,.32*roll+s*.075*breath,s*(.11+.18*pace)+.31*torsion)
        }
      }
      if(id==='dragon'){
        b.tailRoot.rotation.set(.07*breath+.29*hit,.26*Math.sin(time*3.1+phase)+.45*torsion,.04*step)
        b.tailEnd.rotation.set(.11*breath+.2*pace,.42*Math.sin(time*3.1+phase-.93)+.54*roll,.13*step)
      }
    }
    // Settling impulses are sampled from time since defeat rather than
    // simulated with game physics. The same fall works when replay runs 4x.
    if(dead){
      const impact=Math.max(0,time-died-.48)
      const kick=Math.sin(impact*19)*Math.exp(-impact*7)*fall
      const flop=ease((time-died-.18)/.59)
      b.hips.position.y+=1.12*kick
      b.spine.rotation.x+=.34*flop-.23*kick
      b.head.rotation.z+=.21*flop+.36*kick
      left.x-=flop*1.28
      right.z+=flop*.78+.52*kick
      re.x+=flop*.84
      le.x-=flop*.51
      b.kneeL.rotation.x+=.45*fall
      b.kneeR.rotation.x+=1.23*flop+.2*kick
      b.thighR.rotation.x-=.91*flop
      b.mantle.rotation.x+=.35*flop
      if(!c.lowDetail&&!expired){
        puppet??=deathPhysics(b,phase)
        puppet.apply(time-died)
      }
    }
  }
  return {pose,expired:()=>expired}
}
