import { useRef, useState, type PointerEvent } from 'react'
import { Check, Eraser, Paintbrush, Undo2 } from 'lucide-react'
import { validCoinArt, type CoinArt } from './coinArt'
import type { WorldSpec } from './rules'
import './coin-editor.css'

const coin:CoinArt={
  palette:['#FFCB40','#FFF2AD','#AC5320'],
  rows:[
    '....3333....','..33222233..','.3221111113.','.3213313313.',
    '321311211313','321311211313','321311211313','311311211313',
    '.3113313313.','.3111111133.','..33111133..','....3333....',
  ],
}
const crystal:CoinArt={
  palette:['#45C7FF','#CDFBFF','#4750D4'],
  rows:[
    '.....22.....','....2221....','...222211...','..22221113..',
    '.2222111133.','.2212111133.','.2112111133.','..11311133..',
    '...131133...','....3133....','.....33.....','............',
  ],
}
const star:CoinArt={
  palette:['#FFD143','#FFFAB8','#E87B32'],
  rows:[
    '.....22.....','.....21.....','....2213....','....2113....',
    '222221111113','.2211111113.','..21111113..','...111113...',
    '...111113...','..21133113..','..113..313..','..3......3..',
  ],
}
const templates=[['Coin',coin],['Blue crystal',crystal],['Gold star',star]] as const
const steps:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-12,ArrowDown:12}

function Icon({art}:{art:CoinArt}){
  return <svg width="30" height="30" aria-hidden="true" viewBox="0 0 12 12" shapeRendering="crispEdges">
    {art.palette.map((color,i)=><path key={i} fill={color} d={art.rows.map((row,y)=>
      Array.from(row,(pixel,x)=>pixel===String(i+1)?'M'+x+' '+y+'h1v1h-1z':'').join('')).join('')}/>)}
  </svg>
}

export function CoinEditor({spec,edit}:{spec:WorldSpec;edit:(spec:WorldSpec)=>void}){
  const [art,setArt]=useState(spec.coinArt??coin)
  const [undo,remember]=useState<CoinArt>()
  const [tool,select]=useState(1)
  const [focus,setFocus]=useState(0)
  const [status,announce]=useState('')
  const stroke=useRef<{pointer:number;cell:number}|undefined>(undefined)
  const valid=validCoinArt(art)
  const applied=!!spec.coinArt && spec.coinArt.rows.join('')===art.rows.join('') && spec.coinArt.palette.join('')===art.palette.join('')

  function replace(next:CoinArt){
    announce('')
    remember(art)
    setArt(next)
  }
  function paint(from:number,to:number){
    const x=from%12,y=Math.floor(from/12)
    const dx=to%12-x,dy=Math.floor(to/12)-y
    const n=Math.max(1,Math.abs(dx),Math.abs(dy))
    setArt(old=>{
      const rows=[...old.rows]
      // Fill skipped cells when a fast swipe spans several pixels.
      for(let i=0;i<=n;i++){
        const col=x+Math.round(i*dx/n),row=y+Math.round(i*dy/n)
        rows[row]=rows[row].slice(0,col)+(tool||'.')+rows[row].slice(col+1)
      }
      return {...old,rows}
    })
  }
  function draw(e:PointerEvent<HTMLDivElement>){
    const first=e.type==='pointerdown'
    if(first ? stroke.current || e.button!==0 || e.currentTarget.closest('fieldset:disabled') : e.pointerId!==stroke.current?.pointer)return
    const {left,top,width,height}=e.currentTarget.getBoundingClientRect()
    const x=Math.floor((e.clientX-left)*12/width),y=Math.floor((e.clientY-top)*12/height)
    if(x<0 || y<0 || x>11 || y>11)return
    const cell=y*12+x
    if(first){
      e.currentTarget.setPointerCapture(e.pointerId)
      remember(art)
      announce('')
    }else if(cell===stroke.current?.cell)return
    paint(stroke.current?.cell??cell,cell)
    stroke.current={pointer:e.pointerId,cell}
  }
  function end(e:PointerEvent<HTMLDivElement>){
    if(stroke.current?.pointer===e.pointerId)stroke.current=undefined
  }
  function reset(){
    const next={...spec}
    delete next.coinArt
    edit(next)
    setArt(coin)
    remember(undefined)
    select(1)
    announce('Standard coins restored to the draft.')
  }
  return <details className="coin-editor" data-testid="coin-art">
    <summary>Collectible art · {spec.coinArt?'Custom':'Standard'}</summary>
    <div className="coin-workspace">
      <p>Draw a 12 × 12 coin for every stage. In Studio chat, try “Redesign the coins as blue crystals”.</p>
      <div className="coin-templates">
        {templates.map(([label,template])=><button key={label} type="button" onClick={()=>{replace(template);select(1)}}>
          <Icon art={template}/>{label}
        </button>)}
      </div>
      <div className="coin-tools" role="group" aria-label="Drawing tools">
        {art.palette.map((color,i)=><button key={i} type="button" aria-label={'Paint color '+(i+1)}
          title={color} aria-pressed={tool===i+1} onClick={()=>select(i+1)}>
          <i style={{background:color}}>{tool===i+1 && <Check aria-hidden="true"/>}</i>
        </button>)}
        <button type="button" aria-label="Eraser" title="Eraser" aria-pressed={!tool} onClick={()=>select(0)}>
          <Eraser aria-hidden="true"/>
        </button>
        <button type="button" aria-label="Undo drawing" title="Undo drawing" disabled={!undo}
          onClick={()=>{if(undo)setArt(undo);remember(undefined);announce('')}}><Undo2 aria-hidden="true"/></button>
      </div>
      <div className="coin-surface" role="group" aria-label="Coin pixels" data-testid="coin-grid"
        onPointerDown={draw} onPointerMove={draw} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
        {Array.from(art.rows.join(''),(pixel,i)=>{
          const color=art.palette[Number(pixel)-1]
          return <button key={i} type="button" tabIndex={i===focus?0:-1} style={{backgroundColor:color}}
            aria-label={'Pixel '+(i%12+1)+', '+(Math.floor(i/12)+1)+' · '+(color??'Transparent')}
            onFocus={()=>setFocus(i)} onClick={e=>{
              if(e.detail===0){remember(art);announce('');paint(i,i)}
            }} onKeyDown={e=>{
              if(!steps[e.key])return
              e.preventDefault()
              const next=i+steps[e.key]
              if(next>=0 && next<144)(e.currentTarget.parentElement!.children[next] as HTMLButtonElement).focus()
            }}/>
        })}
      </div>
      <div className="coin-preview">
        <Icon art={art}/>
        {tool ? <label><Paintbrush aria-hidden="true"/>Edit color {tool}
          <input type="color" value={art.palette[tool-1]} onChange={e=>replace({...art,
            palette:art.palette.map((color,i)=>i===tool-1?e.target.value.toUpperCase():color)})}/>
        </label> : <span>Eraser selected</span>}
      </div>
      {!valid && <p role="alert">Fill at least 8 pixels to apply this design.</p>}
      <button type="button" className="primary" disabled={!valid || applied}
        onClick={()=>{edit({...spec,coinArt:art});announce('Custom coins applied to the draft.')}}>Apply to draft</button>
      <button type="button" className="text-action" onClick={reset}>Reset to standard</button>
      {status && <p role="status">{status}</p>}
    </div>
  </details>
}
