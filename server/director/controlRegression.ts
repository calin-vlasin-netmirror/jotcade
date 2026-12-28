import type {CreativeProject} from '../../src/creative/types'
import type {DrawCommand,FreeFrame} from '../../src/creative/free/api'
import {createFree,packFree} from '../../src/creative/free/game'

// A complaint about reversed travel is different from rebinding the keys
// or deliberately requesting mirrored controls.
export function directionCorrection(prompt:string){
  const text=prompt.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ')
  if(!/\b(?:left|stanga)\b/.test(text)||!/\b(?:right|dreapta)\b/.test(text))return false
  if(/\b(?:inverseaza|inversati|swap|reverse|invert|intentionally|deliberately|intentionat|nu corecta|don't fix|do not fix)\b/.test(text))return false
  return /\b(?:fix|correct|repair|restore|corecteaza|repara|rezolva|remediaza|indreapta)\b/.test(text)&&
    /\b(?:invers(?:e|a|at|ate|ata)?|pe dos|gresit\w*|opusa|reversed|inverted|swapped|backwards|wrong way|opposite direction|left (?:moves|goes) right|right (?:moves|goes) left)\b/.test(text)
}

// Compare horizontal screen positions, not state field names or key labels.
// For a stable perspective camera its right vector can point towards -X.
function screenX({op,args}:DrawCommand,camera?:number[]){
  const [x,y,z]=args.slice(op==='model'||op==='sprite'?1:0) as number[]
  if(!camera){
    if(!['circle','rect','sprite'].includes(op)||y<48||y>492||x<0||x>960)return
    return x
  }
  if(!['model','sphere','box','cone','cylinder'].includes(op))return
  const [cx,cy,cz,tx,ty,tz,fov=55]=camera
  const dx=tx-cx,dy=ty-cy,dz=tz-cz,span=Math.hypot(dx,dz)
  if(!span)return
  const u=x-cx,v=y-cy,w=z-cz,length=Math.hypot(span,dy)
  const depth=(u*dx+v*dy+w*dz)/length
  if(depth<.035||depth>2000)return
  const scale=270/(depth*Math.tan(fov*Math.PI/360))
  const px=(w*dx-u*dz)*scale/span
  const py=(v*span-(u*dx+w*dz)*dy/span)*scale/length
  if(Math.abs(px)<=480&&Math.abs(py)<=270)return px
}

function direction(frames:FreeFrame[],spatial:boolean){
  const [idle,left,right]=frames.map(f=>f.commands)
  if(frames.some(f=>f.status!=='running'||f.commands.length!==idle.length))return
  const cameras=frames.map(f=>f.commands.findLast(c=>c.op==='camera')?.args)
  if(cameras.some(c=>JSON.stringify(c)!==JSON.stringify(cameras[0])))return
  const camera=spatial?(cameras[0]??[0,9,13,0,0,0]) as number[]:undefined
  let sign=0
  const moving:number[]=[]
  for(const [i,shape] of idle.entries()){
    if(left[i].op!==shape.op||right[i].op!==shape.op)return
    const x=screenX(shape,camera)
    if(x===undefined)continue
    const a=screenX(left[i],camera),b=screenX(right[i],camera)
    if(a===undefined||b===undefined||Math.abs(a-x)<1||Math.abs(b-x)<1||(a-x)*(b-x)>=0)continue
    if(sign&&sign!==Math.sign(b-x))return // conflicting objects, no reliable player identity
    sign=Math.sign(b-x)
    moving.push(i)
  }
  return {sign,moving}
}

function probe(project:CreativeProject){
  const runs=[0,1,2].map(mask=>({game:createFree(project),input:packFree(mask)}))
  const samples=[]
  for(let tick=1;tick<=9;tick++){
    for(const {game,input} of runs)game.step(input)
    if(tick!==3&&tick!==9)continue
    const frames=runs.map(({game})=>game.frame())
    const {score,status,commands}=frames[0]
    const idle=JSON.stringify([score,status,runs[0].game.currentStage(),commands.filter(c=>c.op!=='text')])
    samples.push({idle,motion:direction(frames,project.format==='3d')})
  }
  return samples
}

export function controlFailure(prior:CreativeProject,next:CreativeProject,prompt:string):string|undefined{
  if(!directionCorrection(prompt)||!prior.format||prior.format!==next.format)return
  // Only apply this extra gate when the original bug can be independently
  // reproduced at both samples. All other cases keep normal QA.
  let baseline,edited
  try{baseline=probe(prior)}catch{return}
  if(!baseline.every(s=>s.motion?.sign===-1))return
  try{edited=probe(next)}catch{return 'The corrected game failed during a left/right replay. Check both directions from spawn.'}
  const preserveScene=!/\b(?:also|plus|adauga|modifica|schimba|change|update|add|remove|replace|make)\b/i.test(prompt.normalize('NFD').replace(/\p{M}/gu,''))
  if(preserveScene&&edited.some((s,i)=>s.idle!==baseline[i].idle))
    return 'The direction fix changed the idle playfield or outcome. Keep the existing scene, timing and rules unchanged.'
  if(!edited.every(({motion},i)=>motion?.sign===1&&baseline[i].motion?.moving.every(index=>motion.moving.includes(index))))
    return 'Movement is still reversed or missing. From spawn, Left must move the player left of idle and Right must move right of idle. Correct the input handling, not just the labels.'
}
