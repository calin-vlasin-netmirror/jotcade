import {createFree,packFree,type FreeSnapshot} from '../src/creative/free/game'
import type {DrawCommand,FreeFrame} from '../src/creative/free/api'
import {createCreative,type CreativeState} from '../src/creative/physics'
import type {CreativeProject} from '../src/creative/types'
import {framingNotes} from '../src/creative/framing'
import {hiddenPlayfield} from './creativeOpening'
import {chaseAudit} from './chaseAudit'

type State=Pick<FreeFrame,'tick'|'score'|'status'>
type Sample=State&{
  input:string
  state:string
  hud:string
  scene:string
  estimatedInView?:number
  surfaces?:string
}
export type CreativeProbe={
  format:'2d'|'3d'|'fps'
  issues:string[]
  warnings:string[]
  ticks:number
  runs:number
  won:boolean
  drives?:{actions:string;outcome:string}[]
  samples:Sample[]
  versusIdle?:{tick:number;stateChanged:boolean;outputChanged:boolean}
  taps?:number[][]
  scoreEvents:string[]
  sounds:string[]
  layout?:string[]
  subjectPositions?:string
}

const round=(x:number)=>Math.round(x*100)/100
const clip=(s:string,n:number)=>s.replace(/[\u0000-\u001f]/g,' ').slice(0,n)
const point=(a:(string|number)[])=>a.map(v=>round(Number(v))).join(',')

// The snapshot is a graph. Inspect only selected scalar leaves, never expand
// references recursively or send the saved game to the reviewer.
function fields({rows}:FreeSnapshot){
  const result:string[]=[],other:string[]=[]
  for(const [key,value] of Object.entries(rows[0]).slice(0,64)){
    const name=clip(key,24)
    if(!Array.isArray(value)){
      const out=/pass|gate|points|won|level|stage|moves|lives|health|speed|state|^([xyz]|hp|d)$/i.test(key)?result:other
      out.push(name+'='+(typeof value==='number'?round(value):clip(String(value),24)))
      continue
    }
    const group=rows[value[0]]
    if(Array.isArray(group)){
      const visible=group.slice(0,16)
      if(visible.length&&visible.every(v=>typeof v==='number'||typeof v==='boolean'))
        result.push(name+'=['+visible.map(Number).map(round).join(',')+']')
      else {
        const flags=visible.map(v=>Array.isArray(v)?(rows[v[0]] as Record<string,unknown>).hit:null)
        if(flags.some(v=>typeof v==='number'||typeof v==='boolean'))
          result.push(name+'.hit=['+flags.map(v=>Number(v)||0).join(',')+']')
        else other.push(name+'.length='+group.length)
      }
    }else{
      const xyz=['x','y','z'].filter(k=>typeof group[k]==='number').map(k=>k+'='+round(Number(group[k])))
      if(xyz.length)result.push(name+'('+xyz.join(',')+')')
    }
  }
  return clip(result.concat(other).join(' '),235)
}

// Estimate a conservative viewing cone without WebGL. This can rule out
// objects behind the camera, but cannot prove visibility through occluders.
function viewTest(camera:number[]){
  const [x,y,z,tx,ty,tz,fov=55]=camera
  const dx=tx-x,dy=ty-y,dz=tz-z,d=Math.hypot(dx,dy,dz)||1
  const angle=Math.max(10,Math.min(135,fov))*Math.PI/360
  const slope=Math.hypot(1,960/540)*Math.tan(angle)
  return (cx:number,cy:number,cz:number,r:number)=>{
    const u=cx-x,v=cy-y,w=cz-z,depth=(u*dx+v*dy+w*dz)/d
    const lateral=Math.sqrt(Math.max(0,u*u+v*v+w*w-depth*depth))
    return r>0&&depth+r>0&&depth-r<2000&&lateral<=(depth+r)*slope+r
  }
}
// Geometry evidence, independent of what the prompt calls a room, bridge,
// platform or floor. Keep it separate from the clipped object inventory.
export function openingSurfaces(commands:DrawCommand[]){
  const layers:string[]=[],flats:{area:number;label:string}[]=[]
  let marks=0
  for(const {op,args:a,material} of commands){
    if(op==='backdrop'||op==='streamWorld'||op==='sky'||op==='clear'||op==='gradient'){
      if(layers.length<4)layers.push(op+(op==='backdrop'?'='+a[0]:op==='streamWorld'?'='+a[2]:''))
    }
    if(op==='worldLabel')marks++
    if(op!=='box'||a[8]||a[9])continue
    const [w,h,d]=a.slice(3,6).map(v=>Math.abs(Number(v)))
    if(!w||!h||!d||Math.min(w,d)<h*1.5)continue
    flats.push({area:w*d,label:(material??'box')+'@'+point(a.slice(0,3))+' size '+point([w,h,d])})
  }
  const broad=flats.sort((a,b)=>b.area-a.area).slice(0,5).map(f=>f.label)
  return [...layers,marks+' anchors',flats.length+' horizontal slabs',...broad].join(' | ').slice(0,380)
}

function visuals(frame:FreeFrame,is3d:boolean){
  const counts=new Map<string,number>(),hud:string[]=[],positions=new Map<string,string>()
  const camera=frame.commands.findLast(c=>c.op==='camera')?.args.map(Number)??[0,9,13,0,0,0,55]
  const inside=viewTest(camera)
  let estimatedInView=0
  for(const {op,args:a} of frame.commands){
    if(op==='text'){hud.push(clip(String(a[0]),76));continue}
    if(['sky','gradient','clear','backdrop','camera','worldLabel'].includes(op))continue
    const named=op==='model'||op==='sprite'
    const name=named?String(a[0]):op
    counts.set(name,(counts.get(name)??0)+1)
    if(named&&!positions.has(name))positions.set(name,name+'@'+point(a.slice(1,op==='model'?4:3))+' '+a[op==='model'?5:4])
    const [x,y,z,w,h,d]=a.slice(named?1:0).map(Number)
    if(is3d){
      const r=op==='model'||op==='sphere'?w:
        op==='box'&&Math.min(w,h,d)>0?Math.hypot(w,h,d)/2:
        (op==='cone'||op==='cylinder')&&Math.min(w,h)>0?Math.hypot(w,h/2):0
      if(inside(x,y,z,r))estimatedInView++
    }else{
      const r=op==='circle'?Math.abs(z):op==='sprite'?Math.abs(z)/2:0
      let l=x-r,t=y-r,b=y+r,right=x+r
      if(op==='rect'){
        if(!z||!w)continue
        l=Math.min(x,x+z);right=Math.max(x,x+z);t=Math.min(y,y+w);b=Math.max(y,y+w)
      }else if(op==='triangle'||op==='line'){
        l=Math.min(x,z,op==='line'?x:h);right=Math.max(x,z,op==='line'?x:h)
        t=Math.min(y,w,op==='line'?y:d);b=Math.max(y,w,op==='line'?y:d)
      }else if(!r)continue
      if(right>0&&l<960&&b>0&&t<540)estimatedInView++
    }
  }
  const scene=[is3d?'camera='+point(camera):'2D',...Array.from(counts,([k,n])=>k+':'+n),...positions.values()]
  const labels=hud.length>5?[...hud.slice(0,3),...hud.slice(-2)]:hud
  return {scene:clip(scene.join(' '),185),hud:clip(labels.join(' | '),170),estimatedInView,
    ...(is3d&&frame.tick===0?{surfaces:openingSurfaces(frame.commands)}:{})}
}

// Select repeated, tile-sized shapes from the actual first frame. Try opposite
// corners with a release between taps. No assumptions about the puzzle rules.
function targets(commands:DrawCommand[]){
  const sets=new Map<number,number[][]>()
  for(const {op,args:a} of commands){
    const [x,y,w,h]=a.slice(op==='sprite'?1:0).map(Number)
    const size=op==='rect'&&Math.abs(w-h)<w*.3?w:op==='circle'?w*2:op==='sprite'?w:0
    if(size<20||size>190)continue
    const xy=op==='rect'?[x+w/2,y+h/2]:[x,y]
    if(xy[0]<0||xy[0]>960||xy[1]<0||xy[1]>540)continue
    const group=sets.get(size)??[]
    group.push(xy.map(round))
    sets.set(size,group)
  }
  const tiles=[...sets.values()].filter(g=>g.length>=4).sort((a,b)=>b.length-a.length)[0]
  if(!tiles)return [[480,270],[720,360]]
  tiles.sort((a,b)=>a[1]-b[1]||a[0]-b[0])
  return [tiles[0],tiles.at(-1)!]
}

// Ignore camera drift, HUD text, yaw and particle animation when checking
// where actual subjects appear. Compare only equivalent simulation times.
// This is evidence for review, never an automatic assumption about input.
function subjectCoordinates(commands:DrawCommand[]){
  const positions=new Map<string,string[]>()
  for(const {op,args:a} of commands)if(op==='model'||op==='sprite'){
    const key=op+':'+String(a[0])
    let values=positions.get(key)
    if(!values)positions.set(key,values=[])
    values.push(point(a.slice(1,op==='model'?4:3)))
  }
  return positions
}

function positionEvidence(control:Map<string,string[]>,active:Map<string,string[]>){
  const results:string[]=[]
  for(const kind of new Set([...control.keys(),...active.keys()])){
    const a=control.get(kind)??[],b=active.get(kind)??[]
    const same=a.length===b.length&&a.join('|')===b.join('|')
    results.push(kind+' '+a.length+(same?' fixed at '+a.slice(0,2).join('/'):' → '+b.length+' changed'))
    if(results.length===6)break
  }
  return clip(results.join('; '),230)
}

function programDriver(project:CreativeProject){
  const sim=createFree(project)
  let taps:number[][]=[]
  return {
    inspect:()=>sim.frame(),
    state:sim.state,
    step(input:string){
      const t=sim.state.tick
      let bits=packFree(input==='up'?4:0)
      if(input==='mixed'){
        if(t===0||t===2){
          const [x,y]=taps[t/2]
          bits=packFree(128,x,y)
        }else if(t>=4)bits=t<18?packFree(2|4|16):t<30?packFree(1|32):t<42?packFree(8|64):packFree(128,240+(t-42)*28,220)
      }
      const cost=sim.step(bits)
      return {cost,cue:sim.takeCue()}
    },
    sample(input:string){
      const frame=sim.frame()
      const snapshot=sim.snapshot()
      if(!frame.tick)taps=targets(frame.commands)
      const sample:Sample={input,...sim.state,state:fields(snapshot),...visuals(frame,project.format==='3d')}
      return {sample,taps,positions:frame.tick===12?subjectCoordinates(frame.commands):undefined,hints:frame.tick===0?framingNotes(frame.commands):[],hidden:frame.tick===0&&hiddenPlayfield(frame.commands),
        data:JSON.stringify(snapshot.rows),output:JSON.stringify(frame.commands)}
    },
  }
}

function fpsDriver(project:CreativeProject){
  const game=createCreative(project),s=game.state,visited=new Set<string>()
  function approach(){
    // Entirely through normal player controls. A simple route may get stuck
    // behind walls, so lack of progress here is never proof of a blocked game.
    for(const kind of ['item','switch','door','exit']){
      const e=s.entities.find(e=>e.visible&&e.kind===kind&&!visited.has(e.id)&&(kind!=='door'||e.open))
      if(!e)continue
      const dx=e.x-s.x,dz=e.z-s.z,d=Math.hypot(dx,dz)
      if(d<.24){visited.add(e.id);continue}
      const angle=Math.atan2(dx,-dz)-s.yaw
      const turn=Math.atan2(Math.sin(angle),Math.cos(angle))*180/Math.PI
      return {turn,forward:Math.abs(turn)<48?1:0,use:s.tick%2===0}
    }
    return {forward:1,fire:true,jump:s.tick%25===4,use:s.tick%5===0}
  }
  return {
    state:s,
    step(input:string){
      game.step(input==='idle'?{}:input==='interact'?approach():{
        forward:1,fire:true,use:s.tick%4===0,jump:s.tick%32===5,right:s.tick%50<20 ? .66 : 0,
      })
      return {cost:0,cue:s.cueAt===s.tick?s.cue:''}
    },
    sample(input:string){
      const sample=fpsSample(s,input)
      return {sample,hidden:false,taps:undefined,data:sample.state,
        output:point([s.x,s.y,s.z,s.yaw,s.pitch])+' '+sample.scene+' '+sample.hud}
    },
  }
}
function fpsSample(s:CreativeState,input:string):Sample{
  const actors=s.entities.filter(e=>e.visible).map(e=>e.kind==='door'?e.id+(e.open?'(open)':'(closed)'):e.kind)
  const state='xyz='+point([s.x,s.y,s.z])+' yaw='+round(s.yaw)+' hp='+s.hp+' ammo='+s.ammo+' kills='+s.kills
  return {input,tick:s.tick,status:s.status,score:s.score,
    state:clip(state+' '+JSON.stringify(s.variables),220),
    scene:clip(s.scene+' '+actors.join(' '),185),hud:clip(s.message+' '+s.focus,160)}
}

function fit(report:CreativeProbe){
  const encoder=new TextEncoder()
  const length=()=>encoder.encode(JSON.stringify(report)).length
  // Retain outcomes even if a game fills every label with multi-byte text.
  if(length()>4500)for(const row of report.samples){
    row.hud=clip(row.hud,65)
    row.scene=clip(row.scene,100)
    row.state=clip(row.state,120)
  }
  while(length()>4500&&report.samples.length>2){
    const i=report.samples.findIndex((row,index)=>index>0&&row.status==='running')
    report.samples.splice(i>0?i:1,1)
  }
  if(length()>4500)for(const row of report.samples)row.state=row.scene=row.hud=''
  return report
}

// Always-on, deterministic smoke test. Start two fresh simulations, compare
// the same elapsed time, then play a longer sequence on the idle control.
// The VM instruction allowance is shared by both runs, never wall-clock time.
export function probeCreative(project:CreativeProject,intent=''):CreativeProbe{
  const report:CreativeProbe={format:project.format??'fps',issues:[],warnings:[],ticks:0,runs:0,
    won:false,samples:[],scoreEvents:[],sounds:[]}
  const chase=project.format==='3d'?chaseAudit(intent):undefined
  let context='initialization',budget=310000
  const warn=(s:string)=>{if(report.warnings.length<4&&!report.warnings.includes(s))report.warnings.push(s)}
  try{
    const start=()=>{report.runs++;return project.format?programDriver(project):fpsDriver(project)}
    const active=start(),idle=start()
    type Driver=typeof active
    function sample(driver:Driver,input:string){
      context=input+' frame at tick '+driver.state.tick
      const record=driver.sample(input)
      report.samples.push(record.sample)
      if(record.sample.status==='won')report.won=true
      if(record.hidden)warn('Opaque panel may cover the initial board.')
      if('hints' in record)record.hints.slice(0,2).forEach(warn)
      if(record.sample.estimatedInView===0)warn('A sampled frame has no estimated playfield geometry in view.')
      return record
    }
    function advance(driver:Driver,input:string){
      const before=driver.state.score
      context=input+' update at tick '+(driver.state.tick+1)
      report.ticks++
      const {cost,cue}=driver.step(input)
      budget-=cost
      const {tick,status,score}=driver.state
      if(chase&&input==='up'&&tick%15===0&&'inspect' in driver){
        const frame=driver.inspect()
        chase.inspect(frame)
        budget-=1000+frame.commands.length*12
      }
      if(status==='won')report.won=true
      if(score!==before&&report.scoreEvents.length<8)report.scoreEvents.push(input+'@'+tick+'='+score)
      if(cue&&!report.sounds.includes(cue)&&report.sounds.length<6)report.sounds.push(clip(cue,20))
    }
    const opening=sample(active,'start')
    report.taps=opening.taps
    const controls=project.format?'mixed':'interact'
    while(active.state.tick<12&&active.state.status==='running'&&idle.state.status==='running'&&budget>0){
      advance(active,controls)
      advance(idle,'idle')
      if(active.state.tick===1&&project.format==='2d'&&active.state.status==='running')sample(active,'tap')
    }
    const a=sample(active,controls),b=sample(idle,'idle')
    if('positions' in a&&'positions' in b&&a.positions&&b.positions){
      report.subjectPositions=positionEvidence(b.positions,a.positions)||undefined
    }
    report.versusIdle={tick:idle.state.tick,stateChanged:a.data!==b.data||a.sample.score!==b.sample.score||a.sample.status!==b.sample.status,
      outputChanged:a.output!==b.output}
    const play=(driver:Driver,input:string,to:number)=>{
      let checkpoint=0
      const tick=driver.state.tick
      while(driver.state.tick<to&&driver.state.status==='running'&&budget>0){
        advance(driver,input)
        if(!checkpoint&&driver.state.status==='running'&&(driver.state.score>0||driver.state.tick===60)){
          sample(driver,input)
          checkpoint=driver.state.tick
        }
      }
      if(driver.state.tick>tick&&driver.state.tick!==checkpoint)sample(driver,input)
    }
    play(active,controls,project.format?56:180)
    play(idle,project.format?'up':'advance + fire',project.format?264:80)
    if(chase)report.issues.push(...chase.issues)
    if(budget<=0)warn('Probe stopped at the simulation work budget.')
    if(!report.versusIdle.outputChanged&&!report.versusIdle.stateChanged)
      warn('Early controls matched idle. Later or different input may be required.')
    if(!report.won)warn('No victory observed in these short runs. Completion is unverified.')
  }catch(e){
    report.issues.push(context+': '+clip(e instanceof Error?e.message:'Simulation failed',200))
  }
  return fit(report)
}
