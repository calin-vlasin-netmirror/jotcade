import {useEffect,useMemo,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react'
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,Bot,CirclePlus,Copy,Hand,Map as MapIcon,MousePointer2,Redo2,RotateCcw,Trash2,TriangleAlert,Undo2} from 'lucide-react'
import type {Artwork} from '../artwork'
import {heavy,mapTable,stillMap,type AnySpec,type MapTable} from '../bases/desk'
import {between,withoutMap,type Choice,type Done,type Item,type Lens,type Sheet,type Spot} from '../bases/place'
import {useArtwork} from '../loadArtwork'
import {Modal} from '../ui'
import {freeRenderer} from './free/render'
import type {MapVerdict} from './mapCheck'
import type {CreativeProject} from './types'
import './map-editor.css'

type Props={project:CreativeProject;artwork?:Artwork;close:()=>void;preview:(next:CreativeProject)=>void}
const problem=(err:unknown)=>err instanceof Error?err.message:'This change did not work.'
const same=(a:AnySpec,b:AnySpec)=>JSON.stringify(a.maps??[])===JSON.stringify(b.maps??[])
/** The place of a pointer in the picture of 960 by 540. */
const spotOf=(e:PointerEvent<SVGSVGElement>):Spot=>{
  const b=e.currentTarget.getBoundingClientRect()
  return [960*(e.clientX-b.left)/b.width,540*(e.clientY-b.top)/b.height]
}
/** The corners of a thing in the picture. */
function frameOf(lens:Lens,{x,y,box:[l,t,r,b]}:Item,least=0){
  const [u,v]=lens.see(x,y),k=lens.scale(x,y),w=Math.max(least,(r-l)*k),h=Math.max(least,(b-t)*k)
  return {x:u+(l+r)/2*k-w/2,y:v+(t+b)/2*k-h/2,w,h}
}
const time=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')

export default function MapEditor(props:Props){
  const table=useMemo(()=>mapTable(props.project),[props.project]),[changed,note]=useState(false),[asked,ask]=useState(false)
  return <Modal title="Edit the map" close={()=>changed?ask(true):props.close()}>
    {table?<Workspace {...props} table={table} note={note}/>:<p role="alert">The maps of this game cannot be changed by hand. Describe the change in Chat instead.</p>}
    {asked&&<div className="me-leave" role="alertdialog" aria-label="Leave the map editor">
      <p>Leave without using your changes to the map?</p>
      <button type="button" autoFocus onClick={()=>ask(false)}>Keep editing</button><button type="button" onClick={props.close}>Leave</button>
    </div>}
  </Modal>
}

type Hold={pointer:number;from:Spot;middle:Spot;item?:Item;moved:boolean}
function Workspace({project,artwork,preview,table,note}:Props&{table:MapTable;note:(changed:boolean)=>void}){
  const {desk,change,base}=table
  const [history,update]=useState({list:[table.spec],at:0}),spec=history.list[history.at],dirty=!same(spec,table.spec)
  const [on,open]=useState(0),[middle,look]=useState<Spot>(()=>start(table,table.spec,0)),[chosen,choose]=useState<string>()
  const [tool,take]=useState<string>(),[message,say]=useState(''),[error,warn]=useState('')
  const [hold,setHold]=useState<Hold>(),[at,point]=useState<Spot>()
  const canvas=useRef<HTMLCanvasElement>(null),images=useArtwork(artwork)
  const names=useMemo(()=>desk.names(spec),[desk,spec]),sheet=useMemo(()=>desk.sheet(spec,on),[desk,spec,on]),choices=useMemo(()=>desk.choices(spec,on),[desk,spec,on])
  const still=useMemo(()=>{try{return {picture:stillMap(project,table,spec,on)}}catch(err){return {failed:problem(err)}}},[project,table,spec,on])
  const lens=useMemo(()=>desk.look(spec,on,...middle).lens,[desk,spec,on,middle])
  const made=useMemo(()=>dirty?change(project,spec):undefined,[dirty,change,project,spec]),verdict=useTestPlayer(made,project,base)
  const item=sheet.items.find(one=>one.id===chosen)
  useEffect(()=>note(dirty),[dirty,note])
  useEffect(()=>{
    const element=canvas.current
    if(!element||!images||!still.picture)return
    const {picture}=still
    const wait=requestAnimationFrame(()=>{
      const view=freeRenderer(element,project.format!,true,images,project)
      try{view.draw(picture.frame(...middle).frame)}catch(err){warn(problem(err))}finally{view.dispose()}
    })
    return ()=>cancelAnimationFrame(wait)
  },[images,still,middle,project])

  const inside=([x,y]:Spot):Spot=>[between(x,sheet.x0,sheet.x1),between(y,sheet.y0,sheet.y1)]
  function use(done:Done<AnySpec>|string,told:string){
    warn('');say('')
    if(typeof done==='string'){warn(done);return false}
    if(same(done.spec,spec)){choose(done.id);return true}
    const much=heavy(project,table,done.spec,on,done.id)
    if(much){warn(much);return false}
    update({list:[...history.list.slice(Math.max(0,history.at-60),history.at+1),done.spec],at:Math.min(history.at,60)+1})
    choose(done.id);say(told)
    // Some things go to the nearest place where they can be. The picture follows them.
    const now=sheet.whole?undefined:desk.sheet(done.spec,on).items.find(one=>one.id===done.id),[u,v]=now?lens.see(now.x,now.y):[480,270]
    if(now&&(u<30||u>930||v<30||v>510))look(inside([now.x,now.y]))
    return true
  }
  function travel(step:-1|1){update({...history,at:history.at+step});choose(undefined);warn('');say(step<0?'Undone.':'Done again.')}
  function go(next:number,where?:Spot){open(next);look(where??start(table,spec,next));choose(undefined);take(undefined);warn('');say('')}
  /** The thing under the pointer. Small ones lie on top of large ones. */
  function under([u,v]:Spot){
    let best:Item|undefined,least=Infinity
    for(const one of sheet.items){
      const r=frameOf(lens,one,34),size=r.w*r.h*(one.id===chosen?.5:1)
      if(u>=r.x&&u<=r.x+r.w&&v>=r.y&&v<=r.y+r.h&&size<least){best=one;least=size}
    }
    return best
  }
  const to=(from:Item,held:Hold,now:Spot):Spot=>{const a=lens.find(...held.from),b=lens.find(...now);return [from.x+b[0]-a[0],from.y+b[1]-a[1]]}
  function press(e:PointerEvent<SVGSVGElement>){
    if(e.button!==0||!e.isPrimary)return
    e.currentTarget.setPointerCapture(e.pointerId)
    const from=spotOf(e)
    setHold({pointer:e.pointerId,from,middle,item:tool?undefined:under(from),moved:false});point(from)
  }
  function drag(e:PointerEvent<SVGSVGElement>){
    const now=spotOf(e)
    if(!hold){if(tool)point(now);return}
    if(hold.pointer!==e.pointerId)return
    const moved=hold.moved||Math.hypot(now[0]-hold.from[0],now[1]-hold.from[1])>7
    if(moved&&!hold.moved){setHold({...hold,moved});if(hold.item)choose(hold.item.id)}
    point(now)
    if(moved&&!hold.item&&!sheet.whole){
      const there=desk.look(spec,on,...hold.middle).lens,a=there.find(...hold.from),b=there.find(...now)
      look(inside([hold.middle[0]+a[0]-b[0],hold.middle[1]+a[1]-b[1]]))
    }
  }
  function drop(e:PointerEvent<SVGSVGElement>){
    if(!hold||hold.pointer!==e.pointerId)return
    const now=spotOf(e),{item:held,moved}=hold
    setHold(undefined)
    if(held&&moved){use(desk.move(spec,on,held.id,...to(held,hold,now)),held.label+' moved.');return}
    if(moved)return
    if(tool){place(tool,lens.find(...now));return}
    warn('');say(held?'':sheet.whole?'Nothing here.':'Nothing here. Drag to look around.');choose(held?.id)
  }
  function place(kind:string,where:Spot){
    if(use(desk.add(spec,on,kind,...where),(choices.find(one=>one.kind===kind)?.label??'It')+' added.'))point(undefined)
  }
  function nudge(dx:number,dy:number){
    if(!item)return
    use(desk.move(spec,on,item.id,item.x+dx*sheet.step,item.y+dy*sheet.step),item.label+' moved.')
  }
  function drawAgain(){
    warn('')
    if(use({spec:withoutMap(spec,on)},'This is the map the game was made with.'))choose(undefined)
  }
  const removeIt=()=>{if(item&&use(desk.remove(spec,on,item.id),item.label+' removed.'))choose(undefined)}
  const copyIt=()=>{if(item)use(desk.copy(spec,on,item.id,item.x+Math.max(sheet.step*4,item.box[2]-item.box[0]+sheet.step),item.y),'One more '+item.label+'.')}
  function keys(e:KeyboardEvent){
    if((e.target as HTMLElement).closest('select,input'))return
    const key=e.key.toLowerCase(),moves:Record<string,Spot>={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}
    if((e.ctrlKey||e.metaKey)&&key==='z'){if(e.shiftKey?history.at<history.list.length-1:history.at>0)travel(e.shiftKey?1:-1)}
    else if((e.ctrlKey||e.metaKey)&&key==='y'){if(history.at<history.list.length-1)travel(1)}
    else if((e.ctrlKey||e.metaKey)&&key==='d'&&item)copyIt()
    else if((key==='delete'||key==='backspace')&&item)removeIt()
    else if(moves[key]&&item)nudge(...moves[key])
    else if(moves[key]&&!sheet.whole)look(inside([middle[0]+moves[key][0]*sheet.step*5,middle[1]+moves[key][1]*sheet.step*5]))
    else if(key==='escape'&&(tool||chosen)){take(undefined);choose(undefined);e.stopPropagation()}
    else return
    e.preventDefault()
  }
  // Where the thing would go if it were let go now.
  const ghost=useMemo(()=>{
    if(!at)return
    const done=hold?.item&&hold.moved?desk.move(spec,on,hold.item.id,...to(hold.item,hold,at)):tool&&!hold?.moved?desk.add(spec,on,tool,...lens.find(...at)):undefined
    if(!done)return
    if(typeof done==='string')return {why:done,item:hold?.item&&{...hold.item,x:to(hold.item,hold,at)[0],y:to(hold.item,hold,at)[1]}}
    const found=desk.sheet(done.spec,on).items.find(one=>one.id===done.id)
    return found&&{item:found}
  },[at,hold,tool,spec,on,lens])
  const offer=({kind,label}:Choice)=><button type="button" key={kind} aria-pressed={tool===kind} onClick={()=>{take(tool===kind?undefined:kind);choose(undefined);warn('');say('')}}
    onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();place(kind,middle)}}}>{label}</button>
  const seen=sheet.items.map(one=>({one,r:frameOf(lens,one)})).filter(({r})=>r.x<960&&r.y<540&&r.x+r.w>0&&r.y+r.h>0)
  const stuck=verdict&&verdict!=='busy'&&!verdict.won?verdict.on:undefined
  const flaw=useMemo(()=>desk.flaw?.(spec,stuck??on),[desk,spec,stuck,on])
  const shown=ghost?.item&&frameOf(lens,ghost.item),picked=item&&!(hold?.item&&hold.moved)&&frameOf(lens,item)
  return <div className="hand-map" onKeyDown={keys}>
    <section className="me-stage" aria-label="Map">
      <div className="me-bar">
        <label><MapIcon aria-hidden="true"/>
          <select aria-label="Map" value={on} onChange={e=>go(Number(e.target.value))}>{names.map((name,k)=><option key={k} value={k}>{name}{spec.maps?.some(map=>map.on===k)?' · changed':''}</option>)}</select></label>
        <button type="button" aria-label="Undo" title="Undo" disabled={!history.at} onClick={()=>travel(-1)}><Undo2/></button>
        <button type="button" aria-label="Redo" title="Redo" disabled={history.at===history.list.length-1} onClick={()=>travel(1)}><Redo2/></button>
        <button type="button" disabled={!spec.maps?.some(map=>map.on===on)} title="Back to the map the game was made with" onClick={drawAgain}><RotateCcw/><span>Start over</span></button>
      </div>
      <div className="me-view">
        <canvas ref={canvas} width="960" height="540" aria-label={'Picture of '+names[on]}/>
        <svg viewBox="0 0 960 540" tabIndex={0} role="application" aria-label="Map surface. Drag things to move them, drag the ground to look around."
          className={tool?'me-place':hold?.moved?'me-hold':undefined} onPointerDown={press} onPointerMove={drag} onPointerUp={drop}
          onPointerCancel={()=>setHold(undefined)} onPointerLeave={()=>{if(!hold)point(undefined)}}>
          {seen.map(({one,r})=>one.id!==chosen&&<rect key={one.id} className={'me-thing me-'+one.kind.replace(/\d+$/,'')} x={r.x} y={r.y} width={r.w} height={r.h} rx="4"/>)}
          {picked&&<><rect className="me-picked" x={picked.x-3} y={picked.y-3} width={picked.w+6} height={picked.h+6} rx="6"/>
            {item.path&&(()=>{const [u,v]=lens.see(item.x,item.y),[a,b]=lens.see(item.x+item.path[0],item.y+item.path[1]),dx=a-u,dy=b-v,mx=picked.x+picked.w/2,my=picked.y+picked.h/2;return <line className="me-path" x1={mx-dx} y1={my-dy} x2={mx+dx} y2={my+dy}/>})()}</>}
          {shown&&<rect className={ghost.why?'me-ghost me-no':'me-ghost'} x={shown.x-2} y={shown.y-2} width={shown.w+4} height={shown.h+4} rx="6"/>}
        </svg>
        {!images&&<p role="status">Loading the picture…</p>}
      </div>
      {!sheet.whole&&<Overview sheet={sheet} lens={lens} go={spot=>look(inside(spot))} chosen={chosen}/>}
      <p className="me-say" role="status">{still.failed??(ghost?.why||error||message||(tool?'Tap the map where it should go.':sheet.whole?'Drag things to move them.':'Drag things to move them. Drag the ground to look around.'))}</p>
    </section>
    <section className="me-side" aria-label="Map tools">
      {item?<div className="me-item">
        <h3><MousePointer2 aria-hidden="true"/>{item.label}</h3>
        <div className="me-row" role="group" aria-label={'Move '+item.label}>
          <button type="button" aria-label="Left" onClick={()=>nudge(-1,0)}><ArrowLeft/></button><button type="button" aria-label="Up" onClick={()=>nudge(0,-1)}><ArrowUp/></button>
          <button type="button" aria-label="Down" onClick={()=>nudge(0,1)}><ArrowDown/></button><button type="button" aria-label="Right" onClick={()=>nudge(1,0)}><ArrowRight/></button>
        </div>
        {item.wide&&desk.stretch&&<label className="me-wide">Size<input type="range" min={item.wide.from} max={item.wide.to} step={item.wide.by} value={item.wide.now}
          onChange={e=>use(desk.stretch!(spec,on,item.id,Number(e.target.value)),item.label+' changed.')}/></label>}
        <div className="me-row"><button type="button" disabled={item.fixed} onClick={copyIt}><Copy/>Copy</button><button type="button" disabled={item.fixed} onClick={removeIt}><Trash2/>Remove</button></div>
        {item.fixed&&<p>The game needs this one, so it can only be moved.</p>}
      </div>:<p className="me-tip"><Hand aria-hidden="true"/>Tap a thing on the map to copy or remove it.</p>}
      <div><h3><CirclePlus aria-hidden="true"/>Add</h3>
        <div className="me-add" role="group" aria-label="Things to add">{choices.filter(one=>!one.more).map(offer)}</div>
        <details><summary>More scenery</summary><div className="me-add" role="group" aria-label="More scenery">{choices.filter(one=>one.more).map(offer)}</div></details>
      </div>
      <div className="me-check" role="status">
        {!dirty?<p>Changes here use no coins. A test player tries the whole game after every change.</p>:verdict==='busy'?<p><Bot aria-hidden="true"/>The test player is trying the game…</p>
          :verdict&&verdict.won?<p className="me-good"><Bot aria-hidden="true"/>The test player finished the game in {time(verdict.seconds)}.</p>
          :<><p className="me-bad"><TriangleAlert aria-hidden="true"/>{flaw??(!verdict?'The test player could not try this. Play it yourself before you share it.':verdict.before?'The test player could not finish this game before your changes either. Play it yourself before you share it.':stuck===undefined||names.length<2?'The test player did not finish the game. Play it yourself before you share it.':'The test player gave up in '+names[stuck]+'. Check the last change there, or play it yourself.')}</p>
            {stuck!==undefined&&stuck!==on&&<button type="button" onClick={()=>go(stuck)}>Show {names[stuck]}</button>}</>}
      </div>
      <button type="button" className="me-done" disabled={!made} onClick={()=>made&&preview(made)}>Review in Studio<ArrowRight/></button>
    </section>
  </div>
}

/** Looks at the start of a level, or the middle of a place. */
function start({desk}:MapTable,spec:AnySpec,on:number):Spot{
  const {x0,y0,x1,y1,items,first}=desk.sheet(spec,on),begin=items.find(item=>item.kind==='start')
  return first??(begin?[begin.x+7,begin.y-3]:[(x0+x1)/2,(y0+y1)/2])
}
/** The whole map, small, with a frame around the part in the picture. */
function Overview({sheet:{x0,y0,x1,y1,items,ways,step},lens,go,chosen}:{sheet:Sheet;lens:Lens;go:(spot:Spot)=>void;chosen?:string}){
  const [held,take]=useState(false),w=x1-x0,h=y1-y0,[a,b]=lens.find(0,60),[c,d]=lens.find(960,540)
  const jump=(e:PointerEvent<SVGSVGElement>)=>{
    const r=e.currentTarget.getBoundingClientRect(),k=Math.min(r.width/w,r.height/h)
    go([x0+(e.clientX-r.left-(r.width-w*k)/2)/k,y0+(e.clientY-r.top-(r.height-h*k)/2)/k])
  }
  return <svg className="me-overview" viewBox={[x0,y0,w,h].join(' ')} aria-hidden="true" style={{height:`clamp(2.8rem,${(h/w*56).toFixed(1)}rem,7rem)`}}
    onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);take(true);jump(e)}} onPointerMove={e=>{if(held)jump(e)}} onPointerUp={()=>take(false)} onPointerCancel={()=>take(false)}>
    {ways?.map(({points,wide,closed},k)=><polyline key={k} className="me-way" points={[...points,...closed?[points[0]]:[]].map(spot=>spot.join()).join(' ')} strokeWidth={wide}/>)}
    {items.map(({id,kind,x,y,box:[l,t,r,z]})=><rect key={id} className={id===chosen?'me-here':'me-'+kind.replace(/\d+$/,'')} x={x+l} y={y+t} width={Math.max(step,r-l)} height={Math.min(Math.max(step,z-t),y1-y-t)}/>)}
    <rect className="me-window" x={Math.max(x0,a)} y={Math.max(y0,b)} width={Math.max(1,Math.min(x1,c)-Math.max(x0,a))} height={Math.max(1,Math.min(y1,d)-Math.max(y0,b))}/>
  </svg>
}

/** A test player for the changed game, a moment after the last change. */
function useTestPlayer(project:CreativeProject|undefined,first:CreativeProject,base:string){
  const [result,set]=useState<{project:CreativeProject;verdict:MapVerdict|null}>()
  useEffect(()=>{
    if(!project)return
    let worker:Worker|undefined,done=false
    const finish=(verdict:MapVerdict|null)=>{if(!done){stop();set({project,verdict})}}
    const wait=setTimeout(()=>{
      try{
        worker=new Worker(new URL('./map.worker.ts',import.meta.url),{type:'module'})
        worker.onmessage=({data})=>finish(data)
        worker.onerror=worker.onmessageerror=()=>finish(null)
        worker.postMessage({project,base,first})
      }catch{finish(null)}
    },900),limit=setTimeout(()=>finish(null),60_000)
    function stop(){done=true;clearTimeout(wait);clearTimeout(limit);worker?.terminate()}
    return stop
  },[project,first,base])
  return !project?undefined:result?.project===project?result.verdict:'busy'
}
