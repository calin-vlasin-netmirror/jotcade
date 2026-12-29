import type {ArenaSpec,ArenaState,Point} from '../types'
import {arenaBases} from '../world'
import {biomes,crossings,type Biome} from './biomes'

export const sigils=['#50e6dd','#ff685c']
export const tau=Math.PI*2
export function terrainRandom(seed:number){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}

type Brush=CanvasRenderingContext2D
type Rand=()=>number
function dot(c:Brush,x:number,z:number,r:number,hue:string,ry=r){
  c.beginPath();c.ellipse(x,z,r,ry,0,0,tau);c.fillStyle=hue;c.fill()
}
function line(c:Brush,hue:string,w:number,...v:number[]){
  c.beginPath();c.moveTo(v[0],v[1])
  for(let i=2;i<v.length;i+=2)c.lineTo(v[i],v[i+1])
  c.lineWidth=w;c.strokeStyle=hue;c.stroke()
}
function polygon(c:Brush,hue:string,...v:number[]){
  c.beginPath();c.moveTo(v[0],v[1])
  for(let i=2;i<v.length;i+=2)c.lineTo(v[i],v[i+1])
  c.closePath();c.fillStyle=hue;c.fill()
}
function ring(c:Brush,x:number,z:number,r:number,w:number,color:string,from=0,to=tau){
  c.beginPath();c.arc(x,z,r,from,to);c.strokeStyle=color;c.lineWidth=w;c.stroke()
}
export function light(c:Brush,x:number,z:number,r:number,color:string){
  const g=c.createRadialGradient(x,z,0,x,z,r)
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00')
  c.fillStyle=g;c.fillRect(x-r,z-r,r*2,r*2)
}
export function shadow(c:Brush,x:number,z:number,r:number,height=r){
  c.save();c.translate(x,z);c.rotate(-0.58);c.scale(1,1+height/(r*2))
  light(c,0,-r*0.48,r*1.5,'#050d28c9')
  light(c,0,-r*0.18,r*1.05,'#030c1dc9')
  c.restore()
}

// One baked diffuse map. All paint coordinates follow the same 1,000-unit square as navigation.
function soil(c:Brush,rand:Rand,theme:ArenaSpec['theme'],fine:boolean){
  const b=biomes[theme]
  const g=c.createLinearGradient(0,1000,1000,0)
  g.addColorStop(0,b.soil[0]);g.addColorStop(.48,b.soil[1]);g.addColorStop(1,b.soil[2])
  c.fillStyle=g;c.fillRect(-12,-12,1024,1024)
  for(let k=0;k<470;k++){
    const x=rand()*1050-25,z=rand()*1050-25,r=30+rand()*107
    const a=rand()
    const patch=b.patches[a<.22?0:a<.42?1:a<.8?2:3]
    // The filmed tiers add real shadows, so the painted ones step back.
    light(c,x,z,r,fine&&a<.42?patch.slice(0,7)+(a<.22?'4d':'5c'):patch)
  }
  if(theme!=='ice'){
    detail(c,rand,theme,b,fine)
    return
  }
  // Broken facets, patchy rime and ground-cover tufts, all from a stable seed.
  for(let k=0;k<6700;k++){
    const x=rand()*1040-20,z=rand()*1040-20,w=1+rand()**2*16,h=w*(.24+rand()*.44)
    const ice=rand()<.52
    polygon(c,ice?'#9ab7d61b':'#091b3228',x-w,z,x-w*.4,z-h,x+w*.7,z-h*.65,x+w,z,x+w*.2,z+h)
    if(ice)line(c,'#a0cbee2e',.7,x-w*.88,z,x-w*.4,z-h,x+w*.44,z-h*.72)
  }
  for(let k=0;k<2600;k++){
    const x=rand()*1000,z=rand()*1000
    const shade=rand()<.35?'#79b5c258':'#0b1e3590'
    for(let j=0;j<4;j++){
      const dx=x+rand()*5,dz=z+rand()*3
      line(c,shade,.6+rand()*.7,dx,dz,dx+rand()*3-1,dz-.65-rand()*3)
    }
  }
}

function detail(c:Brush,rand:Rand,theme:ArenaSpec['theme'],b:Biome,fine:boolean){
  if(theme==='neon'){
    // Copper traces weave through the recessed deck panels.
    for(let x=-16;x<1024;x+=32)for(let y=-16;y<1024;y+=32){
      c.fillStyle=rand()<.5?'#49327b35':'#0a12283b'
      c.fillRect(x,y,31,31)
      line(c,'#9089ff57',.48,x+30,y+1,x+1,y+1,x+1,y+30)
      if(rand()>.24)continue
      const tint=b.crystals[Math.floor(rand()*3)]
      line(c,tint+'57',.9,x+22,y+21,x+19,y+21,x+10,y+12,x+10,y-5)
      dot(c,x+22,y+21,1.4,tint+'af')
    }
  }else if(theme==='forest'&&fine){
    // The turf itself is resolved in the ground shader. Paint only what grows
    // at a larger scale: mossy hollows, trodden earth, clover and leaf litter.
    for(let i=0;i<620;i++){
      const x=rand()*1040-20,y=rand()*1040-20,r=5+rand()**2*24
      light(c,x,y,r,rand()<.55?'#12301c66':rand()<.5?'#8b9a4445':'#5a472e4d')
    }
    for(let i=0;i<5200;i++){
      const x=rand()*1024-12,y=rand()*1024-12,r=.5+rand()*.75
      const hue=rand()<.62?'#2f5f2f':rand()<.6?'#7f9a3f':'#94683a'
      for(let j=0;j<3;j++)dot(c,x+rand()*4-2,y+rand()*3-1.5,r,hue+'8c',r*.72)
    }
  }else if(theme==='forest'){
    for(let i=0;i<3800;i++){
      const x=rand()*1020,y=rand()*1020,r=rand()*5+.6
      const hue=b.plants[i%3]
      dot(c,x,y,r+1,'#06181148',r*.52)
      for(let j=0;j<4;j++){
        const a=j*1.58+i
        polygon(c,hue+'7a',x,y,x+Math.cos(a+.6)*r,y+Math.sin(a+.6)*r,
          x+Math.cos(a)*r*1.68,y+Math.sin(a)*r*1.68)
      }
      if(i%13===0)dot(c,x,y,1.5,i%2?'#ffd362':'#fff2da')
    }
  }else if(theme==='desert'){
    // Sand ripples follow the prevailing wind.
    for(let i=0;i<670;i++){
      const x=rand()*1050-25,y=rand()*1030,w=rand()*39+8
      for(let j=0;j<4;j++){
        const z=y+4*j
        line(c,'#ffe19355',1,x-w,z+5,x-w*.4,z,x+w*.5,z+1,x+w,z-3)
        line(c,'#7b34242d',1.4,x-w,z+6,x-w*.4,z+1,x+w*.5,z+2,x+w,z-2)
      }
    }
  }else{
    for(let i=0;i<850;i++){
      let x=rand()*1024,y=rand()*1024
      const a=tau*rand()
      light(c,x,y,26,'#d1321560')
      for(let j=0;j<5;j++){
        const angle=a+rand()*2.2-1.1
        const tx=x+Math.cos(angle)*11,ty=y+Math.sin(angle)*11
        line(c,'#180f22e9',4-j*.55,x,y,tx,ty)
        line(c,i%6?'#cd432171':'#ffa13ac2',1.3-j*.24,x,y,tx,ty)
        x=tx;y=ty
      }
    }
  }
}

function river(c:Brush,rand:Rand,b:Biome){
  // Walking slows precisely where |x-z| < 40. The bright fractured banks mark the edges.
  c.save();c.rotate(Math.PI/4)
  const width=40/Math.SQRT2
  const g=c.createLinearGradient(0,-width,0,width)
  for(const [i,at] of [0,.1,.4,.58,.87,1].entries())g.addColorStop(at,b.water[i])
  for(const side of [-1,1]){
    const banks:number[]=[]
    for(let x=-20;x<1440;x+=4){
      const r=rand()*12+5
      banks.push(r)
      dot(c,x,side*(width+1),r,b.bank[0],r*.72)
    }
    for(const [i,r] of banks.entries()){
      const x=i*4-20
      dot(c,x,side*(width+1),r*.96,b.bank[1],r*.45)
    }
    for(const [i,r] of banks.entries())dot(c,i*4-20,side*width,r*.91,b.bank[2],r*.26)
  }
  c.fillStyle=g;c.fillRect(-24,-width,1460,width*2)
  for(let j=0;j<480;j++){
    const x=rand()*1450-14,z=(rand()-.5)*46,w=rand()*42
    polygon(c,j%3?b.spray+'24':b.abyss+'28',x,z,x+w,z+rand()*5,x+w*1.4,z-1,x+w*.85,z-3)
  }
  if(b!==biomes.ice){
    for(let j=0;j<180;j++){
      const x=rand()*1450-14,y=(rand()-.5)*46
      line(c,b.spray+'6b',rand()+.3,x,y,x+rand()*18,y+.3)
      if(b===biomes.forest&&Math.abs(y)>15)dot(c,x,y,rand()*2.5+1,'#86be6f',1.6)
    }
    c.restore()
    return
  }
  for(let k=0;k<125;k++){
    let x=rand()*1450-15,z=(rand()-.5)*20
    const side=rand()<.5?-1:1
    for(let j=0;j<5;j++){
      const nx=x+rand()*18-6,nz=z+side*(rand()*6+1)
      line(c,'#a7efff92',.5+rand()*.4,x,z,nx,nz)
      if(rand()<.45)line(c,'#beffff84',.43,nx,nz,nx+rand()*8,nz+rand()*8-4)
      x=nx;z=nz
    }
  }
  // Thin, branching frost veins taper into the forest away from the slow zone.
  for(let k=0;k<42;k++){
    let x=rand()*1370,z=0
    const sign=k%2?1:-1
    for(let j=0;j<6;j++){
      const nx=x+rand()*25-5,nz=z+sign*(6+rand()*7)
      line(c,'#6097be4a',4-j*.6,x,z,nx,nz)
      line(c,'#80ebea8e',1.2-j*.16,x,z,nx,nz)
      if(j>2)line(c,'#a3cddd7d',.5,nx,nz,nx+11,nz-sign*8)
      x=nx;z=nz
    }
  }
  c.restore()
}

function slab(c:Brush,rand:Rand,x:number,y:number,w:number,h:number,edge:boolean,biome:Biome){
  const a=rand()*1.8,b=rand()*1.65
  const palette=edge?['#394b67','#56677e','#485f7a','#5e7494']:['#647e9a','#637994','#7c91a7','#6f859f','#6c8499','#738caa']
  const top=biome===biomes.ice?palette[Math.floor(rand()*palette.length)]:biome.road[edge?0:rand()>.5?1:2]
  polygon(c,top,x+a,y,x+w-1,y+.22,x+w,y+b,x+w-.25,y+h-1,x+w-1.3,y+h,x+.9,y+h-.24,x,y+h-1.7,x+.3,y+.95)
  line(c,'#bad8f098',.57,x+.4,y+h*.72,x+.4,y+1,x+a,y,x+w*.88,y+.2)
  line(c,'#1023407b',.86,x+1,y+h-.55,x+w-1.3,y+h-.52,x+w-.55,y+h-1.8,x+w-.42,y+1.6)
  if(rand()<.43)polygon(c,'#d2e7f635',x+a,y+.2,x+w-1,y+.3,x+w*.53,y+h*.45,x+1,y+h*.6)
  if(rand()<.16)line(c,'#24385891',.48,x+w*.68,y+h,x+w*.48,y+h*.64,x+w*.5,y+h*.4,x+w*.3,y+h*.2)
}
function pavement(c:Brush,path:Point[],rand:Rand,biome:Biome){
  const ice=biome===biomes.ice
  const border=ice?'#a2b5cb':biome.bank[2]
  for(const [width,ink] of [[69,'#1224435e'],[60,'#10243b'],[58,ice?'#597186':biome.road[2]],[55,'#293f5c'],[45,border],[43,'#30415b']] as const){
    line(c,ink,width,...path.flatMap(p=>[p.x,p.y]))
  }
  for(let k=1;k<path.length;k++){
    const a=path[k-1],b=path[k],dist=Math.hypot(b.x-a.x,b.y-a.y)
    c.save();c.translate(a.x,a.y);c.rotate(Math.atan2(b.y-a.y,b.x-a.x))
    for(let j=0;j<6;j++){
      const edge=j===0||j===5
      const z=[-27.5,-21,-10.5,0,10.5,22][j]
      const h=edge?5.4:10
      for(let x=0;x<dist;){
        const w=Math.min(dist-x,edge?10+rand()*6:12+rand()*9)
        if(w>2)slab(c,rand,x,z,w-.48,h,edge,biome)
        x+=w
      }
    }
    for(const side of [-1,1]){
      if(biome===biomes.neon){
        line(c,biome.spray,1.3,0,side*28,dist,side*28)
        for(let x=0;x<dist;x+=19)line(c,'#d65cfd',.8,x,side*25,x+6,side*25)
        continue
      }
      for(let x=0;x<dist;x+=2){
        const z=side*(28+rand()*4)
        const extent=rand()*5+1.2
        dot(c,x,z,extent,ice?'#6d93b777':biome.road[0]+'77',extent*.78)
        dot(c,x,z,extent*.84,ice?'#bed4e6a0':biome.bank[1]+'a0',extent*.42)
        if(rand()<.13)light(c,x,z,rand()*14+7,ice?'#d1e7f5ce':border+'80')
      }
    }
    for(let x=32;x<dist-23;x+=54){
      const own=(a.x+(b.x-a.x)*(x/dist))<(a.y+(b.y-a.y)*(x/dist))?0:1
      const color=sigils[own]
      for(const side of [-1,1]){
        const z=side*24.7
        polygon(c,'#1e2b44',x-7,z,x,z-3,x+7,z,x,z+3)
        line(c,'#a6c2d8',.65,x-6,z,x,z-3,x+6,z)
        polygon(c,color,x-4,z,x,z-1.5,x+4,z,x,z+1.5)
        light(c,x,z,8,color+'58')
      }
    }
    c.restore()
  }
}
function mosaic(c:Brush,x:number,z:number,r:number,color:string,important:boolean){
  c.save();c.translate(x,z)
  const turns=important?24:12
  light(c,0,0,r*1.35,'#07142ce6')
  dot(c,0,0,r,'#1c3048')
  ring(c,0,0,r-1,1.2,'#94a9bb')
  ring(c,0,0,r*.75,r*.35,'#344563')
  for(let i=0;i<turns;i++){
    const a=tau*i/turns
    ring(c,0,0,r*.84,r*.172,i%2?'#53637a':'#4f6481',a+.018,a+tau/turns-.012)
    ring(c,0,0,r*.94,.9,i%3?'#a0b5c4':color,a+.015,a+tau/turns-.012)
    c.save();c.rotate(a)
    if(i%3===0){
      polygon(c,'#233552',r*.65,0,r*.84,-r*.082,r*.975,0,r*.84,r*.082)
      line(c,'#b0cee5',.9,r*.65,0,r*.84,-r*.08,r*.975,0,r*.84,r*.08,r*.65,0)
      polygon(c,color,r*.76,0,r*.84,-r*.044,r*.91,0,r*.84,r*.044)
    }else if(important){
      line(c,color,.84,r*.81,-3,r*.85,-1,r*.78,2,r*.84,3,r*.88,1)
    }
    c.restore()
  }
  ring(c,0,0,r*.68,1.15,color)
  ring(c,0,0,r*.58,.74,'#98a8b5')
  for(let j=0;j<8;j++){
    c.rotate(tau/8)
    polygon(c,'#33445e',0,0,r*.235,r*.23,0,r*.66,-r*.235,r*.23)
    line(c,color+'8f',1,r*.235,r*.23,0,r*.66,-r*.235,r*.23)
  }
  light(c,0,0,r*.7,color+'6e')
  c.restore()
}

export function frostGround(s:ArenaState,size=2048,fine=false){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const c=canvas.getContext('2d',{alpha:false})!
  c.scale(size/1024,size/1024);c.translate(12,12);c.lineCap='round';c.lineJoin='round'
  const rand=terrainRandom(0x9417)
  const b=biomes[s.spec.theme]
  soil(c,rand,s.spec.theme,fine);river(c,rand,b)
  for(const path of s.paths)pavement(c,path,rand,b)
  // Rounded keystones join the straight road sections at lane bends.
  for(const path of s.paths)for(let k=1;k<path.length-1;k++){
    const p=path[k]
    if(p.x===500)continue
    dot(c,p.x,p.y,27.8,b.road[1])
    ring(c,p.x,p.y,27.1,1.5,b.bank[2])
    ring(c,p.x,p.y,20.2,1.2,'#99b3c3')
    for(let j=0;j<8;j++){
      const a=tau*j/8
      ring(c,p.x,p.y,23.8,4.3,j%2?b.road[0]:b.road[2],a+.02,a+.75)
      line(c,'#7792a8',1,p.x,p.y,p.x+20*Math.cos(a),p.y+20*Math.sin(a))
    }
    ring(c,p.x,p.y,8,2,'#99bfcc')
  }
  if(crossings(s.paths).includes(500))mosaic(c,500,500,46,b.spray,false)
  const bases=arenaBases(s.spec)
  for(let i=0;i<2;i++)mosaic(c,bases[i].x,bases[i].y,84,sigils[i],true)
  for(const u of s.units){
    if(u.kind==='tower')mosaic(c,u.x,u.y,33,sigils[u.team]||'#b3def8',false)
  }
  for(const t of s.terrain){
    if(t.kind==='shop')mosaic(c,t.x,t.y,28,'#ffd085',false)
    if(t.kind==='camp'){
      light(c,t.x,t.y,44,'#110f2df0')
      ring(c,t.x,t.y,27,2.4,'#1b2744')
      for(let j=0;j<12;j++)ring(c,t.x,t.y,27,1.15,'#cfab7980',tau*j/12,tau*(j+.7)/12)
      light(c,t.x,t.y,31,'#ea874b40')
    }
  }
  for(let k=0;k<14000;k++){
    const x=rand()*1000,z=rand()*1000
    dot(c,x,z,.26+rand()*.66,rand()<.65?'#edf9ff35':'#15233a35')
  }
  // Feather the boundary behind the silhouette of the surrounding cliffs.
  for(let j=0;j<4;j++){
    const g=c.createLinearGradient(0,-12,0,21)
    g.addColorStop(0,'#0a1325');g.addColorStop(1,'#0a132500')
    c.fillStyle=g;c.fillRect(-12,-12,1024,33)
    line(c,'#87a8bf99',1,0,0,1000,0)
    c.translate(1000,0);c.rotate(Math.PI/2)
  }
  return {canvas,brush:c}
}

// Signed distance to the nearest paving, in world units. A small filtered
// field gives the shader a crisp, slightly overgrown road edge at any zoom.
// Green marks the bare earth of a camp, blue the shade around obstacles.
export const paveRange=64
export function paving(s:ArenaState,size=256){
  const data=new Uint8Array(size*size*4),step=1024/size
  const discs:[number,number,number][]=arenaBases(s.spec).map(b=>[b.x,b.y,84])
  for(const at of crossings(s.paths))if(at>=0)discs.push([at,at,46])
  for(const u of s.units)if(u.kind==='tower')discs.push([u.x,u.y,33])
  for(const t of s.terrain)if(t.kind==='shop')discs.push([t.x,t.y,28])
  for(const path of s.paths)for(const p of path.slice(1,-1))discs.push([p.x,p.y,27.8])
  const camps=s.terrain.filter(t=>t.kind==='camp'),solid=s.terrain.filter(t=>t.kind==='tree'||t.kind==='rock')
  for(let k=0;k<size*size;k++){
    const x=(k%size+.5)*step-12,z=(Math.floor(k/size)+.5)*step-12
    let d=paveRange
    for(const path of s.paths)for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],dx=b.x-a.x,dz=b.y-a.y
      const u=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.y)*dz)/Math.max(1,dx*dx+dz*dz)))
      d=Math.min(d,Math.hypot(x-a.x-u*dx,z-a.y-u*dz)-27.5)
    }
    for(const [a,b,r] of discs)d=Math.min(d,Math.hypot(x-a,z-b)-r)
    let bare=0,shade=0
    for(const t of camps)bare=Math.max(bare,1-Math.hypot(x-t.x,z-t.y)/38)
    for(const t of solid)shade=Math.max(shade,1-Math.hypot(x-t.x,z-t.y)/30)
    data[4*k]=Math.round(255*Math.max(0,Math.min(1,.5+d/paveRange)))
    data[4*k+1]=Math.round(255*Math.max(0,Math.min(1,bare)))
    data[4*k+2]=Math.round(255*Math.max(0,Math.min(1,shade)))
    data[4*k+3]=255
  }
  return data
}
