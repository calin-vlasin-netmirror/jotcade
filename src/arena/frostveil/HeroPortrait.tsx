import {memo,useLayoutEffect,useRef} from 'react'
import type {Hero} from '../types'
import {portraitMesh} from './portraitMesh'

const cache=new WeakMap<Hero,HTMLCanvasElement>()

function paint(canvas:HTMLCanvasElement,hero:Hero,large:boolean){
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const n=canvas.width
  const face=portraitMesh(hero,n,large)
  ctx.putImageData(new ImageData(face,n),0,0)
  ctx.globalCompositeOperation='destination-over'
  const glow=ctx.createRadialGradient(.42*n,.39*n,.12*n,.55*n,.41*n,.75*n)
  glow.addColorStop(0,hero.color)
  glow.addColorStop(.72,hero.color+'4a')
  glow.addColorStop(1,'#08152200')
  if(large){
    ctx.strokeStyle='#fff1bc7d'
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
}

export const HeroPortrait=memo(function HeroPortrait({hero,large=false}:{hero:Hero;large?:boolean}){
  const ref=useRef<HTMLCanvasElement>(null)
  const size=large?896:208
  useLayoutEffect(()=>{
    const canvas=ref.current
    if(!canvas)return
    const context=canvas.getContext('2d')
    if(!context)return
    context.clearRect(0,0,size,size)
    if(large){
      paint(canvas,hero,true)
      return
    }
    let tile=cache.get(hero)
    if(!tile){
      tile=document.createElement('canvas')
      tile.width=tile.height=size
      paint(tile,hero,false)
      cache.set(hero,tile)
    }
    context.drawImage(tile,0,0)
  },[hero,large,size])
  return <span aria-hidden className="fv-portrait" data-hero={hero.id} style={{background:'none',overflow:'hidden'}}>
    <canvas ref={ref} width={size} height={size} style={{width:'100%',height:'100%',display:'block'}}/>
  </span>
})
