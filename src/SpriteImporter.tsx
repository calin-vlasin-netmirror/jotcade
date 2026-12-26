import {useEffect,useRef,useState} from 'react'
import {frameLayout,packSheet,poseNames} from './spriteSheet'

export function SpriteImporter({busy,save}:{busy:boolean;save:(encoded:string)=>void}){
  const [image,setImage]=useState<ImageBitmap>()
  const [count,setCount]=useState(4)
  const [poses,setPoses]=useState([0,1,2,3])
  const [playing,setPlaying]=useState(false)
  const [index,setIndex]=useState(0)
  const [error,setError]=useState('')
  const [reading,setReading]=useState(false)
  const canvas=useRef<HTMLCanvasElement>(null)
  const alive=useRef(false)
  const frame=image&&frameLayout(image.width,image.height,count)
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
  useEffect(()=>()=>image?.close(),[image])
  useEffect(()=>{
    if(!playing || !image || !frameLayout(image.width,image.height,count))return
    const id=setInterval(()=>setIndex(i=>(i+1)%count),125)
    return ()=>clearInterval(id)
  },[playing,count,image])
  useEffect(()=>{
    if(!image||!frame||!canvas.current)return
    const ctx=canvas.current.getContext('2d')!
    ctx.clearRect(0,0,192,192)
    const k=180/Math.max(frame.width,frame.height),w=k*frame.width,h=k*frame.height
    ctx.imageSmoothingEnabled=frame.width>192
    ctx.drawImage(image,index*frame.width,0,frame.width,frame.height,96-w/2,96-h/2,w,h)
  },[image,count,index,frame?.width])
  async function read(file:File){
    setError('');setReading(true);setImage(undefined);setPlaying(false);setIndex(0)
    try{
      if(!['image/png','image/webp'].includes(file.type)||file.size>4194304)throw Error('Choose a PNG or WebP up to 4 MB.')
      const bitmap=await createImageBitmap(file)
      if(!alive.current){bitmap.close();return}
      if(!Array.from({length:31},(_,i)=>i+2).some(n=>frameLayout(bitmap.width,bitmap.height,n))){
        bitmap.close()
        throw Error('Choose a strip up to 8192 × 2048 pixels, 8 megapixels total and at least 8 pixels per side per frame.')
      }
      setImage(bitmap)
    }catch(e){setError(e instanceof Error&&e.name==='Error'?e.message:'Could not read this image.')}
    finally{setReading(false)}
  }
  return <details className="mesh-control sprite-import" onToggle={e=>{if(!e.currentTarget.open)setPlaying(false)}}>
    <summary>Import a hero sprite sheet</summary>
    <p>Use your own horizontal strip of 2–32 equal frames. PNG or WebP, up to 4 MB. Only the four assigned poses are saved.</p>
    <input type="file" aria-label="Hero sprite sheet" accept="image/png,image/webp" disabled={busy||reading}
      onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void read(file)}}/>
    {image&&<>
      <label>Frame count
        <select value={count} disabled={busy} onChange={e=>{
          const n=Number(e.target.value)
          setIndex(0);setPoses([0,1,2,3].map(i=>i%n));setCount(n);setError('')
        }}>{Array.from({length:31},(_,i)=><option key={i} value={i+2}>{i+2}</option>)}</select>
      </label>
      {frame?<><canvas ref={canvas} width={192} height={192} aria-label="Animation preview"/>
        <p>{frame.width} × {frame.height} px per frame · {index+1} / {count}</p>
        <button type="button" className="outline" onClick={()=>setPlaying(!playing)}>{playing?'Pause strip':'Play strip'}</button>
        <div className="sprite-poses">{poseNames.map((name,i)=><label key={name}>{name}
          <select value={poses[i]} disabled={busy} onChange={e=>{
            const value=Number(e.target.value)
            setPlaying(false);setIndex(value);setPoses(poses.map((p,j)=>i===j?value:p));setError('')
          }}>{Array.from({length:count},(_,n)=><option key={n} value={n}>Frame {n+1}</option>)}</select>
        </label>)}</div>
        <button className="primary" type="button" disabled={busy} onClick={()=>{
          setPlaying(false);setError('')
          try{save(packSheet(image,count,poses).split(',')[1])}
          catch(e){setError(e instanceof Error?e.message:'Choose a valid strip.')}
        }}>Save poses to library</button>
      </>:<p role="alert">The strip width of {image.width} px must divide into equal frames of at least 8 px.</p>}
    </>}
    {error&&<p role="alert">{error}</p>}
  </details>
}
