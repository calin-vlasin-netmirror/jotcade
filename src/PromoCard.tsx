import {useRef,useState,type RefObject} from 'react'
import {Download} from 'lucide-react'
import {artUrl,type ArtSlot} from './artwork'

const formats={'Link preview':[1200,630],'Square post':[1080,1080],'Vertical story':[1080,1920]} as const
type Format=keyof typeof formats
type Source=HTMLImageElement|HTMLCanvasElement

// Compose locally from the selected pose, without publishing the draft or
// embedding a private URL in the export. Keep the headline in the safe area.
function compose(canvas:HTMLCanvasElement,format:Format,title:string,slot:ArtSlot,subject:Source,back?:Source){
  const [w,h]=formats[format],wide=w>h
  canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d')!
  const x=w*.068
  const sky=ctx.createRadialGradient(w*.68,h*.23,1,w*.64,h*.26,h*.97)
  sky.addColorStop(0,'#426084');sky.addColorStop(.52,'#24213f');sky.addColorStop(1,'#101329')
  ctx.fillStyle=sky;ctx.fillRect(0,0,w,h)
  if(back){
    const bw=back instanceof HTMLImageElement?back.naturalWidth:back.width
    const bh=back instanceof HTMLImageElement?back.naturalHeight:back.height
    const scale=Math.max(w/bw,h/bh)
    ctx.drawImage(back,(w-bw*scale)/2,(h-bh*scale)/2,bw*scale,bh*scale)
  }
  const fade=ctx.createLinearGradient(0,h,wide?w:0,wide?h:h*.2)
  fade.addColorStop(0,'#07091cfa');fade.addColorStop(.42,'#0b1028d0');fade.addColorStop(1,'#0b102813')
  ctx.fillStyle=fade;ctx.fillRect(0,0,w,h)
  if(subject!==back){
    const size=subject instanceof HTMLImageElement?[subject.naturalWidth,subject.naturalHeight]:[subject.width,subject.height]
    const [sw,sh]=size
    const frame=slot==='hero'?2:1
    const pose=Number(subject.dataset.pose??0)
    const scale=Math.min((wide?.54:.89)*w/sw,(wide?.89:.56)*h/sh)
    const targetX=wide?.74:.5,targetY=wide?.5:.35
    ctx.save()
    ctx.shadowColor='#020515df';ctx.shadowBlur=30;ctx.shadowOffsetY=18
    ctx.drawImage(subject,(pose%2)*sw/frame,Math.floor(pose/2)*sh/frame,sw/frame,sh/frame,
      targetX*w-sw*scale/2,targetY*h-sh*scale/2,sw*scale,sh*scale)
    ctx.restore()
  }
  ctx.shadowColor='#060820';ctx.shadowBlur=9
  ctx.fillStyle='#caff49';ctx.font='800 '+Math.round(w*.029)+'px "Outfit Variable", sans-serif'
  ctx.fillText('JOTCADE   /   PLAY',x,h*(wide?.17:.089))
  const max=wide?.5*w:w-2*x
  const words=title.trim().split(/\s+/)
  const lines:string[]=[]
  for(let size=Math.round(w*.08);size>18;size-=2){
    ctx.font='900 '+size+'px "Outfit Variable", sans-serif'
    lines.length=0
    let line=''
    for(const word of words){
      if(line&&ctx.measureText(line+' '+word).width>max){lines.push(line);line=word}
      else line+=(line?' ':'')+word
    }
    lines.push(line)
    if(lines.length<=3&&lines.length*size*1.04<h*(wide?.5:.25)&&lines.every(s=>ctx.measureText(s).width<=max))break
  }
  const step=Number.parseFloat(ctx.font.match(/([\d.]+)px/)?.[1]??'80')*1.04
  ctx.fillStyle='#ffffff';ctx.shadowColor='#060820';ctx.shadowBlur=11
  lines.forEach((line,i)=>ctx.fillText(line,x,h*(wide?.66:.81)-(lines.length-1-i)*step,max))
  ctx.shadowBlur=0
  ctx.font='600 '+Math.round(w*.023)+'px sans-serif'
  ctx.fillStyle='#caff49';ctx.fillText('Play in your browser   ↗',x,h*(wide?.86:.9))
}

export function PromoCard({title,slot,preview,background,capture}:{
  title:string;slot:ArtSlot;preview:RefObject<HTMLDivElement|null>;background?:string;capture:RefObject<(()=>HTMLCanvasElement)|null>
}){
  const [format,setFormat]=useState<Format>('Link preview')
  const [ready,setReady]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const output=useRef<HTMLCanvasElement>(null)
  async function render(){
    setBusy(true);setReady(false);setError('')
    try{
      const subject=capture.current?.()??preview.current?.querySelector<Source>('[data-testid="art-preview"]')
      if(!subject)throw Error()
      if(subject instanceof HTMLImageElement)await subject.decode()
      else if(!capture.current&&subject.dataset.ready!=='true')throw Error()
      let back:Source|undefined
      if(slot==='background'||slot==='texture')back=subject
      else if(background){
        back=new Image()
        back.src=artUrl(background)
        await back.decode()
      }
      await document.fonts.ready
      if(output.current)compose(output.current,format,title,slot,subject,back)
      setReady(true)
    }catch{setError('Wait for the artwork to load and try again.')}
    finally{setBusy(false)}
  }
  function download(){
    output.current?.toBlob(blob=>{
      if(!blob){setError('This browser could not export a PNG.');return}
      const link=document.createElement('a')
      link.href=URL.createObjectURL(blob)
      link.download='jotcade-'+formats[format].join('x')+'.png'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    })
  }
  return <details className="art-finish promo-card">
    <summary>Promotional image</summary>
    <small>Capture this view with your game title and chosen background. The PNG stays on your device.</small>
    <label>Format<select disabled={busy} value={format} onChange={e=>{setFormat(e.target.value as Format);setReady(false)}}>
      {Object.entries(formats).map(([name,size])=><option key={name} value={name}>{name} · {size.join(' × ')}</option>)}
    </select></label>
    <canvas aria-label="Promotional image preview" hidden={!ready} ref={output}/>
    <div className="art-poses"><button disabled={busy} onClick={()=>void render()}>{ready?'Refresh image':'Create image'}</button>
      {ready&&<button onClick={download}><Download aria-hidden="true"/>Save PNG</button>}</div>
    {error&&<p role="alert">{error}</p>}
  </details>
}
