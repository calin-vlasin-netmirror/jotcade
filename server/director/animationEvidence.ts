import type {CreativeProject} from '../../src/creative/types'
import type {DrawCommand,FreeFrame} from '../../src/creative/free/api'
import {createFree,packFree} from '../../src/creative/free/game'

type Evidence={status:'measured'|'failed'|'unverified';evidence:string;missingPair?:boolean}
type Point={x:number;y:number;z:number}
type Pole={grip:Point;tip:Point;detached?:boolean}
const relative=(p:Point,o:Point)=>({x:p.x-o.x,y:p.y-o.y,z:p.z-o.z})
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const round=(x:number)=>Number(x.toFixed(3))

export function animationRequest(prompt:string){
  const text=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ')
  const skiing=/\b(?:ski\w*|skat\w*|patin\w*|schi\w*)\b/.test(text)
  return text.split(/[.!?]/).some(line=>
    /\b(?:space(?:bar)?|spatiu(?:l)?)\b/.test(line)&&
    /\b(?:poles|sticks|double[- ]pole|bete(?:le|lor)?)\b/.test(line)&&
    (/\b(?:push\w*|stroke\w*|plant\w*|thrust\w*|(?:da|dea|dau) (?:din|cu)|imping\w*|impuls\w*)\b/.test(line)||
      (skiing||/\b(?:boost\w*|acceler\w*|speed|viteza)\b/.test(line))&&
      /\b(?:swing\w*|anima\w*|move\w*|balanse\w*|misca\w*|folos\w*)\b/.test(line))&&
    !/\b(?:attack\w*|fight\w*|combat|weapon\w*|atac\w*|lupt\w*|lov\w*)\b/.test(line)&&
    !/\b(?:without|remove|disable|no|do not|don't|fara|scoate|elimina|dezactiveaza|nu)\b[^,]{0,40}\b(?:poles?|sticks?|bete\w*|anima\w*)\b/.test(line))
}

// Restrict the small additive patch to a single ability. Extra requests
// belong in the full editor, even if a previous version is already fast.
export function standaloneStroke(prompt:string){
  const text=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  if(/\d|\b(?:also|plus|additionally|change|adjust|cooldown|cost|seconds?|secunde|schimba|modifica|mareste|adauga si|in plus|reincarca\w*|obstacol\w*|obstacles?|moned\w*|coins?|level\w*|nivel\w*|camera|score|scor|jump|salt|sara|piste?|traseu\w*|bonus\w*|shield|scut)\b/.test(text))return false
  return text.split(/[.!?;\n]+/).every(line=>!line.trim()||/\b(?:space(?:bar)?|spatiul?|poles|sticks|bete\w*|boost\w*|speed|viteza|acceler\w*)\b/.test(line))
}

// Use the same perspective and +Y axis as the 3D renderer. This is evidence
// from draw geometry, not a claim about textures or pixel-level occlusion.
function projection(frame:FreeFrame){
  const [cx,cy,cz,tx,ty,tz,fov=55]=(frame.commands.findLast(c=>c.op==='camera')?.args??[0,9,13,0,0,0]) as number[]
  const dx=tx-cx,dy=ty-cy,dz=tz-cz,span=Math.hypot(dx,dz),length=Math.hypot(span,dy)
  return ({x,y,z}:Point)=>{
    const u=x-cx,v=y-cy,w=z-cz,depth=(u*dx+v*dy+w*dz)/length
    if(!span||depth<.035||depth>2000)return
    const scale=270/(depth*Math.tan(Math.max(10,Math.min(135,fov))*Math.PI/360))
    const px=(w*dx-u*dz)*scale/span,py=(v*span-(u*dx+w*dz)*dy/span)*scale/length
    if(Math.abs(px)<=480&&Math.abs(py)<=270)return {px,py,scale}
  }
}

// A 3D line is emitted as a thin box, aligned along local Z. Also handle
// shafts drawn directly as boxes or cylinders, rotated in YXZ order.
function shaft({op,args,material}:DrawCommand,r:number){
  if(material||op!=='box'&&op!=='cylinder')return
  const [x,y,z,a,b,c]=args as number[]
  const dims=op==='box'?[a,b,c]:[2*a,b,2*a]
  const [index,middle,small]=[0,1,2].sort((i,j)=>dims[j]-dims[i])
  const size=dims[index],width=dims[small]
  if(size<1.1*r||size>6*r||dims[middle]>.22*size||width<=0)return
  const [yaw=0,pitch=0,roll=0]=args.slice(op==='box'?7:6) as number[]
  const u=index===2?0:index===0?Math.cos(roll):-Math.sin(roll)
  const v=index===2?0:index===0?Math.sin(roll):Math.cos(roll)
  const w=index===2?1:0
  const depth=v*Math.sin(pitch)+w*Math.cos(pitch)
  const dy=v*Math.cos(pitch)-w*Math.sin(pitch)
  const end=(k:number)=>({x:x+k*(u*Math.cos(yaw)+depth*Math.sin(yaw)),y:y+k*dy,z:z+k*(depth*Math.cos(yaw)-u*Math.sin(yaw))})
  const half=Math.sign(dy)*size/2
  return {grip:end(half),tip:end(-half),width}
}

// Track the same prominent central solid throughout both runs. Never use a
// state variable, a generated assertion, or the name of the requested hero.
function sample(frame:FreeFrame,identity?:string){
  const screen=projection(frame)
  const bodies=frame.commands.flatMap(({op,args,material})=>{
    if(material||!['sphere','box','cylinder','model'].includes(op))return []
    const [x,y,z,a,b,c]=args.slice(op==='model'?1:0) as number[]
    const r=op==='box'?Math.max(a,c)/2:op==='model'?a/2:a
    const h=op==='sphere'||op==='model'?r:b/2
    const id=[op,r,h,op==='model'?args[0]:''].join(':')
    if(identity&&id!==identity||h<r*.45||h>r*3||op==='box'&&Math.min(a,c)<r*.65)return []
    const center={x,y,z},view=screen(center)
    if(!view||Math.abs(view.px)>280||Math.abs(view.py)>225)return []
    const pixels=view.scale*r
    if(pixels<6||pixels>160)return []
    return [{center,id,r,h,view,pixels,score:pixels/(1+Math.abs(view.px)/120)}]
  }).sort((a,b)=>b.score-a.score)
  if(!bodies.length||bodies[1]?.score>=bodies[0].score*.95)return
  const {center,id,r,h,view,pixels}=bodies[0]
  // Prefer the top of a broad supporting deck below the body. Without one,
  // estimate the contact plane from the model's lower edge.
  let floor:number|undefined
  for(const {op,args} of frame.commands){
    if(op!=='box')continue
    const [x,y,z,w,height,d,,yaw,pitch,roll]=args as number[]
    const top=y+height/2
    if(yaw||pitch||roll||Math.min(w,d)<3*r||Math.abs(center.x-x)>w/2||Math.abs(center.z-z)>d/2||
      top>center.y-.4*h||top<center.y-h-1.5*r)continue
    floor=Math.max(floor??top,top)
  }
  const ground=floor??center.y-h
  // A glove aligned with the top of the shaft in X/Y can still float in
  // front of the handle in Z, especially with a trailing camera. Check
  // contact in world space. Plain shafts need no separate hand marker.
  const hands=frame.commands.flatMap(({op,args})=>{
    if(op!=='sphere')return []
    const [x,y,z,size]=args as number[]
    if(size<.12*r||size>.4*r||distance({x,y,z},center)>3*r)return []
    return [{x,y,z,size}]
  })
  const sides:Pole[][]=[[],[]]
  let hasShaft=false
  for(const command of frame.commands){
    const rod=shaft(command,r)
    if(!rod)continue
    const grip=relative(rod.grip,center),tip=relative(rod.tip,center)
    if(grip.y<-.3*r||grip.y-tip.y<.65*r||Math.abs(rod.tip.y-ground)>.6*r||
      distance(rod.grip,center)>2.7*r||distance(rod.tip,center)>5.5*r)continue
    hasShaft=true
    const a=screen(rod.grip),b=screen(rod.tip)
    if(!a||!b||rod.width*Math.min(a.scale,b.scale)<1||Math.hypot(a.px-b.px,a.py-b.py)<pixels*.6)continue
    const hand=(a.px-view.px)/pixels,foot=(b.px-view.px)/pixels
    if(Math.abs(hand)<.75||hand*foot<=0||Math.abs(hand+foot)<2.05)continue
    const aligned=hands.filter(p=>Math.hypot(p.x-rod.grip.x,p.y-rod.grip.y)<p.size*.8)
    const detached=aligned.length>0&&aligned.every(p=>distance(p,rod.grip)>p.size+rod.width)
    sides[hand<0?0:1].push({grip,tip,detached})
  }
  return {id,center,r,ground,width:Math.max(2/view.scale,.12*r),sides,hasShaft}
}

export function actorGeometry(frame:FreeFrame){
  const body=sample(frame)
  if(!body)return
  const {center,id,r,ground,width}=body
  return {center,id,r,ground,width}
}

export function animationEvidence(project:CreativeProject,prompt:string):Evidence|undefined{
  if(!animationRequest(prompt))return
  const unknown:Evidence={status:'unverified',evidence:'The Space stroke needs a trackable 3D body and an uninterrupted paired replay.'}
  if(project.format!=='3d')return unknown
  try{
    const idle=createFree(project)
    let work=0
    for(let i=0;i<6;i++)work+=idle.step()
    const base=sample(idle.frame())
    if(!base)return unknown
    const {id,r,ground}=base,active=createFree(project,'',idle.snapshot())
    const frames:Pole[][]=[]
    let observed=0,detached=0,existing=base.hasShaft
    for(let tick=1;tick<=30;tick++){
      work+=idle.step()+active.step(packFree(tick===1?16:0))
      if(work>2_000_000||idle.state.status!=='running'||active.state.status!=='running')break
      if(![1,3,5,8,11,14,17,21,25,30].includes(tick))continue
      const a=sample(active.frame(),id),b=sample(idle.frame(),id)
      work+=active.drawCost()+idle.drawCost()
      if(!a||!b)continue
      existing ||= a.hasShaft||b.hasShaft
      observed++
      // Subtract idle in player-relative world space so that ordinary skating,
      // a moving camera, a scrolling road or a speed boost alone cannot pass.
      const sides=a.sides.map((poles,i)=>poles.filter(p=>!b.sides[i].some(q=>
        distance(p.grip,q.grip)<r*.15&&distance(p.tip,q.tip)<r*.15)))
      if(sides.every(side=>side.length===1)){
        if(sides.every(side=>side[0].detached))detached++
        frames.push(sides.map(side=>side[0]))
      }
    }
    let sweep=0
    for(const [i,pair] of frames.entries())for(let j=i+2;j<frames.length;j++){
      const other=frames[j]
      // A single pop between two fixed poses is not a sustained stroke.
      if(!frames.slice(i+1,j).some(mid=>mid.every(({tip},k)=>
        Math.min(distance(tip,pair[k].tip),distance(tip,other[k].tip))>=.1*r)))continue
      const travel=pair.map(({tip,grip},i)=>{
        const q=other[i]
        if(distance(relative(tip,grip),relative(q.tip,q.grip))<.18*r)return 0
        return distance(tip,q.tip)
      })
      sweep=Math.max(sweep,Math.min(...travel))
    }
    if(detached>=2)return {status:'failed',evidence:'Both glove spheres float away from the handles in '+detached+
      ' poses. Use exactly the same x, y AND z for the arm end, hand center and shaft start. Preserve the stroke and the rules.'}
    if(sweep>=.55*r)return {status:'measured',evidence:'Space vs idle: '+frames.length+
      ' paired 3D frames with both shafts outside the torso, tips near ground and a bilateral sweep of '+round(sweep/r)+' body radii.'}
    if(observed<5)return unknown
    return {status:'failed',missingPair:!existing,evidence:'Space vs idle: '+frames.length+' visible pole pairs, sweep '+round(sweep/r)+
      ' body radii. Draw two 3D shafts (width '+round(base.width)+') outside torso (radius '+round(r)+'), grips at ±'+round(1.35*r)+
      ', tips near ground y≈'+round(ground)+'. Tilt both shafts, sweeping tips back by ≥'+round(.65*r)+' relative to player over 10+ ticks.'+
      (existing?' Correct the existing equipment instead of adding a duplicate.':'')}
  }catch{return unknown}
}
