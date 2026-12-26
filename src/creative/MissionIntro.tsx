import {useEffect,useRef} from 'react'
import type {CreativeProject} from './types'
import {creativeRenderer} from './renderer'
import {createCreative} from './physics'
import type {LoadedArtwork} from '../loadArtwork'

export function MissionIntro({project,artwork,start}:{project:CreativeProject;artwork?:LoadedArtwork;start:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const el=canvas.current!
    const state=createCreative(project).state
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame=0
    let view:ReturnType<typeof creativeRenderer>
    try{view=creativeRenderer(el,project,false,artwork)}catch{return}
    const observer=new ResizeObserver(()=>{
      view.resize()
      if(!frame)paint(performance.now())
    })
    observer.observe(el)
    const origin=performance.now()
    // A separate camera sweeps toward the spawn heading before any game
    // time elapses. No input, score or inventory is recorded here.
    let last=-Infinity
    function paint(now:number){
      const t=reduced?0:Math.min(4,(now-origin)*.001)
      const ramp=reduced?0:Math.pow(Math.max(0,1-t/4),2)
      view.draw({...state,tick:Math.floor(t*30),yaw:state.yaw+.92*ramp,y:state.y+.95*ramp,pitch:-.2*ramp})
      last=now
    }
    function render(now:number){
      const done=reduced||now-origin>=4000
      if(done||now-last>=1000/30)paint(now)
      frame=done?0:requestAnimationFrame(render)
    }
    frame=requestAnimationFrame(render)
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();view.dispose()}
  },[project,artwork])
  return <div className="creative-player" data-phase="briefing">
    <div className="creative-screen">
      <canvas ref={canvas} className="creative-board" aria-label="Opening view"/>
      <div className="creative-overlay" style={{background:'linear-gradient(180deg,#0a11222b,#070b18dc)',justifyContent:'end',padding:'4%'}}>
        <strong>{project.scenes[0].name}</strong>
        <span>{project.objective}</span>
        <button className="primary" data-testid="mission-start" onClick={start}>Start mission</button>
      </div>
    </div>
    <p>Move with WASD or the stick. Drag to aim. Fire with F, use objects with E and reload with R. On touchscreens use the action buttons.</p>
  </div>
}
