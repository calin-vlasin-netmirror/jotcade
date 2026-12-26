import { useEffect, useRef, useState, type RefObject } from 'react'
import { Footprints, MoveHorizontal, Rotate3D, RotateCcw } from 'lucide-react'
import { getModel } from './artwork'
import {motionStates,type ModelSpec,type MotionBindings,type MotionState} from './modelSpec'
import type {RigPreview} from './game3d/skinPose'
import {addMouthClip,mouthAt,mouthHz,speechTiming,wavTiming,type MouthTake} from './mouthTiming'

const front={yaw:.42,pitch:.18}
const arrows:Record<string,[number,number]>={
  ArrowLeft:[-.24,0], ArrowRight:[.24,0], ArrowUp:[0,-.18], ArrowDown:[0,.18],
}

// A dialog has one offscreen renderer. Copy its frames into the preview and
// the visible library tiles so each tile needs only a single static bitmap.
async function createViewer() {
  const [three,models]=await Promise.all([import('three'),import('./game3d/generatedModel')])
  const surface=document.createElement('canvas')
  const context=surface.getContext('webgl2',{antialias:true,alpha:true})
  const renderer=context && new three.WebGLRenderer({canvas:surface,context,alpha:true})
  const fallback=renderer?null:(await import('./game3d/generatedModel2d')).drawModel2d
  const camera=new three.PerspectiveCamera(30,1,.1,10)
  const scene=new three.Scene()
  return {
    open(spec:ModelSpec,canvas:HTMLCanvasElement) {
      const ctx=canvas.getContext('2d',{willReadFrequently:!renderer})!
      const group=models.generatedModel(spec)
      const center=group.userData.height/2
      const finishes=group.children.flatMap(item=>{
        if(!(item instanceof three.Mesh))return []
        const attr=item.geometry.getAttribute('surface') as import('three').BufferAttribute|undefined
        return attr?[{attr,rest:attr.array.slice()}]:[]
      })
      return {
        spec,
        finish(metal:number,rough:number){
          for(const {attr,rest} of finishes){
            for(let i=0;i<attr.count;i++)attr.setXY(i,metal<0?rest[2*i]:metal,rough<0?rest[2*i+1]:rough)
            attr.needsUpdate=true
          }
        },
        interval:renderer?32:80,
        pixelRatio:renderer?Math.min(devicePixelRatio,2):1,
        draw({yaw,pitch}:typeof front,time=0,walk=false,preview?:RigPreview,target=ctx) {
          const {width,height}=target.canvas
          camera.aspect=width/height
          const radius=(2.55+.5*Math.abs(Math.sin(pitch)))/Math.min(1,camera.aspect)
          const arm=radius*Math.cos(pitch)
          camera.position.set(arm*Math.sin(yaw),center+radius*Math.sin(pitch),arm*Math.cos(yaw))
          camera.lookAt(0,center,0)
          camera.updateProjectionMatrix()
          models.poseModel(group,time,walk?1:0,preview)
          target.clearRect(0,0,width,height)
          if (renderer) {
            if (surface.width!==width || surface.height!==height) renderer.setSize(width,height,false)
            scene.add(group)
            renderer.render(scene,camera)
            scene.remove(group)
            target.drawImage(surface,0,0)
          } else fallback!(target,group,camera)
        },
        dispose:()=>models.disposeModel(group),
      }
    },
    dispose() {
      renderer?.dispose()
      renderer?.forceContextLoss()
    },
  }
}

export function useModelStudio() {
  const [studio]=useState(()=>{
    let viewer:ReturnType<typeof createViewer>|undefined
    const requests=new Map<string,Promise<ModelSpec>>()
    return {
      async load(id:string,canvas:HTMLCanvasElement) {
        if (!requests.has(id)) requests.set(id,getModel(id).catch(error=>{
          requests.delete(id)
          throw error
        }))
        const [spec,view]=await Promise.all([requests.get(id)!,viewer??=createViewer()])
        return view.open(spec,canvas)
      },
      close() {
        requests.clear()
        void viewer?.then(view=>view.dispose(),()=>{})
        viewer=undefined
      },
    }
  })
  useEffect(()=>studio.close,[studio])
  return studio
}

type Props={studio:ReturnType<typeof useModelStudio>;id:string}
type View=Awaited<ReturnType<Props['studio']['load']>>

export function ModelThumbnail({studio,id}:Props) {
  const ref=useRef<HTMLCanvasElement>(null)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    let active=true
    const canvas=ref.current!
    const observer=new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting || !active) return
      observer.disconnect()
      studio.load(id,canvas).then(view=>{
        try {
          if (active) view.draw(front)
        } finally { view.dispose() }
      }).catch(()=>{if (active) setFailed(true)})
    })
    observer.observe(canvas)
    return ()=>{active=false;observer.disconnect()}
  },[studio,id])
  return failed ? <span>Unavailable</span> : <canvas aria-hidden="true" width={212} height={144} ref={ref}/>
}

export function ModelPreview({studio,id,name,character,save,actions,capture}:Props & {name:string;character:boolean;save?:(model:ModelSpec)=>void;actions?:readonly MotionState[];capture?:RefObject<(()=>HTMLCanvasElement)|null>}) {
  const ref=useRef<HTMLCanvasElement>(null)
  const [view,setView]=useState<View>()
  const [failed,setFailed]=useState(false)
  const [rotate,setRotate]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [walk,setWalk]=useState(false)
  const [metal,setMetal]=useState(-1),[rough,setRough]=useState(-1)
  const [clip,setClip]=useState(-1),[face,setFace]=useState(-1),[amount,setAmount]=useState(.65)
  const rig=view?.spec.rig
  const [mapping,mapClips]=useState<MotionBindings>()
  const assigned=mapping??rig?.motions??{}
  const active=clip<0?rig?.active??0:clip
  const [take,timing]=useState<MouthTake>()
  const [spoken,line]=useState('Welcome back, explorer!')
  const [problem,report]=useState('')
  const duration=take?(take.keys.length-1)/mouthHz:Math.max(0,...(rig?.clips[active]?.tracks.map(t=>t.times.at(-1)??0)??[]))
  function poseAt(seconds:number){
    return take?{clip:-1,face,amount:amount*mouthAt(take,seconds)}:{clip:active,face,amount}
  }
  async function animateSpeech(file?:File){
    if(!rig||!rig.faces.length)return
    try{
      if(file&&file.size>4194304)throw Error('Choose a WAV file up to 4 MB.')
      const next=file?wavTiming(await file.arrayBuffer()):speechTiming(spoken.trim())
      report('')
      if(face<0)setFace(Math.max(0,rig.faces.findIndex(v=>/jaw|mouth|open|viseme/i.test(v))))
      time.current=0;timing(next);setWalk(true)
    }catch(e){report((e as Error).message)}
  }
  const scrub=useRef<HTMLInputElement>(null)
  const [rate,setRate]=useState(1)
  const pbr=view?.spec.parts.find(p=>p.surface)?.surface
  const animated=!!take||!!rig?.clips.length||view?.spec.parts.some(p=>p.rotationKeys)
  const changed=metal>=0||rough>=0||active!==rig?.active&&!!rig||face>=0||mapping!==undefined
  function variant(){
    if(!save||!view)return
    const model=structuredClone(view.spec)
    if(model.rig){
      model.rig.active=active
      if(mapping){
        if(Object.keys(mapping).length)model.rig.motions=mapping
        else delete model.rig.motions
      }
      if(take)addMouthClip(model.rig,take,face,amount)
      else if(face>=0){
        model.rig.rest[face]=amount
        for(const c of model.rig.clips)for(const t of c.tracks)if(t.path==='weights'){
          for(let i=face;i<t.values.length;i+=model.rig.faces.length)t.values[i]=amount
        }
      }
    }
    for(const p of model.parts)if(p.surface){
      if(metal>=0)p.surface[0]=metal
      if(rough>=0)p.surface[1]=rough
    }
    save(model)
  }
  const [visible,setVisible]=useState(false)
  const angle=useRef({...front})
  const drag=useRef<{x:number;y:number;pointer:number}|null>(null)
  const time=useRef(0)
  useEffect(()=>{
    const canvas=ref.current!
    let active=true, current:View|undefined
    const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting))
    observer.observe(canvas)
    studio.load(id,canvas).then(item=>{
      if (!active) return item.dispose()
      current=item
      setView(item)
    }).catch(()=>{if (active) setFailed(true)})
    return ()=>{active=false;observer.disconnect();current?.dispose()}
  },[studio,id])
  useEffect(()=>{
    if (!view) return
    view.finish(metal,rough)
    const canvas=ref.current!
    if(capture)capture.current=()=>{
      const target=document.createElement('canvas')
      target.width=target.height=1024
      view.draw(angle.current,time.current,walk,poseAt(time.current),target.getContext('2d')!)
      return target
    }
    let frame=0, last=performance.now()
    const resize=new ResizeObserver(()=>{
      const width=Math.max(1,Math.round(canvas.clientWidth*view.pixelRatio))
      const height=Math.max(1,Math.round(canvas.clientHeight*view.pixelRatio))
      if (canvas.width!==width) canvas.width=width
      if (canvas.height!==height) canvas.height=height
      view.draw(angle.current,time.current,walk,poseAt(time.current))
      canvas.dataset.ready='true'
    })
    const step=(now:number)=>{
      const elapsed=now-last
      if (elapsed>=view.interval) {
        const delta=Math.min(.12,elapsed/1000)
        if (rotate) angle.current.yaw+=delta*.44
        if (walk) time.current+=delta*rate
        if(scrub.current&&duration)scrub.current.value=String(time.current%duration)
        view.draw(angle.current,time.current,walk,poseAt(time.current))
        last=now
      }
      frame=requestAnimationFrame(step)
    }
    resize.observe(canvas)
    if (visible && (rotate || walk)) frame=requestAnimationFrame(step)
    return ()=>{cancelAnimationFrame(frame);resize.disconnect();if(capture)capture.current=null}
  },[view,visible,rotate,walk,metal,rough,active,face,amount,duration,rate,take,capture])
  function orbit(dx:number,dy:number) {
    setRotate(false)
    angle.current.yaw-=dx
    angle.current.pitch=Math.min(1.35,Math.max(-1.35,angle.current.pitch+dy))
    view?.draw(angle.current,time.current,walk,poseAt(time.current))
  }
  if (failed) return <div className="art-empty"><p role="alert">Couldn’t load this model. Reopen Art Studio to try again.</p></div>
  return <>
    <div className="art-model">
      <canvas ref={ref} data-testid="art-preview" tabIndex={0}
        aria-label={name+'. Drag or use the arrow keys to rotate.'}
        onKeyDown={e=>{
          if (!Object.hasOwn(arrows,e.key)) return
          e.preventDefault()
          orbit(...arrows[e.key])
        }}
        onPointerDown={e=>{
          if (!e.isPrimary || e.button!==0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current={x:e.clientX,y:e.clientY,pointer:e.pointerId}
          setRotate(false)
        }}
        onPointerMove={e=>{
          const start=drag.current
          if (!start || e.pointerId!==start.pointer) return
          orbit((e.clientX-start.x)*.017,(e.clientY-start.y)*.012)
          start.x=e.clientX
          start.y=e.clientY
        }}
        onLostPointerCapture={()=>{drag.current=null}}/>
      {view?<small><MoveHorizontal aria-hidden="true"/>Drag to rotate</small>:<p role="status">Loading model…</p>}
    </div>
    <div className="art-poses" role="group" aria-label="Model preview controls">
      <button disabled={!view} aria-pressed={rotate} onClick={()=>setRotate(!rotate)}>
        <Rotate3D aria-hidden="true"/>Auto rotate
      </button>
      {(character&&!rig||animated) && <button disabled={!view} aria-pressed={walk} onClick={()=>setWalk(!walk)}>
        <Footprints aria-hidden="true"/>{animated?(walk?'Pause clip':'Play clip'):'Walk'}
      </button>}
      <button disabled={!view} onClick={()=>{angle.current={...front};orbit(0,0)}}>
        <RotateCcw aria-hidden="true"/>Reset view
      </button>
    </div>
    {pbr&&<div className="art-finish">
      <b>Material &amp; motion</b>
      {rig&&<small>{rig.bones.length} {rig.bones.length===1?'bone':'bones'} · {rig.clips.length} {rig.clips.length===1?'clip':'clips'} · {rig.faces.length} {rig.faces.length===1?'expression':'expressions'}</small>}
      {!take&&!!rig?.clips.length&&<label>Animation<select aria-label="Animation clip" value={active} onChange={e=>{
        time.current=0;setClip(+e.target.value);setWalk(true)
      }}>{rig.clips.map((c,i)=><option key={i} value={i}>{c.name}</option>)}</select></label>}
      {!take&&character&&!!rig?.clips.length&&!!actions?.length&&<details className="speech-take">
        <summary>Gameplay animations</summary>
        <small>Choose when a clip plays. Unassigned actions use the animation above. Save a copy to test the mapping in your game.</small>
        {motionStates.filter(state=>actions.includes(state)).map(state=><label key={state}>
          {state[0].toUpperCase()+state.slice(1)}
          <select aria-label={state+' motion'} value={assigned[state]??-1} onChange={e=>{
            const next={...assigned},index=+e.target.value
            if(index===-1)delete next[state]
            else next[state]=index
            mapClips(next)
          }}>
            <option value={-1}>Default</option>
            {rig.clips.map((c,i)=><option key={i} value={i}>{c.name}</option>)}
          </select>
        </label>)}
        {actions.includes('interact')&&<small>Interact plays on pickups and quest changes in 3D adventures, and when an NPC is in focus in Creative FPS.</small>}
      </details>}
      {duration>0&&<>
        <label>{duration.toFixed(2)} s clip<input key={active} ref={scrub} aria-label="Clip time" type="range" min={0} max={duration} step={.01}
          defaultValue={0} onChange={e=>{
            time.current=Math.min(+e.target.value,duration-1e-6);setWalk(false)
            view?.draw(angle.current,time.current,false,poseAt(time.current))
          }}/></label>
        <label>Preview rate<select aria-label="Preview rate" value={rate} onChange={e=>setRate(+e.target.value)}>
          {[.25,.5,1,1.5,2].map(r=><option key={r} value={r}>{r}×</option>)}
        </select></label>
      </>}
      {!!rig?.faces.length&&<>
        <label>Expression<select aria-label="Expression" value={face} onChange={e=>setFace(+e.target.value)}>
          <option value={-1} disabled={!!take}>As animated</option>
          {rig.faces.map((label,i)=><option key={i} value={i}>{label}</option>)}
        </select></label>
        {face!==-1&&<label>Strength<input aria-label="Strength" type="range" min={0} max={1} step={.01} value={amount} onChange={e=>setAmount(+e.target.value)}/></label>}
        {rig.clips.length<6&&<details className="speech-take">
          <summary>Animate speech</summary>
          <small>Choose a mouth or jaw expression. Use a short line for approximate timing or a local 16-bit PCM WAV up to 12 seconds. Only the silent animation is saved.</small>
          <input aria-label="Line for speech timing" value={spoken} maxLength={145} onChange={e=>line(e.target.value)}/>
          <button disabled={!spoken.trim()} onClick={()=>void animateSpeech()}>Try speech timing</button>
          <input type="file" accept=".wav,audio/wav" aria-label="Local speech sample" onChange={e=>{
            const file=e.target.files?.[0];if(file)void animateSpeech(file);e.target.value=''
          }}/>
          {problem&&<p role="alert">{problem}</p>}
          {take&&<>
            <small>{take.source} · {duration.toFixed(2)} s · New animation</small>
            <div className="speech-curve" aria-label="Mouth opening over time">
              {take.keys.map((k,i)=><i key={i} style={{height:(3+97*k*amount)+'%'}}/>)}
            </div>
            <button onClick={()=>{timing(undefined);setFace(-1);setWalk(false);time.current=0}}>Clear speech timing</button>
          </>}
        </details>}
      </>}
      <label>Metallic<input aria-label="Metallic" type="range" min={0} max={1} step={.01} value={metal<0?pbr[0]:metal} onChange={e=>setMetal(+e.target.value)}/></label>
      <label>Roughness<input aria-label="Roughness" type="range" min={0} max={1} step={.01} value={rough<0?pbr[1]:rough} onChange={e=>setRough(+e.target.value)}/></label>
      <small>Material adjustments affect all parts. Save a copy to use these changes in play.</small>
      {changed&&<div className="art-poses">
        <button onClick={()=>{setMetal(-1);setRough(-1);setClip(-1);setFace(-1);timing(undefined);mapClips(undefined)}}>Revert</button>
        <button disabled={!save} onClick={variant}>Save a copy</button>
      </div>}
    </div>}
  </>
}
