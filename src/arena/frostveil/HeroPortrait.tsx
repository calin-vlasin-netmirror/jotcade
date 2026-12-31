import {memo,useContext,useLayoutEffect,useRef} from 'react'
import {HeroWays} from '../pictures'
import type {Hero} from '../types'
import {requestPortrait} from './portraitQueue'

// Tiles are shared by the picker, the score table and the health bar.
const cache=new WeakMap<Hero,Map<number|undefined,Promise<HTMLCanvasElement>|HTMLCanvasElement>>()

function paint(canvas:HTMLCanvasElement,face:Uint8ClampedArray,hero:Hero,large:boolean){
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const n=canvas.width,{backdrop:shade=hero.color,frame='none'}=hero.portrait??{}
  ctx.putImageData(new ImageData(face as Uint8ClampedArray<ArrayBuffer>,n),0,0)
  ctx.globalCompositeOperation='destination-over'
  const glow=ctx.createRadialGradient(.42*n,.39*n,.12*n,.55*n,.41*n,.75*n)
  glow.addColorStop(0,shade)
  glow.addColorStop(.72,shade+'4a')
  glow.addColorStop(1,'#08152200')
  if(large){
    ctx.strokeStyle=frame==='none'?'#fff1bc7d':metals[frame][1]+'9c'
    for(const r of [.37,.38,.44]){
      ctx.beginPath()
      ctx.lineWidth=r===.38?1.5:3
      ctx.arc(n*.5,n*.36,n*r,0,Math.PI*2)
      ctx.stroke()
    }
  }
  ctx.fillStyle=glow
  ctx.fillRect(0,0,n,n)
  if(!large){ctx.fillStyle='#071521';ctx.fillRect(0,0,n,n)}
  ctx.globalCompositeOperation='source-over'
  const dusk=ctx.createLinearGradient(0,.7*n,0,n)
  dusk.addColorStop(0,'#060a1e00')
  dusk.addColorStop(1,'#03091990')
  ctx.fillStyle=dusk
  ctx.fillRect(0,0,n,n)
  if(!large&&frame!=='none')border(ctx,n,metals[frame])
}

const metals={
  gold:['#6d4514','#ffd98a','#a8701f','#fff3c4'],silver:['#46566b','#e8f3ff','#77889d','#ffffff'],
  arcane:['#38207a','#b79bff','#5c3bd0','#8ff4ff'],
} as const
// A bevelled edge with a stone in each corner, drawn over the picture.
function border(ctx:CanvasRenderingContext2D,n:number,[dim,bright,mid,stone]:readonly [string,string,string,string]){
  const w=n*.052,metal=ctx.createLinearGradient(0,0,n,n)
  for(const [at,color] of [[0,bright],[.3,mid],[.5,bright],[.72,dim],[1,mid]] as const)metal.addColorStop(at,color)
  ctx.lineWidth=w
  ctx.strokeStyle=metal
  ctx.strokeRect(w/2,w/2,n-w,n-w)
  ctx.lineWidth=n*.008
  ctx.strokeStyle='#050812b0'
  ctx.strokeRect(w,w,n-2*w,n-2*w)
  for(const x of [w*.9,n-w*.9])for(const y of [w*.9,n-w*.9]){
    for(const [r,color] of [[1.12,dim],[.86,stone]] as const){
      ctx.fillStyle=color
      ctx.beginPath()
      ctx.moveTo(x,y-w*r);ctx.lineTo(x+w*r,y);ctx.lineTo(x,y+w*r);ctx.lineTo(x-w*r,y)
      ctx.fill()
    }
  }
}

function tile(hero:Hero,size:number,way?:number){
  const drawn=cache.get(hero)??new Map<number|undefined,Promise<HTMLCanvasElement>|HTMLCanvasElement>()
  cache.set(hero,drawn)
  let picture=drawn.get(way)
  if(!picture){
    picture=new Promise<HTMLCanvasElement>(done=>{requestPortrait(hero,size,false,way,face=>{
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=size
      paint(canvas,face,hero,false)
      drawn.set(way,canvas)
      done(canvas)
    })})
    drawn.set(way,picture)
  }
  return picture
}

export const HeroPortrait=memo(function HeroPortrait({hero,large=false}:{hero:Hero;large?:boolean}){
  const ref=useRef<HTMLCanvasElement>(null),shown=useRef('')
  const size=large?896:208,way=useContext(HeroWays)?.get(hero.id)
  useLayoutEffect(()=>{
    const canvas=ref.current,context=canvas?.getContext('2d')
    if(!canvas||!context)return
    let current=true
    const draw=(fill:()=>void)=>{
      if(!current)return
      context.clearRect(0,0,size,size)
      fill()
      canvas.style.background='none'
      canvas.dataset.drawn=shown.current=hero.id
    }
    // While a new picture of the same hero is drawn, the last one stays.
    if(shown.current!==hero.id){
      context.clearRect(0,0,size,size)
      canvas.style.background=hero.color+'38'
      delete canvas.dataset.drawn
    }
    let stop=()=>{}
    if(large)stop=requestPortrait(hero,size,true,way,face=>draw(()=>paint(canvas,face,hero,true)))
    else{
      const picture=tile(hero,size,way)
      if(picture instanceof HTMLCanvasElement)draw(()=>context.drawImage(picture,0,0))
      else void picture.then(ready=>draw(()=>context.drawImage(ready,0,0)))
    }
    return ()=>{current=false;stop()}
  },[hero,large,size,way])
  return <span aria-hidden className="fv-portrait" data-hero={hero.id} style={{background:'none',overflow:'hidden'}}>
    <canvas ref={ref} width={size} height={size} style={{width:'100%',height:'100%',display:'block'}}/>
  </span>
})
