import {random,turn} from '../../game3d/sculpt'
import type {backdropKinds} from './api'

export type Kind=(typeof backdropKinds)[number]
export type Brush=CanvasRenderingContext2D
export type Ink=CanvasGradient|string
export type Rng=()=>number
export type Scene={c:Brush,r:Rng}
export const W=1920,H=640
export const {cos,sin,PI}=Math

export function wash(c:Brush,y:number,to:number,...colors:string[]){
  const g=c.createLinearGradient(0,y,0,to)
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}
export function oval(c:Brush,ink:Ink,x:number,y:number,rx:number,ry=rx,angle=0){
  c.fillStyle=ink
  c.beginPath()
  c.ellipse(x,y,rx,ry,angle,0,turn)
  c.fill()
}
export function shape(c:Brush,ink:Ink,...p:number[]){
  c.fillStyle=ink
  c.beginPath()
  for(let i=0;i<p.length;i+=2)c.lineTo(p[i],p[i+1])
  c.fill()
}
export function glow(c:Brush,x:number,y:number,size:number,color:string){
  const g=c.createRadialGradient(x,y,0,x,y,size)
  g.addColorStop(0,color)
  g.addColorStop(1,color.slice(0,7)+'00')
  c.fillStyle=g
  c.fillRect(x-size,y-size,size*2,size*2)
}

// Repaint edge-crossing features using the same seed on the opposite side.
export function wrap(scene:Scene,x:number,margin:number,draw:(x:number,r:Rng)=>void){
  const seed=scene.r()*4294967296
  draw(x,random(seed))
  if(x<margin)draw(x+W,random(seed))
  if(x>W-margin)draw(x-W,random(seed))
}
export function wave(x:number,cycles:number,offset=0){
  return sin(turn*cycles*x/W+offset)
}
export function ridge(c:Brush,ink:Ink,line:(x:number)=>number,step=4){
  c.beginPath()
  c.moveTo(0,H)
  for(let x=0;x<=W;x+=step)c.lineTo(x,line(x))
  c.lineTo(W,H)
  c.fillStyle=ink
  c.fill()
}
export function stars({c,r}:Scene,n:number,h:number){
  for(let i=0;i<n;i++){
    const x=r()*W,y=r()*h
    const a=r()**4
    if(a>.92){
      glow(c,x,y,9,'#b7efff51')
      shape(c,'#d2faffbb',x-5,y,x-.75,y-.75,x,y-7,x+.75,y-.75,x+5,y,x+.75,y+.75,x,y+7,x-.75,y+.75)
    }
    oval(c,a>.35?'#fffbe5dd':i%2?'#8fdfff88':'#e3a2f68f',x,y,.48+a)
  }
}
export function rays(c:Brush,x:number,y:number,length:number,tint:string,r:Rng){
  const fade=tint.slice(0,7)+'00'
  const gradient=wash(c,y,y+length,fade,tint,fade,fade)
  for(let i=0;i<17;i++){
    const slope=(r()-.67)*.83
    const size=3+r()**2*45
    shape(c,gradient,x+slope*240,y,x+slope*240+size,y,
      x+slope*length+size*2,y+length,x+slope*length,y+length)
  }
}
