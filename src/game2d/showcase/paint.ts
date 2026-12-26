// Coordinates are logical game units. Detailed, immutable sprites are baked
// once per session, with independent lighting and animation layers each frame.
export type Brush = CanvasRenderingContext2D
type Fill = string | CanvasGradient
export const turn=Math.PI*2

export function ramp(c:Brush,from:number,to:number,...colors:string[]){
  const g=c.createLinearGradient(0,from,0,to)
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}

function paint(c:Brush,fill:Fill,line?:string,width=1){
  c.fillStyle=fill
  c.fill()
  if(line){
    c.lineWidth=width
    c.strokeStyle=line
    c.stroke()
  }
}

export function oval(c:Brush,x:number,y:number,w:number,h:number,fill:Fill,line?:string,width?:number){
  c.beginPath()
  c.ellipse(x,y,w,h,0,0,turn)
  paint(c,fill,line,width)
}

export function box(c:Brush,x:number,y:number,w:number,h:number,r:number,fill:Fill,line?:string,width?:number){
  c.beginPath()
  c.roundRect(x,y,w,h,r)
  paint(c,fill,line,width)
}

export function shape(c:Brush,path:string,fill:Fill,line?:string,width=1){
  const p=new Path2D(path)
  c.fillStyle=fill
  c.fill(p)
  if(line){
    c.lineWidth=width
    c.strokeStyle=line
    c.stroke(p)
  }
}

export function glow(c:Brush,x:number,y:number,r:number,color:string){
  const g=c.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,color)
  g.addColorStop(1,color.slice(0,7)+'00')
  c.fillStyle=g
  c.fillRect(x-r,y-r,r*2,r*2)
}

export function glint(c:Brush,x:number,y:number,size:number,color='#fffad2'){
  c.save()
  c.translate(x,y)
  c.scale(size,size)
  shape(c,'M0 -1 Q.08 -.08 .76 0 Q.08 .08 0 1 Q-.08 .08 -.76 0 Q-.08 -.08 0 -1',color)
  c.restore()
}

export function sprite(size:number,paint:(c:Brush)=>void){
  const image=document.createElement('canvas')
  image.width=image.height=size*3
  const c=image.getContext('2d')!
  c.setTransform(3,0,0,3,image.width/2,image.height/2)
  c.lineJoin='round'
  paint(c)
  return (ctx:Brush,x:number,y:number,k=1)=>{
    const w=size*k
    ctx.drawImage(image,x-w/2,y-w/2,w,w)
  }
}
