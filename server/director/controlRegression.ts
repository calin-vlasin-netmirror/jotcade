import type {CreativeProject} from '../../src/creative/types'
import type {DrawCommand,FreeFrame} from '../../src/creative/free/api'
import {createFree,packFree} from '../../src/creative/free/game'

// A complaint about reversed travel is different from rebinding the keys
// or deliberately requesting mirrored controls.
export function directionCorrection(prompt:string){
  const text=prompt.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ')
  const horizontal=/\b(?:left|stanga)\b/.test(text)&&/\b(?:right|dreapta)\b/.test(text)
  const arrows=/\b(?:arrows?|sageata|sagetile|sageti|sagetilor)\b/.test(text)
  if(!horizontal&&!arrows)return false
  if(!horizontal&&/\b(?:up|down|sus|jos)\b/.test(text))return false
  if(/\b(?:inverseaza|inversati|swap|reverse|invert|intentionally|deliberately|intentionat|nu corecta|nu repara|don't fix|do not fix)\b/.test(text))return false
  const controls=arrows||/\b(?:controls?|comenzile|tastele|keys?)\b/.test(text)
  const inverted=/\b(?:invers(?:e|a|at|ate|ata)?|pe dos|gresit\w*|opusa|reversed|inverted|swapped|backwards|wrong way|opposite direction|left (?:moves|goes) right|right (?:moves|goes) left)\b/.test(text)
  return /\b(?:fix|correct|repair|restore|corecteaza|repara|rezolva|remediaza|indreapta)\b/.test(text)&&
    (inverted||horizontal&&controls)
}

export type DirectionSample={tick:number;left:number;right:number;tracking:boolean}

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

// A chase camera can translate with the player, but a rotating view can
// turn sideways motion into forward travel. Abstain on orbit, zoom or tilt.
function translation(base:number[],next:number[]){
  const close=(a:number,b:number)=>Math.abs(a-b)<1e-6
  return close(base[6]??55,next[6]??55)&&close(base[1],next[1])&&close(base[4],next[4])&&
    [0,2].every(d=>close(base[d]-base[d+3],next[d]-next[d+3]))
}

function direction(frames:FreeFrame[],spatial:boolean){
  if(frames.length!==3)return
  const [idle,left,right]=frames.map(f=>f.commands)
  if(frames.some(f=>f.status!=='running'||f.commands.length!==idle.length))return
  const cameras=frames.map(f=>(f.commands.findLast(c=>c.op==='camera')?.args??[0,9,13,0,0,0]) as number[])
  const tracking=spatial&&cameras.some(c=>JSON.stringify(c)!==JSON.stringify(cameras[0]))
  if(tracking&&!cameras.every(c=>translation(cameras[0],c)))return
  const camera=spatial?cameras[0]:undefined
  let sign=0,dxLeft=0,dxRight=0
  const moving:number[]=[]
  for(const [i,shape] of idle.entries()){
    if(left[i].op!==shape.op||right[i].op!==shape.op)return
    const x=screenX(shape,camera)
    if(x===undefined)continue
    // Project the idle world point through EACH input camera, just as a
    // marker painted on the road would appear in that view. Subtracting it
    // cancels camera motion. Panning a view over static props cannot pass.
    const delta=(command:DrawCommand,k:number)=>{
      const view=tracking?cameras[k]:camera
      const base=tracking?screenX(shape,view):x
      const current=screenX(command,view)
      if(base===undefined||current===undefined)return
      const movement=current-base
      if(tracking&&Math.abs(current-x)>=1&&movement*(current-x)<0)return
      return movement
    }
    const a=delta(left[i],1),b=delta(right[i],2)
    if(a===undefined||b===undefined||Math.abs(a)<1||Math.abs(b)<1||a*b>=0)continue
    if(sign&&sign!==Math.sign(b))return // conflicting objects, no reliable player identity
    sign=Math.sign(b)
    dxLeft+=a
    dxRight+=b
    moving.push(i)
  }
  if(moving.length)return {sign,moving,tracking,left:dxLeft/moving.length,right:dxRight/moving.length}
}

// Input frames must be from the same tick and in idle, left, right order.
export function directionSample(frames:FreeFrame[],spatial:boolean,tick:number):DirectionSample|undefined{
  if(frames.some(frame=>frame.tick!==tick))return
  const measured=direction(frames,spatial)
  if(measured)return {tick,left:measured.left,right:measured.right,tracking:measured.tracking}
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
    samples.push({idle,tick,motion:direction(frames,project.format==='3d')})
  }
  return samples
}

export function directionSamples(project:CreativeProject):DirectionSample[]|undefined{
  try{
    const samples=probe(project)
    if(samples.every(s=>s.motion))return samples.map(({tick,motion})=>({
      tick,left:motion!.left,right:motion!.right,tracking:motion!.tracking,
    }))
  }catch{/* No reliable comparison. */}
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
