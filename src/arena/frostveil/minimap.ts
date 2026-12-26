import type {ArenaState,Point} from '../types'
import {homeBase} from '../world'
import {localSight,traceSight} from './vision'
import {sigils,tau} from './terrainGround'
import {biomes,crossings} from './biomes'
import {tunnelGates} from '../tunnels'

type Brush=CanvasRenderingContext2D
const gold='#ffcd66',outline='#071325'
const cache=new WeakMap<HTMLCanvasElement,ReturnType<typeof landscape>>()

function icon(c:Brush,p:Point,r:number,sides:number,color:string,border:string,width:number){
  c.beginPath()
  if(!sides)c.arc(p.x,p.y,r,0,tau)
  else{
    for(let i=0;i<sides;i++){
      const a=i*tau/sides-Math.PI/2
      c.lineTo(p.x+r*Math.cos(a),p.y+r*Math.sin(a))
    }
    c.closePath()
  }
  c.fillStyle=color;c.fill()
  if(width){c.lineWidth=width;c.strokeStyle=border;c.stroke()}
}

function landscape(view:ArenaState){
  const base=document.createElement('canvas')
  base.width=base.height=440
  const c=base.getContext('2d')!
  c.scale(.44,.44)
  c.lineCap=c.lineJoin='round'
  const theme=view.spec.theme,b=biomes[theme]
  const bg=c.createLinearGradient(0,1000,1000,0)
  bg.addColorStop(0,b.soil[0]);bg.addColorStop(.5,b.soil[1]);bg.addColorStop(1,b.soil[2])
  c.fillStyle=bg;c.fillRect(0,0,1000,1000)
  if(theme==='desert'){c.fillStyle='#160d2855';c.fillRect(0,0,1000,1000)}
  c.beginPath();c.moveTo(0,0);c.lineTo(1000,1000)
  c.lineWidth=66;c.strokeStyle=b.spray;c.stroke()
  c.lineWidth=53;c.strokeStyle=b.water[2];c.stroke()
  for(const path of view.paths){
    c.beginPath();c.moveTo(path[0].x,path[0].y)
    for(const p of path)c.lineTo(p.x,p.y)
    c.lineWidth=67;c.strokeStyle='#14263d';c.stroke()
    c.lineWidth=52;c.strokeStyle=b.road[1];c.stroke()
    c.lineWidth=25;c.strokeStyle=b.road[2];c.stroke()
    if(theme!=='ice'){
      c.lineWidth=16;c.strokeStyle=b.bank[2]+'88';c.stroke()
    }
  }
  for(let i=0;i<2;i++)icon(c,homeBase(view,i),77,8,i?'#753a4e':'#22676b',sigils[i],6)
  if(crossings(view.paths).includes(500))icon(c,{x:500,y:500},44,8,b.road[0],b.spray,6)
  for(const t of view.terrain){
    if(t.kind==='rock')icon(c,t,17,5,b.rock[1],b.rock[0],5)
    if(t.kind==='tree')icon(c,t,19,3,b.abyss,b.plants[0],4)
    if(t.kind==='camp')icon(c,t,17,0,'#30263a','#c39c65',5)
  }
  return {base,terrain:view.terrain,paths:view.paths,theme}
}

/** Render only the team-filtered snapshot. The cached background never contains units. */
export function drawMap(canvas:HTMLCanvasElement,view:ArenaState,center:Point,width:number,height:number,seat:number|null=0):void{
  if(canvas.width!==440||canvas.height!==440)canvas.width=canvas.height=440
  const c=canvas.getContext('2d')
  if(!c)return
  let cached=cache.get(canvas)
  if(!cached||cached.terrain!==view.terrain||cached.paths!==view.paths||cached.theme!==view.spec.theme){
    cached=landscape(view)
    cache.set(canvas,cached)
  }
  c.save()
  c.setTransform(.44,0,0,.44,0,0)
  c.lineJoin='round'
  c.drawImage(cached.base,0,0,1000,1000)
  const me=seat===null?undefined:view.units.find(u=>u.id===seat)
  if(view.spec.fog&&view.winner===null&&me){
    c.fillStyle='#02091778';c.fillRect(0,0,1000,1000)
    c.save()
    if(view.advanced&&typeof Path2D!=='undefined'&&typeof Path2D.prototype.addPath==='function'){
      const union=new Path2D()
      for(const u of view.units)if(u.team===me.team&&u.hp>0)union.addPath(localSight(view,u),{e:u.x,f:u.y})
      c.clip(union)
    }else{
      c.beginPath()
      for(const u of view.units)if(u.team===me.team&&u.hp>0)traceSight(c,view,u)
      c.clip()
    }
    c.drawImage(cached.base,0,0,1000,1000)
    c.restore()
  }
  for(const t of view.terrain)if(t.kind==='shop'){
    icon(c,t,34,4,gold,outline,7)
    icon(c,t,15,4,'#83552c',gold,0)
  }
  if(view.advanced)for(const t of tunnelGates(view.spec)){
    icon(c,t,33,6,'#eaadff',outline,6)
    icon(c,t,22,0,'#5a3085','#ffffff',4)
    icon(c,t,10,0,'#eddcff',outline,0)
  }
  for(const [lane,t] of crossings(view.paths).entries()){
    if(t<0||(view.advanced?.spans?.[lane]??0)<=view.tick)continue
    icon(c,{x:t,y:t},29,4,'#ff8c53',outline,5)
    c.strokeStyle=outline;c.lineWidth=6
    c.beginPath();c.moveTo(t-9,t-9);c.lineTo(t+9,t+9);c.moveTo(t-9,t+9);c.lineTo(t+9,t-9);c.stroke()
  }
  const x=Math.max(4,center.x-width/2),y=Math.max(4,center.y-height/2)
  const w=Math.min(996,center.x+width/2)-x,h=Math.min(996,center.y+height/2)-y
  c.fillStyle='#e7faff11';c.fillRect(x,y,w,h)
  c.lineWidth=9;c.strokeStyle='#00102b80';c.strokeRect(x,y,w,h)
  c.lineWidth=5;c.strokeStyle='#f5fdffdb';c.strokeRect(x,y,w,h)
  for(const u of view.units){
    if(u.hp<=0)continue
    const ink=sigils[u.team]??gold
    if(u.kind==='creep')icon(c,u,8,0,ink,outline,2)
    if(u.kind==='neutral'&&!u.boss)icon(c,u,15,3,gold,outline,4)
    if(u.kind==='tower'||u.kind==='core'){
      const core=u.kind==='core'
      icon(c,u,core?38:27,core?6:4,ink,outline,6)
      icon(c,u,core?19:12,core?6:4,outline,ink,0)
    }
  }
  const boss=view.advanced?.boss
  if(boss){
    const active=boss.spawnAt<=view.tick
    icon(c,boss,36,6,active?'#612879':'#332a40',active?gold:'#706789',6)
    c.strokeStyle=active?'#ffda7a':'#9e8ca3';c.lineWidth=6
    c.beginPath();c.moveTo(boss.x-14,boss.y+12)
    for(const [dx,dy] of [[-18,-10],[-7,-1],[0,-15],[7,-1],[18,-10],[14,12]])c.lineTo(boss.x+dx,boss.y+dy)
    c.closePath();c.stroke()
  }
  for(const u of view.units)if(u.kind==='hero'&&u.hp>0&&u.id!==seat)
    icon(c,u,21,0,sigils[u.team]??gold,outline,6)
  if(me&&me.hp>0){
    icon(c,me,31,0,'#ffffff',outline,6)
    icon(c,me,21,0,'#167b86',outline,0)
    icon(c,me,13,0,'#ffffff',outline,0)
  }
  c.restore()
}
