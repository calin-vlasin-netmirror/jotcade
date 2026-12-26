import {Quaternion,Vector3,type Bone} from 'three'
import type {Rig} from './characterRig'

// Small articulated puppet in model space. The pelvis follows the fall
// animation. Shoulder, neck and hip sockets carry independent masses for
// the head and limbs. No simulation coordinates or hit boxes are changed.
const dt=1/60
const maxSteps=74
const Y=new Vector3(0,0,1)
const clamp=(x:number)=>Math.max(0,Math.min(1,x))
const ease=(x:number)=>clamp(x)**2*(3-2*clamp(x))
export function deathPhysics(b:Rig['bones'],phase:number){
  const axis=new Vector3(),parent=new Quaternion(),target=new Quaternion()
  const spin=new Quaternion(),offset=new Vector3(),initial=new Vector3(0,12.5,0)
  function particle(at:Vector3,radius:number){
    return {p:at.clone(),last:at.clone(),radius}
  }
  function chain(first:Bone,second:Bone|undefined,end:Vector3,top:boolean,side:number){
    const socket=first.position.clone()
    if(top)socket.add(b.spine.position)
    const anchor=initial.clone().add(socket)
    const joint=second?.position??end
    const tip=particle(anchor.clone().add(joint),second?1.92:4.1)
    const points=[tip]
    if(second)points.push(particle(tip.p.clone().add(end),top?1.77:1.52))
    const links=[joint.length(),end.length()]
    const directions=[joint.clone().normalize(),end.clone().normalize()]
    // Initial linear impulse is independent of frame rate and wall-clock time.
    for(const [i,mass] of points.entries()){
      mass.last.x+=dt*(4+side*3)
      mass.last.z-=dt*(Math.sin(phase)*4+side*(i+1)*(top?6:3))
    }
    return {anchor,socket,first,second,points,links,directions,top}
  }
  const chains=[
    chain(b.shoulderL,b.elbowL,b.gripL.position,true,-1),
    chain(b.shoulderR,b.elbowR,b.gripR.position,true,1),
    chain(b.thighL,b.kneeL,b.footL.position,false,-1),
    chain(b.thighR,b.kneeR,b.footR.position,false,1),
    chain(b.head,undefined,new Vector3(0,4,.27),true,0)
  ]
  let steps=0
  function advance(){
    const t=++steps*dt
    const fall=ease(t/.63),bow=ease(t/.28)*(1-fall)
    spin.setFromAxisAngle(Y,1.49*fall)
    for(const limb of chains){
      limb.anchor.copy(limb.socket).applyQuaternion(spin)
      limb.anchor.y+=12.5-1.7*bow-7.6*fall
      const masses=limb.points
      for(const m of masses){
        axis.subVectors(m.p,m.last).multiplyScalar(.964).clampLength(0,1.7)
        m.last.copy(m.p)
        m.p.add(axis)
        m.p.y-=195*dt*dt
      }
      // Project the two link lengths repeatedly. Floor friction and a
      // small restitution term dissipate energy instead of pinning wrists.
      for(let pass=0;pass<5;pass++){
        for(let i=0;i<masses.length;i++){
          const a=i?masses[i-1].p:limb.anchor
          const p=masses[i].p
          axis.subVectors(p,a)
          const length=Math.max(.0001,axis.length())
          axis.multiplyScalar((length-limb.links[i])/length)
          if(i)a.addScaledVector(axis,.5)
          p.addScaledVector(axis,i?-.5:-1)
        }
        for(const {p,radius,last} of masses)if(p.y<radius){
          if(!pass){
            last.y=radius-Math.max(0,last.y-p.y)*.14
            last.x+=(p.x-last.x)*.58
            last.z+=(p.z-last.z)*.58
          }
          p.y=radius
        }
      }
    }
  }
  return {
    apply(age:number){
      const goal=Math.min(maxSteps,Math.max(0,Math.floor(age/dt)))
      while(steps<goal)advance()
      const blend=ease(age/.38)
      for(const limb of chains){
        parent.copy(b.hips.quaternion)
        if(limb.top)parent.multiply(b.spine.quaternion)
        for(let i=0;i<limb.points.length;i++){
          const bone=i?limb.second!:limb.first
          const p=i?limb.points[0].p:limb.anchor
          axis.subVectors(limb.points[i].p,p).normalize()
          axis.applyQuaternion(spin.copy(parent).invert())
          target.setFromUnitVectors(limb.directions[i],axis)
          // Limit angular travel in each joint's bind frame.
          const angle=2*Math.acos(Math.min(1,Math.abs(target.w)))
          const limit=limb===chains[4]?.86:i?1.62:limb.top?2.26:1.19
          if(angle>limit)target.slerp(spin.identity(),1-limit/angle)
          bone.quaternion.slerp(target,blend)
          parent.multiply(bone.quaternion)
        }
      }
    },
    get steps(){return steps}
  }
}
