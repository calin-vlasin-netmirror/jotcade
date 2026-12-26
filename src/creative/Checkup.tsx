import {useEffect,useRef,useState} from 'react'
import {Modal} from '../ui'
import type {Artwork} from '../artwork'
import {loadArtwork} from '../loadArtwork'
import type {CreativeProject} from './types'
import {createFree,packFree} from './free/game'
import {freeRenderer} from './free/render'
import {controlGuide,pointer} from './free/controlGuide'
import {probe,probeTap,probeSummary,type Probe} from './probes'
import {HZ} from './tape'

type Props={project:CreativeProject;artwork?:Artwork;close:()=>void;discuss:(s:string)=>void}
type Report={samples:number;fps:number;p95:number;size:string;device:string;probes:Probe[];small:number}
export default function Checkup({project,artwork,close,discuss}:Props){
  const canvas=useRef<HTMLCanvasElement>(null)
  const [run,restart]=useState(0)
  const [result,set]=useState<Report>()
  const [error,fail]=useState(false)
  useEffect(()=>{
    const el=canvas.current
    if(!el||!project.format)return
    const format=project.format
    let stop=false,frame=0,renderer:ReturnType<typeof freeRenderer>|undefined
    function dispose(){cancelAnimationFrame(frame);renderer?.dispose();renderer=undefined}
    function failed(){dispose();if(!stop)fail(true)}
    async function measure(){
      const assets=await loadArtwork(artwork)
      if(stop)return
      const controls=controlGuide(project)
      const dir=[2,4,1,8].find(d=>controls.mask&d)??0
      const action=[16,32,64].find(d=>controls.mask&d)??0
      const key=['','left','right','','up','','','','down'][dir]
      const probes=[key&&key+' 30',action&&({16:'a',32:'b',64:'c'} as Record<number,string>)[action]+';wait 12',controls.mask&pointer?probeTap(project)+';wait 12':'']
        .map(test=>test?probe(project,test):undefined).filter((p):p is Probe=>!!p)
      renderer=freeRenderer(el!,format,false,assets,project)
      let sim=createFree(project),start=0,prev=0,warm=0,acc=0,small=0
      const times:number[]=[]
      function sample(now:number){
        if(stop||!renderer)return
        try{
          if(document.hidden||!prev){prev=now;warm=0;times.length=0}
          const elapsed=Math.min(100,now-prev)
          prev=now
          acc+=elapsed*HZ/1000
          while(acc>=1){
            if(sim.state.status!=='running')sim=createFree(project)
            const tick=sim.state.tick
            sim.step(packFree(dir|(tick%24===0?action:0)))
            acc--
          }
          const shot=sim.frame()
          renderer.draw(shot)
          small=Math.max(small,shot.commands.filter(c=>c.op==='text'&&Number(c.args[3])*el!.clientWidth/960<11).length)
          if(++warm<=8)start=now
          else times.push(now)
          if(times.length>=90||warm>8&&now-start>=2300){
            const gaps=times.map((t,i)=>t-(times[i-1]??start)).sort((a,b)=>a-b)
            set({fps:Math.round(1000*times.length/(now-start)),p95:Math.round(gaps[Math.ceil(times.length*.95)-1]),samples:times.length,
              size:el!.width+' × '+el!.height,device:matchMedia('(pointer:coarse)').matches?'Touch device':'Desktop pointer',probes,small})
            return
          }
          frame=requestAnimationFrame(sample)
        }catch{failed()}
      }
      frame=requestAnimationFrame(sample)
    }
    void measure().catch(failed)
    return ()=>{stop=true;dispose()}
  },[project,artwork,run])
  const findings=result?.probes.map(probeSummary)??[]
  return <Modal title="Performance check" close={close}>
    <div className="studio-diagnostic">
      <canvas key={run} ref={canvas} aria-label="Live performance sample"/>
      {error?<p role="alert">This browser could not complete the run. Try a device with graphics acceleration.</p>:result?<>
        <div className="studio-figures">
          <span><b>{result.fps}</b>FPS</span><span><b>{result.p95} ms</b>P95 frame time</span><span><b>{result.samples}</b>Frames</span>
        </div>
        <p>{result.device} · {result.size} · Short sample on this device. Try the same check on a phone.</p>
        {result.small>0&&<p>Check text size. Up to {result.small} labels per frame may appear smaller than 11 px in this view.</p>}
        <h3>Input replays</h3>
        {findings.map(row=><p key={row}>{row}</p>)}
        <small>Each replay starts fresh. A difference from idle shows a response. Try the intended outcome yourself, especially on touch.</small>
        <button className="primary" onClick={()=>discuss('Review this short local playtest. '+result.device+', '+result.size+', '+result.fps+' FPS, P95 '+result.p95+' ms. '+findings.join('. ')+'. Potential small labels per frame: '+result.small+'. Suggest one measurable improvement. Keep rules and progress intact.')}>Review in chat</button>
      </>:<p role="status">Sampling frame times and replaying controls…</p>}
      {(result||error)&&<button className="outline" onClick={()=>{set(undefined);fail(false);restart(n=>n+1)}}>Run again</button>}
    </div>
  </Modal>
}
