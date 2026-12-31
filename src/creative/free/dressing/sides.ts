import type {SceneCommand} from '../api'
import type {Kit,Pick} from './kits'
import {hex,mix,rgb} from './paint'
import {chunk,finerOf,grassOn,near,num,ownThing,skins,soft,type Reader} from './places'
import {around,even,facing,scatter,type Detail} from './plan'
import {girth,random,type Chunk,type Note,type Thing} from './stage'

// Places seen from the side, along a lane, or from above a table.

/** How far the land goes on behind the way of a hero seen from the side. */
const deep=8
/** What stands on the land behind a way, and the small plants along its near side. */
function strip(note:Note,kit:Kit,detail:Detail,seed:string,{x0,x1,back,front,far,top,ground,busy=1}:{
  x0:number;x1:number
  /** The rear edge of the way, its near edge, and where the land behind ends. */
  back:number;front?:number;far:number;top:number;ground:string
  /** Less stands behind a way with more to aim at. */
  busy?:number
}):Thing[]{
  const next=random(note.title+seed),out:Thing[]=[],taken:{x:number;z:number;r:number}[]=[],w=x1-x0,depth=back-far,{many}=detail
  const within=(x:number,z:number,r:number)=>x-r*.7>x0&&x+r*.7<x1&&z+r<back&&z-r*.5>far
  // The air lies between the hero and everything behind, so the way stays easy to read.
  const air=(_x:number,z:number)=>.16+.3*Math.min(1,(back-z)/depth)
  const look=(x:number,z:number)=>facing(x,z,x,z+9)+(next()-.5)*.5
  if(kit.rows){
    for(let x=x0+.2,n=0;n<60;n++){
      const p=kit.tall[Math.floor(next()*kit.tall.length)],size=(p[1]+(p[2]-p[1])*next())*.82,r=girth(p[0],size)
      if(x+r*2>x1)break
      out.push(even(p[0],size,{x:x+r,z:back-1.5-r,yaw:Math.PI,air:.2}));taken.push({x:x+r,z:back-1.5-r,r});x+=r*2+(next()<.25?1.4:.1)
    }
  }else{
    if(w>9)scatter(out,taken,next,kit.marks,{area:{x0,x1,z0:far,z1:back-1},tries:12,most:Math.max(1,Math.round(w/26*busy)),scale:.86,room:within,air,turn:look})
    scatter(out,taken,next,kit.tall,{area:{x0,x1,z0:far,z1:back-depth*.3},tries:Math.round(w*4.4*many*busy),scale:.86,gap:-.4,room:within,air,far:true})
  }
  scatter(out,taken,next,kit.mid,{area:{x0,x1,z0:back-(kit.rows?1.5:depth*.55),z1:back},tries:Math.round(w*2*many),most:Math.round(w*.34*busy),scale:.78,room:within,air:()=>.12,turn:look})
  scatter(out,taken,next,kit.low,{area:{x0,x1,z0:back-depth*.5,z1:back+.2},tries:Math.round(w*2.4*many),most:Math.round(w*.5),scale:.8,room:(x,_z,r)=>x-r>x0&&x+r<x1,air:()=>.08})
  // Along the near edge only grass that a hero can stand in without being hidden.
  if(front!==undefined&&detail.cover)for(let k=0;k<w*.34;k++){
    const x=x0+next()*w,from=out.length
    scatter(out,[],next,kit.cover,{area:{x0:Math.max(x0+.15,x-.6),x1:Math.min(x1-.15,x+.6),z0:front-.5,z1:front-.12},tries:2+Math.floor(next()*4),scale:.8,free:true,far:true})
    for(const t of out.slice(from))if(t.kind==='tallgrass'||t.kind==='fern')t.leaf=ground
  }
  for(const t of out)t.y=top
  return out
}

/** Platforms: every block of ground gets land behind it that carries woods or streets. */
export function platform(note:Note,kit:Kit):Reader{
  const skin=skins[note.floor],decor=new Set(note.decor),plans=new Map<string,Chunk>()
  // The walls of a tower stay bare, or their crowns would hide the way up.
  const isBlock=(c:SceneCommand)=>c.op==='box'&&!!c.material&&near(c.args[2],-.6)&&near(c.args[5],4.6)&&!(note.goal==='climb'&&num(c.args[4])>24)
  const isDecor=(c:SceneCommand)=>c.op==='model'&&decor.has(String(c.args[0]))&&near(c.args[3],-1.7)
  return (commands,detail)=>{
    const blocks=commands.flatMap((c,k)=>isBlock(c)?[{c,top:commands[k+1]}]:[])
    if(!blocks.length)return
    const parts=blocks.map(({c,top})=>({x:num(c.args[0]),w:num(c.args[3]),y:num(c.args[1])+num(c.args[4])/2+.1,color:String(top?.args[6]??c.args[6])}))
    const own=commands.filter(isDecor),id=(c:SceneCommand)=>'own'+num(c.args[1]).toFixed(1)+'/'+num(c.args[2]).toFixed(1)
    const tops=new Set(blocks.map(b=>b.top)),grows=soft.has(skin)
    return {
      key:[...parts.map(p=>p.x.toFixed(1)+'/'+p.y.toFixed(1)),...own.map(id)].join(),steady:true,
      build(){
        const list=parts.map(p=>{
          const key='land'+p.x.toFixed(1)+'/'+p.y.toFixed(1)+'/'+p.w.toFixed(1)+'/'+detail.many
          let made=plans.get(key)
          if(!made)plans.set(key,made=chunk(key,strip(note,kit,detail,key,{x0:p.x-p.w/2,x1:p.x+p.w/2,back:-3,front:1.7,far:-2.9-deep,top:p.y,ground:grows?grassOn(p.color,kit):p.color}),true))
          return made
        })
        for(const c of own){
          const thing=ownThing(c,kit),key=id(c)
          if(thing){let made=plans.get(key);if(!made)plans.set(key,made=chunk(key,[{...thing,z:-2.2}],true));list.push(made)}
        }
        return list.filter(c=>c.things.length)
      },
      filter(c){
        if(isDecor(c)&&finerOf(String(c.args[0]),kit))return
        // The block and its top reach further back. Only the near part can be walked on, as before.
        if(isBlock(c))return {...c,args:[c.args[0],c.args[1],-.6-deep/2,c.args[3],c.args[4],4.6+deep,c.args[6]]}
        if(tops.has(c))return {...c,...skin?{material:skin}:{},args:[c.args[0],c.args[1],-.6-deep/2,c.args[3],c.args[4],4.8+deep,c.args[6]]}
        if(grows&&skin==='turf'&&c.op==='cone'&&near(c.args[2],1.7)&&near(c.args[3],.09))return
        return c
      },
    }
  }
}

/** Chairs, shelves and barrels around a table that stands indoors. */
export const hall:Kit={
  marks:[['shelf',2.6,3],['treasure',1.6,1.9],['table',2.4,2.8]],tall:[['shelf',2.4,2.8,2],['barrels',1.5,1.9,2],['table',2.2,2.6]],
  mid:[['chair',1.3,1.5,4],['stool',.8,.9,3],['table',2,2.4,2],['barrel',1,1.2,2],['crates',1.2,1.4]],low:[['stool',.8,.9,2],['chair',1.1,1.3],['barrel',.8,.9]],
  cover:[],neat:true,leaf:'#4f8f4c',soil:['wood','#5d4030'],coat:'#8d3a3f'}

export function aim(note:Note,kit:Kit):Reader{
  const skin=skins[note.floor],decor=new Set(note.decor),grows=soft.has(skin)
  const indoors=note.goal==='pocket'||note.theme==='castle',room=indoors?hall:kit
  return (commands,detail)=>{
    const base=commands.find(c=>c.op==='box'&&c.material&&near(c.args[0],12)&&(near(c.args[1],-1.1)&&near(c.args[3],60)||near(c.args[1],-.55)&&near(c.args[2],7.2)&&near(c.args[4],1)))
    if(!base)return
    if(near(base.args[1],-1.1)){
      const at=commands.indexOf(base),top=commands[at+1],isDecor=(c:SceneCommand)=>c.op==='model'&&decor.has(String(c.args[0]))&&near(c.args[3],-2.6),own=commands.filter(isDecor)
      const color=String(top?.args[6]??note.ground)
      return {
        key:'side,'+own.map(c=>num(c.args[1]).toFixed(1)).join(),
        build(){
          const things=strip(note,kit,detail,'side',{x0:-10,x1:34,back:-5.2,front:3.5,far:-20,top:.01,ground:grows?grassOn(color,kit):color,busy:.8})
          const mine=own.flatMap(c=>{const t=ownThing(c,kit);return t?[{...t,z:-3.6,y:0,air:.06}]:[]})
          return [chunk('near',[...mine,...things.filter(t=>t.z>-11)],true),chunk('wide',things.filter(t=>t.z<=-11),false)].filter(c=>c.things.length)
        },
        filter(c){
          if(isDecor(c)&&finerOf(String(c.args[0]),kit))return
          if(c===base)return {...c,args:[12,-1.1,-9,90,2,25,c.args[6]]}
          if(c===top)return {...c,...skin?{material:skin}:{},args:[12,-.12,-9,90,.24,25.1,c.args[6]]}
          if(skin==='turf'&&c.op==='cone'&&near(c.args[4],.4)&&near(c.args[3],.09))return
          return c
        },
      }
    }
    const w=num(base.args[3])+1.2,h=num(base.args[5])+1.6,ahead=commands.some(c=>c.op==='camera'&&num(c.args[0])<4),level=indoors?-2.6:-1.25
    const land=grows?hex(mix(rgb(note.ground),rgb(room.soil[1]),.4)):room.soil[1],outer=grows&&!indoors?skin:room.soil[0]
    return {
      key:'table,'+ahead,
      build(){
        // Along a lane the far end lies to the east, so the plan is made facing north and then turned.
        const field=ahead?{x0:-h/2,x1:h/2,z0:-w/2,z1:w/2}:{x0:-w/2,x1:w/2,z0:-h/2,z1:h/2},next=random(note.title+'table')
        const parts=around(field,room,next,indoors?{...detail,many:detail.many*.34}:detail,{scale:indoors?1.25:ahead?1:.95,back:ahead?26:14,side:ahead?18:12,front:5,fenced:false,y:level})
        for(const part of parts){
          for(const t of part.things){
            if(ahead){const {x,z}=t;t.x=-z;t.z=x;t.yaw-=Math.PI/2}
            t.x+=12;t.z+=7.2
          }
          part.x=12;part.z=7.2
        }
        return parts
      },
      filter(c){
        if(c===base)return [c,{op:'box',material:outer,args:[ahead?20:12,level-.25,ahead?7.2:0,110,.5,80,land]}]
        return c
      },
    }
  }
}

/** A way that runs towards the camera. Its land moves with it. */
export function run(note:Note,kit:Kit):Reader{
  const decor=new Set(note.decor),skin=skins[note.floor],cell=21,cells=new Map<number,Chunk>()
  let last:number|undefined,gone=0
  const wet=note.floor==='water'
  const land:readonly Pick[]=wet?[['crag',3,5,2],...kit.tall]:kit.tall
  const plan=(k:number,detail:Detail)=>{
    const next=random(note.title+'run'+k),things:Thing[]=[],taken:{x:number;z:number;r:number}[]=[],{many}=detail
    for(const s of [-1,1]){
      const side=(from:number,to:number)=>({x0:s<0?-to:from,x1:s<0?-from:to,z0:-cell,z1:0}),clear=(from:number)=>(x:number,_z:number,r:number)=>Math.abs(x)-r>from
      const turn=(x:number,z:number)=>facing(x,z,0,z+6)
      if(k%2===(s>0?0:1))scatter(things,taken,next,kit.marks,{area:side(18,24),tries:6,most:1,scale:1.15,room:clear(15.4),turn})
      scatter(things,taken,next,kit.mid,{area:side(14.6,20),tries:Math.round(16*many),most:5,room:clear(14),turn:kit.rows?turn:undefined})
      scatter(things,taken,next,land,{area:side(15.5,36),tries:Math.round(56*many),scale:1.1,gap:-.4,room:clear(14.6),turn:kit.rows?(x,z)=>facing(x,z,0,z):undefined,far:!detail.fine})
      scatter(things,taken,next,kit.low,{area:side(13.2,22),tries:Math.round(26*many),most:12,room:clear(12.8)})
    }
    return things
  }
  return (commands,detail)=>{
    const base=commands.find(c=>c.op==='box'&&c.material&&near(c.args[0],0)&&near(c.args[1],-.25)&&near(c.args[2],-24)&&near(c.args[3],30)&&near(c.args[5],84))
    if(!base)return
    const isDecor=(c:SceneCommand)=>c.op==='model'&&decor.has(String(c.args[0]))&&Math.abs(num(c.args[1]))>13
    // Everything repeats after 84. One thing on the ground tells how far the way has come since the last frame.
    const mark=commands.find(c=>c.op!=='camera'&&c!==base&&(isDecor(c)||c.op==='box'&&near(c.args[3],30)&&num(c.args[1])<.03&&num(c.args[5])<1))
    if(mark){
      const z=num(mark.args[mark.op==='model'?3:2]),step=mark.op==='model'?6.2:6.5
      if(last!==undefined){const d=((z-last)%step+step)%step;gone+=d>step*.8?d-step:d}
      last=z
    }
    const first=Math.floor((gone-14)/cell),count=Math.ceil(98/cell)+1,shift=gone,mine=skin??base.material!
    return {
      key:first+'/'+detail.many,steady:true,
      move:shift,
      build(){
        const list:Chunk[]=[]
        for(let k=first;k<first+count;k++){
          let made=cells.get(k)
          if(!made){const things=plan(k,detail);cells.set(k,made={...chunk('run'+k+'/'+detail.many,things,k<first+3),x:0,z:-cell/2,reach:40});made.along=-k*cell}
          list.push(made)
        }
        for(const k of cells.keys())if(k<first-2)cells.delete(k)
        return list
      },
      filter(c){
        if(c===base)return wet?[c,{op:'box',material:'water',args:[0,-.32,-24,120,.5,120,c.args[6]]}]:{...c,material:mine,args:[0,-.25,-24,soft.has(mine)?120:30,.5,100,c.args[6]]}
        if(isDecor(c)&&finerOf(String(c.args[0]),kit))return
        return c
      },
    }
  }
}
