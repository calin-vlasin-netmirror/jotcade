import {height,width,type DrawCommand,type FreeFrame} from './api'
import {libraryGroups} from '../../models3d/names'

/**
 * Life that a program did not have to write: actors that step, lean and
 * breathe, a burst where something was hit or picked up, a short shake after a
 * hit and a sound for points. Everything follows from consecutive frames, so
 * replays, pauses and other players see the same. The simulation, the
 * recording and the commands of the game never change.
 */
export type Pose={x:number;y:number;turn:number;wide:number;tall:number}
export type Burst={x:number;y:number;z?:number;size:number;color:string;age:number;prize:boolean;seed:number;points?:number}
export type Feel={poses:Map<DrawCommand,Pose>;bursts:Burst[];shake:number;hurt:number}

const legs=new Set(['hero','robot','enemy','rabbit','wolf','diver'])
const floating=new Set(['coin','gem','star','heart','key','potion','lantern'])
const swimming=new Set(['fish','boat'])
const rooted=new Set(['tree','flower','sprout','coral'])
const prizes=new Set(['coin','gem','star','heart','key','potion','mushroom','fish','flower','chest','coins','keyring','trophy','treasure','bottle','roast'])
const targets=new Set(['enemy','robot','rock','wolf','ball','crate','barrel','crates','graywolf',...libraryGroups.monsters])
export const burstTicks=15,shakeTicks=9
/** Sounds that a program can place in its world, with the size and color of the burst they leave. */
const placed:Record<string,[size:number,color:string,prize:boolean]>={
  hit:[44,'#ff8a5c',false],boom:[120,'#ff9a3d',false],glass:[50,'#bfefff',false],spark:[40,'#ffe27a',false],shot:[22,'#ffe9b0',false],
  coin:[34,'#ffd75e',true],heal:[44,'#8dffb0',true],power:[56,'#9ad8ff',true],
}

type Actor={command:DrawCommand;kind:string;x:number;y:number;z:number;size:number;color:string}
type Track={x:number;y:number;z:number;vx:number;vy:number;lean:number;stride:number;taken?:boolean;actor:Actor}

function read({op,args:a}:DrawCommand):Omit<Actor,'command'>|undefined{
  if(op==='sprite'){
    const [,x,y,size]=a as number[]
    return size>0?{kind:String(a[0]),x,y,z:0,size:Math.abs(size),color:String(a[4]??'#ffffff')}:undefined
  }
  if(op==='model'){
    const [,x,y,z,size]=a as number[]
    return size>0?{kind:String(a[0]),x,y,z,size,color:String(a[5]??'#ffffff')}:undefined
  }
}

export function stageFeel(enabled=true){
  let tracks:Track[]=[],last=-1,score=0,scoreAt=-99,struck=-99,blast=1,flat=true
  let bursts:(Omit<Burst,'age'>&{at:number;kind:string})[]=[]
  const flicker=new Map<string,number>()
  let cueAt=-99,still:Feel={poses:new Map(),bursts:[],shake:0,hurt:0}
  function reset(){tracks=[];bursts=[];score=0;scoreAt=struck=cueAt=-99;flicker.clear()}
  /** `sound` is what the player should hear when the program played nothing itself. */
  function next(frame:FreeFrame,cue='',source?:number[]):Feel&{sound:string}{
    const {tick,commands}=frame
    if(tick===last)return {...still,sound:''}
    if(tick<last||tick-last>30)reset()
    const step=Math.max(1,tick-last),opening=last<0||!tracks.length
    last=tick
    const actors:Actor[]=[]
    for(const command of commands){
      const actor=read(command)
      if(actor&&actors.push({command,...actor})>=220)break
    }
    flat=!commands.some(c=>c.op==='camera'||c.op==='model')
    const reach=flat?90:3.5,poses=new Map<DrawCommand,Pose>(),now:Track[]=[]
    for(const actor of actors){
      // The nearest one of the same kind in the frame before. Order alone
      // breaks as soon as a program removes something from its list.
      let old:Track|undefined,near=reach
      for(const t of tracks){
        if(t.taken||t.actor.kind!==actor.kind)continue
        const d=Math.hypot(t.x-actor.x,t.y-actor.y,t.z-actor.z)
        if(d<near){near=d;old=t}
      }
      if(old)old.taken=true
      const {x,y,z}=actor
      const vx=old?(old.vx*2+(x-old.x)/step)/3:0,vy=old?(old.vy*2+(y-old.y)/step)/3:0
      const pace=Math.hypot(vx,vy),moving=pace>(flat?.35:.012)
      const stride=(old?.stride??0)+(moving?step:0)
      const lean=(old?.lean??0)*.7+.3*Math.max(-1,Math.min(1,vx/(flat?7:.25)))
      now.push({x,y,z,vx,vy,lean,stride,actor})
      if(!old&&!opening&&enabled)for(const b of bursts)
        // A blinking actor is not a defeated one.
        if(b.kind===actor.kind&&tick-b.at<24&&Math.hypot(b.x-x,b.y-y,(b.z??0)-z)<reach*.6){flicker.set(b.kind,tick);b.at=-99}
      if(!enabled||!flat)continue
      const turned=Math.abs(Number(actor.command.args[5]??0))>.02
      const phase=tick*.12+(x*.013+y*.017+actor.size*.1),s=actor.size
      const pose:Pose={x:0,y:0,turn:0,wide:1,tall:1}
      if(legs.has(actor.kind)&&!turned){
        const hop=moving?Math.abs(Math.sin(stride*.42)):0
        pose.y=-hop*s*.07
        pose.turn=lean*.14+(moving?Math.sin(stride*.42)*.05:0)
        pose.tall=moving?1+hop*.05:1+Math.sin(phase)*.025
        pose.wide=2-pose.tall
      }else if(floating.has(actor.kind)&&!turned&&!moving){
        pose.y=Math.sin(phase)*s*.06
        pose.wide=actor.kind==='coin'?.62+.38*Math.abs(Math.cos(phase*.55)):1+Math.sin(phase*1.6)*.04
      }else if(swimming.has(actor.kind)){
        pose.turn=Math.sin(phase*1.3)*.07;pose.y=Math.sin(phase)*s*.03
      }else if(rooted.has(actor.kind)&&!turned){
        pose.turn=Math.sin(phase*.5)*.03
      }else if(actor.kind==='ship'&&!turned){
        pose.turn=lean*.2;pose.wide=1-Math.abs(lean)*.1
      }else if(actor.kind==='rock'&&!turned&&moving){
        pose.turn=stride*.03*(vx<0?-1:1)
      }else if(actor.kind==='car'&&!turned&&moving){
        pose.y=Math.sin(stride*1.7)*s*.008
      }else continue
      poses.set(actor.command,pose)
    }
    const gone=opening?[]:tracks.filter(t=>!t.taken&&(prizes.has(t.actor.kind)||targets.has(t.actor.kind))&&
      tick-(flicker.get(t.actor.kind)??-999)>300&&(!flat||t.x>24&&t.x<width-24&&t.y>24&&t.y<height-24))
    const gain=frame.score-score,quiet=tick-scoreAt>9
    if(gain)scoreAt=tick
    score=frame.score
    if(cue)cueAt=tick
    if(cue==='hit'||cue==='boom'){struck=tick;blast=cue==='boom'?1.9:1}
    let sound=''
    // More than a few at once is a new level, not a hit.
    if(gone.length&&gone.length<=4&&frame.status==='running'){
      for(const [i,{x,y,z,actor}] of gone.entries())
        bursts.push({at:tick,kind:actor.kind,x,y,...(flat?{}:{z}),size:actor.size,color:actor.color,prize:prizes.has(actor.kind),
          seed:(tick*7+i*13+Math.round(x))%360,...(i===0&&gain>0&&gain<1e5?{points:gain}:{})})
      if(gain>0&&quiet)sound=prizes.has(gone[0].actor.kind)?'coin':'spark'
      if(bursts.length>24)bursts=bursts.slice(-24)
    }else if(gain>0&&quiet&&!opening&&frame.status==='running')sound='coin'
    if(tick-cueAt<4)sound=''
    const mark=Object.hasOwn(placed,cue)?placed[cue]:undefined
    if(mark&&source&&source.length===(flat?2:3)&&frame.status==='running'){
      const [x,y,z]=source,[size,color,prize]=mark
      // A sprite that vanished here has already left its own burst.
      if(!bursts.some(b=>tick-b.at<5&&Math.hypot(b.x-x,b.y-y,(b.z??0)-(z??0))<reach*.5)){
        bursts.push({at:tick,kind:'',x,y,...(flat?{}:{z}),size:flat?size:size/40,color,prize,seed:(tick*11+Math.round(x*7))%360})
        if(bursts.length>24)bursts=bursts.slice(-24)
      }
    }
    bursts=bursts.filter(b=>tick-b.at<=burstTicks+9)
    tracks=now
    still=enabled?{poses,bursts:bursts.filter(b=>b.at>=0).map(({at,kind:_,...b})=>({...b,age:tick-at})),
      shake:blast*Math.max(0,1-(tick-struck)/(shakeTicks*blast)),hurt:Math.max(0,1-(tick-struck)/16)}:{poses:new Map(),bursts:[],shake:0,hurt:0}
    return {...still,sound}
  }
  return {next}
}
export type StageFeel=ReturnType<typeof stageFeel>

/** One burst on the flat picture. The 3D view first projects its place. */
export function paintBurst(ctx:CanvasRenderingContext2D,b:Burst,color:(v?:string|number)=>string,font:(size:number)=>string){
  const t=b.age/burstTicks,r=Math.max(14,Math.min(90,b.size*.62))
  ctx.save()
  if(t<=1){
    const ease=1-(1-t)**3,ink=color(b.color)
    ctx.globalAlpha=(1-t)**1.3
    ctx.lineCap='round'
    if(t<.22){
      ctx.fillStyle='#ffffff'
      ctx.beginPath();ctx.arc(b.x,b.y,r*(.55+t),0,Math.PI*2);ctx.fill()
    }
    ctx.strokeStyle=b.prize?'#fff3b8':ink
    ctx.lineWidth=Math.max(1.5,r*.16*(1-t))
    ctx.beginPath();ctx.arc(b.x,b.y,r*(.4+ease*.95),0,Math.PI*2);ctx.stroke()
    const count=b.prize?7:10
    for(let i=0;i<count;i++){
      const a=(b.seed+i*360/count+i%3*11)*Math.PI/180,far=r*(.5+ease*(1.05+i%3*.3)),s=r*(b.prize?.13:.19)*(1-t*.6)
      const x=b.x+Math.cos(a)*far,y=b.y+Math.sin(a)*far+t*t*r*.5
      ctx.fillStyle=i%2?ink:b.prize?'#fff3b8':'#ffb45c'
      ctx.beginPath()
      if(b.prize){ctx.moveTo(x,y-s*1.6);ctx.lineTo(x+s*.6,y);ctx.lineTo(x,y+s*1.6);ctx.lineTo(x-s*.6,y);ctx.closePath()}
      else ctx.arc(x,y,s,0,Math.PI*2)
      ctx.fill()
    }
  }
  if(b.points){
    const rise=b.age/(burstTicks+9)
    ctx.globalAlpha=Math.min(1,(1-rise)*2.2)
    ctx.font=font(20)
    ctx.textAlign='center'
    ctx.lineJoin='round'
    ctx.lineWidth=4
    ctx.strokeStyle='rgba(10,15,33,0.73)'
    ctx.fillStyle='#fff3b8'
    const y=Math.max(18,b.y-r*.6-rise*34)
    ctx.strokeText('+'+b.points,b.x,y);ctx.fillText('+'+b.points,b.x,y)
  }
  ctx.restore()
}
