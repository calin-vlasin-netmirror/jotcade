import { useEffect, useRef, useState } from 'react'
import { ArenaCover } from '../arena/ArenaCover'
import { createWorld, frame, type WorldSpec } from './rules'
import { paintCover } from './world-render'
import { createFree } from '../creative/free/game'
import type { Artwork } from '../artwork'
import { loadArtwork } from '../loadArtwork'
import type { Locale } from '../creative/free/rewards'

// Loading a gallery can resolve dozens of lazy imports in the same task.
// Limit GPU setup and readback to one new Creative cover per animation frame.
const covers=new Set<()=>void>()
let painting=false
function queueCover(draw:()=>void){
  covers.add(draw)
  if(!painting){
    painting=true
    requestAnimationFrame(paintNext)
  }
  return ()=>{covers.delete(draw)}
}
function paintNext(){
  const draw=covers.values().next().value
  if(draw){covers.delete(draw);draw()}
  if(covers.size)requestAnimationFrame(paintNext)
  else painting=false
}

/** `language` sets the words inside the picture when a page has its own language. */
export function WorldArt({spec,artwork,language}:{spec:WorldSpec;artwork?:Artwork;language?:Locale}){
  if(spec.arena)return <ArenaCover spec={spec.arena} artwork={artwork}/>
  return <LegacyArt spec={spec} artwork={artwork} language={language}/>
}
function LegacyArt({spec,artwork,language}:{spec:WorldSpec;artwork?:Artwork;language?:Locale}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const [unavailable,setUnavailable]=useState<WorldSpec>()
  useEffect(()=>{
    const node=canvas.current!
    let cancelled=false
    let cancelCover:(()=>void)|undefined
    function cancel(){cancelled=true;cancelCover?.()}
    async function draw(){
      const images=await loadArtwork(artwork)
      if(cancelled)return
      const project=spec.creative
      if(project?.format){
        const format=project.format
        void Promise.all([import('../creative/free/render'),import('../creative/free/rewards')]).then(([{freeRenderer},{localizedFrame,preference}])=>{
          if(cancelled)return
          cancelCover=queueCover(()=>{
            try{
              const frame=localizedFrame(createFree(project).frame(),language??preference())
              const view=freeRenderer(node,format,true,images,project)
              try{view.draw(frame)}finally{view.dispose()}
            }catch{setUnavailable(spec)}
          })
        }).catch(()=>{if(!cancelled)setUnavailable(spec)})
        return
      }
      if(project){
        void import('../creative/renderer').then(({renderPoster})=>{
          if(cancelled)return
          cancelCover=queueCover(()=>{
            try{renderPoster(node,project,images)}
            catch{setUnavailable(spec)}
          })
        }).catch(()=>{if(!cancelled)setUnavailable(spec)})
        return
      }
      if(!spec.scene3d){paintCover(spec,node,images);return}
      void import('../game3d/renderer').then(({renderPoster})=>{
        if(!cancelled)renderPoster(node,spec,frame(createWorld(spec)),images)
      }).catch(()=>{if(!cancelled)setUnavailable(spec)})
    }
    if(!('IntersectionObserver' in window)){
      draw()
      return cancel
    }
    const watcher=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){
        watcher.disconnect()
        draw()
      }
    },{rootMargin:'200px'})
    watcher.observe(node)
    return ()=>{cancel();watcher.disconnect()}
  },[spec,artwork,language])
  return <div aria-hidden="true" className="world-art">
    <canvas key={JSON.stringify(artwork)} ref={canvas} width={800} height={spec.creative?.format?450:480} data-testid={spec.scene3d||spec.creative?'scene-poster':undefined}
      style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',imageRendering:spec.scene3d||spec.creative||spec.style?'auto':'pixelated'}}/>
    {(spec.scene3d||spec.creative) && unavailable===spec && <span style={{position:'absolute',inset:0,display:'grid',placeItems:'center',
      padding:'1rem',background:'linear-gradient(145deg,#223054,#181632 60%,#34235b)',color:'#e9e9ff'}}>
      {spec.creative?.format==='2d'?'Preview unavailable':'WebGL 2 required for 3D'}
    </span>}
  </div>
}
