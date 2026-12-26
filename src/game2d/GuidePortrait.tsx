import { useLayoutEffect, useRef } from 'react'
import { guideArt } from './guide-art'

export function GuidePortrait({region}:{region:number}){
  const portrait=useRef<HTMLCanvasElement>(null)
  useLayoutEffect(()=>{
    const ctx=portrait.current?.getContext('2d')
    if(!ctx)return
    ctx.clearRect(0,0,192,192)
    guideArt(ctx,region,96,96,192)
  },[region])
  return <canvas ref={portrait} className="guide-portrait" aria-hidden="true" width={192} height={192}
    style={{display:'block',width:'100%',aspectRatio:'1'}}/>
}
