import {arenaHeroes} from '../catalog'
import type {ArenaState,Hero,Point,Unit,ArenaSpec} from '../types'
import {arenaBases,VISION} from '../world'
import {HZ} from '../types'
import {crossings} from '../bridges'
import {bossRadius,bossName} from '../boss'
import {tunnelGates} from '../tunnels'
import {traceSight} from '../frostveil/vision'
import {avatar,crystal,dot,fort,halo,line,minor,obstacle,ring,shape,teams,themes,type Brush} from './art'

function road(c:Brush,path:Point[],color:string,w:number){
  line(c,color,w,...path.flatMap(v=>[v.x,v.y]))
}
function terrain(c:Brush,s:ArenaState){
  let seed=7859
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const p=themes[s.spec.theme]
  c.lineJoin='round';c.lineCap='round'
  const g=c.createLinearGradient(150,900,830,140)
  g.addColorStop(0,p[1]);g.addColorStop(.53,p[0]);g.addColorStop(1,p[1])
  c.fillStyle=g;c.fillRect(0,0,1000,1000)
  for(let i=0;i<1150;i++){
    const x=rand()*1000,y=rand()*1000,l=18+rand()*55
    shape(c,rand()<.5?'#0118290a':'#fdffd509',x,y,x+l,y-l*.55,x+l*.7,y+l*.2,x-l*.2,y+l*.6)
  }
  // The valleys stay level for navigation. Raised banks are artwork only.
  if(s.spec.theme==='forest'){
    c.save()
    for(let edge=0;edge<4;edge++){
      for(let n=0;n<7;n++){
        const x=42+n*151,y=37+16*Math.sin(n*3+edge)
        const w=54+21*Math.cos(n+edge)
        const rise=24+7*Math.sin(n*5)
        c.save()
        c.translate(x,y)
        dot(c,'#09223238',3,9,w+8,rise+4)
        dot(c,'#173a38',2,4,w,rise)
        dot(c,'#325744',0,-1,w,rise)
        dot(c,'#416d4e',-2,-5,w*.94,rise*.94)
        dot(c,'#54855b',-1,-10,w*.83,rise*.82)
        dot(c,'#84a96c',-5,-13,w*.69,rise*.68)
        dot(c,'#608e5a',-3,-11,w*.69,rise*.64)
        c.restore()
      }
      c.translate(1000,0);c.rotate(Math.PI/2)
    }
    c.restore()
  }
  for(let i=0;i<3900;i++){
    const x=rand()*1000,y=rand()*1000
    const a=rand()
    if(a<.5){
      line(c,p[7]+'75',1.3,x-3,y-3,x,y,x+1,y-4)
      if(a<.1)dot(c,rand()<.5?'#ffe692':'#fafbff',x+1,y-5,1.2)
    }else if(a>.9){
      dot(c,p[0]+'70',x,y,6,3)
      for(let j=0;j<5;j++){
        const xx=x+rand()*11-6, yy=y+rand()*5-2
        shape(c,p[6],xx-3,yy,xx+rand()*6-3,yy-6,xx+2,yy+1)
        if(j===2)dot(c,'#ffdf8f',xx,yy-5,1)
      }
    }else dot(c,p[0]+'80',x,y,1+rand()*3,1.5)
  }
  for(const t of s.terrain){
    halo(c,p[0]+'ce',52,t.x,t.y)
    for(let i=0;i<8;i++){
      const x=t.x+rand()*42-21,y=t.y+rand()*34-17
      dot(c,p[5],x,y,4,2);shape(c,p[6],x-4,y,x-2,y-6,x+3,y-3,x+3,y)
      shape(c,p[7],x-4,y,x-2,y-6,x,y-2)
    }
  }
  const river=Array.from({length:41},(_,i)=>({x:i*25,y:i*25+Math.sin(i*Math.PI/4)*9}))
  road(c,river,p[2],70);road(c,river,p[7],65);road(c,river,p[9],62);road(c,river,p[8],56)
  for(let i=0;i<400;i++){
    const x=rand()*1000,y=x+(rand()-.5)*59+Math.sin(x*Math.PI/100)*8,b=rand()*16+1
    line(c,p[9]+'66',rand()*1.7+.2,x,y,x+b,y+b*.95)
  }
  for(const w of [63,56,50,46])for(const path of s.paths)road(c,path,w===63?p[2]+'99':w===56?p[7]+'99':w===50?p[2]:p[3],w)
  for(const v of s.paths){
    for(let i=1;i<v.length;i++){
      const a=v[i-1],b=v[i]
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
      c.save();c.translate(a.x,a.y);c.rotate(Math.atan2(dy,dx))
      for(let j=0;j<d;j+=14){
        for(const side of [-1,0,1]){
          const x=j+rand()*3,y=side*14
          if(rand()<.15)continue
          const jitter=rand()*4
          shape(c,p[2]+'66',x,y-5,x+10,y-5,x+14,y+4-jitter,x+2,y+6)
          shape(c,rand()>.4?'#ffffff27':'#ffffff17',x,y-6,x+10,y-6,x+12,y+2-jitter,x+2,y+4)
        }
      }
      c.restore()
    }
  }
  for(const [idx,b] of arenaBases(s.spec).entries()){
    c.save();c.translate(b.x,b.y)
    dot(c,p[2],0,0,75);ring(c,p[7],2,0,0,73)
    for(let i=0;i<16;i++){
      c.rotate(Math.PI/8);shape(c,p[3],47,-8,66,-12,66,12,47,8)
      shape(c,'#ffffff44',47,-8,66,-12,66,-9,47,-5)
      crystal(c,teams[idx],56,0,2)
    }
    ring(c,teams[idx],1.5,0,0,44)
    dot(c,p[4],0,0,39);ring(c,p[3],2.5,0,0,35)
    c.restore()
  }
  for(let i=0;i<1000;i+=19){
    for(const t of [{x:i,y:4},{x:i,y:1002},{x:-5,y:i},{x:1002,y:i}]){
      obstacle(c,{...t,kind:rand()<.6?'tree':'rock'},s.spec.theme)
    }
  }
  // In online matches a tree can be removed between any two frames. Never
  // bake it into the immutable ground texture or repaint the whole map.
  for(const t of s.terrain)if(!s.advanced||t.kind!=='tree')obstacle(c,t,s.spec.theme)
}

function badge(c:Brush,p:Point,y:number,text:string,color:string){
  c.save();c.translate(p.x,p.y+y);c.scale(1,1.18)
  c.font='bold 8px sans-serif';c.textAlign='center'
  const w=c.measureText(text).width/2+4
  c.fillStyle='#091527e8';c.fillRect(-w,-8,w*2,12)
  c.fillStyle=color;c.fillText(text,0,1)
  c.restore()
}
function crown(c:Brush,x:number,y:number,size:number,awake:boolean){
  c.save();c.translate(x,y);c.scale(size,size)
  dot(c,'#241736',0,0,15);ring(c,awake?'#ffdf82':'#9789a6',1.5,0,0,15)
  shape(c,awake?'#ffdf82':'#ad9eba',-8,6,-10,-5,-4,0,0,-8,4,0,10,-5,8,6)
  crystal(c,'#b056cf',0,1,2)
  c.restore()
}
function worldMarkers(c:Brush,s:ArenaState,mini:boolean){
  if(!s.advanced)return
  const left=(tick:number)=>Math.ceil((tick-s.tick)/HZ)+'s'
  const boss=s.advanced.boss
  if(boss){
    const active=boss.spawnAt<=s.tick
    const up=!mini&&active&&s.units.some(u=>u.id===boss.unitId&&u.hp>0)
    if(!up)crown(c,boss.x,boss.y,mini?2.35:1,active)
    if(!mini)badge(c,boss,up?-82:-26,active?bossName(s.spec):bossName(s.spec)+' · '+left(boss.spawnAt),'#ffe394')
  }
  for(const gate of tunnelGates(s.spec)){
    dot(c,'#240d47',gate.x,gate.y,mini?28:18)
    ring(c,'#dbacff',mini?6:2,gate.x,gate.y,mini?28:18)
    crystal(c,'#b16bff',gate.x,gate.y,mini?13:7)
    if(!mini)badge(c,gate,-24,'Passage','#efceff')
  }
  if(!s.spec.art?.bridges)return
  for(const [i,t] of crossings(s.paths).entries()){
    if(t<0)continue
    const repair=s.advanced.spans?.[i]??0
    const broken=repair>s.tick
    if(mini){
      if(broken){
        dot(c,'#ff935e',t,t,29)
        line(c,'#341f33',7,t-12,t-12,t+12,t+12)
        line(c,'#341f33',7,t-12,t+12,t+12,t-12)
      }
      continue
    }
    c.save();c.translate(t,t);c.rotate(-Math.PI/4)
    c.fillStyle='#301f2f';c.fillRect(-30,-20,60,40)
    for(let x=-28;x<28;x+=7){
      c.fillStyle=x%2?'#99755c':'#b59573'
      c.fillRect(x,-18,6,36)
    }
    for(const y of [-18,18])line(c,'#e6c391',2,-30,y,30,y)
    if(broken){
      c.fillStyle=themes[s.spec.theme][8];c.fillRect(-15,-21,30,42)
      for(const sign of [-1,1]){
        line(c,'#ff914a',2,15*sign,-21,14*sign,-7,18*sign,3,15*sign,20)
        line(c,'#fff8e4be',1.5,7*sign,-13,7*sign,3)
      }
    }
    c.restore()
    if(broken)badge(c,{x:t,y:t},-42,'Slow ford · '+left(repair),'#ffb87d')
  }
}

function warnings(c:Brush,s:ArenaState){
  const zone=(p:Point,team:number,r:number,start:number,end:number)=>{
    const tint=team===2?'#ff763b':teams[team]
    dot(c,tint+'39',p.x,p.y,r)
    ring(c,tint,1.7,p.x,p.y,r)
    ring(c,'#fff1dd',1,p.x,p.y,r*clamp((s.tick-start)/Math.max(1,end-start),0,1))
  }
  for(const b of s.advanced?.bursts??[])zone(b,b.team,b.radius,b.start,b.until)
  for(const u of s.units){
    const w=u.windup
    if(!w)continue
    if(u.boss)zone(w.aim,2,bossRadius,w.start,w.until)
    else if(w.chop||w.kind!=='attack'){
      line(c,w.chop?'#edffa9':teams[u.team],1.4,u.x,u.y,w.aim.x,w.aim.y)
      ring(c,'#fff5bf',1,w.aim.x,w.aim.y,10)
    }
  }
}
export function drawArenaMap(c:Brush,s:ArenaState,selected?:number){
  const k=c.canvas.width/1000,p=themes[s.spec.theme]
  c.save();c.scale(k,c.canvas.height/1000)
  c.fillStyle=p[0];c.fillRect(0,0,1000,1000)
  c.lineJoin='round';line(c,p[8],65,0,0,1000,1000)
  for(const path of s.paths)road(c,path,p[3],48)
  for(const t of s.terrain){
    if(t.kind==='shop')crystal(c,'#ffc95a',t.x,t.y,20)
    else dot(c,t.kind==='rock'?'#607587':t.kind==='camp'?'#db9045':p[6],t.x,t.y,16)
  }
  worldMarkers(c,s,true)
  for(const u of s.units)if(u.hp>0&&!u.boss){
    const r=({hero:27,creep:10,tower:23,core:37,neutral:15})[u.kind]
    dot(c,'#081727',u.x,u.y,r+4);dot(c,teams[u.team],u.x,u.y,r)
    if(u.kind==='hero')dot(c,'#fff',u.x,u.y,11)
    if(u.id===selected)ring(c,'#e0ff78',10,u.x,u.y,40)
  }
  c.restore()
}
function label(c:Brush,u:Unit,own:boolean,h?:Hero,crowded=false){
  if(!own&&u.kind==='creep'&&u.hp===u.maxHp)return
  if(crowded&&u.hp===u.maxHp)return
  const w=crowded?21:h?53:u.kind==='creep'?18:42
  const y=h?-43:u.kind==='core'||u.kind==='tower'?-62:u.boss?-53:u.kind==='neutral'?-34:-23
  c.fillStyle='#061124';c.fillRect(-w/2-1,y-1,w+2,6)
  c.fillStyle=own?'#c9ff4c':teams[u.team];c.fillRect(-w/2,y,w*u.hp/u.maxHp,4)
  if(h&&!crowded){
    c.fillStyle='#123';c.fillRect(-w/2,y+4,w,2)
    c.fillStyle='#58a3ff';c.fillRect(-w/2,y+4,w*u.mana/u.maxMana,2)
    c.font='bold 8px sans-serif';c.textAlign='center';c.lineWidth=2.3;c.strokeStyle='#05132e'
    c.strokeText(h.name,0,y-3,75);c.fillStyle='#fff';c.fillText(h.name,0,y-3,75)
    dot(c,'#061224',-w/2-4,y+2,6)
    c.fillStyle='#ffe5a3';c.fillText(''+u.level,-w/2-4,y+5)
    if(own)shape(c,'#d1ff57',-5,y-18,5,y-18,0,y-12)
  }
}
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n))

export class Camera {
  x=500;y=500;w=0;h=0;zoom=1;tilt=.76;follow=true;mark?:Point&{when:number};aim?:Point
  constructor(public canvas:HTMLCanvasElement){}
  size(){
    const {clientWidth:w,clientHeight:h}=this.canvas
    if(!w||!h)return false
    const ratio=Math.min(2,window.devicePixelRatio||1)
    const width=Math.round(w*ratio),height=Math.round(h*ratio)
    if(width!==this.canvas.width||height!==this.canvas.height){this.canvas.width=width;this.canvas.height=height}
    const scale=clamp(Math.min(w/570,h/290),1.05,4)*this.zoom
    this.w=Math.min(1000,w/scale);this.h=Math.min(1000,h/scale/this.tilt)
    return true
  }
  focus(p:Point,follow=false){
    this.follow=follow
    this.x=clamp(p.x,this.w/2,1000-this.w/2);this.y=clamp(p.y,this.h/2,1000-this.h/2)
  }
  world(nx:number,ny:number){
    return {x:Math.round(this.x+(nx-.5)*this.w),y:Math.round(this.y+(ny-.5)*this.h)}
  }
  adjust(scale:number){this.zoom=clamp(this.zoom*scale,.66,1.85)}
}
function texture(n:number){
  const layer=document.createElement('canvas')
  layer.width=layer.height=n
  return layer.getContext('2d')!
}
export function arenaPainter(spec:ArenaSpec,cam:Camera,radar:HTMLCanvasElement){
  const ctx=cam.canvas.getContext('2d')!,map=radar.getContext('2d')!
  const land=texture(1900),mist=texture(420)
  const heroes=new Map(arenaHeroes(spec).map(h=>[h.id,h]))
  const last=new Map<number,Point>()
  let started=false,updated=-1
  return function paint(s:ArenaState,seat:number|null,cast:number|undefined,now:number,localPose?:Point){
    if(!cam.size())return
    const me=s.units.find(u=>u.id===seat)
    if(!started){
      land.scale(1.9,1.9);terrain(land,s);started=true
      if(!me)cam.follow=false
    }
    if(cam.follow&&me)cam.focus(localPose??me,true)
    else cam.focus(cam)
    const {x,y,w,h,canvas}=cam,l=x-w/2,top=y-h/2
    const time=now/1000
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,-l*canvas.width/w,-top*canvas.height/h)
    ctx.drawImage(land.canvas,0,0,1000,1000)
    if(s.advanced){
      worldMarkers(ctx,s,false)
      for(const t of s.terrain)if(t.kind==='tree'&&t.x>=l-24&&t.x<=l+w+24&&t.y>=top-10&&t.y<=top+h+55)
        obstacle(ctx,t,s.spec.theme)
    }
    if(me&&spec.fog&&s.winner===null){
      if(updated!==s.tick){
        mist.setTransform(.42,0,0,.42,0,0)
        mist.globalCompositeOperation='source-over'
        mist.clearRect(0,0,1000,1000)
        mist.fillStyle='#090f29bd';mist.fillRect(0,0,1000,1000)
        mist.globalCompositeOperation='destination-out'
        for(const u of s.units)if(u.team===me.team&&u.hp>0){
          if(s.advanced){
            mist.beginPath();traceSight(mist,s,u);mist.fillStyle='#000';mist.fill()
            continue
          }
          const edge=mist.createRadialGradient(u.x,u.y,VISION*.74,u.x,u.y,VISION*1.08)
          edge.addColorStop(0,'#000');edge.addColorStop(1,'#0000')
          mist.fillStyle=edge;mist.fillRect(u.x-VISION*1.1,u.y-VISION*1.1,VISION*2.2,VISION*2.2)
        }
      }
      ctx.drawImage(mist.canvas,0,0,1000,1000)
    }
    if(s.advanced)warnings(ctx,s)
    for(let j=0;j<24;j++){
      const dx=x+w*.48*Math.cos(j*12.77+time*.055)
      const dy=y+h*.48*Math.sin(j*1.18+time*.087)
      dot(ctx,j%2?'#fcff9f95':'#ffffff5a',dx,dy,.65+Math.sin(time+j)*.23)
    }
    if(me&&me.hp>0){
      const action=cast===undefined?undefined:heroes.get(me.hero)?.abilities[cast]
      if(action){
        dot(ctx,'#50ddff19',me.x,me.y,action.range)
        ring(ctx,'#7becffea',1.15,me.x,me.y,action.range)
        if(cam.aim)ring(ctx,'#fff6b2',1,cam.aim.x,cam.aim.y,action.radius||10)
      }
      if(me.goal){
        ctx.setLineDash([3,4]);line(ctx,'#d1ff7baa',1,me.x,me.y,me.goal.x,me.goal.y);ctx.setLineDash([])
      }
    }
    if(cam.mark&&now-cam.mark.when<700){
      const age=(now-cam.mark.when)/700
      ring(ctx,'#d8ff88',1.6,cam.mark.x,cam.mark.y,17-11*age)
      dot(ctx,'#fff',cam.mark.x,cam.mark.y,2)
    }
    const visible=s.units.filter(u=>u.hp>0&&u.x>=l-50&&u.x<=l+w+50&&u.y>=top-20&&u.y<=top+h+100)
      .sort((a,b)=>a===me?1:b===me?-1:a.y-b.y)
    const heroLabels=visible.filter(u=>u.kind==='hero')
    const recent=new Set<number>()
    for(const u of visible){
      recent.add(u.id)
      const pos=last.get(u.id)??{x:u.x,y:u.y}
      const target=me===u&&localPose?localPose:u
      const moving=Math.hypot(target.x-pos.x,target.y-pos.y)
      const factor=target!==u||moving>35?1:.34
      pos.x+=(target.x-pos.x)*factor;pos.y+=(target.y-pos.y)*factor
      last.set(u.id,pos)
      const h=heroes.get(u.hero)
      ctx.save();ctx.translate(pos.x,pos.y);ctx.scale(1,1/cam.tilt)
      shape(ctx,'#0a112637',-u.radius,0,u.radius,-2,13+u.radius*1.4,4,10,9)
      dot(ctx,'#09162873',1,1,u.radius+6,(u.radius+6)*.47)
      if(me===u||u.id===me?.target){
        const a=me===u?'#d6ff77':'#ff737c'
        halo(ctx,a+'96',32,0,-6)
        ring(ctx,a,1.75,0,0,u.radius+8,(u.radius+8)*.57)
      }
      ctx.save()
      if(h)avatar(ctx,h,time,moving>.6)
      else if(u.kind==='tower'||u.kind==='core')fort(ctx,u,time)
      else if(u.boss){
        ctx.scale(1.55,1.55);minor(ctx,u,time)
      }
      else minor(ctx,u,time)
      ctx.restore()
      if(u.shield)ring(ctx,'#6fdbff',1.2,0,-14,20)
      if(u.poison||u.stun||u.slow)ring(ctx,u.stun?'#ffd64d':u.poison?'#a4f06d':'#94d3ff',2,0,-32,10,4)
      const crowded=!!h&&u!==me&&heroLabels.some(v=>v!==u&&Math.abs(u.x-v.x)<57&&Math.abs(u.y-v.y)<59)
      label(ctx,u,u===me,h,crowded);ctx.restore()
    }
    for(const id of last.keys())if(!recent.has(id))last.delete(id)
    for(const p of s.projectiles){halo(ctx,teams[p.team],8,p.x,p.y-10);dot(ctx,'white',p.x,p.y-10,2.6)}
    for(const e of s.effects){
      const a=e.kind==='mend'?'#87ff95':e.kind==='level'?'#ffe783':teams[e.team]
      if(e.kind==='attack'||e.kind==='bolt'||e.kind==='drain')line(ctx,a,1.7,e.x,e.y-14,e.from.x,e.from.y-14)
      else{
        dot(ctx,a+'3a',e.x,e.y,e.radius||10);ring(ctx,a,1.4,e.x,e.y,e.radius||10)
        halo(ctx,a+'ab',19,e.x,e.y)
      }
    }
    drawArenaMap(map,s,seat??undefined)
    const scale=radar.width/1000
    map.lineWidth=2.5;map.strokeStyle='#fff';map.strokeRect(l*scale,top*scale,w*scale,h*scale)
    updated=s.tick
  }
}
