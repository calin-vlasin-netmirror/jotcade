import {useEffect,useRef,useState} from 'react'
import {worldGame,type Game} from './catalog'
import type {useReviews} from './useReviews'
import {Video} from 'lucide-react'

export function scoreLink(url:string,score?:number,release?:number){
  if(score===undefined||!Number.isSafeInteger(score)||Math.abs(score)>1e9)return url
  return url+'?beat='+score+'&v='+(release??1)
}
export function target(search:string,release:number){
  const params=new URLSearchParams(search)
  const raw=params.get('beat')
  if(!raw||!/^[-]?\d{1,10}$/.test(raw)||Math.abs(+raw)>1e9)return
  return params.get('v')===String(release)?Number(raw):null
}
export function Challenge({game,score}:{game:Game;score?:number}){
  if(game.preview)return null
  const n=target(location.search,game.release?.number??1)
  if(n===undefined)return null
  return <p className="challenge-result" role="status">{n===null?'New release · That challenge has expired.':
    (score===undefined?'Friend challenge · Beat ':score>n?'You beat ':score===n?'You tied ':'Try again to beat ')+n+' points'}</p>
}

export function PlayTools({game,reviews,playing}:{game:Game;reviews:ReturnType<typeof useReviews>;playing:boolean}){
  const [record,enable]=useState(false),[clip,set]=useState(''),[error,fail]=useState('')
  const blob=useRef('')
  const alive=useRef(true)
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;if(blob.current)URL.revokeObjectURL(blob.current)}},[])
  useEffect(()=>{
    if(!playing||!record)return
    let recorder:MediaRecorder|undefined,stream:MediaStream|undefined,attempts=0
    const chunks:Blob[]=[]
    const timer=setInterval(()=>{
      const canvas=Array.from(document.querySelectorAll<HTMLCanvasElement>('.play-page .arena canvas')).find(c=>c.clientWidth>0&&c.height>0)
      if(!canvas&&++attempts<40)return
      clearInterval(timer)
      try{
        if(!canvas)throw Error()
        stream=canvas.captureStream(24)
        recorder=new MediaRecorder(stream,{videoBitsPerSecond:1800000})
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
        recorder.onstop=()=>{
          stream?.getTracks().forEach(t=>t.stop())
          if(!alive.current||!chunks.length)return
          if(blob.current)URL.revokeObjectURL(blob.current)
          blob.current=URL.createObjectURL(new Blob(chunks,{type:recorder!.mimeType}))
          set(blob.current)
          enable(false)
        }
        recorder.start(500)
      }catch{stream?.getTracks().forEach(t=>t.stop());fail('This game could not be recorded.')}
    },125)
    const stop=()=>{if(recorder?.state==='recording')recorder.stop()}
    const end=setTimeout(stop,15000)
    return ()=>{clearTimeout(end);clearInterval(timer);stop();stream?.getTracks().forEach(t=>t.stop())}
  },[playing,record])
  if(game.preview||game.slug.startsWith('u/'))return null
  if(playing)return reviews.hint?<div className="play-tip" role="status">{worldGame(game.config)?game.config.instructions:'Space or tap to jump. Use left and right to control your pace.'}</div>:null
  const canRecord=typeof MediaRecorder!=='undefined'&&typeof HTMLCanvasElement.prototype.captureStream==='function'
  const consent=game.creator&&reviews.enabled&&reviews.page&&!reviews.page.username
  if(!canRecord&&!consent)return null
  return <details className="play-options" open={clip?true:undefined}><summary>{clip?'Replay & save clip':'Play options'}</summary><div className="clip-tools">
    {typeof MediaRecorder!=='undefined'&&typeof HTMLCanvasElement.prototype.captureStream==='function'&&<label><input type="checkbox" checked={record} onChange={e=>enable(e.target.checked)}/><Video size={16}/> Record next run · 15s max, silent, on device</label>}
    {clip&&<div><video controls playsInline src={clip}/><a href={clip} download={game.slug+'-clip'}>Save clip</a></div>}
    {error&&<p role="status">{error}</p>}
    {game.creator&&reviews.enabled&&reviews.page&&!reviews.page.username&&<label><input type="checkbox" checked={reviews.measure} onChange={e=>reviews.optIn(e.target.checked)}/> Count my return visits with a random browser ID for this game for 30 days. Turn off to stop sharing.</label>}
  </div></details>
}
