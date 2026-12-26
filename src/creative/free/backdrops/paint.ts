/** Small immediate-mode illustration helpers. All coordinates are in the
 * Creative virtual display. Modules only draw, never mutate game state. */
export type Ctx=CanvasRenderingContext2D
export type Ink=string|CanvasGradient
const tau=Math.PI*2

export function randomSource(seed:number){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
}

export function painter(c:Ctx,seed:number){
  const random=randomSource(seed)
  const range=(a:number,b:number)=>a+(b-a)*random()
  const choice=(items:string[])=>items[Math.floor(random()*items.length)]
  function gradient(x:number,y:number,u:number,v:number,...colors:string[]){
    const g=c.createLinearGradient(x,y,u,v)
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
    return g
  }
  const vertical=(a:number,b:number,...colors:string[])=>gradient(0,a,0,b,...colors)
  function rect(color:Ink,x:number,y:number,w:number,h:number){
    c.fillStyle=color
    c.fillRect(x,y,w,h)
  }
  function oval(color:Ink,x:number,y:number,rx:number,ry=rx,angle=0){
    c.fillStyle=color
    c.beginPath()
    c.ellipse(x,y,rx,ry,angle,0,tau)
    c.fill()
  }
  function path(color:Ink,d:string|Path2D,width=0){
    const shape=typeof d==='string'?new Path2D(d):d
    if(width){
      c.lineWidth=width
      c.strokeStyle=color
      c.stroke(shape)
    }else{
      c.fillStyle=color
      c.fill(shape)
    }
  }
  function polygon(color:Ink,points:number[],width=0){
    c.beginPath()
    c.moveTo(points[0],points[1])
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
    if(width){
      c.strokeStyle=color
      c.lineWidth=width
      c.stroke()
    }else{
      c.fillStyle=color
      c.fill()
    }
  }
  function glow(color:string,x:number,y:number,radius:number,ratio=1){
    c.save()
    c.translate(x,y)
    if(ratio!==1)c.scale(1,ratio)
    const g=c.createRadialGradient(0,0,0,0,0,radius)
    g.addColorStop(0,color)
    g.addColorStop(1,'transparent')
    rect(g,-radius,-radius,2*radius,2*radius)
    c.restore()
  }
  function stars(count:number,bottom:number){
    for(let i=0;i<count;i++){
      const x=range(0,960),y=range(0,bottom),r=range(.18,.92)
      oval(choice(['#defffdd9','#ccf6ff80','#fcfcff70','#ffe6ad98']),x,y,r)
      if(i%37===0){
        glow('#6cabf995',x,y,10*r)
        oval('#fffffff0',x,y,3.8*r,.56*r)
        oval('#fffffff0',x,y,.56*r,4.8*r)
      }
    }
  }
  function backdrop(...colors:string[]){
    c.lineJoin='round'
    c.lineCap='round'
    rect(vertical(0,540,...colors),0,0,960,540)
  }
  return {c,random,range,choice,gradient,vertical,rect,oval,path,polygon,glow,stars,backdrop}
}

export type Paint=ReturnType<typeof painter>

// A print-like finish to soften large smooth gradients. The repeating
// texture is only 128 px wide. No pixels are ever read back from the scene.
let noise:HTMLCanvasElement|undefined
export function finish(p:Paint){
  const {c,rect,vertical}=p
  if(!noise){
    noise=document.createElement('canvas')
    noise.width=noise.height=128
    const ctx=noise.getContext('2d',{willReadFrequently:true})
    if(!ctx){noise=undefined;return}
    const image=ctx.createImageData(128,128)
    const next=randomSource(312)
    for(let i=0;i<image.data.length;i+=4){
      image.data[i]=image.data[i+1]=image.data[i+2]=next()<.5?0:255
      image.data[i+3]=Math.floor(next()*9)
    }
    ctx.putImageData(image,0,0)
  }
  const pattern=c.createPattern(noise,'repeat')
  if(pattern){
    c.fillStyle=pattern
    c.fillRect(0,0,960,540)
  }
  // Quiet the margins behind score, controls, and letterbox edges.
  rect(vertical(0,88,'#07102750','#08152900'),0,0,960,88)
  rect(vertical(421,540,'#050d2200','#060d2790'),0,421,960,119)
  const falloff=c.createRadialGradient(480,268,235,480,268,550)
  falloff.addColorStop(0,'#0c112300')
  falloff.addColorStop(1,'#03071554')
  rect(falloff,0,0,960,540)
}
