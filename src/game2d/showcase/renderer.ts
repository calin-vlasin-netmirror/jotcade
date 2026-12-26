import type {Game} from '../../catalog'
import {presentation} from '../camera'
import type {WorldSpec,WorldFrame} from '../rules'
import {puzzleSample,spaceSample} from '../samples'
import {ramp,glow} from './paint'
import {patrolScene} from './patrol'
import {postScene,terrace} from './post'
import {activeKit,type ArtKit} from '../../artKits'

// An explicit, compatible kit is needed outside the two catalog entries.
// Never infer the renderer or the control labels from a creator's slug.
export function showcaseId(game:Game<WorldSpec>){
  const kit=activeKit(game)
  if(kit?.family==='patrol')return 'pulse-patrol'
  if(kit?.family==='post')return 'petal-post'
  if(game.creator||game.preview||game.artwork)return
  if(game.config===spaceSample&&game.slug==='pulse-patrol')return 'pulse-patrol'
  if(game.config===puzzleSample&&game.slug==='petal-post')return 'petal-post'
}
export type ShowcaseId=NonNullable<ReturnType<typeof showcaseId>>

export function showcaseRenderer(id:ShowcaseId,canvas:HTMLCanvasElement,kit?:ArtKit){
  const garden=id==='petal-post'
  const scale=2
  canvas.width=800*scale
  canvas.height=480*scale
  canvas.style.imageRendering='auto'
  canvas.dataset.renderer='canvas'
  const c=canvas.getContext('2d',{alpha:false})!
  c.setTransform(scale,0,0,scale,0,0)
  const cache=document.createElement('canvas')
  cache.width=canvas.width
  cache.height=canvas.height
  const bg=cache.getContext('2d',{alpha:false})!
  bg.scale(scale,scale)
  const sky=new Image()
  const scene=garden?postScene():patrolScene()
  const still=kit?.atmosphere==='quiet' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  function weather(tick:number){
    if(still || (kit?.atmosphere!=='rain' && kit?.atmosphere!=='snow'))return
    const rain=kit.atmosphere==='rain'
    c.save()
    c.fillStyle='#e1faff'
    c.strokeStyle='#bddeff'
    c.lineWidth=1.4
    for(let i=0;i<74;i++){
      const z=.5+(i*43%60)/100
      const y=((i*113+tick*z*(rain?17:2.2))%520)-20
      const x=(i*657+840-(rain?tick*z*4%840:14*Math.sin(i+tick*.055)))%840-20
      c.globalAlpha=z*(rain?.39:.77)
      c.beginPath()
      if(rain){c.moveTo(x,y);c.lineTo(x-4*z,y+18*z);c.stroke()}
      else{c.arc(x,y,2*z,0,Math.PI*2);c.fill()}
    }
    c.restore()
  }
  let redraw:(()=>void)|undefined
  function background(){
    bg.fillStyle=garden?ramp(bg,0,480,'#185664','#092633'):ramp(bg,0,480,'#131740','#141035','#071229')
    bg.fillRect(0,0,800,480)
    if(sky.naturalWidth&&sky.naturalHeight){
      const zoom=Math.max(800/sky.naturalWidth,480/sky.naturalHeight)
      const w=sky.naturalWidth*zoom,h=sky.naturalHeight*zoom
      bg.drawImage(sky,(800-w)/2,(480-h)/2,w,h)
    }else{
      glow(bg,50,330,240,garden?'#57f5c650':'#8752fa80')
      glow(bg,780,50,320,garden?'#7bcf8344':'#2763fa80')
    }
    if(garden)terrace(bg)
    else{
      bg.fillStyle=ramp(bg,0,480,'#110a3255','#02052921','#04042561')
      bg.fillRect(0,0,800,480)
    }
    redraw?.()
  }
  background()
  sky.onload=background
  sky.src='/art/showcase-'+id+'.webp'
  function draw(frame:WorldFrame,previous?:WorldFrame,alpha=1){
    const {objects,tick}=presentation(frame,previous,alpha)
    const paint=()=>{
      c.drawImage(cache,0,0,800,480)
      weather(tick)
      scene(c,objects,tick,frame.status!=='running',still)
    }
    paint()
    // Repaint the last frame if the player paused during image loading.
    redraw=sky.complete?undefined:paint
  }
  draw.dispose=()=>{sky.onload=null;redraw=undefined}
  return draw
}
