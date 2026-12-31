import {useEffect,useRef} from 'react'
import type {ArenaSpec,Hero} from '../types'
import type {LoadedArtwork} from '../../loadArtwork'
import {heroStand,type Spot} from './standScene'

type Props={hero:Hero;spec:ArenaSpec;ways:Map<string,number>;skins:LoadedArtwork;label:string;fail:()=>void}
/** The chosen hero as a living model. The page keeps its picture on a device that cannot draw it. */
export default function HeroStand({hero,spec,ways,skins,label,fail}:Props){
  const holder=useRef<HTMLDivElement>(null),stage=useRef<{show:(hero:Hero)=>void}|undefined>(undefined)
  const chosen=useRef(hero)
  useEffect(()=>{
    const place=holder.current!,canvas=document.createElement('canvas')
    let scene:ReturnType<typeof heroStand>
    try{scene=heroStand(canvas,spec,ways,skins)}
    catch{fail();return}
    place.append(canvas)
    const still=matchMedia('(prefers-reduced-motion:reduce)').matches,pause=matchMedia('(pointer:coarse)').matches?30:0
    let request=0,last=0,seen=true,drag:number|undefined
    // Beside the list of heroes on a wide screen, next to the name on a phone.
    function fit(){
      const w=Math.max(1,place.clientWidth),h=Math.max(1,place.clientHeight)
      const list=place.parentElement?.querySelector<HTMLElement>('.fv-draft')
      const beside=list&&getComputedStyle(list).position==='absolute',edge=list?.offsetLeft??w
      const name=place.parentElement?.querySelector<HTMLElement>('.fv-hero')?.offsetTop??h*.4
      const spot:Spot=beside?{left:Math.min(w*.27,edge*.5),right:edge-w*.012,top:h*.09,bottom:h*.95}:{left:w*.42,right:w,top:62,bottom:Math.min(h,name+82)}
      scene.size(w,h,Math.min(2,devicePixelRatio||1),spot)
      if(still)scene.frame(0,true)
    }
    function show(hero:Hero){
      scene.show(hero)
      scene.frame(0,still)
      canvas.dataset.drawn=hero.id
    }
    const animate=(now:number)=>{
      request=requestAnimationFrame(animate)
      if(!seen||now-last<pause)return
      scene.frame(Math.min(.1,(now-last)/1000))
      last=now
    }
    fit()
    show(chosen.current)
    stage.current={show}
    const watch=new ResizeObserver(fit),view=new IntersectionObserver(entries=>{seen=entries[entries.length-1].isIntersecting})
    watch.observe(place);view.observe(place)
    canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=e.clientX}
    canvas.onpointermove=e=>{
      if(drag===undefined)return
      scene.spin((e.clientX-drag)*.011)
      drag=e.clientX
      if(still)scene.frame(0,true)
    }
    canvas.onlostpointercapture=()=>{drag=undefined}
    if(!still)request=requestAnimationFrame(animate)
    return ()=>{
      cancelAnimationFrame(request);watch.disconnect();view.disconnect()
      stage.current=undefined
      canvas.remove()
      scene.dispose()
    }
  },[spec,ways,skins])
  useEffect(()=>{
    if(chosen.current===hero)return
    chosen.current=hero
    stage.current?.show(hero)
  },[hero])
  return <div ref={holder} className="fv-stand" role="img" aria-label={label}/>
}
