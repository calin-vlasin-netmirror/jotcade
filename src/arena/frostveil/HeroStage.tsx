import {useEffect,useRef,useState} from 'react'
import * as T from 'three'
import type {ArenaSpec,Hero} from '../types'
import type {LoadedArtwork} from '../../loadArtwork'
import {registerHeroModels} from './heroImport'
import {makeUnitVisual} from './models'
import {draftFrost} from './spec'
import {Modal} from './bits'
import './heroStage.css'

export default function HeroStage({hero,spec,skins,close}:{hero:Hero;spec:ArenaSpec;skins?:LoadedArtwork;close:()=>void}){
  const ref=useRef<HTMLCanvasElement>(null),motion=useRef(-Infinity)
  const [closeUp,setCloseUp]=useState(false),[running,setRunning]=useState(false)
  const preview=useRef({closeUp:false,running:false})
  useEffect(()=>{preview.current={closeUp,running}},[closeUp,running])
  const [failed,error]=useState(false)
  useEffect(()=>{
    const canvas=ref.current!
    let renderer:T.WebGLRenderer
    try{renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'})}
    catch{error(true);return}
    const settings={...spec}
    registerHeroModels(settings,skins)
    const actor=makeUnitVisual(draftFrost(hero.id,0,52,settings).units[0],settings)
    // A large or miniature prompt hero should fit the same inspection framing.
    actor.root.scale.setScalar(1/(hero.design?.scale??1))
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.1,340)
    const light=new T.DirectionalLight(0xfff0d8,2.2),edge=new T.DirectionalLight(0x96e8ff,3)
    const accent=new T.Color(hero.design?.accent??hero.color)
    const splash=new T.PointLight(accent,950,70)
    splash.position.set(-16,15,-14)
    light.position.set(42,76,52);edge.position.set(-19,32,-32)
    scene.add(light,edge,splash,new T.HemisphereLight(0xd3edff,0x76546e,1.45),actor.root)
    const podium=new T.Mesh(new T.CylinderGeometry(17,18,2,60),new T.MeshStandardMaterial({color:0x243346,roughness:.48,metalness:.47}))
    podium.position.y=-1.03
    const rune=new T.Mesh(new T.RingGeometry(15.45,15.7,64),new T.MeshBasicMaterial({color:accent,side:T.DoubleSide}))
    rune.rotation.x=-Math.PI/2;rune.position.y=.12
    const shadow=new T.Mesh(new T.CircleGeometry(8,36),new T.MeshBasicMaterial({color:0x00050f,opacity:.52,transparent:true}))
    shadow.rotation.x=-Math.PI/2;shadow.scale.y=.67;shadow.position.y=.15
    scene.add(podium,rune,shadow)
    // A single small shadow map grounds hands, weapons and capes on the turntable.
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    light.castShadow=true
    light.shadow.mapSize.setScalar(matchMedia('(pointer: coarse)').matches?512:1024)
    Object.assign(light.shadow.camera,{left:-32,right:32,bottom:-32,top:32,near:1,far:165})
    light.shadow.camera.updateProjectionMatrix()
    light.shadow.normalBias=.12;light.shadow.bias=-.00045
    light.target.position.y=16;scene.add(light.target)
    podium.receiveShadow=true
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame=0,drag:number|undefined,angle=.29,last=0,manual=false,zoom=0,seconds=0
    const pointer=(e:PointerEvent)=>{canvas.setPointerCapture(e.pointerId);manual=true;drag=e.clientX}
    const move=(e:PointerEvent)=>{if(drag!==undefined){angle+=(e.clientX-drag)*.018;drag=e.clientX}}
    const stop=()=>{drag=undefined}
    canvas.onpointerdown=pointer;canvas.onpointermove=move;canvas.onlostpointercapture=stop
    renderer.setPixelRatio(Math.min(2,devicePixelRatio))
    function size(){
      const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight)
      renderer.setSize(w,h,false)
      camera.aspect=w/h;camera.updateProjectionMatrix()

    }
    const obs=new ResizeObserver(size);obs.observe(canvas);size()
    function animate(now:number){
      frame=requestAnimationFrame(animate)
      if(now-last<32)return
      const dt=Math.min(.1,(now-last)/1000)
      last=now
      const {closeUp,running}=preview.current
      const attack=Math.max(0,1-(now-motion.current)/550)
      if(!reduce&&!manual&&!closeUp)angle+=dt*.28
      if(!reduce||running||attack)seconds+=dt
      zoom+=(Number(closeUp)-zoom)*(reduce?1:1-Math.exp(-dt*13))
      const y=17+7*zoom
      camera.position.set(0,y+5-zoom*3,Math.max(72,64/camera.aspect)*(1-.412*zoom))
      camera.lookAt(0,y,0)
      actor.root.rotation.y=angle
      actor.pose(seconds,running,attack)
      renderer.render(scene,camera)
    }
    frame=requestAnimationFrame(animate)
    return ()=>{
      cancelAnimationFrame(frame);obs.disconnect()
      canvas.onpointerdown=canvas.onpointermove=canvas.onlostpointercapture=null
      actor.dispose()
      for(const p of [podium,rune,shadow]){p.geometry.dispose();p.material.dispose()}
      light.shadow.dispose();scene.clear();renderer.dispose()
    }
  },[hero,spec,skins])
  return <Modal close={close} wide><div className="fv-hero-stage" style={{'--hue':hero.color} as React.CSSProperties}>
    <div className="fv-cap">Hero showcase · {hero.role}</div>
    <h2>{hero.name}</h2>
    {failed?<p>Enable WebGL 2 for the hero showcase.</p>:<div className="fv-model-view">
      <canvas aria-label="Rotate hero" ref={ref}/>
      <button className="fv-model-focus" aria-pressed={closeUp} onClick={()=>setCloseUp(!closeUp)}>{closeUp?'Full body':'Close-up'}</button>
    </div>}
    <p>Drag to rotate · {hero.hp} health · {hero.mana} mana · {hero.damage} attack</p>
    <div className="fv-model-actions">
      {!failed&&<>
        <button aria-pressed={running} onClick={()=>setRunning(!running)}>{running?'Idle':'Run'}</button>
        <button onClick={()=>motion.current=performance.now()}>Try attack</button>
      </>}
      <button className="fv-gold" onClick={close}>Back to draft</button>
    </div>
  </div></Modal>
}
