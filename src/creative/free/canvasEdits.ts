import {lightingEdit} from '../../graphicsDirector'
import type {CreativeProject} from '../types'
import {surfaceKinds,type SurfaceKind} from './api'
import {inspectLook,verifyLook} from './look'
import {createFree} from './game'
import {paintSlot,paletteHeader,paletteOf,type Palette} from './palette'
import {anchor,focus,members,midpoint,pickScene,round,type Opening,type Selection} from './pickScene'

type Finish=SurfaceKind|'plain'
type Edit={start:number;end:number;text:string}
function rewrite(project:CreativeProject,edit:(source:string)=>string){
  const scripts=project.scripts.map(s=>s.id==='draw'?{...s,source:edit(s.source)}:s)
  return {...project,scripts}
}
function replace(source:string,edits:Edit[]){
  return edits.sort((a,b)=>b.start-a.start).reduce((out,e)=>out.slice(0,e.start)+e.text+out.slice(e.end),source)
}

export function checked(scene:Opening,project:CreativeProject){
  const draw=project.scripts.find(s=>s.id==='draw')!
  if(draw.source===scene.project.scripts.find(s=>s.id==='draw')!.source)throw Error('That look is already applied.')
  if(draw.source.length>8000)throw Error('The draw file is full. Undo an edit or try fewer props.')
  const next=pickScene(verifyLook(project),scene.snapshot,scene.labels)
  if(next.frame.score!==scene.frame.score||next.frame.status!==scene.frame.status)throw Error('This edit affected the opening game state. Try another edit.')
  return next
}

// A short-lived copy tags individual literal calls with distinct, unused paint.
// Read the result in the normal sandbox. No scripts or tags leave this function.
// A loop or a helper can produce many commands from one call. Never silently
// recolor an unselected instance. A separate opt-in allows editing the group.
function literalTargets(scene:Opening){
  const direct=inspectLook(scene.project,false,true).groups.flatMap(g=>g.chips.map(chip=>({chip,finish:g.finish})))
  const taken=new Set(scene.raw.commands.map(c=>paintSlot(c)?.color))
  const probes=new Map<string,typeof direct[number]>()
  let id=1
  const changes=direct.map(info=>{
    let text:string
    do{text='#'+(id++).toString(16).padStart(6,'0')}while(taken.has(text))
    probes.set(text,info)
    return {...info.chip.color,text:"'"+text+"'"}
  })
  const found=new Map<number,typeof direct[number]>()
  if(changes.length){
    try{
      const probe=rewrite(scene.project,s=>replace(s,changes))
      const commands=createFree(probe,'',scene.snapshot).frame().commands
      if(commands.length!==scene.frame.commands.length)return found
      for(const [i,c] of commands.entries()){
        const info=probes.get(paintSlot(c)?.color??'')
        if(info)found.set(i,info)
      }
    }catch{ /* Dynamic programs can still use the shared palette below. */ }
  }
  return found
}

export function paintSelection(scene:Opening,selection:Selection|undefined,color?:string,material?:Finish,shared=false){
  if(color&&!/^#[0-9a-f]{6}$/i.test(color))throw Error('Choose a solid six-digit color.')
  if(material&&material!=='plain'&&!surfaceKinds.includes(material))throw Error('Choose a supported finish.')
  const targets=members(scene,selection).filter(item=>item.slot&&(!material||item.slot.finish))
  if(!targets.length)throw Error(material?'Select a 3D block to change its material.':'Select a solid-color object or drag over its center.')
  const selected=new Set(targets.map(p=>p.index))
  const refs=literalTargets(scene)
  const outside=new Set([...refs].filter(([i])=>!selected.has(i)).map(([,v])=>v))
  const edits=new Map<number,Edit>()
  const palette:Palette=new Map(scene.palette)
  const updated=new Set<string>()
  for(const item of targets){
    const ref=refs.get(item.index)
    const slot=item.slot!
    const current=paintSlot(scene.frame.commands[item.index])!
    const tint=color??current.color,finish=material??current.finish
    if(tint===current.color&&finish===current.finish)continue
    if(!shared&&ref&&!outside.has(ref)&&!palette.has(slot.key)&&(!material||ref.finish)){
      const {chip}=ref
      if(color)edits.set(chip.color.start,{...chip.color,text:"'"+tint+"'"})
      if(material)edits.set(chip.call.start,{...chip.call,text:material==='plain'?'box(':"surface('"+finish+"',"})
      continue
    }
    if(!shared&&scene.raw.commands.some((c,i)=>!selected.has(i)&&paintSlot(c)?.key===slot.key))
      throw Error('These parts share a drawing rule. Select all matching parts, allow linked edits or continue in chat.')
    updated.add(slot.key)
    if(tint===slot.color&&finish===slot.finish)palette.delete(slot.key)
    else palette.set(slot.key,finish?[slot.key,tint,finish]:[slot.key,tint])
  }
  const project=rewrite(scene.project,original=>{
    let source=replace(original,[...edits.values()])
    if(!updated.size)return source
    if(scene.palette)source=source.slice(source.indexOf('\n')+1)
    if(palette.size){
      source=paletteHeader+JSON.stringify([...palette.values()])+'\n'+source
      if(!paletteOf(source))throw Error('Reset a shared color before adding another.')
    }
    return source
  })
  const result=checked(scene,project)
  for(const [i,c] of scene.frame.commands.entries()){
    const cmd=result.frame.commands[i]
    if(!shared&&!selected.has(i)&&JSON.stringify(cmd)!==JSON.stringify(c))throw Error('This would change a linked part outside the selection. Try a different color.')
    if(selected.has(i)){
      const slot=cmd&&paintSlot(cmd)
      if((color&&slot?.color!==color.toLowerCase())||(material&&slot?.finish!==material))throw Error('A shared palette is overriding this color. Try another swatch.')
    }
  }
  return result
}

export const props={
  tree:{color:'#469879',size:1.4,words:['trees','copac','copaci','brad','brazi']},
  rock:{color:'#91a0b3',size:.7,words:['rocks','stanca','stanci','piatra','pietre']},
  flower:{color:'#ff95b6',size:.55,words:['flowers','floare','flori']},
  lantern:{color:'#ffbd53',size:.74,words:['lanterns','felinar','felinare']},
  mushroom:{color:'#ff7766',size:.74,words:['mushrooms','ciuperca','ciuperci']},
}
export type Prop=keyof typeof props
export function decorate(scene:Opening,selection:Selection|undefined,kind:Prop,count:number){
  const area=focus(scene,selection)
  if(!area||!selection||!('area' in selection))throw Error('Drag a rectangle to place scenery there.')
  if(!Object.hasOwn(props,kind)||!Number.isInteger(count)||count<1||count>16)throw Error('Choose between 1 and 16 decorations.')
  const {color,size}=props[kind]
  const lines:string[]=[]
  const cols=Math.min(count,Math.max(1,Math.round(Math.sqrt(count*area.w/Math.max(1,area.h)))))
  const rows=Math.ceil(count/cols)
  for(let i=0;i<count;i++){
    const col=i%cols,row=Math.floor(i/cols)
    const point=count===1?midpoint(area):{
      x:area.x+area.w*(col+.5+.14*Math.sin(2.4*i))/Math.min(cols,count-row*cols),
      y:area.y+area.h*(row+.5+.16*Math.cos(i*4.3))/rows,
    }
    const pos=anchor(scene,point)
    if(!pos)throw Error('Choose an area below the horizon so the props sit on the ground.')
    const [x,y,z]=pos
    if(scene.camera)lines.push(`model('${kind}',${x},${round(size*.5)},${z},${size},'${color}');`)
    else{
      const height=round(Math.max(12,Math.min(68,area.w/cols,area.h/rows)*Math.sqrt(size)))
      lines.push(`sprite('${kind}',${x},${y},${height},'${color}');`)
    }
  }
  const project=rewrite(scene.project,source=>{
    const suffix=source.search(/\n\/\/ (?:@jotcade-(?:audio|light)-v1|Jotcade placement layer)/)
    const at=suffix<0?source.length:suffix
    return source.slice(0,at)+'\n;'+lines.join('\n')+source.slice(at)
  })
  const result=checked(scene,project)
  if(result.frame.commands.length!==scene.frame.commands.length+count||
    result.items.filter(p=>p.name===kind).length<scene.items.filter(p=>p.name===kind).length+count)
    throw Error('The new props would be out of view. Try an area nearer the player.')
  return result
}


// Restrict local nudge and resize to literal geometry. Expressions tied to
// simulation, shared loops and helper scripts belong in an explicit AI edit.
export type Adjustment='left'|'right'|'up'|'down'|'forward'|'back'|'larger'|'smaller'
export function arrange(scene:Opening,selection:Selection|undefined,change:Adjustment){
  const selected=members(scene,selection)
  if(selected.length!==1)throw Error('Choose one part to move or resize.')
  const part=selected[0]
  const refs=literalTargets(scene),ref=refs.get(part.index)
  if(!ref?.chip.args||[...refs.values()].filter(t=>t===ref).length!==1)
    throw Error('This part uses a shared drawing rule. Send the selection to chat to edit it separately.')
  const spans=ref.chip.args
  const source=scene.project.scripts.find(s=>s.id==='draw')!.source
  const updates:Edit[]=[]
  function value(i:number){
    const s=spans[i],token=s?source.slice(s.start,s.end):''
    if(!/^-?(?:\d+\.?\d*|\.\d+)$/.test(token))throw Error('The game controls this value. Try a different axis or continue in chat.')
    return Number(token)
  }
  function set(i:number,n:number){updates.push({...spans[i],text:String(round(n))})}
  const offset=['sprite','model'].includes(part.op)?1:0
  if(change==='larger'||change==='smaller'){
    const ratio=change==='larger'?1.2:1/1.2
    const sizes:Record<string,number[]>={rect:[2,3],sprite:[3],circle:[2],model:[4],sphere:[3],cone:[3,4],cylinder:[3,4],box:[3,4,5]}
    const indices=sizes[part.op]
    if(!indices)throw Error('Select a block, model, sprite, circle or rectangle to resize.')
    for(const i of indices){
      const prev=value(i),size=prev*ratio
      if(Math.abs(size)<.05)throw Error('This part is too small to shrink further.')
      set(i,size)
      if(part.op==='rect')set(i-2,value(i-2)+(prev-size)/2)
    }
  }else{
    const axis=change==='left'||change==='right'?0:change==='up'||change==='down'?1:2
    if(axis===2&&!part.model)throw Error('Choose a 3D object to change depth.')
    const positive=change==='right'||change==='back'||(part.model?change==='up':change==='down')
    const delta=(positive?1:-1)*(part.model?.25:12)
    const positions=part.op==='triangle'?[0,2,4]:part.op==='line'?[0,2]:[offset]
    for(const j of positions)set(j+axis,value(j+axis)+delta)
  }
  const result=checked(scene,rewrite(scene.project,s=>replace(s,updates)))
  if(!result.items.some(p=>p.index===part.index))throw Error('Move this part closer to the center to keep it visible.')
  if(scene.frame.commands.some((cmd,i)=>i!==part.index&&JSON.stringify(cmd)!==JSON.stringify(result.frame.commands[i])))
    throw Error('This adjustment would also change another part. Try chat.')
  return result
}

const motions:Record<string,Adjustment>={
  left:'left',stanga:'left',right:'right',dreapta:'right',up:'up',sus:'up',down:'down',jos:'down',forward:'forward',inainte:'forward',back:'back',inapoi:'back',
  bigger:'larger',larger:'larger','mai mare':'larger',smaller:'smaller','mai mic':'smaller','mai mica':'smaller',
}

const shades:Record<string,string>={
  red:'#fa494f',rosu:'#fa494f',rosie:'#fa494f',blue:'#358bff',albastru:'#358bff',albastra:'#358bff',
  yellow:'#fdda4e',galben:'#fdda4e',galbena:'#fdda4e',green:'#4ad98b',verde:'#4ad98b',
  purple:'#aa74ff',mov:'#aa74ff',white:'#ffffff',alb:'#ffffff',alba:'#ffffff',
  black:'#191b20',negru:'#191b20',neagra:'#191b20',pink:'#fd8ac2',roz:'#fd8ac2',orange:'#ff962f',portocaliu:'#ff962f',
}
const finishes:Record<string,Finish>={gheata:'ice',lemn:'wood',piatra:'stone',sticla:'glass',nisip:'sand',apa:'water'}
export function localEdit(scene:Opening,selection:Selection|undefined,request:string,shared=false){
  const text=request.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/[.!]+$/,'').replace(/\s+/g,' ')
  const lighting=lightingEdit(scene.project,text)
  if(lighting)return checked(scene,lighting)
  const add=/^(?:add|place|plant|adauga|pune|planteaza) (?:(a|an|un|o|\d{1,2}) )?([a-z]+)(?: here| aici)?$/.exec(text)
  if(add){
    const kind=(Object.keys(props) as Prop[]).find(k=>k===add[2]||props[k].words.includes(add[2]))
    if(kind)return decorate(scene,selection,kind,add[1]&&/^\d+$/.test(add[1])?Number(add[1]):1)
  }
  const motion=/^(?:(?:move|make|muta(?:-[lo])?|fa(?:-[lo])?) )?(?:(?:this|it|selectia) )?(?:(?:to the|in|la|spre) )?([a-z]+|mai [a-z]+)$/.exec(text)?.[1]
  if(motion&&Object.hasOwn(motions,motion))return arrange(scene,selection,motions[motion])
  const tone=/^(?:(?:make|paint|color|tint|turn|fa(?:-[lo])?|coloreaza|vopseste) )?(?:(?:this|it|them|the selection|selectia|asta|aici) )?(?:in |din |to )?([a-z]+|#[0-9a-f]{6})$/.exec(text)?.[1]
  if(tone){
    if(tone.startsWith('#')||Object.hasOwn(shades,tone))return paintSelection(scene,selection,shades[tone]??tone,undefined,shared)
    const surface=surfaceKinds.find(k=>k===tone)??(Object.hasOwn(finishes,tone)?finishes[tone]:undefined)
    if(surface)return paintSelection(scene,selection,undefined,surface,shared)
  }
}

export function startHistory(scene:Opening){return {frames:[scene],at:0}}
export type History=ReturnType<typeof startHistory>
export function pushEdit(history:History,scene:Opening){
  const frames=[...history.frames.slice(0,history.at+1),scene].slice(-21)
  return {frames,at:frames.length-1}
}
export function travel(history:History,delta:-1|1){
  return {...history,at:Math.min(history.frames.length-1,Math.max(0,history.at+delta))}
}
