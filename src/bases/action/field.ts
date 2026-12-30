import {blend} from '../common'
import {ownMap} from '../place'
import {flatDecor,sceneryRole} from './figures'
import {ownField} from './map'
import {flatCamera,type ActionSpec} from './types'

// Where everything stands on the field of an action game.
export type Decor={k:string;x:number;y:number;z:number;c:string;a?:number}
export type Pool={k:'pool';x:number;y:number;r:number;n:number;t:number;d:number}
export type Field={fw:number;fh:number;start:number[];home:{x:number;y:number;r:number}|null
  shelves:{x:number;y:number;w:number}[];rocks:{x:number;y:number;r:number}[];pools:Pool[];decor:Decor[]}
export function fieldOf(spec:ActionSpec):Field{
  const {look,camera,goal}=spec,flat=flatCamera(camera),walk=camera==='side2d',rain=camera.startsWith('scroll')
  // One look at the title decides where props and pillars stand.
  let seed=[...spec.title].reduce((n,c)=>(n*31+c.codePointAt(0)!)%2147483647,7)
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const small=spec.rhythm==='duel'
  const [fw,fh]=walk?[1720,540]:rain?[960,540]:small?[1000,640]:[1360,880]
  const start=walk?[fw/2,fh-120]:rain?[480,410]:goal==='defend'?[fw/2,fh/2+90]:[fw/2,fh/2]
  const home=goal!=='defend'?null:walk?{x:fw/2,y:fh-104,r:46}:rain?{x:480,y:498,r:40}:{x:fw/2,y:fh/2,r:46}
  const shelves=walk?[{x:-60,y:fh-60,w:fw+120},...[0,1,2,3,4,5].map(k=>({x:Math.round(120+k*265+random()*50),y:Math.round(fh-150-(k%3)*78-random()*20),w:Math.round(150+random()*80)}))]:[]
  const spread=(min:number)=>{
    for(let n=0;n<20;n++){
      const x=Math.round(90+random()*(fw-180)),y=Math.round(90+random()*(fh-180))
      if(Math.hypot(x-start[0],y-start[1])>min)return {x,y}
    }
    return {x:90,y:90}
  }
  const open=!walk&&!rain
  const rocks=spec.field==='pillars'&&open?Array.from({length:small?4:7},()=>({...spread(150),r:Math.round(30+random()*16)})):[]
  const pools=spec.field==='pools'&&open?Array.from({length:small?3:6},()=>({k:'pool' as const,...spread(190),r:Math.round(48+random()*26),n:0,t:0,d:0})):[]
  // Props frame the field. Only a few small ones stand where the fight is.
  const rim=(k:number)=>{
    const along=random(),deep=26+random()*50
    return [{x:Math.round(60+along*(fw-120)),y:Math.round(deep)},{x:Math.round(60+along*(fw-120)),y:Math.round(fh-deep)},
      {x:Math.round(deep),y:Math.round(60+along*(fh-120))},{x:Math.round(fw-deep),y:Math.round(60+along*(fh-120))}][k%4]
  }
  // In 3D the place goes on behind the fence. Houses stand at the back and the sides, and nothing tall blocks the view.
  const around=()=>{
    const roles=look.decor.map(kind=>({kind,...sceneryRole(kind)})),low=roles.filter(r=>!r.bulky),often=roles.filter(r=>!r.once),seen=new Set<string>()
    const place=(k:number,x:number,y:number,a:number,front=false)=>{
      const pool=front?low:often.length?often:roles,first=front?undefined:roles.find(r=>r.once&&!seen.has(r.kind))
      const item=first&&k%3===1?first:pool[k%pool.length]
      if(!item)return []
      seen.add(item.kind)
      const z=Math.round(item.once?142+random()*16:item.building?100+random()*22:front?40+random()*18:58+random()*34)
      return [{k:item.kind,x:Math.round(x),y:Math.round(y),z,a,c:item.own?'#ffffff':item.green?blend('#5b9550',look.accent,random()*.3):blend(look.pattern,k%3?look.accent:look.good,.35+random()*.3)}]
    }
    const back=Math.round(fw/150),side=Math.round(fh/200)
    return [...Array.from({length:back},(_,k)=>place(k,(k+.3+random()*.4)*fw/back,-86-random()*60,Math.round(290+random()*48)/100)),
      ...Array.from({length:side},(_,k)=>place(k+1,-96-random()*50,(k+.3+random()*.4)*fh/side,-Math.round(135+random()*44)/100)),
      ...Array.from({length:side},(_,k)=>place(k+2,fw+96+random()*50,(k+.3+random()*.4)*fh/side,Math.round(135+random()*44)/100)),
      ...Array.from({length:6},(_,k)=>place(k,(k+.3+random()*.4)*fw/6,fh+44+random()*30,3.14,true)),
      ...Array.from({length:4},(_,k)=>{const at=spread(130);return place(k+1,at.x,at.y,3.14,true)})].flat()
  }
  const decor=look.decor.length&&open&&!flat?around():look.decor.length?Array.from({length:walk?14:open?22:12},(_,k)=>{
    const kind=look.decor[k%look.decor.length],inner=open&&k>17,z=Math.round((walk?44:inner?26:48)+random()*(walk?34:inner?10:30))
    const at=walk?{x:Math.round((k+.5)*fw/14+random()*40),y:0}:rain?{x:Math.round(k%2?40+random()*110:810+random()*110),y:k*62}:inner?spread(130):rim(k)
    return {k:flat?flatDecor(kind):kind,...at,z,c:blend(look.pattern,k%3?look.accent:look.good,.35+random()*.3)}
  }):[]
  const field:Field={fw,fh,start,home,shelves,rocks,pools,decor},own=ownMap(spec,0)
  return own?ownField(field,own):field
}
