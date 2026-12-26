import type {Hero,Unit,Terrain,ArenaSpec} from '../types'

export type Brush=CanvasRenderingContext2D
export const teams=['#46e9ff','#ff5975','#ffbc55']
export const themes={
  forest:['#1f4742','#478263','#244e45','#79916a','#215f59','#264945','#448e67','#a3d268','#1e6885','#73dcc8'],
  desert:['#854d38','#d99657','#813f32','#edc37e','#826445','#59453b','#828546','#dcda75','#0a748f','#53e8d4'],
  ice:['#547ba0','#bbd8e0','#6b93ba','#f4ffff','#405d83','#487298','#7ccade','#dbffff','#287aba','#83e8ff'],
  volcanic:['#3c2537','#714441','#301d2a','#ae6b5b','#3c3339','#582330','#a73f31','#ff9c49','#a62325','#ffb446'],
  neon:['#16243d','#273762','#172449','#4967a5','#21254c','#40236d','#7249c0','#ee84fc','#146196','#00edff'],
}
export function shape(c:Brush,color:string,...xy:number[]){
  c.beginPath();c.moveTo(xy[0],xy[1]);for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);c.closePath()
  c.fillStyle=color;c.fill()
}
export function line(c:Brush,color:string,size:number,...xy:number[]){
  c.beginPath();c.moveTo(xy[0],xy[1]);for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1])
  c.strokeStyle=color;c.lineWidth=size;c.stroke()
}
export function dot(c:Brush,color:string,x:number,y:number,r:number,ry=r){
  c.beginPath();c.ellipse(x,y,r,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill()
}
export function ring(c:Brush,color:string,width:number,x:number,y:number,r:number,ry=r){
  c.beginPath();c.ellipse(x,y,r,ry,0,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=width;c.stroke()
}
export function halo(c:Brush,color:string,r:number,x=0,y=0){
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00')
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)
}
export function crystal(c:Brush,color:string,x:number,y:number,r:number){
  shape(c,color,x-r,y,x,y-r*1.55,x+r,y,x,y+r*1.55)
  shape(c,'#17153988',x,y-r*1.55,x+r,y,x,y+r*1.55)
  shape(c,'#ffffffb8',x-r,y,x,y-r*1.55,x,y-r*.2)
  shape(c,'#ffffff40',x,y-r*.2,x+r,y,x,y+r*1.55)
}
const dark='#172334',gold='#ffd588',white='#fbfcff'
export function mask(c:Brush,h:Hero,stamp=0){
  const accent=h.color,role=h.role
  c.save()
  c.lineJoin='round'
  // Distinctive crown styles identify the five roles at action scale.
  shape(c,dark,-11,-2,-7,-10,0,-13,7,-10,11,-2,8,7,0,12,-8,7)
  shape(c,accent,-10,-2,-6,-9,0,-12,6,-9,10,-2,7,5,0,10,-7,5)
  shape(c,'#ffffff87',-10,-2,-6,-9,0,-12,3,-10,-5,-6,-7,0)
  shape(c,'#09173e66',3,-10,10,-2,7,5,0,10,0,-2)
  shape(c,dark,-8,0,-4,-3,0,-1,4,-3,8,0,5,6,0,9,-5,6)
  for(const side of [-1,1]){
    c.save();c.scale(side,1)
    if(role==='warden'){
      shape(c,gold,6,-4,15,-12,12,0,8,5)
      shape(c,'#b66439',8,0,15,-12,12,0,8,5)
      shape(c,accent,0,1,6,-4,11,-3,9,0)
    } else if(role==='assassin'){
      shape(c,accent,4,-4,12,-14,10,3,7,5)
      shape(c,dark,7,-5,11,-11,8,0)
      shape(c,accent,1,6,9,2,5,8,0,11)
    } else if(role==='ranger'){
      shape(c,gold,7,1,16,-6,12,1,8,4)
      shape(c,accent,1,-7,12,-13,9,-6,5,-4)
      shape(c,'#f3ffb6',2,-6,11,-11,6,-6)
    } else if(role==='support'){
      shape(c,white,6,-1,15,-8,13,-2,10,2,14,0,10,5,7,4)
      shape(c,gold,4,-4,10,-9,8,-2,0,1)
    } else {
      shape(c,accent,0,-15,7,-6,15,-1,9,1,0,-3)
      shape(c,gold,0,-3,9,1,15,-1,9,-2,0,-5)
    }
    shape(c,white,1,2,6,0,5,3,2,4)
    c.restore()
  }
  if(stamp%3===0)crystal(c,gold,0,-6,2.5)
  else if(stamp%3===1)shape(c,gold,-4,-9,0,-16,4,-9,0,-3)
  else {for(const x of [-3,0,3])crystal(c,white,x,-7+Math.abs(x)*.4,1.4)}
  c.restore()
}
export function signature(h:Hero){return Array.from(h.id).reduce((n,l)=>n+l.charCodeAt(0),0)}
export function avatar(c:Brush,h:Hero,t:number,moving:boolean){
  const bob=Math.sin(t*(moving?14:3))*(moving?1.5:.6)
  const a=h.color
  shape(c,dark,-8,-18,6,-18,16,0,0,-4,-15,1)
  shape(c,a,-7,-17,6,-17,14,-2,1,-5,-13,-1)
  for(const i of [-1,1]){
    const y=moving?i*bob:0
    dot(c,dark,5*i,y-3,4,3);dot(c,'#475377',5*i,y-4,3,1.7)
  }
  c.translate(0,bob)
  shape(c,dark,-9,-15,-4,-21,5,-21,9,-15,6,-5,0,-3,-6,-5)
  shape(c,a,-8,-16,0,-20,8,-16,5,-8,0,-6,-5,-8)
  shape(c,'#17233466',0,-20,8,-16,5,-8,0,-6)
  line(c,gold,1.4,-6,-9,0,-7,6,-9)
  crystal(c,white,0,-12,2)
  if(h.role==='mage'||h.role==='support'){
    line(c,gold,2,13,-3,16,-26)
    halo(c,a,9,16,-27);crystal(c,a,16,-27,4.6)
  } else if (h.role==='ranger'){
    line(c,gold,2,12,-25,18,-14,12,-3);line(c,white,.7,12,-25,12,-3)
  } else {
    shape(c,dark,10,-13,18,-31,21,-26,15,-11)
    shape(c,white,11,-14,18,-29,19,-25,14,-13)
    shape(c,a,12,-14,19,-25,14,-13)
    line(c,gold,2.5,9,-15,17,-12)
    if(h.role==='warden'){shape(c,gold,-16,-17,-5,-18,-6,-10,-11,-5,-16,-10)
      shape(c,a,-15,-16,-6,-17,-7,-11,-11,-7,-15,-11)}
  }
  for(const i of [-1,1]){
    dot(c,dark,i*11,-13,4);dot(c,gold,i*11,-14,3.3);dot(c,a,i*11,-15,2.5)
  }
  c.translate(0,-23);c.scale(.83,.83);mask(c,h,signature(h))
}
export function fort(c:Brush,u:Unit,time:number){
  const a=teams[u.team],core=u.kind==='core'
  if(core)c.scale(1.38,1.38)
  for(let i=0;i<3;i++){
    const y=-i*4,r=20-i*3
    dot(c,dark,0,y,r,r*.52);dot(c,i===1?a:'#5b6883',0,y-2,r,r*.51)
    dot(c,dark,0,y-2,r-3,r*.47-1)
  }
  if(!core){
    shape(c,'#374261',-12,-11,-8,-29,8,-29,12,-11,0,-5)
    shape(c,'#8398b1',-12,-11,-8,-29,0,-30,0,-5)
    shape(c,a,-3,-27,3,-27,0,-10)
    c.translate(0,-15)
  }
  for(const i of [-1,1]){
    c.save();c.scale(i,1)
    shape(c,dark,4,-7,13,-14,15,-30,21,-33,20,-12,7,-5)
    shape(c,'#8a9cb4',4,-9,12,-17,15,-31,19,-32,17,-14,7,-7)
    shape(c,gold,13,-19,15,-31,21,-34,17,-22)
    c.restore()
  }
  const top=-26+Math.sin(time*2+u.id)*2
  halo(c,a+'bb',29,0,top)
  crystal(c,a,0,top,core?11:8)
  crystal(c,white,0,top,3)
  for(const v of [-1,1])crystal(c,a,v*12,-10,2.4)
}
export function minor(c:Brush,u:Unit,t:number){
  const neutral=u.kind==='neutral',a=teams[u.team],r=neutral?1.28:.82
  c.scale(r,r)
  c.translate(0,Math.sin(t*7+u.id)*.8)
  shape(c,dark,-9,0,-5,-13,5,-13,9,0,0,-2)
  shape(c,a,-7,-2,-4,-11,4,-11,7,-2,0,-4)
  if(neutral){
    shape(c,'#da6443',-13,-17,-8,-9,8,-9,13,-17,11,-5,-11,-5)
    shape(c,gold,-11,-12,-16,-21,-4,-14,4,-14,16,-21,11,-12)
  }else if(u.range>50){line(c,gold,1.5,9,-19,9,-2);crystal(c,a,9,-19,3)}
  else {line(c,white,2,8,-6,13,-16);line(c,gold,2,7,-11,12,-9)}
  dot(c,dark,0,-13,8,7.5);dot(c,a,0,-15,7,5)
  shape(c,'#26243b',-7,-14,7,-14,6,-9,-6,-9)
  for(const i of [-1,1])dot(c,white,i*3,-12,1.3)
  shape(c,gold,0,-21,2,-15,0,-12,-2,-15)
}
export function obstacle(c:Brush,u:Terrain,theme:ArenaSpec['theme']){
  const p=themes[theme]
  c.save();c.translate(u.x,u.y)
  dot(c,'#05173055',2,1,17,8)
  if(u.kind==='tree'){
    const r=.82+Math.sin(u.x*52)*.14
    c.scale(r,r)
    line(c,'#4a3835',7,0,1,0,-15)
    for(let i=0;i<3;i++){
      const y=-6-i*10,w=21-i*4
      shape(c,p[5],-w,y,0,y-24,w,y,0,y+6)
      shape(c,p[6],-w,y+1,0,y-24,7,y-4,0,y+3)
      shape(c,p[7],-w,y+1,0,y-24,-4,y-7)
      shape(c,'#1223443a',0,y-24,w,y,5,y-2)
    }
  }else if(u.kind==='rock'){
    shape(c,'#394051',-16,0,-12,-14,-4,-19,9,-16,15,-1,5,6,-7,6)
    shape(c,'#738597',-16,0,-12,-14,3,-10,8,1,-7,6)
    shape(c,'#b1c7c7',-12,-14,-4,-19,9,-16,3,-10)
    if(theme==='ice'||theme==='neon')crystal(c,p[7],6,-19,6)
  }else if(u.kind==='shop'){
    shape(c,'#764239',-12,1,-12,-22,13,-22,13,0,1,4)
    shape(c,'#ed9734',-18,-18,-9,-31,9,-31,18,-18,1,-14)
    for(const x of [-10,0,10])line(c,white,3,x*.6,-31,x,-17)
    ring(c,gold,2,0,-7,5);crystal(c,gold,0,-7,2)
  }else{
    dot(c,'#924b39',0,0,11,4);halo(c,'#ff873a',16,0,-6)
    shape(c,'#f8532a',-6,-2,0,-18,1,-8,6,-14,6,0,0,2)
    crystal(c,gold,0,-6,3)
  }
  c.restore()
}
