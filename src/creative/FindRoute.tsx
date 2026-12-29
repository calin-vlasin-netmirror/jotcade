import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Route,Square} from 'lucide-react'
import type {CreativeProject} from './types'
import {parseInteraction,type Interaction} from './interactions'
import type {findRoute} from './routeFinder'
import type {Observation} from './variations'
import {moveList} from './lab'
import {HZ} from './tape'

type Result=ReturnType<typeof findRoute>
type Run={worker:Worker;deadline:number}
type Props={project:CreativeProject;replay:(test:Interaction)=>void}
export default function FindRoute({project,replay}:Props){
  const run=useRef<Run|undefined>(undefined)
  const [pending,set]=useState(false)
  const [attempts,update]=useState(0)
  const [detail,explain]=useState('')
  const [route,show]=useState<Interaction>()
  const [alternatives,compare]=useState<Observation[]>([])
  function stop(){
    if(run.current){
      window.clearTimeout(run.current.deadline)
      run.current.worker.terminate()
      run.current=undefined
    }
  }
  useEffect(()=>stop,[])
  function end(message:string){
    stop()
    set(false)
    explain(message)
  }
  function search(){
    if(run.current)return
    set(true);show(undefined);update(0);explain('')
    try{
      const worker=new Worker(new URL('./route.worker.ts',import.meta.url),{type:'module'})
      const deadline=window.setTimeout(()=>end('Stopped after 12 seconds. You can still test your own controls.'),12000)
      run.current={worker,deadline}
      worker.onerror=worker.onmessageerror=()=>{if(run.current?.worker===worker)end('Could not test routes on this device.')}
      worker.onmessage=({data}:{data:{result?:Result;attempts?:number;error?:boolean;variations?:Observation[]}})=>{
        if(run.current?.worker!==worker)return
        if(data.error)return end('Could not test this game. Try a sequence below.')
        if(!data.result){
          if(Number.isSafeInteger(data.attempts))update(data.attempts!)
          return
        }
        const {attempts,ticks,route,reason,bestScore}=data.result
        const checked=parseInteraction(route)
        const trials=attempts+' '+(attempts===1?'run':'runs')
        if(reason==='won'&&checked?.field==='won'&&checked.op==='eq'&&checked.value===1){
          compare(data.variations??[])
          show(checked)
          end('Victory in '+(ticks/HZ).toFixed(2)+' s · '+trials+' checked')
        }else end(reason==='unsupported'?'Automatic routes are unavailable for this game. Try a sequence below.':
          'No win in '+trials+'. Best score '+bestScore+'. There may be other winning routes.')
      }
      worker.postMessage(project)
    }catch{end('Could not start a local search. Try your own controls.')}
  }
  return <div className="lab-search">
    <div>
      <button disabled={pending} onClick={search}><Route/>{route?'Search again':'Find a win'}</button>
      {pending&&<button onClick={()=>end('Search stopped.')}><Square/>Stop search</button>}
      {route&&<button className="primary" onClick={()=>replay(route)}>Show replay<ArrowUpRight/></button>}
    </div>
    <small role="status">{pending?'Testing short routes… '+(attempts||''):detail||'Test short sequences on this device. You can stop at any time.'}</small>
    {route&&<p>{moveList(route.actions)}</p>}
    {route&&alternatives.length>0&&<details className="lab-omit">
      <summary>What if I skip a move?</summary>
      <small>We replaced one move at a time with a wait of the same length. Select an outcome to replay it.</small>
      {alternatives.map(({step,omitted,actions,status,score})=><button key={step} type="button"
        onClick={()=>replay({actions,field:status,op:'eq',value:1})}>
        <span>Skip move {step} · {moveList(omitted)}</span>
        <b>{status==='won'?'Still won':status==='lost'?'Lost':'Still playing'} · {score} pts</b>
      </button>)}
    </details>}
  </div>
}
