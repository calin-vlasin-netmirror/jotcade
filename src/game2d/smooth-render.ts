import type { Sprite, Theme, WorldSpec } from './rules'
import { paintSmoothScenery } from './smooth-scenery'
import { paintSmoothSprite } from './smooth-sprites'
import { coinPainter } from './coinArt'
import type { LoadedArtwork } from '../loadArtwork'
import { drawScenery, heroPose, paintArtwork, shotActive } from './custom-art'

type Context = CanvasRenderingContext2D

function rounded(ctx:Context,x:number,y:number,w:number,h:number,r:number) {
  ctx.beginPath()
  ctx.roundRect(x,y,w,h,r)
}

function leaf(ctx:Context,x:number,y:number,angle:number,length:number,color:string) {
  ctx.save()
  ctx.translate(x,y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(0,0)
  ctx.quadraticCurveTo(length*.5,-length*.52,length,0)
  ctx.quadraticCurveTo(length*.55,length*.4,0,0)
  ctx.fillStyle=color
  ctx.fill()
  ctx.restore()
}

// The flat walkable edge stays exactly at the top of the collision box.
// Shading, grass and hanging vines are painted below or inside that edge.
export function platform(ctx:Context,s:Sprite,theme:Theme) {
  const {w,h,color}=s
  const garden=theme==='garden' && w>h*2 && h>=10 && w>=36
  ctx.save()
  ctx.translate(s.x-w/2,s.y-h/2)
  const r=Math.min(w*.15,h*.4,8)
  const top=garden?Math.min(8,h*.36):h
  if (garden) {
    rounded(ctx,1,h*.25,w-2,h*.9,r)
    ctx.fillStyle='#08183296'
    ctx.fill()
    const stone=ctx.createLinearGradient(0,top,0,h)
    stone.addColorStop(0,'#233450')
    stone.addColorStop(.32,'#546185')
    stone.addColorStop(1,'#182843')
    rounded(ctx,2,h*.1,w-4,h*.94,r*.87)
    ctx.fillStyle=stone
    ctx.fill()
    const count=Math.ceil(w/26)
    const step=(w-6)/count
    for(let i=0;i<count;i++){
      const dy=Math.sin(i*36+s.uid*2)*1.7
      rounded(ctx,3+i*step,top*.6,step-.9,h-top*.9+dy,3.8)
      ctx.fillStyle=stone
      ctx.fill()
      ctx.strokeStyle='#141c379c'
      ctx.lineWidth=.8
      ctx.stroke()
      ctx.fillStyle='#d2edeb26'
      ctx.beginPath()
      ctx.ellipse(8+i*step,h*.6,2.7,1,-.18,0,Math.PI*2)
      ctx.fill()
    }
    for (let k=0;k<3;k++) {
      const x=(k===0?.15:k===1?.8:.55)*w
      const len=(k===2?6:16)+Math.cos(s.uid*12+k*5)*7
      ctx.beginPath()
      ctx.moveTo(x,top)
      ctx.bezierCurveTo(x+5,top+6,x-5,top+len-6,x+1,top+len)
      ctx.lineWidth=1.35
      ctx.strokeStyle='#19665e'
      ctx.stroke()
      for(let j=0;j<len/5;j++) leaf(ctx,x+Math.cos(j)*1.5,top+5*j,j%2?.81:2.2,5.2,j%2?'#208d72':'#3bbb83')
    }
  }
  const grad=ctx.createLinearGradient(0,0,0,top)
  grad.addColorStop(0,garden?'#edffd0':'#ffffff')
  grad.addColorStop(.2,color)
  grad.addColorStop(.65,garden?'#399c74':color)
  grad.addColorStop(1,garden?'#125457':'#253861')
  rounded(ctx,0,0,w,top,r)
  ctx.fillStyle=grad
  ctx.fill()
  ctx.lineWidth=Math.min(1.2,h/5,w/5)
  ctx.strokeStyle='#10263ec4'
  ctx.stroke()
  if(garden) {
    for(let k=0;k<Math.floor(w/8);k++) {
      const x=5+(k*17+s.uid*13)%(w-9)
      const len=2.2+1.7*Math.sin(x)
      leaf(ctx,x,2,-.96,len+1.7,color)
      leaf(ctx,x,2,-2.41,len+1.1,'#6adba1')
    }
    for(let k=0;k<3;k++) {
      const x=8+((s.uid*17+k*4)%(w-18))
      ctx.beginPath()
      ctx.arc(x,-1-Math.sin(k*10),1.35,0,Math.PI*2)
      ctx.fillStyle=k===0?'#ff9bc1':'#fff5af'
      ctx.fill()
    }
  }
  ctx.restore()
}

// Geometry is in 800x480 world units. Only rasterization is scaled. A static
// poster draws directly, and a live game caches the expensive scenic layer.
export function smoothRenderer(spec:WorldSpec,canvas:HTMLCanvasElement,cover:boolean,images?:LoadedArtwork) {
  const density=Math.min(3,Math.max(cover && canvas.clientWidth<450 && !canvas.closest('.studio-screen')?1:2,
    Math.ceil(canvas.clientWidth*(window.devicePixelRatio||1)/800)))
  canvas.width=800*density
  canvas.height=480*density
  canvas.style.imageRendering='auto'
  const ctx=canvas.getContext('2d',{alpha:false})!
  const customCoin=coinPainter(spec.coinArt)
  ctx.setTransform(density,0,0,density,0,0)
  let backdrop:HTMLCanvasElement|undefined
  if(!cover){
    backdrop=document.createElement('canvas')
    backdrop.width=canvas.width
    backdrop.height=canvas.height
    const scene=backdrop.getContext('2d',{alpha:false})!
    scene.setTransform(density,0,0,density,0,0)
    scene.save()
    paintSmoothScenery(scene,spec.theme,spec.background)
    scene.restore()
    if(images)drawScenery(scene,images,800,480)
  }
  let previous=new Map<number,Sprite>()
  let last=0
  const sparks:{x:number;y:number;start:number;color:string}[]=[]
  return (objects:Sprite[],tick:number)=>{
    if(backdrop) ctx.drawImage(backdrop,0,0,800,480)
    else {
      ctx.save()
      paintSmoothScenery(ctx,spec.theme,spec.background)
      ctx.restore()
      if(images)drawScenery(ctx,images,800,480)
    }
    const current=new Map(objects.map(o=>[o.uid,o]))
    if (spec.theme==='garden'||spec.theme==='dusk'){
      for (let i=0;i<25;i++){
        const x=(29+i*157)%780+12*Math.sin(i+tick*.025)
        const y=(i*53)%450+15*Math.cos(i+tick*.02)
        ctx.globalAlpha=.46+.38*Math.sin(i+tick*.07)
        const glow=ctx.createRadialGradient(x,y,0,x,y,6)
        glow.addColorStop(0,'#feffb9')
        glow.addColorStop(.18,'#eaff9ca0')
        glow.addColorStop(1,'#ceff8900')
        ctx.fillStyle=glow
        ctx.fillRect(x-6,y-6,12,12)
      }
      ctx.globalAlpha=1
    }
    const attacking=!!images?.hero && shotActive(objects)
    for(const o of objects) {
      if(o.x+o.w/2<0||o.x-o.w/2>800||o.y+o.h/2<0||o.y-o.h/2>480)continue
      const prior=previous.get(o.uid)
      const dx=prior?(o.x-prior.x)/Math.max(1,tick-last):0
      if(images && paintArtwork(ctx,images,o,heroPose(tick,dx||o.vx,o.vy,attacking),(dx||o.vx)<0))continue
      if(o.shape==='bar') { platform(ctx,o,spec.theme);continue }
      if(o.shape==='coin' && customCoin){customCoin(ctx,o);continue}
      const sprite=o.shape==='hero' && dx && Math.abs(dx)<=32 ? {...o,vx:dx} : o
      paintSmoothSprite(ctx,sprite,spec.theme,tick)
    }
    for(const [uid,o] of previous) if(!current.has(uid) && sparks.length<12 && o.shape!=='bar' && o.shape!=='bolt') {
      sparks.push({x:o.x,y:o.y,start:tick,color:o.color})
    }
    for(let i=sparks.length-1;i>=0;i--){
      const p=sparks[i]
      const life=(tick-p.start)/14
      if(life>=1){sparks.splice(i,1);continue}
      ctx.globalAlpha=1-life
      for(let n=0;n<8;n++){
        ctx.beginPath()
        ctx.arc(p.x+Math.cos(n*.785)*28*life,p.y+Math.sin(n*.785)*28*life-14*life,2.6*(1-life),0,Math.PI*2)
        ctx.fillStyle=n%2?p.color:'#fffdee'
        ctx.fill()
      }
      ctx.globalAlpha=1
    }
    previous=current
    last=tick
  }
}
