import type { Theme } from './rules'

// The scenery is painted once at half resolution. The foreground and collisions
// use full world coordinates. No generated URLs, image markup or external fonts.
type Context = CanvasRenderingContext2D
const width = 400, height = 240
const palettes: Record<Theme, string[]> = {
  space: ['#070e2a','#252167','#693586','#ed7992','#73dffe'],
  ocean: ['#27bcca','#126ba3','#213582','#121646','#a2ffff'],
  garden: ['#09233b','#1b4752','#337060','#93c875','#faffba'],
  dusk: ['#3a286b','#c65198','#ff9560','#ffda84','#ffeda1'],
  neon: ['#100e35','#37245c','#a82c8d','#f45194','#52e8fc'],
}

function pixel(ctx: Context, x:number, y:number, w:number, h:number, color:string) {
  ctx.fillStyle=color
  ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))
}

function disk(ctx:Context, x:number, y:number, r:number, color:string) {
  for(let n=-r;n<=r;n++){
    const span=Math.round(Math.sqrt(r*r-n*n))
    pixel(ctx,x-span,y+n,span*2+1,1,color)
  }
}

function light(ctx:Context,x:number,y:number,r:number,color:string) {
  const glow=ctx.createRadialGradient(x,y,0,x,y,r)
  glow.addColorStop(0,color+'70')
  glow.addColorStop(1,color+'00')
  ctx.fillStyle=glow
  ctx.fillRect(x-r,y-r,r*2,r*2)
}

function sky(ctx:Context, colors:string[], horizon:number) {
  const gradient=ctx.createLinearGradient(0,0,0,horizon)
  colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color))
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,width,height)
}

function planet(ctx:Context, x:number,y:number,r:number){
  light(ctx,x,y,r*2.8,'#7d47ff')
  const ring=(front:boolean)=>{
    for(let i=-r*1.75;i<=r*1.75;i++) {
      const edge=r*.23*Math.sqrt(1-Math.min(1,(i/(r*1.75))**2))
      const base=y-i*.33+(front?edge:-edge)
      pixel(ctx,x+i,base,1,2,'#dc9beb')
      pixel(ctx,x+i,base+3,1,1,'#786be1')
      pixel(ctx,x+i,base-1,1,1,'#ffd1b7')
    }
  }
  ring(false)
  for(let row=-r;row<=r;row++){
    const d=Math.round(Math.sqrt(r*r-row*row))
    const edge=Math.round(d*(.52-row/r*.8))
    for(let col=-d;col<=d;col++){
      const stripe = Math.sin((row+col*.33)*.4)+Math.sin((row+col*.33)*1.2)*.3
      const rim=col===-d || row===-r
      const color=rim?'#ffd6b4':col>edge?'#48318c':
        stripe>.7?'#ffbc9e':stripe>.18?'#ed7598':stripe>-.58?'#cb589e':'#974cbe'
      pixel(ctx,x+col,y+row,1,1,color)
    }
  }
  ring(true)
}

export function backdrop(theme:Theme, background:string) {
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const ctx=canvas.getContext('2d')!
  const colors=palettes[theme]
  let seed=151
  const random=() => ((seed=Math.imul(seed,1664525)+1013904223>>>0) / 4294967296)
  const stars=(count:number,horizon:number)=>{
    for(let i=0;i<count;i++){
      const x=random()*width, y=random()*horizon
      pixel(ctx,x,y,1,1,i%2?'#ffffffad':'#8eccff91')
      if(i%19===0) {
        pixel(ctx,x-1,y,3,1,'#c8e8ffa3')
        pixel(ctx,x,y-2,1,5,'#c8e8ffa3')
      }
    }
  }
  sky(ctx,colors.slice(0,4),height)
  if(theme==='space'){
    sky(ctx,[colors[0],colors[1],'#171845'],height)
    for(let i=0;i<110;i++){
      const x=random()*420
      const y=200-x*.49+(random()-.5)*70
      light(ctx,x,y,8+random()*34,i%3?'#472fb0':'#bc3c94')
    }
    stars(250,240)
    planet(ctx,307,57,30)
    for(let i=0;i<4;i++){
      const x=20+random()*200, y=random()*110
      for(let j=0;j<22;j++) pixel(ctx,x+j,y-j*.45,1,1,'#b1cdff'+(200-j*8).toString(16))
    }
  } else if(theme==='garden'){
    sky(ctx,[colors[1],colors[2],colors[1]],height)
    // A mossy clearing surrounded by three overlapping tiers of tree canopies.
    for(let y=-20;y<height;y+=40)for(let x=-20;x<width;x+=40){
      pixel(ctx,x,y,39,39,random()>.5?'#ffffff12':'#062d3a21')
      pixel(ctx,x+1,y+1,38,1,'#bcfeac2a')
      for(let j=0;j<6;j++)pixel(ctx,x+random()*38,y+random()*38,2,1,'#a9ec8d35')
    }
    light(ctx,185,85,160,'#9bbf68')
    for(let i=0;i<300;i++){
      const x=random()*width,y=random()*height
      if(x>28&&x<width-28&&y>16&&y<height-16) continue
      const r=Math.floor(6+random()*14)
      disk(ctx,x,y+5,r,'#0d2937')
      disk(ctx,x,y,r,i%2?'#14635a':'#12444a')
      disk(ctx,x-3,y-3,Math.floor(r*.65),i%2?'#278461':'#1e6255')
      for(let j=0;j<6;j++)pixel(ctx,x+random()*r-r*.75,y-r*random(),2,2,colors[3]+'9a')
      if(i%3===0) {
        disk(ctx,x,y,2,'#ffab98')
        pixel(ctx,x,y,1,1,'#fff690')
      }
    }
  } else if(theme==='ocean'){
    for(let i=0;i<50;i++){
      const x=random()*480
      const w=random()*24
      for(let j=0;j<130;j++) pixel(ctx,x-j*.6,j,w,1,'#bceeff08')
    }
    for(let i=0;i<150;i++){
      const x=random()*width,y=random()*height
      pixel(ctx,x,y,1,1,'#bdfafe80')
      if(i%9===0){
        disk(ctx,x,y,2,'#bdfafe70')
        disk(ctx,x,y+1,1,'#045883')
      }
    }
    for(let x=0;x<width;x++){
      const h=14+Math.sin(x/29)*6+Math.cos(x/14)*7+random()*4
      pixel(ctx,x,height-h,1,h,'#122450')
      if(x%12===0) {
        const length=random()*23+5
        for(let y=0;y<length;y++)pixel(ctx,x+Math.sin(y*.18)*3,height-h-y,3,2,'#21516a')
      }
    }
  } else {
    const horizon=156
    sky(ctx,colors.slice(0,4),horizon)
    stars(80,80)
    light(ctx,258,102,120,'#ff776a')
    disk(ctx,258,102,44,theme==='neon'?'#ffbe57':'#ffefa5')
    if(theme==='neon'){
      for(let i=0;i<8;i++)pixel(ctx,214,101+i*6,89,1+Math.floor(i*.46),'#e6397b')
    } else {
      for(let i=0;i<28;i++)pixel(ctx,random()*width,30+random()*80,18+random()*40,1+random()*2,'#ffcf9970')
    }
    for(let layer=0;layer<3;layer++){
      for(let i=0;i<width;i++){
        const h=42-layer*10+14*Math.sin(i*.02+layer)+8*Math.cos(i*.047-layer)+random()*3
        pixel(ctx,i,horizon-h,1,h,['#8b408c','#542f77','#281f59'][layer])
      }
    }
    for(let i=0;i<85;i++){
      const x=random()*width, h=(random()*45+6)*(.5+Math.abs(x-223)*.005)
      pixel(ctx,x,horizon-h,9,h,'#161740')
      for(let y=0;y<h-3;y+=4) if(random()<.5)pixel(ctx,x+2,horizon-h+y,4,1,'#ef8ec87a')
    }
    pixel(ctx,0,horizon,width,height-horizon,'#19183d')
    for(let y=horizon;y<height;y++){
      const dist=(y-horizon+3)/80
      if(theme==='neon'){
        for(let x=-16;x<=16;x++)pixel(ctx,200+x*(dist*44+16),y,1,1,'#8f6aff')
      } else {
        for(let i=0;i<12;i++)pixel(ctx,random()*width,y,random()*20,1,'#ff9c9945')
        pixel(ctx,258+(random()-.5)*(y-horizon),y,random()*18,1,'#ffb4917a')
      }
    }
    if(theme==='neon')for(const step of [0,3,7,12,19,30,46,69])pixel(ctx,0,horizon+step,width,1,'#8a64fc')
  }
  pixel(ctx,0,0,width,height,background+'48')
  const shade=ctx.createRadialGradient(200,125,65,200,125,233)
  shade.addColorStop(0,'#050b1d00')
  shade.addColorStop(1,'#050b1d70')
  ctx.fillStyle=shade
  ctx.fillRect(0,0,width,height)
  return canvas
}
