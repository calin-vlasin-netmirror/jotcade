import {Euler,Quaternion,Vector3,type Object3D} from 'three'
import type {Rig} from './characterRig'
import {heroPattern,holds,type Held} from './appearance'
import type {Wardrobe} from './modelHeroes'

type Bones=Rig['bones']
type Build={leg:number;chest:[number,number,number];head:number;arm:number}
// Heroic proportions for a hero that is looked at up close. The battle keeps
// its large heads, which read better from high above.
const builds:Record<string,Build>={
  warden:{leg:1.16,chest:[1.12,1.14,1.08],head:.76,arm:1.12},
  mage:{leg:1.3,chest:[.84,1.13,.86],head:.78,arm:1.03},
  support:{leg:1.24,chest:[.88,1.1,.9],head:.8,arm:1},
  ranger:{leg:1.34,chest:[.9,1.12,.88],head:.77,arm:1.03},
  assassin:{leg:1.32,chest:[.9,1.06,.88],head:.78,arm:1.05},
  dragon:{leg:1.16,chest:[1.08,1.06,1.06],head:.84,arm:1.14},
  automaton:{leg:1.02,chest:[1.26,1.08,1.2],head:.72,arm:1.22},
}

type V3=[number,number,number]
// `hold` turns what is in the hand, seen from the hero and not from the wrist.
// `rest` is the lowest point of a weapon that stands on the ground.
type Arm={lift?:number;out?:number;twist?:number;bend?:number;turn?:number;hold:V3;rest?:V3}
type Leg={step?:number;out?:number;bend?:number;turn?:number}
type Stance={lean?:number;twist?:number;nod?:number;look?:number;cock?:number;hip?:number
  right:Arm;left:Arm;front:Leg;back:Leg}

const staffEnd:V3=[0,-17.4,.1],hammerTop:V3=[0,14.1,.1],swordTip:V3=[0,22.4,.1]
const calm={front:{step:.18,out:.08,bend:.2,turn:.1},back:{step:-.08,out:.14,bend:.03,turn:.16}}
const wide={front:{step:.24,out:.2,bend:.2,turn:.18},back:{step:-.18,out:.26,bend:.06,turn:.24}}
const low={front:{step:.66,out:.12,bend:.78},back:{step:-.44,out:.28,bend:.42,turn:.3}}
const shield:Arm={lift:.06,out:.24,bend:.34,hold:[-.04,.62,-.06]}
const stances={
  // Three ways to hold a staff: standing on it, raising it and reaching out beside it.
  staff:[
    {lean:-.04,twist:.1,nod:.06,look:-.1,cock:.05,hip:-.05,right:{lift:.34,out:.34,bend:.4,hold:[0,0,-.04],rest:staffEnd},
      left:{lift:.3,out:.3,bend:-.1,hold:[-.2,.2,0]},...calm},
    {lean:-.1,twist:-.26,nod:-.02,look:.24,cock:-.06,hip:.05,right:{lift:.86,out:.6,bend:-.34,hold:[-.12,0,-.3]},
      left:{lift:-.1,out:.62,bend:.5,hold:[.5,.5,0]},front:{step:.3,out:.1,bend:.3},back:{step:-.24,out:.16,bend:.12,turn:.3}},
    {lean:.05,twist:.3,nod:-.02,look:-.26,cock:.04,hip:-.06,right:{lift:-.1,out:.7,bend:.3,hold:[.12,0,-.5]},
      left:{lift:.8,out:.62,bend:-.3,hold:[-.4,.2,0]},front:{step:.36,out:.1,bend:.34},back:{step:-.26,out:.18,bend:.14,turn:.3}},
  ],
  hammer:[
    {lean:.03,twist:-.14,nod:.05,look:.14,hip:.03,right:{lift:.5,out:.3,bend:.3,hold:[.12,.3,Math.PI],rest:hammerTop},left:shield,...wide},
    {lean:-.05,twist:.2,nod:.04,look:-.2,cock:.04,hip:-.04,right:{lift:.5,out:.44,bend:-.9,hold:[-.95,.1,-.42]},left:{...shield,lift:.34,bend:-.05},...wide},
  ],
  sword:[
    {lean:.03,twist:-.16,nod:.04,look:.16,hip:.03,right:{lift:.3,out:.34,bend:.3,hold:[2.36,.1,-.3],rest:swordTip},left:shield,...wide},
    {lean:-.04,twist:.18,nod:.04,look:-.18,cock:.03,hip:-.04,right:{lift:.5,out:.5,bend:-.3,hold:[-.1,.2,-.5]},left:{...shield,lift:.34,bend:-.05},...wide},
  ],
  bow:[
    {lean:-.05,twist:-.34,nod:.02,look:.34,cock:-.05,hip:.06,right:{lift:.6,out:.5,bend:.3,hold:[0,.5,-.22]},
      left:{lift:-.24,out:.62,bend:.5,turn:1,hold:[.6,1,0]},...calm},
    {lean:.05,twist:.36,nod:0,look:-.36,cock:.05,hip:-.06,right:{lift:.16,out:.4,bend:.7,hold:[.5,.5,-.5]},
      left:{lift:.3,out:.66,bend:.24,hold:[.2,.7,0]},front:{step:.34,out:.1,bend:.34},back:{step:-.24,out:.2,bend:.1,turn:.34}},
  ],
  daggers:[
    {lean:.34,twist:.34,nod:-.2,look:-.2,cock:.05,right:{lift:.9,out:.3,bend:-.1,hold:[-.1,-.5,-.2]},
      left:{lift:-.4,out:.56,bend:.8,hold:[.7,.3,0]},...low},
    {lean:.2,twist:-.3,nod:-.12,look:.24,cock:-.06,right:{lift:-.3,out:.6,bend:.7,hold:[.6,-.2,-.1]},
      left:{lift:.86,out:.42,bend:-.4,hold:[-.3,-.7,.1]},front:{step:.5,out:.16,bend:.54},back:{step:-.4,out:.26,bend:.3,turn:.3}},
  ],
  claws:[
    {lean:.3,twist:-.16,nod:-.24,look:.12,right:{lift:.5,out:.6,bend:-.28,hold:[-.5,-.2,-.2]},
      left:{lift:.3,out:.66,bend:.1,hold:[-.1,.3,.1]},front:{step:.52,out:.26,bend:.64},back:{step:-.36,out:.32,bend:.3,turn:.3}},
    {lean:.22,twist:.24,nod:-.18,look:-.2,cock:.05,right:{lift:.1,out:.7,bend:.2,hold:[.1,-.2,-.2]},
      left:{lift:.8,out:.5,bend:-.5,hold:[-.7,.3,.1]},front:{step:.44,out:.24,bend:.5},back:{step:-.36,out:.3,bend:.24,turn:.3}},
  ],
  cannon:[
    {lean:.06,twist:-.1,nod:.03,look:.1,right:{lift:.35,out:.32,bend:.1,hold:[-.2,0,0]},left:{lift:.1,out:.36,bend:.5,hold:[.3,0,0]},...wide},
  ],
} satisfies Record<Held,Stance[]>
const at=new Vector3(),turned=new Quaternion(),wanted=new Quaternion(),angles=new Euler()
/** How a hero waits to be chosen. Every weapon has its own ways, and none of them covers the face.
 * Runs after the usual motion of a frame, which moves cloth, hair and eyes. */
export function stand(b:Bones,c:Wardrobe,time:number,way=heroPattern(c.hero.id)>>>5){
  const {leg,chest,head,arm}=builds[c.form]??builds[c.build],ways:Stance[]=stances[holds(c.hero)],p=ways[way%ways.length]
  // Knees would come through a closed robe.
  const stride=c.armor==='robes'?.3:1
  const breath=Math.sin(time*1.7),sway=Math.sin(time*.74)
  const [w,h,d]=chest
  b.hips.rotation.set(0,(p.twist??0)*-.35,(p.hip??0)+.008*sway)
  b.hips.scale.setScalar(1)
  b.spine.scale.set(w,h*(1+.007*breath),d)
  b.spine.rotation.set((p.lean??0)+.014*breath,p.twist??0,-(p.hip??0)*1.4+.01*sway)
  b.head.scale.set(head/w,head/h,head/d)
  b.head.rotation.set((p.nod??0)-(p.lean??0)*.62-.012*breath,-(p.twist??0)*.62+(p.look??0)*.5+.03*sway,(p.cock??0)+.006*sway)
  for(const s of [-1,1] as const){
    const side=s<0?'L':'R',l=s===1?p.front:p.back
    const bend=(l.bend??0)*stride,step=(l.step??0)*stride
    b[`thigh${side}`].scale.set(1,leg,1)
    b[`thigh${side}`].rotation.set(-step-bend*.5,(l.turn??0)*s,(l.out??0)*s)
    b[`knee${side}`].rotation.set(bend,0,0)
    b[`foot${side}`].scale.set(1,1/leg,1)
    b[`foot${side}`].rotation.set(step-bend*.5,0,-(l.out??0)*s)
    const eye=b[`eye${side}`]
    if(eye)eye.scale.y*=c.build==='support'?.9:.8
  }
  // The crystals of a caster circle behind the shoulders and leave the face free.
  if(c.caster){
    b.orbit.rotation.set(1.22,time*.5+way,0)
    b.orbit.position.set(0,7.5/h,-8/d)
    b.orbit.scale.set(.88/w,.88/h,.88/d)
  }
  // Both soles rest on the ground, whatever the legs do.
  let top:Object3D=b.hips
  while(top.parent)top=top.parent
  top.updateMatrixWorld(true)
  const base=b.hips.parent!
  const height=(joint:Object3D,point:V3)=>base.worldToLocal(at.set(...point).applyMatrix4(joint.matrixWorld)).y
  b.hips.position.set(0,b.hips.position.y-Math.min(height(b.footL,[0,-2,0]),height(b.footR,[0,-2,0])),0)
  b.hips.updateMatrixWorld(true)
  for(const s of [-1,1] as const){
    const side=s<0?'L':'R',a=s<0?p.left:p.right
    const shoulder=b[`shoulder${side}`],elbow=b[`elbow${side}`],grip=b[`grip${side}`]
    shoulder.scale.set(arm/w,arm/h,arm/d)
    shoulder.rotation.set(-(a.lift??0)+.012*breath,(a.twist??0)*s,((a.out??0)+.012*breath)*s)
    const [x,y,z]=a.hold
    wanted.setFromEuler(angles.set(x,y*s,z*s))
    const bend=(by:number)=>{
      elbow.rotation.set(by,-(a.turn??0)*s,0)
      turned.copy(b.hips.quaternion).multiply(b.spine.quaternion).multiply(shoulder.quaternion).multiply(elbow.quaternion).invert()
      grip.quaternion.copy(turned.multiply(wanted))
      shoulder.updateMatrixWorld(true)
    }
    if(a.rest){
      // The elbow gives way until the weapon touches the ground.
      let from=-1.3,to=1.4
      for(let i=0;i<12;i++){
        const middle=(from+to)/2
        bend(middle)
        if(height(grip,a.rest)>0)from=middle
        else to=middle
      }
    }else bend((a.bend??0)-.014*breath)
  }
}
