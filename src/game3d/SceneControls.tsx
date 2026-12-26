import { useRef, useState, type PointerEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Camera, ChevronsRight, ChevronsUp, Crosshair, Eye, RotateCw } from 'lucide-react'
import type { Scene3D } from './spec'
import { bossInfo, type StageSpec } from '../game2d/stages'
import './scene-controls.css'

type Input=(key:string,mask:number)=>void
export function SceneHints({stage,final,playing=false}:{stage:StageSpec;final:boolean;playing?:boolean}){
  return <>
    <span className="scene-touch-hint">Drag the stick to move. Tap Jump{stage.doubleJump?' twice for a double jump':''}. </span>
    {!playing && <span className="scene-keys-hint">Move with WASD or arrows. Jump with Space. </span>}
    Collect {stage.required} {stage.required===1?'coin':'coins'}{stage.world && stage.boss && ', defeat '+bossInfo(stage.world).name} and reach the {final?'heart':'gate'}.
  </>
}
const directions=[['Forward',2,ArrowUp],['Left',4,ArrowLeft],['Right',8,ArrowRight],['Backward',1,ArrowDown]] as const
const actions=[['Dash',32,ChevronsRight],['Fire',64,Crosshair],['Jump',16,ChevronsUp]] as const

function Stick({input,paused}:{input:Input;paused:boolean}){
  const pointer=useRef<number|undefined>(undefined)
  const direction=useRef(0)
  const [held,setHeld]=useState(0)
  function point(e:PointerEvent<HTMLDivElement>){
    if(pointer.current!==e.pointerId)return
    const {left,top,width,height}=e.currentTarget.getBoundingClientRect()
    const x=(e.clientX-left)/width-.5
    const y=(e.clientY-top)/height-.5
    const radius=Math.hypot(x,y)
    // A short dead zone allows a thumb to rest in the middle. Drag through a
    // diagonal to steer and advance simultaneously, even outside the ring.
    const cut=radius*Math.sin(Math.PI/8)
    const mask=radius<.12?0:((x>cut?8:x< -cut?4:0)|(y>cut?1:y< -cut?2:0))
    if(mask!==direction.current){
      direction.current=mask
      input('stick',mask)
      setHeld(mask)
    }
  }
  function stop(e:PointerEvent<HTMLDivElement>){
    if(pointer.current!==e.pointerId)return
    pointer.current=undefined
    direction.current=0
    input('stick',0)
    setHeld(0)
  }
  return <div role="group" aria-label="Move in 3D" className="scene-stick" data-testid="scene-stick"
    onPointerDown={event=>{
      if(paused || pointer.current!==undefined)return
      pointer.current=event.pointerId
      event.currentTarget.setPointerCapture(event.pointerId)
      point(event)
    }} onPointerMove={point} onPointerCancel={stop} onLostPointerCapture={stop} onPointerUp={stop}>
    {directions.map(([label,mask,Icon])=><button type="button" key={mask} aria-label={label} disabled={paused}
      data-pressed={!!(held&mask)} onClick={event=>{
        if(event.detail===0){input('assist',mask);input('assist',0)}
      }}><Icon aria-hidden="true"/></button>)}
    <i aria-hidden="true" style={{transform:'translate('+(held&8?60:held&4?-60:0)+'%,'+(held&1?60:held&2?-60:0)+'%)'}}/>
  </div>
}

const shooter=[['Reload',16,RotateCw],['Fire',64,Crosshair]] as const
export function SceneControls({input,paused,dash,weapon,fps}:{input:Input;paused:boolean;dash:boolean;weapon:boolean;fps?:boolean}){
  const release=(event:PointerEvent<HTMLButtonElement>)=>input('p'+event.pointerId,0)
  return <div className="world-controls scene-controls" data-testid="scene-controls" data-paused={paused}>
    <Stick key={String(paused)} input={input} paused={paused}/>
    <div className="scene-actions">
      {(fps?shooter:actions).map(([label,mask,Icon])=>{
        if(mask===32&&!dash || mask===64&&!weapon)return null
        return <button type="button" key={mask} aria-label={label} disabled={paused}
          className={'world-key key-'+mask} onPointerDown={event=>{
            event.currentTarget.setPointerCapture(event.pointerId)
            input('p'+event.pointerId,mask)
          }} onLostPointerCapture={release} onPointerCancel={release} onPointerUp={release}
          onClick={event=>{
            if(event.detail===0){input('assist',mask);input('assist',0)}
          }}><Icon aria-hidden="true"/>{label}</button>
      })}
    </div>
  </div>
}

export function SceneCamera({mode,toggle}:{mode:Scene3D['camera'];toggle:()=>void}){
  const first=mode==='first'
  const label='Switch to '+(first?'third':'first')+' person'
  return <button type="button" className="scene-camera" title={label+' (C)'}
    aria-label={label} aria-keyshortcuts="C" data-testid="scene-camera" data-camera={mode}
    onClick={toggle}>
    {first?<Eye aria-hidden="true"/>:<Camera aria-hidden="true"/>}
    <b>{first?'1P':'3P'}</b><span>{first?'First':'Third'} person</span>
  </button>
}
