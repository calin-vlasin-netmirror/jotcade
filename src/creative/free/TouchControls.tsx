import {useEffect,useRef,type PointerEvent} from 'react'
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp} from 'lucide-react'
import {actions,movement,type ControlGuide} from './controlGuide'
import {directions,steer} from './directionPad'
import {keyboardBindings} from './keyboard'
import {copy,label,type Locale} from './rewards'

const arrows={Left:ArrowLeft,Up:ArrowUp,Down:ArrowDown,Right:ArrowRight}
const buttons=[['A',16],['B',32],['C',64]] as const
const shortcuts={Left:'ArrowLeft A',Right:'ArrowRight D',Up:'ArrowUp W',Down:'ArrowDown S',A:'Space F',B:'E',C:'Q'}
type Props={
  guide:ControlGuide;locale:Locale;pressed:number;running:boolean
  press:(source:string,bits:number)=>void
}
type PadEvent=PointerEvent<HTMLDivElement>

export function TouchControls({guide,locale,pressed,running,press}:Props){
  const touches=useRef(new Map<number,{x:number;y:number;bits:number;sliding:boolean}>())
  useEffect(()=>{if(!running)touches.current.clear()},[running])
  const moves=directions.filter(([,bit])=>guide.mask&bit)
  const used=buttons.filter(([,bit])=>guide.mask&bit)
  const keys=keyboardBindings(guide.keyboard)
  const source=(e:PadEvent)=>'touch-'+e.pointerId
  function down(e:PadEvent,directional:boolean){
    if(!running||e.button!==0)return
    const pad=e.currentTarget
    const hit=(e.target as Element).closest('button')
    if(!hit&&!directional)return
    const bits=hit?Number(hit.dataset.bit):direction(e)
    e.preventDefault()
    pad.setPointerCapture(e.pointerId)
    touches.current.set(e.pointerId,{x:e.clientX,y:e.clientY,bits,sliding:!hit})
    press(source(e),bits)
  }
  function release(e:PadEvent){
    if(touches.current.delete(e.pointerId))press(source(e),0)
  }
  function direction(e:PadEvent){
    const box=e.currentTarget.getBoundingClientRect()
    return steer(guide.mask,2*(e.clientX-box.left)/box.width-1,2*(e.clientY-box.top)/box.height-1)
  }
  function slide(e:PadEvent){
    const touch=touches.current.get(e.pointerId)
    if(!touch||!running||!e.currentTarget.hasPointerCapture(e.pointerId))return
    // Honour the original button even if a tap lands near a corner.
    if(!touch.sliding&&Math.hypot(touch.x-e.clientX,touch.y-e.clientY)<6)return
    touch.sliding=true
    const next=direction(e)
    if(touch.bits!==next){touch.bits=next;press(source(e),next)}
  }
  const events={onPointerCancel:release,onPointerUp:release,onLostPointerCapture:release}
  function button(key:keyof typeof shortcuts,bit:number){
    const action=key==='A'||key==='B'||key==='C'
    const Icon=action?undefined:arrows[key]
    const name=guide.names.get(bit)
    const description=name&&label(name,locale)
    const caption=!Icon&&used.length===1&&description&&description.length<=10?description:undefined
    return <button type="button" key={key} data-pad-key={key} data-bit={bit}
      disabled={!running} data-pressed={!!(pressed&bit)}
      aria-keyshortcuts={shortcuts[key].split(' ').filter(code=>keys.has(code.length===1?'Key'+code:code)).join(' ')}
      aria-label={action?copy[locale].action+' '+key:copy[locale][key]}
      aria-description={description} title={description}
      onClick={e=>{if(!e.detail){press('activate',bit);press('activate',0)}}}>
      {Icon?<Icon aria-hidden/>:key}
      {caption&&<span>{caption}</span>}
    </button>
  }
  return <div className="creative-touch" data-testid="free-touch"
    data-moves={!!(guide.mask&movement)} data-actions={!!(guide.mask&actions)}
    onContextMenu={e=>e.preventDefault()}>
    {!!moves.length&&<div className="free-directions" {...events} onPointerDown={e=>down(e,true)} onPointerMove={slide}>
      {moves.map(([key,bit])=>button(key,bit))}
    </div>}
    {!!used.length&&<div className="free-actions" {...events} onPointerDown={e=>down(e,false)}>
      {used.map(([key,bit])=>button(key,bit))}
    </div>}
  </div>
}
